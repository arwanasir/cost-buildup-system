import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { DRIZZLE } from '@/db/db.token';
import * as schema from '@/db/schema';
import { and, eq, inArray, ne } from 'drizzle-orm';
import Decimal from 'decimal.js';

@Injectable()
export class CostSummaryService {
  constructor(@Inject(DRIZZLE) private readonly db: any) {}

  async getSummary(shipmentId: string) {
    return this.db.transaction(async (tx: any) => {
      // 1. Verify shipment exists
      const [shipment] = await tx
        .select()
        .from(schema.importShipments)
        .where(eq(schema.importShipments.id, shipmentId));
      if (!shipment) throw new NotFoundException('Shipment not found');

      // 2. Fetch shipment items to calculate Supplier Cost
      const items = await tx
        .select()
        .from(schema.shipmentItems)
        .where(eq(schema.shipmentItems.shipmentId, shipmentId));

      let totalSupplierCostEtb = new Decimal(0);
      for (const item of items) {
        totalSupplierCostEtb = totalSupplierCostEtb.plus(item.ciValueEtb);
      }

      // 3. Fetch all cost entries and categories
      const costEntries = await tx
        .select()
        .from(schema.importCostEntries)
        .where(
          and(
            eq(schema.importCostEntries.shipmentId, shipmentId),
            ne(schema.importCostEntries.source, 'commercial_invoice'),
            eq(schema.importCostEntries.includedInInvoice, false),
          ),
        );

      const categories = await tx.select().from(schema.costCategories);
      const categoryMap = new Map(categories.map((c: any) => [c.id, c.name]));

      // 4. Calculate additional charges by category, and Estimate vs Actuals
      let estimatedTotal = new Decimal(0);
      let actualTotal = new Decimal(0);
      let pendingEstimateTotal = new Decimal(0);
      let totalAdditionalChargesEtb = new Decimal(0);

      const chargesByCategory = new Map<
        string,
        {
          categoryId: string;
          categoryName: string;
          estimated: InstanceType<typeof Decimal>;
          actual: InstanceType<typeof Decimal>;
          total: InstanceType<typeof Decimal>;
        }
      >();

      for (const entry of costEntries) {
        // Exclude both reversed originals and negative reversal offset rows (net impact = 0)
        if (entry.reversedByEntryId || entry.reversesEntryId) continue;

        const amountEtb = new Decimal(String(entry.amountEtb));
        totalAdditionalChargesEtb = totalAdditionalChargesEtb.plus(amountEtb);

        // Group by category
        const catId = String(entry.costCategoryId || 'unknown');
        const catName = String(
          categoryMap.get(entry.costCategoryId) || 'Unknown Category',
        );
        const current = chargesByCategory.get(catId) || {
          categoryId: catId,
          categoryName: catName,
          estimated: new Decimal(0),
          actual: new Decimal(0),
          total: new Decimal(0),
        };
        current.total = current.total.plus(amountEtb);
        if (entry.isEstimated) {
          current.estimated = current.estimated.plus(amountEtb);
        } else {
          current.actual = current.actual.plus(amountEtb);
        }
        chargesByCategory.set(catId, current);

        // Estimate vs Actual (FR-06.3): only charges that have actually been
        // recorded take part, so charges still waiting for an actual do not
        // read as a saving. They are reported as pending instead.
        if (entry.isEstimated) {
          pendingEstimateTotal = pendingEstimateTotal.plus(amountEtb);
        } else {
          actualTotal = actualTotal.plus(amountEtb);
          if (entry.previousEstimateEtb) {
            estimatedTotal = estimatedTotal.plus(entry.previousEstimateEtb);
          }
        }
      }

      // Format charges by category
      const chargesByCategoryFormatted = Array.from(
        chargesByCategory.values(),
      ).map((cat) => ({
        categoryId: cat.categoryId,
        categoryName: cat.categoryName,
        category: cat.categoryName,
        estimatedAmountEtb: cat.estimated.toFixed(4),
        actualAmountEtb: cat.actual.toFixed(4),
        totalAmountEtb: cat.total.toFixed(4),
        amountEtb: cat.total.toFixed(4),
      }));

      // Variance Math: (Actual - Estimated)
      const varianceAmount = actualTotal.minus(estimatedTotal);
      let variancePercent = new Decimal(0);
      if (!estimatedTotal.isZero()) {
        variancePercent = varianceAmount.dividedBy(estimatedTotal).times(100);
      }

      // 5. Grand Total
      const grandTotalEtb = totalSupplierCostEtb.plus(
        totalAdditionalChargesEtb,
      );

      const itemMetaMap = new Map<string, any>();
      if (tx.query?.items?.findMany && items.length > 0) {
        const uniqueItemIds = Array.from(
          new Set(items.map((item: any) => item.itemId).filter(Boolean)),
        ) as string[];
        if (uniqueItemIds.length > 0) {
          const itemRecords = await tx.query.items.findMany({
            where: inArray(schema.items.id, uniqueItemIds),
          });
          for (const rec of itemRecords) {
            itemMetaMap.set(rec.id, rec);
          }
        }
      }

      // 6. Draft Per-Unit Landed Cost Preview: each charge follows its own
      // allocation method (same bases as the landed-cost engine); a missing
      // basis falls back to value so the preview never divides by zero.
      const basisOf = (item: any, method: string): InstanceType<typeof Decimal> => {
        switch (method) {
          case 'by_weight':
            return new Decimal(item.weightKg || 0);
          case 'by_volume':
            return new Decimal(item.volumeCbm || 0);
          case 'by_quantity':
            return new Decimal(item.shippedQuantity || 0);
          case 'equal_split':
            return new Decimal(1);
          default:
            return new Decimal(item.ciValueEtb || 0);
        }
      };
      const allocatedByItem = new Map<string, InstanceType<typeof Decimal>>(
        items.map((i: any) => [i.id, new Decimal(0)]),
      );
      for (const entry of costEntries) {
        if (entry.reversedByEntryId || entry.reversesEntryId) continue;
        const amount = new Decimal(String(entry.amountEtb));
        if (entry.isItemSpecific && entry.shipmentItemId) {
          if (allocatedByItem.has(entry.shipmentItemId)) {
            allocatedByItem.set(
              entry.shipmentItemId,
              allocatedByItem.get(entry.shipmentItemId)!.plus(amount),
            );
            continue;
          }
        }
        let method = String(entry.allocationMethod || 'by_value');
        let total = items.reduce(
          (sum: InstanceType<typeof Decimal>, i: any) => sum.plus(basisOf(i, method)),
          new Decimal(0),
        );
        if (total.isZero()) {
          method = 'by_value';
          total = totalSupplierCostEtb;
        }
        if (total.isZero()) continue;
        for (const i of items) {
          const share = amount.times(basisOf(i, method)).dividedBy(total);
          allocatedByItem.set(i.id, allocatedByItem.get(i.id)!.plus(share));
        }
      }

      const itemPreviews = items.map((item: any) => {
        const itemValue = new Decimal(item.ciValueEtb);
        const qty = new Decimal(item.shippedQuantity);
        const allocatedCosts = allocatedByItem.get(item.id) ?? new Decimal(0);

        const totalItemLandedCost = itemValue.plus(allocatedCosts);
        const perUnitLandedCost = qty.isZero()
          ? new Decimal(0)
          : totalItemLandedCost.dividedBy(qty);

        const itemMeta = itemMetaMap.get(item.itemId);
        return {
          shipmentItemId: item.id,
          itemId: item.itemId,
          itemName: itemMeta?.name ?? null,
          itemCode: itemMeta?.itemCode ?? null,
          ciValueEtb: itemValue.toFixed(4),
          allocatedDraftCostsEtb: allocatedCosts.toFixed(4),
          totalItemLandedCostEtb: totalItemLandedCost.toFixed(4),
          perUnitLandedCostEtb: perUnitLandedCost.toFixed(4),
        };
      });

      // 7. Return complete payload
      return {
        shipmentId,
        totalSupplierCostEtb: totalSupplierCostEtb.toFixed(4),
        totalAdditionalChargesEtb: totalAdditionalChargesEtb.toFixed(4),
        grandTotalEtb: grandTotalEtb.toFixed(4),
        chargesByCategory: chargesByCategoryFormatted,
        variance: {
          estimatedTotalEtb: estimatedTotal.toFixed(4),
          pendingEstimateEtb: pendingEstimateTotal.toFixed(4),
          actualTotalEtb: actualTotal.toFixed(4),
          varianceAmountEtb: varianceAmount.toFixed(4),
          variancePercent: variancePercent.toFixed(2),
        },
        itemPreviews,
      };
    });
  }
}
