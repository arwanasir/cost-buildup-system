import { NotificationsService } from '../notifications/notifications.service';
import { FinanceClient } from './clients/finance.client';
import { InventoryPostingService } from './inventory-posting.service';
import {
  ForbiddenException,
  Injectable,
  Inject,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InTenantScope } from '@/tenancy/tenant-jobs';
import { DRIZZLE } from '@/db/db.token';
import * as schema from '@/db/schema';
import { eq, inArray, and } from 'drizzle-orm';
import Decimal from 'decimal.js';
import { isErpEnabled } from './erp-enabled';

@Injectable()
export class FinancePostingService {
  private readonly logger = new Logger(FinancePostingService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: any,
    private readonly notificationsService: NotificationsService,
    private readonly financeClient: FinanceClient,
    private readonly inventoryPostingService: InventoryPostingService,
  ) {}

  async postGrnJournal(grnId: string, existingLogId?: string) {
    if (!isErpEnabled()) return;
    const [grn] = await this.db
      .select()
      .from(schema.goodsReceipts)
      .where(eq(schema.goodsReceipts.id, grnId));
    if (!grn) throw new NotFoundException('GRN not found');

    const grnItems = await this.db
      .select()
      .from(schema.goodsReceiptItems)
      .where(eq(schema.goodsReceiptItems.grnId, grnId));
    if (grnItems.length === 0) return;

    const shipmentItemIds = grnItems.map((i: any) => i.shipmentItemId);
    const shipmentItems = await this.db
      .select()
      .from(schema.shipmentItems)
      .where(inArray(schema.shipmentItems.id, shipmentItemIds));
    const shipmentItemMap = new Map(
      shipmentItems.map((si: any) => [si.id, si]),
    );

    const lcResults = await this.db
      .select()
      .from(schema.importLandedCostResults)
      .where(eq(schema.importLandedCostResults.shipmentId, grn.shipmentId));
    const lcMap = new Map(lcResults.map((lc: any) => [lc.shipmentItemId, lc]));

    let totalCI = new Decimal(0);
    let totalNonCI = new Decimal(0);
    let totalAmount = new Decimal(0);

    for (const item of grnItems) {
      const acceptedQty = new Decimal(String(item.acceptedQuantity));
      if (acceptedQty.isZero()) continue;

      const si: any = shipmentItemMap.get(item.shipmentItemId);
      const lc: any = lcMap.get(item.shipmentItemId);
      if (!si || !lc) continue;

      const shippedQty = new Decimal(String(si.shippedQuantity));
      if (shippedQty.isZero()) continue;

      const ratio = acceptedQty.dividedBy(shippedQty);
      const ciValue = new Decimal(String(lc.ciValueEtb)).times(ratio);
      const totalCost = new Decimal(String(lc.totalLandedCostEtb)).times(ratio);
      const nonCiValue = totalCost.minus(ciValue);

      totalCI = totalCI.plus(ciValue);
      totalNonCI = totalNonCI.plus(nonCiValue);
      totalAmount = totalAmount.plus(totalCost);
    }

    if (totalAmount.isZero()) return;

    const lines = [
      {
        account_code: '1000-INV', // Inventory Asset
        account_name: 'Inventory Asset',
        debit: totalAmount.toFixed(4),
        credit: '0.0000',
        currency: 'ETB',
      },
      {
        account_code: '2000-AP', // Accounts Payable
        account_name: 'Accounts Payable',
        debit: '0.0000',
        credit: totalCI.toFixed(4),
        currency: 'ETB',
      },
      {
        account_code: '2001-ACC', // Accrued Import Charges
        account_name: 'Accrued Import Charges',
        debit: '0.0000',
        credit: totalNonCI.toFixed(4),
        currency: 'ETB',
      },
    ];

    const [journalEntry] = await this.db
      .insert(schema.journalEntries)
      .values({
        sourceType: 'grn',
        sourceId: grnId,
        lines: lines,
        posted: false,
      })
      .returning();

    let log: any;
    if (existingLogId) {
      const existing = await this.db
        .select()
        .from(schema.erpSyncLog)
        .where(eq(schema.erpSyncLog.id, existingLogId));
      if (!existing.length) throw new NotFoundException('Sync log not found');
      log = existing[0];
    } else {
      const [newLog] = await this.db
        .insert(schema.erpSyncLog)
        .values({
          entityType: 'journal_entry',
          entityId: journalEntry.id,
          payload: {
            journal_id: journalEntry.id,
            source_type: 'grn',
            source_id: grnId,
            lines,
          },
          status: 'pending',
        })
        .returning();
      log = newLog;
    }

    try {
      this.logger.log(
        `Sending finance journal entry for GRN ${grn.grnNumber} to ERP...`,
      );

      const responseJson = await this.financeClient.postJournalEntry(
        journalEntry.id,
        grnId,
        lines,
      );

      await this.db
        .update(schema.erpSyncLog)
        .set({
          status: 'success',
          response: responseJson,
          attempts: log.attempts + 1,
          sentAt: new Date().toISOString(),
          lastError: null,
        })
        .where(eq(schema.erpSyncLog.id, log.id));

      await this.db
        .update(schema.journalEntries)
        .set({ posted: true })
        .where(eq(schema.journalEntries.id, journalEntry.id));

      return { status: 'success', response: responseJson };
    } catch (error: any) {
      this.logger.error(
        `Failed to sync finance journal for GRN ${grn.grnNumber} to ERP: ${error.message}`,
      );
      const nextAttempts = log.attempts + 1;
      const exhausted = nextAttempts >= 3;

      await this.db
        .update(schema.erpSyncLog)
        .set({
          status: exhausted ? 'failed' : 'pending',
          attempts: nextAttempts,
          lastError: error.message,
          sentAt: new Date().toISOString(),
        })
        .where(eq(schema.erpSyncLog.id, log.id));

      throw error;
    }
  }

