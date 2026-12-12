import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, gte, sql } from 'drizzle-orm';
import { DRIZZLE } from '@/db/db.token';
import * as schema from '@/db/schema/schema';
import { currentTenantId, isMultiTenant } from '@/tenancy/tenant-context';
import { withTenantScope } from '@/tenancy/tenant-db';
import { currentWindow } from './plan-window';

export interface Entitlements {
  planCode: string;
  planName: string;
  paidUntil: string | null;
  /** null = unlimited */
  shipmentsLimit: number | null;
  storageLimitBytes: number | null;
  auditRetentionDays: number | null;
  features: Record<string, any>;
  windowStart: Date;
  windowEnd: Date;
}

/** Days after "paid until" before a company is suspended automatically. */
export const GRACE_DAYS = 7;

/**
 * Reads what a company's plan allows and enforces it. All limits come from the
 * plans table (editable by the operator), with optional per-company overrides.
 * Single-customer installations (MULTI_TENANT off) have no limits.
 */
@Injectable()
export class PlanLimitsService {
  constructor(@Inject(DRIZZLE) private readonly db: any) {}

  async getEntitlements(tenantId: string): Promise<Entitlements> {
    const [sub] = await this.db
      .select()
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.tenantId, tenantId));
    if (!sub) {
      throw new ForbiddenException({
        code: 'NO_SUBSCRIPTION',
        message: 'This workspace has no subscription.',
      });
    }
    const [plan] = await this.db
      .select()
      .from(schema.plans)
      .where(eq(schema.plans.code, sub.planCode));
    const o = (sub.overrides ?? {}) as Record<string, any>;
    const pick = (key: string, fromPlan: number | null) =>
      key in o ? (o[key] as number | null) : fromPlan;

    const base = pick('shipmentsPerYear', plan.shipmentsPerYear);
    const storageMb = pick('storageMb', plan.storageMb);
    const window = currentWindow(new Date(sub.startedAt));
    // Extra shipments are only good for the yearly window they were bought in.
    const extra =
      sub.extraForWindow &&
      new Date(sub.extraForWindow).getTime() === window.start.getTime()
        ? sub.extraShipments
        : 0;
    return {
      planCode: plan.code,
      planName: plan.name,
      paidUntil: sub.paidUntil,
      shipmentsLimit: base === null ? null : base + extra,
      storageLimitBytes: storageMb === null ? null : storageMb * 1024 * 1024,
      auditRetentionDays: pick('auditRetentionDays', plan.auditRetentionDays),
      features: { ...(plan.features as object), ...(o.features ?? {}) },
      windowStart: window.start,
      windowEnd: window.end,
    };
  }

  private tenant(): string {
    const id = currentTenantId();
    if (!id) throw new Error('No tenant in this context.');
    return id;
  }

  async shipmentsUsed(tenantId: string, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.importShipments)
      .where(
        and(
          eq(schema.importShipments.tenantId, tenantId),
          gte(schema.importShipments.createdAt, since.toISOString()),
        ),
      );
    return row?.n ?? 0;
  }

  async storageUsedBytes(tenantId: string): Promise<number> {
    const [a] = await this.db
      .select({ n: sql<string>`coalesce(sum(size_bytes), 0)` })
      .from(schema.shipmentDocuments)
      .where(eq(schema.shipmentDocuments.tenantId, tenantId));
    const [b] = await this.db
      .select({ n: sql<string>`coalesce(sum(size_bytes), 0)` })
      .from(schema.lcRequiredDocuments)
      .where(eq(schema.lcRequiredDocuments.tenantId, tenantId));
    return Number(a?.n ?? 0) + Number(b?.n ?? 0);
  }

  /** Blocks creating a new shipment once the yearly allowance is used up. */
  async assertCanCreateShipment(): Promise<void> {
    if (!isMultiTenant()) return;
    const tenantId = this.tenant();
    const e = await this.getEntitlements(tenantId);
    if (e.shipmentsLimit === null) return;
    const used = await this.shipmentsUsed(tenantId, e.windowStart);
    if (used >= e.shipmentsLimit) {
      throw new ForbiddenException({
        code: 'PLAN_LIMIT_SHIPMENTS',
        message: `Your ${e.planName} plan allows ${e.shipmentsLimit} shipments per year and they are all used. Buy a shipment pack or upgrade your plan.`,
      });
    }
  }

  /** Blocks an upload that would exceed the plan's storage. */
  async assertCanStore(bytes: number): Promise<void> {
    if (!isMultiTenant()) return;
    const tenantId = this.tenant();
    const e = await this.getEntitlements(tenantId);
    if (e.storageLimitBytes === null) return;
    const used = await this.storageUsedBytes(tenantId);
    if (used + bytes > e.storageLimitBytes) {
      throw new ForbiddenException({
        code: 'PLAN_LIMIT_STORAGE',
        message: `Your ${e.planName} plan's document storage is full. Free up space or upgrade your plan.`,
      });
    }
  }

  async hasFeature(name: string): Promise<boolean> {
    if (!isMultiTenant()) return true;
    const e = await this.getEntitlements(this.tenant());
    const v = e.features[name];
    return v !== undefined && v !== false && v !== 'none';
  }

  async requireFeature(name: string, label: string): Promise<void> {
    if (!(await this.hasFeature(name))) {
      throw new ForbiddenException({
        code: 'PLAN_FEATURE',
        message: `${label} is not included in your plan. Upgrade to use it.`,
      });
    }
  }

  /** Earliest audit entry this company's plan lets it see, or null for all. */
  async auditCutoff(): Promise<Date | null> {
    if (!isMultiTenant()) return null;
    const e = await this.getEntitlements(this.tenant());
    if (e.auditRetentionDays === null) return null;
    return new Date(Date.now() - e.auditRetentionDays * 86_400_000);
  }

  /** Plan, limits and current usage for one company (tenant or operator view). */
  async summary(tenantId: string) {
    const e = await this.getEntitlements(tenantId);
    const usage = await withTenantScope(this.db, tenantId, async () => ({
      shipmentsUsed: await this.shipmentsUsed(tenantId, e.windowStart),
      storageUsedBytes: await this.storageUsedBytes(tenantId),
    }));
    return { ...e, ...usage };
  }

  /** Extends "paid until" by whole months and re-opens an expired workspace. */
  async renew(tenantId: string, months: number) {
    const [sub] = await this.db
      .select()
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.tenantId, tenantId));
    if (!sub) throw new NotFoundException('Subscription not found');
    const from = new Date(
      Math.max(
        Date.now(),
        sub.paidUntil ? new Date(sub.paidUntil).getTime() : 0,
      ),
    );
    from.setUTCMonth(from.getUTCMonth() + months);
    const [updated] = await this.db
      .update(schema.subscriptions)
      .set({
        paidUntil: from.toISOString(),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.subscriptions.tenantId, tenantId))
      .returning();
    await this.db
      .update(schema.tenants)
      .set({ status: 'active', updatedAt: new Date().toISOString() })
      .where(eq(schema.tenants.id, tenantId));
    return updated;
  }

  /** Adds extra shipments to the company's current yearly window. */
  async addShipmentPack(tenantId: string, shipments: number) {
    const e = await this.getEntitlements(tenantId);
    const [sub] = await this.db
      .select()
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.tenantId, tenantId));
    const sameWindow =
      sub.extraForWindow &&
      new Date(sub.extraForWindow).getTime() === e.windowStart.getTime();
    const [updated] = await this.db
      .update(schema.subscriptions)
      .set({
        extraShipments: (sameWindow ? sub.extraShipments : 0) + shipments,
        extraForWindow: e.windowStart.toISOString(),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.subscriptions.tenantId, tenantId))
      .returning();
    return updated;
  }

  /** Suspends companies more than GRACE_DAYS past their paid-until date. */
  async suspendExpired(): Promise<number> {
    const res = await this.db.execute(sql`
      update tenants set status = 'suspended', updated_at = now()
      where status = 'active' and id in (
        select tenant_id from subscriptions
        where paid_until is not null
          and paid_until + (${GRACE_DAYS} * interval '1 day') < now()
      ) returning id`);
    return (res.rows ?? res).length;
  }
}
