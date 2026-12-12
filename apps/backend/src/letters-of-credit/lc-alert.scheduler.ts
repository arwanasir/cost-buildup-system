import { NotificationsService } from '../notifications/notifications.service';
import { Injectable, Logger, Inject, Optional } from '@nestjs/common';
import { PlanLimitsService } from '@/plans/plan-limits.service';
import { Cron } from '@nestjs/schedule';
import { forEachTenant } from '@/tenancy/tenant-jobs';
import { DRIZZLE, DrizzleDB } from '@/db/db.token';
import * as schema from '@/db/schema';
import { eq, and, gte, lte, sql } from 'drizzle-orm';

const BUSINESS_TIME_ZONE = 'Africa/Addis_Ababa';
// Descending: the widest window first (SRS FR-03 alerts).
const EXPIRY_THRESHOLDS = [30, 7];
const SHIPMENT_THRESHOLDS = [14, 3];

function formatYMD(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((value) => value.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function addDays(date: Date, days: number): Date {
  const [year, month, day] = formatYMD(date).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days, 12));
}

function daysBetween(fromYmd: string, toYmd: string): number {
  const from = Date.parse(`${fromYmd}T00:00:00Z`);
  const to = Date.parse(`${toYmd}T00:00:00Z`);
  return Math.round((to - from) / 86_400_000);
}

@Injectable()
export class LcAlertScheduler {
  private readonly logger = new Logger(LcAlertScheduler.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly plans?: PlanLimitsService,
  ) {}

  @Cron('0 8 * * *', { timeZone: BUSINESS_TIME_ZONE })
  async checkLcAlerts() {
    await forEachTenant(this.db, () => this.checkLcAlertsForTenant());
  }