  async postQueuedJournalLog(logId: string) {
    if (!isErpEnabled()) return;
    const [log] = await this.db
      .select()
      .from(schema.erpSyncLog)
      .where(eq(schema.erpSyncLog.id, logId));
    if (!log) throw new NotFoundException('Sync log not found');

    const payload = (log.payload ?? {}) as Record<string, any>;
    if (payload.source_id && (!payload.source_type || payload.source_type === 'grn')) {
      return this.postGrnJournal(payload.source_id, log.id);
    }

    try {
      let journalId = log.entityId;
      let sourceId = payload.sourceId || payload.source_id || log.entityId;
      let lines: any[] = Array.isArray(payload.lines) ? payload.lines : [];
      let journalRecordId: string | null = null;

      if (payload.journal_type === 'DUTY_PAYMENT') {
        const amount = new Decimal(String(payload.amount || 0)).toFixed(4);
        const currency = String(payload.currency || 'ETB');
        lines = [
          {
            account_code: '5100-DUTY',
            account_name: payload.debitAccount || 'Customs Duty Expense',
            debit: amount,
            credit: '0.0000',
            currency,
          },
          {
            account_code: '1010-BANK',
            account_name: payload.creditAccount || 'Bank Account',
            debit: '0.0000',
            credit: amount,
            currency,
          },
        ];
      } else {
        const [journal] = await this.db
          .select()
          .from(schema.journalEntries)
          .where(eq(schema.journalEntries.id, log.entityId));
        if (!journal) {
          throw new NotFoundException(`Journal entry ${log.entityId} not found`);
        }
        journalRecordId = journal.id;
        journalId = journal.id;
        sourceId = journal.sourceId || journal.id;
        lines = Array.isArray(journal.lines) ? journal.lines : lines;
      }

      const responseJson = await this.financeClient.postJournalEntry(
        journalId,
        sourceId,
        lines,
      );

      await this.db
        .update(schema.erpSyncLog)
        .set({
          status: 'success',
          response: responseJson,
          attempts: log.attempts + 1,
          sentAt: new Date().toISOString(),
          lastError: null,
        })
        .where(eq(schema.erpSyncLog.id, log.id));

      if (journalRecordId) {
        await this.db
          .update(schema.journalEntries)
          .set({ posted: true })
          .where(eq(schema.journalEntries.id, journalRecordId));
      }

      return { status: 'success', response: responseJson };
    } catch (error: any) {
      const nextAttempts = log.attempts + 1;
      const exhausted = nextAttempts >= 3;
      this.logger.error(
        `Failed to sync queued journal log ${log.id} to ERP: ${error.message}`,
      );

      await this.db
        .update(schema.erpSyncLog)
        .set({
          status: exhausted ? 'failed' : 'pending',
          attempts: nextAttempts,
          lastError: error.message,
          sentAt: new Date().toISOString(),
        })
        .where(eq(schema.erpSyncLog.id, log.id));

      throw error;
    }
  }

  async getPendingGrnAdjustment(grnId: string) {
    const [grn] = await this.db
      .select()
      .from(schema.goodsReceipts)
      .where(eq(schema.goodsReceipts.id, grnId));
    if (!grn) throw new NotFoundException('GRN not found');
    if (!grn.usesEstimatedCost) return null;

    const [journal] = await this.db
      .select()
      .from(schema.journalEntries)
      .where(
        and(
          eq(schema.journalEntries.sourceType, 'grn'),
          eq(schema.journalEntries.sourceId, grnId),
          eq(schema.journalEntries.entryType, 'landed_cost_adjustment'),
          eq(schema.journalEntries.posted, false),
        ),
      );
    return journal || null;
  }

