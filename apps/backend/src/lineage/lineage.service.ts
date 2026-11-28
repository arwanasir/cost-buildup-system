import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { DRIZZLE } from '@/db/db.token';
import * as schema from '@/db/schema';
import { eq, inArray } from 'drizzle-orm';

@Injectable()
export class LineageService {
  constructor(@Inject(DRIZZLE) private readonly db: any) {}

  async getPoLineage(poLineId: string) {
    // 1. PO Line
    const [poLine] = await this.db
      .select()
      .from(schema.poLines)
      .where(eq(schema.poLines.id, poLineId));
    if (!poLine) throw new NotFoundException(`PO Line ${poLineId} not found`);

    let enrichedPoLine = { ...poLine };
    if (this.db.query?.importPurchaseOrders?.findFirst && poLine.poId) {
      const po = await this.db.query.importPurchaseOrders.findFirst({
        where: eq(schema.importPurchaseOrders.id, poLine.poId),
      });
      if (po?.poNumber) {
        enrichedPoLine.poNumber = po.poNumber;
      }
    }
    if (this.db.query?.items?.findFirst && poLine.itemId) {
      const itemRecord = await this.db.query.items.findFirst({
        where: eq(schema.items.id, poLine.itemId),
      });
      if (itemRecord) {
        enrichedPoLine.itemName = itemRecord.name;
        enrichedPoLine.itemCode = itemRecord.itemCode;
      }
    }

    // 2. Shipment Items
    const shipmentItems = await this.db
      .select()
      .from(schema.shipmentItems)
      .where(eq(schema.shipmentItems.poLineId, poLineId));

    const lineage = {
      poLine: enrichedPoLine,
      shipmentItems: [] as any[],
    };

    for (const item of shipmentItems) {
      // 3. Allocations
      const costAllocations = await this.db
        .select()
        .from(schema.costAllocations)
        .where(eq(schema.costAllocations.shipmentItemId, item.id));

      let enrichedAllocations = costAllocations;
      if (
        costAllocations.length > 0 &&
        this.db.query?.importCostEntries?.findMany
      ) {
        const entryIds = Array.from(
          new Set(
            costAllocations.map((a: any) => a.costEntryId).filter(Boolean),
          ),
        ) as string[];
        if (entryIds.length > 0) {
          const entries = await this.db.query.importCostEntries.findMany({
            where: inArray(schema.importCostEntries.id, entryIds),
            with: { costCategory: true },
          });
          const entryMap = new Map<string, any>(
            entries.map((e: any) => [e.id, e]),
          );
          enrichedAllocations = costAllocations.map((alloc: any) => {
            const entry = entryMap.get(alloc.costEntryId);
            return {
              ...alloc,
              costCategoryName: entry?.costCategory?.name ?? null,
              costSubcategory: entry?.costSubcategory ?? null,
            };
          });
        }
      }

      // 4. Landed Cost Result
      const [landedCostResult] = await this.db
        .select()
        .from(schema.importLandedCostResults)
        .where(eq(schema.importLandedCostResults.shipmentItemId, item.id));

      lineage.shipmentItems.push({
        shipmentItem: item,
        costAllocations: enrichedAllocations,
        landedCostResult: landedCostResult || null,
      });
    }

    return lineage;
  }
}
