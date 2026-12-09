import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DRIZZLE } from '@/db/db.token';
import * as schema from '@/db/schema';
import { eq, inArray, and, or } from 'drizzle-orm';
import { CreateGrnDto } from './dto/create-grn.dto';
import { QuantityDiscrepancyService } from './quantity-discrepancy.service';
import { LandedCostService } from '@/landed-cost/landed-cost.service';
import { InventoryPostingService } from '@/erp-sync/inventory-posting.service';
import { FinancePostingService } from '@/erp-sync/finance-posting.service';
import { isErpEnabled, ERP_DISABLED_MESSAGE } from '@/erp-sync/erp-enabled';
import { NumberingService } from '@/core/numbering/numbering.service';
import { NotificationsService } from '@/notifications/notifications.service';
import Decimal from 'decimal.js';

@Injectable()
export class GoodsReceiptsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: any,
    private readonly quantityDiscrepancyService: QuantityDiscrepancyService,
    private readonly landedCostService: LandedCostService,
    private readonly inventoryPostingService: InventoryPostingService,
    private readonly financePostingService: FinancePostingService,
    private readonly numberingService: NumberingService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async createGrn(dto: CreateGrnDto, actorId: string) {
    return this.db.transaction(async (tx: any) => {
      // Find the shipment to link PO
      const [shipment] = await tx
        .select()
        .from(schema.importShipments)
        .where(eq(schema.importShipments.id, dto.shipmentId));
      if (!shipment) throw new NotFoundException('Shipment not found');

      // BR01A: Customs release required
      const validStatuses = ['cleared', 'partially_received', 'received'];
      if (!validStatuses.includes(shipment.status)) {
        throw new BadRequestException(
          `BR01A: Cannot receive goods. Shipment status '${shipment.status}' does not indicate customs release.`,
        );
      }

      // BR11: Unacknowledged Price Variance check
      const [policy] = await tx
        .select()
        .from(schema.policySettings)
        .where(eq(schema.policySettings.key, 'ci_price_variance_pct'));
      const threshold = policy
        ? new Decimal(String(policy.valueNumeric || 0))
        : new Decimal(0);

      const commercialInvoices = await tx
        .select()
        .from(schema.commercialInvoices)
        .where(eq(schema.commercialInvoices.shipmentId, dto.shipmentId));

      const unacknowledgedInvoices = commercialInvoices.filter(
        (invoice: any) => {
          if (invoice.varianceAcknowledgedBy) return false;
          const pct = new Decimal(String(invoice.priceVariancePct || 0)).abs();
          return pct.greaterThan(threshold);
        },
      );

      if (unacknowledgedInvoices.length > 0) {
        throw new BadRequestException(
          `BR11: Cannot receive goods. Shipment has ${unacknowledgedInvoices.length} unacknowledged price variance(s) exceeding ${threshold.toString()}%.`,
        );
      }

      // Generate GRN Number
      const grnNumber = await this.numberingService.generateNextNumber('grn');

      // Insert GRN header (receivedBy maps to current warehouse_manager acting)
      const [grn] = await tx
        .insert(schema.goodsReceipts)
        .values({
          grnNumber,
          shipmentId: dto.shipmentId,
          poId: shipment.poId, // Derived implicitly
          receiptDate: dto.receiptDate,
          warehouseLocation: dto.warehouseLocation,
          receivedBy: actorId, // maps to current warehouse_manager
          // FR-09.1 "Inspected By": the warehouse manager recording the GRN
          // is the inspector unless another user is named.
          inspectedBy: dto.inspectedBy || actorId,
          status: 'draft',
        })
        .returning();

      // FR-09.2: Validate GRN item metrics natively
      for (const item of dto.items) {
        const rcv = new Decimal(String(item.receivedQuantity));
        const acc = new Decimal(String(item.acceptedQuantity));
        const rej = new Decimal(String(item.rejectedQuantity));

        if (!acc.plus(rej).equals(rcv)) {
          throw new BadRequestException(
            `FR-09.2: For item ${item.shipmentItemId}, accepted_quantity (${acc.toString()}) + rejected_quantity (${rej.toString()}) must equal received_quantity (${rcv.toString()}).`,
          );
        }

        // FR-09.2: the inspection result must agree with the quantities.
        if (item.inspectionResult === 'rejected' && acc.greaterThan(0)) {
          throw new BadRequestException(
            `FR-09.2: item ${item.shipmentItemId} is marked 'rejected' but has accepted_quantity above 0.`,
          );
        }
        if (item.inspectionResult === 'accepted' && rej.greaterThan(0)) {
          throw new BadRequestException(
            `FR-09.2: item ${item.shipmentItemId} is marked 'accepted' but has rejected_quantity above 0. Use 'accepted_with_conditions' for partial acceptance.`,
          );
        }

        if (
          rej.greaterThan(0) &&
          (!item.rejectionReason || item.rejectionReason.trim() === '')
        ) {
          throw new BadRequestException(
            `FR-09.2: rejection_reason is strictly required for item ${item.shipmentItemId} because rejected_quantity is above 0.`,
          );
        }
      }

      // Insert GRN items
      const itemsToInsert = dto.items.map((item) => {
        const rej = new Decimal(String(item.rejectedQuantity));
        return {
          grnId: grn.id,
          shipmentItemId: item.shipmentItemId,
          receivedQuantity: item.receivedQuantity.toString(),
          acceptedQuantity: item.acceptedQuantity.toString(),
          rejectedQuantity: item.rejectedQuantity.toString(),
          inspectionResult: item.inspectionResult,
          rejectionReason: item.rejectionReason,
          quarantineFlag: rej.greaterThan(0),
          lotBatchReference: item.lotBatchReference?.trim() || null,
          // Defaulting to 0; will be over-written upon actual inventory posting / landed cost finalisation
          perUnitLandedCostEtb: '0.0000',
          lineValueEtb: '0.0000',
        };
      });

      const grnItems = await tx
        .insert(schema.goodsReceiptItems)
        .values(itemsToInsert)
        .returning();

      const discrepancies =
        await this.quantityDiscrepancyService.analyzeAndStoreDiscrepancies(
          grn.id,
        );

      return { grn, items: grnItems, discrepancies };
    });
  }

  async confirmGrn(grnId: string, actorId: string) {
    let flaggedGrn: { id: string; grnNumber: string } | null = null;
    const result = await this.db.transaction(async (tx: any) => {
      const [grn] = await tx
        .select()
        .from(schema.goodsReceipts)
        .where(eq(schema.goodsReceipts.id, grnId));
      if (!grn) throw new NotFoundException('GRN not found');
      if (grn.status !== 'draft')
        throw new BadRequestException(
          'BR13: Only draft GRNs can be confirmed.',
        );

      const [shipment] = await tx
        .select()
        .from(schema.importShipments)
        .where(eq(schema.importShipments.id, grn.shipmentId));

      // FR-09.3 Cost Basis Selection
      const isFinalised = shipment.isFinalised;
      const targetStatus = isFinalised ? 'confirmed' : 'flagged_for_adjustment';
      const usesEstimated = !isFinalised;

      await tx
        .update(schema.goodsReceipts)
        .set({
          status: targetStatus,
          usesEstimatedCost: usesEstimated,
          postedAt: new Date().toISOString(),
        })
        .where(eq(schema.goodsReceipts.id, grnId));

      const grnItems = await tx
        .select()
        .from(schema.goodsReceiptItems)
        .where(eq(schema.goodsReceiptItems.grnId, grnId));

      const shipmentItemIds = grnItems.map((i: any) => i.shipmentItemId);
      let shipmentItemMap = new Map();
      if (shipmentItemIds.length > 0) {
        const shipmentItems = await tx
          .select()
          .from(schema.shipmentItems)
          .where(inArray(schema.shipmentItems.id, shipmentItemIds));
        shipmentItemMap = new Map(shipmentItems.map((si: any) => [si.id, si]));
      }

      const claimsToInsert = [];
      const poLinesToUpdate = new Map();

      for (const item of grnItems) {
        // Handle rejection claims (BR13)
        const rejectedQty = new Decimal(String(item.rejectedQuantity));
        const si: any = shipmentItemMap.get(item.shipmentItemId);

        if (rejectedQty.greaterThan(0)) {
          let valueEtb = new Decimal(0);
          if (si) {
            const ciValue = new Decimal(String(si.ciValueEtb));
            const shippedQty = new Decimal(String(si.shippedQuantity));
            if (shippedQty.greaterThan(0)) {
              valueEtb = ciValue.dividedBy(shippedQty).times(rejectedQty);
            }
          }

          claimsToInsert.push({
            grnItemId: item.id,
            claimType: 'supplier_claim',
            quantity: rejectedQty.toString(),
            valueEtb: valueEtb.toFixed(4),
            status: 'open',
            notes: item.rejectionReason,
          });
        }

        // Handle PO Line receipt quantity (BR06 preparation)
        const acceptedQty = new Decimal(String(item.acceptedQuantity));
        if (acceptedQty.greaterThan(0) && si) {
          const current = poLinesToUpdate.get(si.poLineId) || new Decimal(0);
          poLinesToUpdate.set(si.poLineId, current.plus(acceptedQty));
        }
      }

      if (claimsToInsert.length > 0) {
        await tx.insert(schema.rejectedGoodsClaims).values(claimsToInsert);
      }

      // Update PO Lines and PO Status. A shipment can cover several POs
      // (FR-04.1), so include the PO of every line received on this GRN.
      const touchedLineIds = Array.from(poLinesToUpdate.keys());
      const allPoLines = await tx
        .select()
        .from(schema.poLines)
        .where(
          touchedLineIds.length > 0
            ? or(
                eq(schema.poLines.poId, grn.poId),
                inArray(schema.poLines.id, touchedLineIds),
              )
            : eq(schema.poLines.poId, grn.poId),
        );
      const touchedPoIds = new Set<string>([grn.poId]);
      for (const pl of allPoLines) {
        if (poLinesToUpdate.has(pl.id)) touchedPoIds.add(pl.poId);
      }
      const poProgress = new Map<string, { all: boolean; any: boolean }>();

      for (const pl of allPoLines) {
        let currentRcv = new Decimal(String(pl.receivedQuantity || 0));
        const addedQty = poLinesToUpdate.get(pl.id);

        if (addedQty) {
          currentRcv = currentRcv.plus(addedQty);
          await tx
            .update(schema.poLines)
            .set({ receivedQuantity: currentRcv.toString() })
            .where(eq(schema.poLines.id, pl.id));
        }

        const progress = poProgress.get(pl.poId) ?? { all: true, any: false };
        if (currentRcv.greaterThan(0)) progress.any = true;
        if (currentRcv.lessThan(new Decimal(String(pl.quantity)))) {
          progress.all = false;
        }
        poProgress.set(pl.poId, progress);
      }

      for (const poId of touchedPoIds) {
        const progress = poProgress.get(poId);
        if (!progress) continue;
        const poStatus = progress.all
          ? 'fully_received'
          : progress.any
            ? 'partially_received'
            : null;
        if (poStatus) {
          await tx
            .update(schema.importPurchaseOrders)
            .set({ status: poStatus })
            .where(eq(schema.importPurchaseOrders.id, poId));
        }
      }

      // Update Shipment Status
      const allShipmentItems = await tx
        .select()
        .from(schema.shipmentItems)
        .where(eq(schema.shipmentItems.shipmentId, grn.shipmentId));

      const allGrnItemsForShipmentRows = await tx
        .select()
        .from(schema.goodsReceiptItems)
        .innerJoin(
          schema.goodsReceipts,
          eq(schema.goodsReceiptItems.grnId, schema.goodsReceipts.id),
        )
        .where(
          and(
            eq(schema.goodsReceipts.shipmentId, grn.shipmentId),
            inArray(schema.goodsReceipts.status, [
              'confirmed',
              'flagged_for_adjustment',
            ]),
          ),
        );

      const acceptedByShipmentItem = new Map();
      for (const row of allGrnItemsForShipmentRows) {
        const gi = row.goods_receipt_items;
        const acc = new Decimal(String(gi.acceptedQuantity));
        const current =
          acceptedByShipmentItem.get(gi.shipmentItemId) || new Decimal(0);
        acceptedByShipmentItem.set(gi.shipmentItemId, current.plus(acc));
      }

      let allShipmentItemsFullyReceived = true;
      let anyShipmentItemReceived = false;

      for (const si of allShipmentItems) {
        const acc = acceptedByShipmentItem.get(si.id) || new Decimal(0);
        const shipped = new Decimal(String(si.shippedQuantity));

        if (acc.greaterThan(0)) {
          anyShipmentItemReceived = true;
        }
        if (acc.lessThan(shipped)) {
          allShipmentItemsFullyReceived = false;
        }
      }

      const shipmentStatus = allShipmentItemsFullyReceived
        ? 'received'
        : anyShipmentItemReceived
          ? 'partially_received'
          : null;
      if (shipmentStatus) {
        await tx
          .update(schema.importShipments)
          .set({ status: shipmentStatus })
          .where(eq(schema.importShipments.id, grn.shipmentId));
      }

      // Landed cost recompute (BR06) and the FR-09.3 cost application run in
      // this same transaction: if either fails, the whole confirmation rolls
      // back and the GRN stays a draft that can simply be confirmed again.
      if (!shipment.isFinalised) {
        await this.landedCostService.computeDraft(grn.shipmentId, tx);
      }
      flaggedGrn = await this.applyLandedCost(tx, grnId, grn.shipmentId);

      return {
        message: 'GRN confirmed successfully',
        claimsGenerated: claimsToInsert.length,
        grnId,
        shipmentId: grn.shipmentId,
        landedCostFinalised: shipment.isFinalised,
      };
    });

    if (flaggedGrn) {
      const flagged = flaggedGrn as { id: string; grnNumber: string };
      await this.notificationsService.notifyRoles(
        'flagged_for_adjustment',
        { type: 'goods_receipt', id: flagged.id },
        {
          entityName: `GRN ${flagged.grnNumber}`,
          reason:
            'posted at estimated landed cost; adjust when final costs are confirmed',
        },
      );
    }

    // SRS 7.1 ERP Inventory Posting Sync
    try {
      await this.inventoryPostingService.post(grnId);
      await this.financePostingService.postGrnJournal(grnId);
    } catch (erpError) {
      // Don't rollback GRN on ERP timeout/failure. Background retries handle it.
    }

    return result;
  }

  /** FR-09.3: stamp each GRN line with the landed cost per unit; returns the GRN if posted at an estimate. */
  private async applyLandedCost(
    tx: any,
    grnId: string,
    shipmentId: string,
  ): Promise<{ id: string; grnNumber: string } | null> {
    let flagged: { id: string; grnNumber: string } | null = null;
    const lcResults = await tx
      .select()
      .from(schema.importLandedCostResults)
      .where(eq(schema.importLandedCostResults.shipmentId, shipmentId));
    const lcMap = new Map(
      lcResults.map((lc: any) => [lc.shipmentItemId, lc.perUnitLandedCostEtb]),
    );

    const grnItems = await tx
      .select()
      .from(schema.goodsReceiptItems)
      .where(eq(schema.goodsReceiptItems.grnId, grnId));

    for (const gi of grnItems) {
      const acceptedQty = new Decimal(String(gi.acceptedQuantity));
      const rawUnitCost = lcMap.get(gi.shipmentItemId);
      // Never post a zero/missing unit cost to Inventory (FR-09.3, BR06).
      if (
        acceptedQty.greaterThan(0) &&
        (rawUnitCost === undefined ||
          rawUnitCost === null ||
          !new Decimal(String(rawUnitCost)).greaterThan(0))
      ) {
        throw new BadRequestException(
          'No landed cost (estimated or final) is available for one or more received items. Compute the shipment landed cost before confirming this GRN.',
        );
      }
      const perUnit = new Decimal(String(rawUnitCost || 0));
      const lineValue = perUnit.times(acceptedQty);

      await tx
        .update(schema.goodsReceiptItems)
        .set({
          perUnitLandedCostEtb: perUnit.toFixed(4),
          lineValueEtb: lineValue.toFixed(4),
        })
        .where(eq(schema.goodsReceiptItems.id, gi.id));
    }

    const [grn] = await tx
      .select()
      .from(schema.goodsReceipts)
      .where(eq(schema.goodsReceipts.id, grnId));

    // FR-09.3: remember GRNs posted at estimated cost; alert after commit.
    if (grn.usesEstimatedCost) {
      flagged = { id: grnId, grnNumber: grn.grnNumber };
    }
    return flagged;
  }

  async getGrns(status?: string) {
    const validStatuses: readonly string[] = schema.grnStatusEnum.enumValues;
    if (status && !validStatuses.includes(status)) {
      throw new BadRequestException(
        `Invalid GRN status '${status}'. Valid statuses: ${validStatuses.join(', ')}`,
      );
    }

    const query = this.db.select().from(schema.goodsReceipts);
    return status
      ? query.where(
          eq(
            schema.goodsReceipts.status,
            status as (typeof schema.grnStatusEnum.enumValues)[number],
          ),
        )
      : query;
  }

  async getGrnById(id: string) {
    const [grn] = await this.db
      .select()
      .from(schema.goodsReceipts)
      .where(eq(schema.goodsReceipts.id, id));
    if (!grn) throw new NotFoundException('GRN not found');
    const items = await this.db
      .select({
        id: schema.goodsReceiptItems.id,
        grnId: schema.goodsReceiptItems.grnId,
        shipmentItemId: schema.goodsReceiptItems.shipmentItemId,
        itemId: schema.shipmentItems.itemId,
        itemName: schema.items.name,
        itemCode: schema.items.itemCode,
        receivedQuantity: schema.goodsReceiptItems.receivedQuantity,
        acceptedQuantity: schema.goodsReceiptItems.acceptedQuantity,
        rejectedQuantity: schema.goodsReceiptItems.rejectedQuantity,
        inspectionResult: schema.goodsReceiptItems.inspectionResult,
        rejectionReason: schema.goodsReceiptItems.rejectionReason,
        quarantineFlag: schema.goodsReceiptItems.quarantineFlag,
        lotBatchReference: schema.goodsReceiptItems.lotBatchReference,
        perUnitLandedCostEtb: schema.goodsReceiptItems.perUnitLandedCostEtb,
        lineValueEtb: schema.goodsReceiptItems.lineValueEtb,
      })
      .from(schema.goodsReceiptItems)
      .leftJoin(
        schema.shipmentItems,
        eq(schema.goodsReceiptItems.shipmentItemId, schema.shipmentItems.id),
      )
      .leftJoin(schema.items, eq(schema.shipmentItems.itemId, schema.items.id))
      .where(eq(schema.goodsReceiptItems.grnId, id));

    // FR-09.1: show who received and who inspected, not just user ids.
    const userIds = [grn.receivedBy, grn.inspectedBy].filter(Boolean);
    const people = userIds.length
      ? await this.db
          .select({ id: schema.users.id, name: schema.users.fullName })
          .from(schema.users)
          .where(inArray(schema.users.id, userIds))
      : [];
    const nameOf = (uid?: string | null) =>
      people.find((p: any) => p.id === uid)?.name ?? null;
    return {
      grn: {
        ...grn,
        receivedByName: nameOf(grn.receivedBy),
        inspectedByName: nameOf(grn.inspectedBy),
      },
      items,
    };
  }

  async updateGrn(id: string, dto: any) {
    const [grn] = await this.db
      .select()
      .from(schema.goodsReceipts)
      .where(eq(schema.goodsReceipts.id, id));
    if (!grn) throw new NotFoundException('GRN not found');
    if (grn.status !== 'draft')
      throw new BadRequestException('Only draft GRNs can be updated');

    await this.db
      .update(schema.goodsReceipts)
      .set({
        warehouseLocation: dto.warehouseLocation,
        receiptDate: dto.receiptDate,
        inspectedBy: dto.inspectedBy,
      })
      .where(eq(schema.goodsReceipts.id, id));

    return this.getGrnById(id);
  }

  private assertErpEnabled() {
    if (!isErpEnabled()) throw new BadRequestException(ERP_DISABLED_MESSAGE);
  }

  async postToErp(id: string) {
    this.assertErpEnabled();
    const invRes = await this.inventoryPostingService.post(id);
    const finRes = await this.financePostingService.postGrnJournal(id);
    return { inventory: invRes, finance: finRes };
  }

  async retryPosting(id: string) {
    this.assertErpEnabled();
    const [pendingInventoryPost] = await this.db
      .select()
      .from(schema.erpSyncLog)
      .where(
        and(
          eq(schema.erpSyncLog.entityType, 'inventory_posting'),
          eq(schema.erpSyncLog.entityId, id),
          eq(schema.erpSyncLog.status, 'pending'),
        ),
      )
      .limit(1);

    return this.inventoryPostingService.post(id, pendingInventoryPost?.id);
  }

  async getDiscrepancies(id: string) {
    return this.quantityDiscrepancyService.analyzeAndStoreDiscrepancies(id);
  }

  async getClaims(grnId: string) {
    const grnItems = await this.db
      .select()
      .from(schema.goodsReceiptItems)
      .where(eq(schema.goodsReceiptItems.grnId, grnId));
    const itemIds = grnItems.map((i: any) => i.id);
    if (itemIds.length === 0) return [];
    return this.db
      .select()
      .from(schema.rejectedGoodsClaims)
      .where(inArray(schema.rejectedGoodsClaims.grnItemId, itemIds));
  }

  async updateClaim(claimId: string, dto: any) {
    const [updated] = await this.db
      .update(schema.rejectedGoodsClaims)
      .set({ status: dto.status, notes: dto.notes })
      .where(eq(schema.rejectedGoodsClaims.id, claimId))
      .returning();
    if (!updated) throw new NotFoundException('Claim not found');
    return updated;
  }
}
