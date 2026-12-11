import {
  Injectable,
  Inject,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { DRIZZLE } from '@/db/db.token';
import * as schema from '@/db/schema';
import { eq, and, ne, inArray } from 'drizzle-orm';
import { OnEvent } from '@nestjs/event-emitter';
import { InTenantScope } from '@/tenancy/tenant-jobs';
import Decimal from 'decimal.js';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class VariancesService {
  constructor(
    @Inject(DRIZZLE) private readonly db: any,
    private readonly notificationsService: NotificationsService,
  ) {}

  async evaluate(shipmentId: string) {
    // Notifications fan out to email/Telegram, so send them only after commit.
    const afterCommit: Array<() => Promise<void>> = [];
    const result = await this.db.transaction(async (tx: any) => {
      // 1. Fetch Shipment, PO, and CI
      const [shipment] = await tx
        .select()
        .from(schema.importShipments)
        .where(eq(schema.importShipments.id, shipmentId));
      if (!shipment) throw new NotFoundException('Shipment not found');

      const [po] = await tx
        .select()
        .from(schema.importPurchaseOrders)
        .where(eq(schema.importPurchaseOrders.id, shipment.poId));
      if (!po) throw new NotFoundException('PO not found');

      const [ci] = await tx
        .select()
        .from(schema.commercialInvoices)
        .where(eq(schema.commercialInvoices.shipmentId, shipmentId));
      // Cost entries can be recorded before the supplier's commercial invoice
      // is uploaded. There is no price baseline to compare yet; the invoice
      // upload emits cost.changed and will trigger this evaluation again.
      if (!ci) return [];

      // 1.5 Fetch Threshold Setting
      const [thresholdSetting] = await tx
        .select()
        .from(schema.policySettings)
        .where(eq(schema.policySettings.key, 'variance_threshold_pct'));
      const thresholdPct = new Decimal(
        thresholdSetting?.valueNumeric || '0.0000',
      );

      // 2. Fetch Cost Categories and Actual Costs
      const categories = await tx.select().from(schema.costCategories);
      const catMap = new Map(categories.map((c: any) => [c.id, c.code]));

      const costEntries = await tx
        .select()
        .from(schema.importCostEntries)
        .where(
          and(
            eq(schema.importCostEntries.shipmentId, shipmentId),
            eq(schema.importCostEntries.isEstimated, false),
            ne(schema.importCostEntries.source, 'commercial_invoice'),
            eq(schema.importCostEntries.includedInInvoice, false),
          ),
        );

      let actualFreight = new Decimal(0);
      let actualDuty = new Decimal(0);
      let actualOther = new Decimal(0);

      for (const entry of costEntries) {
        const code = String(
          catMap.get(entry.costCategoryId) || '',
        ).toUpperCase();
        const amount = new Decimal(String(entry.amountEtb));

        if (code === 'FREIGHT') {
          actualFreight = actualFreight.plus(amount);
        } else if (code === 'DUTY' || code === 'CUSTOMS_DUTY') {
          actualDuty = actualDuty.plus(amount);
        } else if (
          [
            'VAT',
            'IMPORT_VAT',
            'EXCISE',
            'EXCISE_TAX',
            'SURTAX',
            'WITHHOLDING',
          ].includes(code)
        ) {
          // Assessed customs taxes have no matching PO estimate in the SRS
          // variance model. Comparing them with insurance/other estimates
          // creates a false, often very large, "other" variance.
          continue;
        } else {
          actualOther = actualOther.plus(amount);
        }
      }

      // 3. Prepare Estimations. A shipment can cover several POs of one
      // supplier (FR-04.1): estimates are the sum across every linked PO.
      const links = await tx
        .select()
        .from(schema.shipmentPurchaseOrders)
        .where(eq(schema.shipmentPurchaseOrders.shipmentId, shipmentId));
      const linkedIds = Array.from(
        new Set<string>((links ?? []).map((l: any) => l.poId)),
      );
      const pos: any[] =
        linkedIds.length > 1
          ? await tx
              .select()
              .from(schema.importPurchaseOrders)
              .where(inArray(schema.importPurchaseOrders.id, linkedIds))
          : [po];

      const sum = (pick: (p: any) => unknown) =>
        pos.reduce(
          (acc: any, p: any) => acc.plus(new Decimal(String(pick(p) ?? 0))),
          new Decimal(0),
        );

      const poTotalForeign = sum((p) => p.totalValueForeign);
      const estimatedPriceEtb = pos.reduce(
        (acc: any, p: any) =>
          acc.plus(
            new Decimal(String(p.totalValueForeign ?? 0)).times(
              new Decimal(String(p.fxRate ?? 0)),
            ),
          ),
        new Decimal(0),
      );
      // Foreign-value-weighted PO rate (equals the PO rate for a single PO).
      const poFx = poTotalForeign.isZero()
        ? new Decimal(String(po.fxRate))
        : estimatedPriceEtb.dividedBy(poTotalForeign);
      const ciTotalForeign = new Decimal(String(ci.totalForeign));

      const estimatedFreight = sum((p) => p.estimatedFreightEtb);
      const estimatedDuty = sum((p) => p.estimatedDutyEtb);
      const estimatedInsurance = sum((p) => p.estimatedInsuranceEtb);
      const estimatedOtherBase = sum((p) => p.estimatedOtherChargesEtb);
      const estimatedOtherTotal = estimatedInsurance.plus(estimatedOtherBase);

      const totalEstimatedLandedCost = estimatedPriceEtb
        .plus(estimatedFreight)
        .plus(estimatedDuty)
        .plus(estimatedOtherTotal);

      // Helper function to build row object with BR07 logic
      const buildRow = (type: string, estimated: any, actual: any) => {
        const varianceEtb = actual.minus(estimated);
        const variancePct = totalEstimatedLandedCost.isZero()
          ? new Decimal(0)
          : varianceEtb.dividedBy(totalEstimatedLandedCost).times(100);

        const status = variancePct.abs().lessThanOrEqualTo(thresholdPct)
          ? 'auto_approved'
          : 'pending_approval';

        return {
          shipmentId,
          varianceType: type as any,
          estimatedEtb: estimated.toFixed(4),
          actualEtb: actual.toFixed(4),
          varianceEtb: varianceEtb.toFixed(4),
          variancePct: variancePct.toFixed(6),
          status,
        };
      };

      // 4. Calculate Variances
      const actualPriceEtb = ciTotalForeign.times(poFx);
      const rowPrice = buildRow('price', estimatedPriceEtb, actualPriceEtb);

      const ciFx = new Decimal(String(ci.fxRate));
      const estimatedExchangeEtb = actualPriceEtb; // ciTotalForeign * poFx
      const actualExchangeEtb = ciTotalForeign.times(ciFx);
      const rowExchange = buildRow(
        'exchange_rate',
        estimatedExchangeEtb,
        actualExchangeEtb,
      );

      const rowFreight = buildRow('freight', estimatedFreight, actualFreight);
      const rowDuty = buildRow('duty', estimatedDuty, actualDuty);
      const rowOther = buildRow('other', estimatedOtherTotal, actualOther);
      const rows = [rowPrice, rowExchange, rowFreight, rowDuty, rowOther];

      const existingRows = await tx
        .select()
        .from(schema.costVariances)
        .where(eq(schema.costVariances.shipmentId, shipmentId));

      const historySnapshots = [];
      for (const row of rows) {
        const previous = existingRows.find(
          (existing: any) => existing.varianceType === row.varianceType,
        );
        const unchangedMetrics =
          previous &&
          new Decimal(String(previous.estimatedEtb)).equals(row.estimatedEtb) &&
          new Decimal(String(previous.actualEtb)).equals(row.actualEtb) &&
          (previous.varianceEtb == null ||
            new Decimal(String(previous.varianceEtb)).equals(
              row.varianceEtb,
            )) &&
          (previous.variancePct == null ||
            new Decimal(String(previous.variancePct)).equals(row.variancePct));

        // Keep a human decision only while the financial snapshot is
        // unchanged. Auto-approval is recalculated when the policy threshold
        // changes, even if the underlying ETB amounts remain the same.
        const preserveDecision =
          unchangedMetrics &&
          (previous.status === 'approved' ||
            previous.status === 'rejected' ||
            previous.status === row.status);
        if (preserveDecision) {
          Object.assign(row, {
            id: previous.id,
            status: previous.status,
            approverId: previous.approverId,
            decidedAt: previous.decidedAt,
            comment: previous.comment,
          });
        }

        const unchangedState =
          unchangedMetrics && previous.status === row.status;
        if (!unchangedState) {
          historySnapshots.push({
            shipmentId,
            varianceType: row.varianceType,
            estimatedEtb: row.estimatedEtb,
            actualEtb: row.actualEtb,
            varianceEtb: row.varianceEtb,
            variancePct: row.variancePct,
            status: row.status,
            eventType: 'evaluated',
          });
        }
      }

      // 5. Replace recalculated rows while retaining unchanged decisions.
      await tx
        .delete(schema.costVariances)
        .where(eq(schema.costVariances.shipmentId, shipmentId));

      // 6. Insert new variances
      const insertedRows = await tx
        .insert(schema.costVariances)
        .values(rows)
        .returning();

      if (historySnapshots.length > 0) {
        await tx.insert(schema.costVarianceHistory).values(historySnapshots);
      }

      // 7. Notification (BR07) for pending_approval rows
      const pendingRows = insertedRows.filter(
        (r: any) =>
          r.status === 'pending_approval' &&
          !existingRows.some(
            (previous: any) =>
              previous.varianceType === r.varianceType &&
              previous.status === 'pending_approval' &&
              new Decimal(String(previous.estimatedEtb)).equals(
                r.estimatedEtb,
              ) &&
              new Decimal(String(previous.actualEtb)).equals(r.actualEtb),
          ),
      );
      if (pendingRows.length > 0) {
        const pendingTypes = pendingRows
          .map((r: any) => String(r.varianceType).replace(/_/g, ' '))
          .join(', ');

        afterCommit.push(() =>
          this.notificationsService.notifyRoles(
            'variance',
            { type: 'import_shipment', id: shipmentId },
            {
              entityName: `Shipment ${shipment.shipmentNumber}`,
              amount: `${pendingTypes} (more than ${thresholdPct.toString()}% away from the estimate)`,
            },
          ),
        );
      }

      return insertedRows;
    });

    for (const notify of afterCommit) await notify();
    return result;
  }
  private canApproveVariances(actor: any): boolean {
    if (Array.isArray(actor?.permissions)) {
      return (
        actor.permissions.includes('admin:all') ||
        actor.permissions.includes('variance:approve')
      );
    }
    return (
      actor?.role === 'finance_manager' || actor?.role === 'general_manager'
    );
  }

  async approve(varianceId: string, actor: any, comment?: string) {
    if (!this.canApproveVariances(actor)) {
      throw new ForbiddenException(
        'Only roles with variance:approve permission can approve variances',
      );
    }

    return this.db.transaction(async (tx: any) => {
      const [updated] = await tx
        .update(schema.costVariances)
        .set({
          status: 'approved',
          approverId: actor.id,
          decidedAt: new Date().toISOString(),
          comment: comment || null,
        })
        .where(eq(schema.costVariances.id, varianceId))
        .returning();

      if (!updated) throw new NotFoundException('Variance not found');

      await tx.insert(schema.costVarianceHistory).values({
        shipmentId: updated.shipmentId,
        varianceType: updated.varianceType,
        estimatedEtb: updated.estimatedEtb,
        actualEtb: updated.actualEtb,
        varianceEtb: updated.varianceEtb,
        variancePct: updated.variancePct,
        status: updated.status,
        eventType: 'approved',
        actorId: actor.id,
        comment: comment || null,
      });

      return updated;
    });
  }

  async reject(varianceId: string, actor: any, comment?: string) {
    if (!this.canApproveVariances(actor)) {
      throw new ForbiddenException(
        'Only roles with variance:approve permission can reject variances',
      );
    }

    return this.db.transaction(async (tx: any) => {
      const [updated] = await tx
        .update(schema.costVariances)
        .set({
          status: 'rejected',
          approverId: actor.id,
          decidedAt: new Date().toISOString(),
          comment: comment || null,
        })
        .where(eq(schema.costVariances.id, varianceId))
        .returning();

      if (!updated) throw new NotFoundException('Variance not found');

      await tx.insert(schema.costVarianceHistory).values({
        shipmentId: updated.shipmentId,
        varianceType: updated.varianceType,
        estimatedEtb: updated.estimatedEtb,
        actualEtb: updated.actualEtb,
        varianceEtb: updated.varianceEtb,
        variancePct: updated.variancePct,
        status: updated.status,
        eventType: 'rejected',
        actorId: actor.id,
        comment: comment || null,
      });

      return updated;
    });
  }
  @OnEvent('cost.changed')
  @InTenantScope()
  async handleCostChanged(payload: { shipmentId: string }) {
    await this.evaluate(payload.shipmentId).catch((err) => {
      console.error(
        `Failed to automatically evaluate variance for shipment ${payload.shipmentId}`,
        err,
      );
    });
  }
  async findAll(filters: { status?: string; shipmentId?: string }) {
    const conditions = [];
    if (filters.status)
      conditions.push(eq(schema.costVariances.status, filters.status as any));
    if (filters.shipmentId)
      conditions.push(eq(schema.costVariances.shipmentId, filters.shipmentId));

    return this.db
      .select()
      .from(schema.costVariances)
      .where(conditions.length > 0 ? and(...conditions) : undefined);
  }

  async findByShipment(shipmentId: string) {
    return this.db
      .select()
      .from(schema.costVariances)
      .where(eq(schema.costVariances.shipmentId, shipmentId));
  }
}