  async approveGrnAdjustment(
    grnId: string,
    actor: { id: string; role: string; permissions?: string[] },
  ) {
    const hasFinalizePermission = Array.isArray(actor?.permissions)
      ? actor.permissions.includes('admin:all') ||
        actor.permissions.includes('cost:finalize')
      : actor.role === 'finance_manager' || actor.role === 'general_manager';
    if (!hasFinalizePermission) {
      throw new ForbiddenException(
        'Only roles with cost:finalize permission can approve GRN cost adjustments.',
      );
    }

    const journal = await this.getPendingGrnAdjustment(grnId);
    if (!journal) {
      throw new NotFoundException('No pending GRN adjustment journal found');
    }
    const [grn] = await this.db
      .select()
      .from(schema.goodsReceipts)
      .where(eq(schema.goodsReceipts.id, grnId));

    const grnItems = await this.db
      .select()
      .from(schema.goodsReceiptItems)
      .where(eq(schema.goodsReceiptItems.grnId, grnId));
    const landedCostRows = await this.db
      .select()
      .from(schema.importLandedCostResults)
      .where(eq(schema.importLandedCostResults.shipmentId, grn.shipmentId));
    const landedCostByShipmentItem = new Map(
      landedCostRows.map((row: any) => [row.shipmentItemId, row]),
    );

    // The stable journal ID is sent to the ERP mock as the idempotency key.
    // Do not mark local records complete unless the external ledger accepts it.
    const response = await this.financeClient.postJournalEntry(
      journal.id,
      grnId,
      journal.lines,
    );
    const inventoryAdjustment =
      await this.inventoryPostingService.postFinalCostAdjustment(
        grnId,
        journal.id,
      );

    for (const grnItem of grnItems) {
      const finalResult: any = landedCostByShipmentItem.get(
        grnItem.shipmentItemId,
      );
      if (!finalResult) continue;
      const acceptedQuantity = new Decimal(String(grnItem.acceptedQuantity));
      const perUnit = new Decimal(String(finalResult.perUnitLandedCostEtb));
      await this.db
        .update(schema.goodsReceiptItems)
        .set({
          perUnitLandedCostEtb: perUnit.toFixed(4),
          lineValueEtb: acceptedQuantity.times(perUnit).toFixed(4),
        })
        .where(eq(schema.goodsReceiptItems.id, grnItem.id));
    }

    const now = new Date().toISOString();
    await this.db
      .update(schema.journalEntries)
      .set({ posted: true })
      .where(eq(schema.journalEntries.id, journal.id));
    await this.db
      .update(schema.goodsReceipts)
      .set({
        status: 'posted',
        usesEstimatedCost: false,
        postedAt: grn.postedAt || now,
      })
      .where(eq(schema.goodsReceipts.id, grnId));

    return {
      status: 'approved_and_posted',
      journalId: journal.id,
      response,
      inventoryAdjustment,
    };
  }

  @OnEvent('landedCost.finalised', { async: true })
  @InTenantScope()
  /**
   * Standalone mode: there is no external inventory to correct, so receipts
   * confirmed at an estimated cost simply take the final landed cost.
   */
  private async applyFinalCostsLocally(shipmentId: string) {
    const flaggedGrns = await this.db
      .select()
      .from(schema.goodsReceipts)
      .where(
        and(
          eq(schema.goodsReceipts.shipmentId, shipmentId),
          eq(schema.goodsReceipts.status, 'flagged_for_adjustment'),
          eq(schema.goodsReceipts.usesEstimatedCost, true),
        ),
      );
    if (flaggedGrns.length === 0) return;

    const lcRows = await this.db
      .select()
      .from(schema.importLandedCostResults)
      .where(eq(schema.importLandedCostResults.shipmentId, shipmentId));
    const lcMap = new Map<string, any>(
      lcRows.map((r: any) => [r.shipmentItemId, r]),
    );

    for (const grn of flaggedGrns) {
      const items = await this.db
        .select()
        .from(schema.goodsReceiptItems)
        .where(eq(schema.goodsReceiptItems.grnId, grn.id));
      for (const item of items) {
        const lc = lcMap.get(item.shipmentItemId);
        if (!lc?.perUnitLandedCostEtb) continue;
        const perUnit = new Decimal(String(lc.perUnitLandedCostEtb));
        const lineValue = perUnit.times(
          new Decimal(String(item.acceptedQuantity)),
        );
        await this.db
          .update(schema.goodsReceiptItems)
          .set({
            perUnitLandedCostEtb: perUnit.toFixed(4),
            lineValueEtb: lineValue.toFixed(4),
          })
          .where(eq(schema.goodsReceiptItems.id, item.id));
      }
      await this.db
        .update(schema.goodsReceipts)
        .set({ status: 'confirmed', usesEstimatedCost: false })
        .where(eq(schema.goodsReceipts.id, grn.id));
    }
  }