  async checkLcAlertsForTenant() {
    // LC alerts are a plan feature.
    if (this.plans && !(await this.plans.hasFeature('lcAlerts'))) return;
    this.logger.log('Starting LC Alert Scheduler checks...');

    const today = new Date();
    const todayYmd = formatYMD(today);

    // Alerts are range based: an LC inside a window (<= 30 / <= 7 days to
    // expiry, <= 14 / <= 3 days to last shipment) is alerted once per window,
    // so a missed scheduler run or an LC entered late still produces the alert.
    // 1. LC Expiry Alerts
    const lcsForExpiry = await this.db
      .select()
      .from(schema.lettersOfCredit)
      .where(
        and(
          gte(schema.lettersOfCredit.expiryDate, todayYmd),
          lte(
            schema.lettersOfCredit.expiryDate,
            formatYMD(addDays(today, EXPIRY_THRESHOLDS[0])),
          ),
        ),
      );

    const shippedStatuses = [
      'shipped',
      'partially_received',
      'fully_received',
      'closed',
    ];

    for (const lc of lcsForExpiry) {
      const tier = this.currentTier(lc.expiryDate, todayYmd, EXPIRY_THRESHOLDS);
      if (tier === null) continue;

      const pos = await this.db
        .select()
        .from(schema.importPurchaseOrders)
        .where(eq(schema.importPurchaseOrders.lcId, lc.id));

      const notShipped = pos.some((po) => !shippedStatuses.includes(po.status));
      if (!notShipped) continue;
      if (await this.alreadyAlerted('lc_expiry', lc.id, lc.expiryDate as string, tier)) {
        continue;
      }

      await this.notificationsService.notifyRoles(
        'lc_expiry',
        { type: 'letter_of_credit', id: lc.id },
        {
          lcNumber: lc.lcNumber,
          expiryDate: lc.expiryDate,
          days: daysBetween(todayYmd, lc.expiryDate as string),
        },
      );
      this.logger.log(`Created lc_expiry notification for LC ${lc.id}`);
    }

    // 2. LC Last Shipment Date Alerts
    const lcsForShipment = await this.db
      .select()
      .from(schema.lettersOfCredit)
      .where(
        and(
          gte(schema.lettersOfCredit.lastShipmentDate, todayYmd),
          lte(
            schema.lettersOfCredit.lastShipmentDate,
            formatYMD(addDays(today, SHIPMENT_THRESHOLDS[0])),
          ),
        ),
      );

    for (const lc of lcsForShipment) {
      const tier = this.currentTier(
        lc.lastShipmentDate,
        todayYmd,
        SHIPMENT_THRESHOLDS,
      );
      if (tier === null) continue;
      if (
        await this.alreadyAlerted(
          'lc_last_shipment',
          lc.id,
          lc.lastShipmentDate as string,
          tier,
        )
      ) {
        continue;
      }
      await this.notificationsService.notifyRoles(
        'lc_last_shipment',
        { type: 'letter_of_credit', id: lc.id },
        {
          lcNumber: lc.lcNumber,
          lastShipmentDate: lc.lastShipmentDate,
          days: daysBetween(todayYmd, lc.lastShipmentDate as string),
        },
      );
      this.logger.log(`Created lc_last_shipment notification for LC ${lc.id}`);
    }

    // 3. LC Presentation Alerts (docs_received)
    const lcsDocsReceived = await this.db
      .select()
      .from(schema.lettersOfCredit)
      .where(eq(schema.lettersOfCredit.status, 'docs_received'));

    for (const lc of lcsDocsReceived) {
      // Prevent duplicate notification on the same day
      const recentNote = await this.db.query.notifications.findFirst({
        where: and(
          eq(schema.notifications.entityId, lc.id),
          eq(schema.notifications.type, 'lc_presentation'),
          sql`DATE(${schema.notifications.createdAt}) = CURRENT_DATE`,
        ),
      });

      if (!recentNote) {
        // The presentation period runs from shipment (B/L date), not from the
        // last time the LC row was edited.
        const lcShipments = await this.db
          .select()
          .from(schema.importShipments)
          .where(eq(schema.importShipments.lcId, lc.id));
        const blDates = (lcShipments ?? [])
          .map((sh: any) => sh.blDate)
          .filter(Boolean)
          .sort();
        const base = blDates.length
          ? new Date(`${blDates[blDates.length - 1]}T12:00:00Z`)
          : new Date(lc.updatedAt || today);
        const presentationDate = addDays(base, lc.presentationPeriodDays || 21);
        await this.notificationsService.notifyRoles(
          'lc_presentation',
          { type: 'letter_of_credit', id: lc.id },
          {
            lcNumber: lc.lcNumber,
            presentationDate: formatYMD(presentationDate),
          },
        );
        this.logger.log(`Created lc_presentation notification for LC ${lc.id}`);
      }
    }

    this.logger.log('Finished LC Alert Scheduler checks.');
  }

  /** Narrowest threshold the date has already entered, or null if outside all. */
  private currentTier(
    dueYmd: string | null,
    todayYmd: string,
    thresholds: number[],
  ): number | null {
    if (!dueYmd) return null;
    const left = daysBetween(todayYmd, dueYmd);
    if (left < 0) return null;
    const entered = thresholds.filter((t) => left <= t);
    return entered.length ? Math.min(...entered) : null;
  }

  /** True when an alert of this type was already created since the LC entered the tier window. */
  private async alreadyAlerted(
    type: 'lc_expiry' | 'lc_last_shipment',
    lcId: string,
    dueYmd: string,
    tier: number,
  ): Promise<boolean> {
    const windowStart = formatYMD(
      addDays(new Date(`${dueYmd}T12:00:00Z`), -tier),
    );
    const existing = await this.db.query.notifications.findFirst({
      where: and(
        eq(schema.notifications.entityId, lcId),
        eq(schema.notifications.type, type),
        gte(
          schema.notifications.createdAt,
          `${windowStart}T00:00:00+03:00`,
        ),
      ),
    });
    return !!existing;
  }
}