  async handleLandedCostFinalised(payload: {
    shipmentId: string;
    actorId: string;
    timestamp: string;
  }) {
    try {
      this.logger.log(
        `Processing Landed Cost finalisation adjustments for shipment ${payload.shipmentId}`,
      );

      if (!isErpEnabled()) {
        await this.applyFinalCostsLocally(payload.shipmentId);
        return;
      }

      const flaggedGrns = await this.db
        .select()
        .from(schema.goodsReceipts)
        .where(
          and(
            eq(schema.goodsReceipts.shipmentId, payload.shipmentId),
            inArray(schema.goodsReceipts.status, [
              'flagged_for_adjustment',
              'posting_failed',
              'posted',
            ]),
            eq(schema.goodsReceipts.usesEstimatedCost, true),
          ),
        );

      if (flaggedGrns.length === 0) return;

      const lcResultsRows = await this.db
        .select()
        .from(schema.importLandedCostResults)
        .where(
          eq(schema.importLandedCostResults.shipmentId, payload.shipmentId),
        );
      const lcResultsMap = new Map(
        lcResultsRows.map((r: any) => [r.shipmentItemId, r]),
      );

      for (const grn of flaggedGrns) {
        let totalAdjustment = new Decimal(0);

        const grnItems = await this.db
          .select()
          .from(schema.goodsReceiptItems)
          .where(eq(schema.goodsReceiptItems.grnId, grn.id));

        for (const item of grnItems) {
          const lcResult: any = lcResultsMap.get(item.shipmentItemId);
          if (!lcResult) continue;

          const oldPerUnit = new Decimal(String(item.perUnitLandedCostEtb));
          const newPerUnit = new Decimal(String(lcResult.perUnitLandedCostEtb));

          if (!oldPerUnit.equals(newPerUnit)) {
            const diffPerUnit = newPerUnit.minus(oldPerUnit);
            const acceptedQty = new Decimal(String(item.acceptedQuantity));
            totalAdjustment = totalAdjustment.plus(
              diffPerUnit.times(acceptedQty),
            );
          }
        }

        if (totalAdjustment.isZero()) {
          // No journal adjustment is needed when final costs equal the
          // estimate. If the original GRN posting failed, send its finalized
          // values as the first inventory receipt instead of leaving it local.
          const inventoryAlreadyPosted = grnItems.every((item: any) => {
            if (new Decimal(String(item.acceptedQuantity)).isZero()) {
              return true;
            }
            const result: any = lcResultsMap.get(item.shipmentItemId);
            return Boolean(result?.postedToInventory);
          });
          if (!inventoryAlreadyPosted) {
            await this.inventoryPostingService.post(grn.id, undefined, true);
          }
          await this.db
            .update(schema.goodsReceipts)
            .set({ status: 'posted', usesEstimatedCost: false })
            .where(eq(schema.goodsReceipts.id, grn.id));
          continue;
        }

        let debitCode, debitName, creditCode, creditName;
        if (totalAdjustment.greaterThan(0)) {
          // Final cost is higher -> Increase Inventory value
          debitCode = '1000-INV';
          debitName = 'Inventory Asset';
          creditCode = '2001-ACC';
          creditName = 'Accrued Import Charges';
        } else {
          // Final cost is lower -> Decrease Inventory value
          debitCode = '2001-ACC';
          debitName = 'Accrued Import Charges';
          creditCode = '1000-INV';
          creditName = 'Inventory Asset';
        }

        const absAdjustment = totalAdjustment.abs().toFixed(4);

        const lines = [
          {
            account_code: debitCode,
            account_name: debitName,
            debit: absAdjustment,
            credit: '0.0000',
            currency: 'ETB',
          },
          {
            account_code: creditCode,
            account_name: creditName,
            debit: '0.0000',
            credit: absAdjustment,
            currency: 'ETB',
          },
        ];

        const [journalEntry] = await this.db
          .insert(schema.journalEntries)
          .values({
            sourceType: 'grn',
            sourceId: grn.id,
            entryType: 'landed_cost_adjustment',
            lines: lines,
            posted: false,
          })
          .returning();

        // FR-09.3 Queue for Finance Manager approval (approval_request notification)
        await this.notificationsService.notifyRoles(
          'approval_request',
          { type: 'journal_entry', id: journalEntry.id },
          {
            entityName: `GRN ${grn.grnNumber} adjustment journal (${absAdjustment} ETB, journal ${journalEntry.id})`,
          },
        );
      }
    } catch (err: any) {
      this.logger.error(
        `Error processing landed cost finalisation event: ${err.message}`,
      );
    }
  }
}
