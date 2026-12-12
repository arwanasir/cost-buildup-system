import { ShipmentQuantityService } from './shipment-quantity.service';
import { PlanLimitsService } from '@/plans/plan-limits.service';
import {
  Injectable,
  Optional,
  Inject,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { DRIZZLE, DrizzleDB } from '@/db/db.token';
import * as schema from '@/db/schema';
import { eq, inArray, and, gte, lte, ne, or } from 'drizzle-orm';
import { CreateShipmentDto } from './dto/create-shipment.dto';
import { CreateClearingInvoiceDto } from './dto/create-clearing-invoice.dto';
import { CreateShipmentChargeDto } from './dto/create-shipment-charge.dto';
import { NumberingService } from '@/core/numbering/numbering.service';
import Decimal from 'decimal.js';
import { EventEmitter2 } from '@nestjs/event-emitter';

@Injectable()
export class ImportShipmentsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly numberingService: NumberingService,
    private readonly eventEmitter: EventEmitter2,
    private readonly quantityService: ShipmentQuantityService,
    @Optional() private readonly plans?: PlanLimitsService,
  ) {}

  async create(createDto: CreateShipmentDto, userId: string) {
    const requestId = createDto.dispatchRequestId;
    const findByRequestId = async () =>
      requestId
        ? this.db.query.importShipments.findFirst({
            where: eq(schema.importShipments.dispatchRequestId, requestId),
          })
        : undefined;

    // Idempotent replay: the same dispatch submitted twice returns the original.
    const existing = await findByRequestId();
    if (existing) return existing;

    // A new shipment uses the plan's yearly allowance (a replay above does not).
    await this.plans?.assertCanCreateShipment();

    return this.db
      .transaction(async (tx) => {
        // 1. Lock every covered PO (sorted, to avoid deadlocks) so concurrent
        // dispatches serialise, then re-check the idempotency key inside the lock.
        const allPoIds = Array.from(
          new Set([createDto.poId, ...(createDto.additionalPoIds ?? [])]),
        );
        const lockedPos = await tx
          .select({ id: schema.importPurchaseOrders.id })
          .from(schema.importPurchaseOrders)
          .where(inArray(schema.importPurchaseOrders.id, [...allPoIds].sort()))
          .for('update');
        if (lockedPos?.length && requestId) {
          const replay = await tx.query.importShipments.findFirst({
            where: eq(schema.importShipments.dispatchRequestId, requestId),
          });
          if (replay) return { shipment: replay, poLcId: null, replayed: true };
        }

        const po = await tx.query.importPurchaseOrders.findFirst({
          where: eq(schema.importPurchaseOrders.id, createDto.poId),
        });

        if (!po) {
          throw new NotFoundException(`PO ${createDto.poId} not found`);
        }

        const extraPoIds = allPoIds.filter((id) => id !== po.id);
        const extraPos = extraPoIds.length
          ? await tx.query.importPurchaseOrders.findMany({
              where: inArray(schema.importPurchaseOrders.id, extraPoIds),
            })
          : [];
        if (extraPos.length !== extraPoIds.length) {
          throw new NotFoundException('One or more additional POs not found');
        }
        const allPos = [po, ...extraPos];
        const poById = new Map(allPos.map((p) => [p.id, p]));

        // 'shipped' stays dispatchable so a PO can be sent in several partial
        // dispatches; per-line outstanding quantity is enforced below.
        for (const p of allPos) {
          if (
            p.status !== 'lc_applied' &&
            p.status !== 'approved' &&
            p.status !== 'shipped'
          ) {
            throw new BadRequestException(
              `PO ${p.id} is not in a valid state to be shipped`,
            );
          }
          if (p.supplierId !== po.supplierId) {
            throw new BadRequestException(
              'All POs on one shipment must belong to the same supplier',
            );
          }
          if (
            String(p.currency || '').toUpperCase() !==
            String(po.currency || '').toUpperCase()
          ) {
            throw new BadRequestException(
              'All POs on one shipment must use the same currency',
            );
          }
        }

        // 2. Fetch PO Lines to resolve itemId
        const lineIds = createDto.items.map((i) => i.poLineId);
        const poLines = await tx.query.poLines.findMany({
          where: inArray(schema.poLines.id, lineIds),
        });
        const poLineMap = new Map(poLines.map((l) => [l.id, l]));
        for (const l of poLines) {
          if (!poById.has(l.poId)) {
            throw new BadRequestException(
              `PO Line ${l.id} does not belong to any PO on this shipment`,
            );
          }
        }

        // 3. Generate shipment number
        const shipmentNumber =
          await this.numberingService.generateNextNumber('shipment');

        // 4. Insert Shipment header (auto-sum item weights/volumes if header totals are omitted)
        const computedWeightKg = createDto.items.reduce(
          (sum, item) => sum.plus(item.weightKg || 0),
          new Decimal(0),
        );
        const computedVolumeCbm = createDto.items.reduce(
          (sum, item) => sum.plus(item.volumeCbm || 0),
          new Decimal(0),
        );

        const resolvedTotalWeightKg =
          createDto.totalWeightKg !== undefined
            ? new Decimal(createDto.totalWeightKg).toString()
            : computedWeightKg.greaterThan(0)
              ? computedWeightKg.toString()
              : undefined;
        const resolvedTotalVolumeCbm =
          createDto.totalVolumeCbm !== undefined
            ? new Decimal(createDto.totalVolumeCbm).toString()
            : computedVolumeCbm.greaterThan(0)
              ? computedVolumeCbm.toString()
              : undefined;

        const [shipment] = await tx
          .insert(schema.importShipments)
          .values({
            shipmentNumber,
            poId: po.id,
            lcId: allPos.find((p) => p.lcId)?.lcId ?? null, // Auto-link the LC attached to a PO
            supplierId: po.supplierId,
            vesselName: createDto.vesselName,
            blNumber: createDto.blNumber,
            blDate: createDto.blDate,
            portOfLoading: createDto.portOfLoading,
            portOfDestination: createDto.portOfDestination,
            incoterm: createDto.incoterm,
            carrier: createDto.carrier,
            containerNumbers: createDto.containerNumbers,
            eta: createDto.eta,
            totalWeightKg: resolvedTotalWeightKg,
            totalVolumeCbm: resolvedTotalVolumeCbm,
            status: 'ordered' as any,
            dispatchRequestId: requestId,
            createdBy: userId,
            updatedBy: userId,
          })
          .returning();

        await tx
          .insert(schema.shipmentPurchaseOrders)
          .values(allPos.map((p) => ({ shipmentId: shipment.id, poId: p.id })));

        const user = await tx.query.users.findFirst({
          where: eq(schema.users.id, userId),
        });
        // 5. Insert Shipment Items
        const itemsToInsert = createDto.items.map((itemDto) => {
          const poLine = poLineMap.get(itemDto.poLineId);
          if (!poLine) {
            throw new BadRequestException(
              `PO Line ${itemDto.poLineId} does not belong to the PO`,
            );
          }

          const shippedQty = new Decimal(itemDto.shippedQuantity);
          const unitPrice = new Decimal(itemDto.ciUnitPrice);
          const fxRate = new Decimal((poById.get(poLine.poId) ?? po).fxRate);

          const ciValueForeign = shippedQty.times(unitPrice).toDecimalPlaces(4);
          const ciValueEtb = ciValueForeign.times(fxRate).toDecimalPlaces(4);

          const totalOrdered = new Decimal(poLine.quantity);
          const previouslyShipped = new Decimal(poLine.shippedQuantity || 0);
          const currentlyShipping = new Decimal(itemDto.shippedQuantity);
          const totalAfterShipment = previouslyShipped.plus(currentlyShipping);

          if (totalAfterShipment.greaterThan(totalOrdered)) {
            if (!createDto.allowOverShipment) {
              throw new BadRequestException(
                `Item ${poLine.itemId} exceeds PO quantity. Ordered: ${totalOrdered}, Prev Shipped: ${previouslyShipped}, Current: ${currentlyShipping}. Pass allowOverShipment: true if authorized.`,
              );
            }
            const allowedRoles = [
              'procurement_manager',
              'system_admin',
              'general_manager',
            ];
            if (!user || !allowedRoles.includes(user.role)) {
              throw new ForbiddenException(
                `Only a Procurement Manager can authorize over-shipments. Current role is unauthorized.`,
              );
            }
          }

          const quantityFlag = this.quantityService.compare(
            poLine,
            itemDto.shippedQuantity,
          );

          return {
            shipmentId: shipment.id,
            poLineId: poLine.id,
            itemId: poLine.itemId,
            shippedQuantity: shippedQty.toString(),
            ciUnitPrice: unitPrice.toString(),
            ciValueForeign: ciValueForeign.toString(),
            ciValueEtb: ciValueEtb.toString(),
            weightKg: itemDto.weightKg?.toString(),
            volumeCbm: itemDto.volumeCbm?.toString(),
            quantityFlag,
          };
        });

        const insertedItems = await tx
          .insert(schema.shipmentItems)
          .values(itemsToInsert)
          .returning();

        const sumEstimate = (
          key:
            | 'estimatedFreightEtb'
            | 'estimatedInsuranceEtb'
            | 'estimatedOtherChargesEtb',
        ) => allPos.reduce((sum, p) => sum.plus(p[key] || 0), new Decimal(0));
        const estimates = {
          freight: sumEstimate('estimatedFreightEtb').toFixed(4),
          insurance: sumEstimate('estimatedInsuranceEtb').toFixed(4),
          other: sumEstimate('estimatedOtherChargesEtb').toFixed(4),
        };

        // 5b. Insert cost entries for PO estimates; CI value remains on shipment items.
        const categories = await tx.query.costCategories.findMany();
        const catMap = new Map(categories.map((c) => [c.code, c.id]));
        const costEntriesToInsert: any[] = [];

        // FREIGHT (Estimated)
        const freightCatId = catMap.get('FREIGHT');
        if (
          freightCatId &&
          estimates.freight &&
          Number(estimates.freight) > 0
        ) {
          costEntriesToInsert.push({
            shipmentId: shipment.id,
            costCategoryId: freightCatId,
            createdBy: userId,
            isEstimated: true,
            isItemSpecific: false,
            amountEtb: estimates.freight,
            source: 'po_estimate' as any,
            allocationMethod: 'by_weight' as any,
          });
        }

        // INSURANCE (Estimated)
        const insCatId = catMap.get('INSURANCE');
        if (
          insCatId &&
          estimates.insurance &&
          Number(estimates.insurance) > 0
        ) {
          costEntriesToInsert.push({
            shipmentId: shipment.id,
            costCategoryId: insCatId,
            createdBy: userId,
            isEstimated: true,
            isItemSpecific: false,
            amountEtb: estimates.insurance,
            source: 'po_estimate' as any,
            allocationMethod: 'by_value' as any,
          });
        }

        // OTHER CHARGES (Estimated)
        let otherCatId = catMap.get('OTHER');
        if (!otherCatId && estimates.other && Number(estimates.other) > 0) {
          const [newCat] = await tx
            .insert(schema.costCategories)
            .values({
              code: 'OTHER',
              name: 'Other PO Estimates',
              defaultAllocationMethod: 'by_value',
            })
            .onConflictDoNothing()
            .returning();
          if (newCat) otherCatId = newCat.id;
          if (!otherCatId) {
            const fallback = await tx.query.costCategories.findFirst({
              where: eq(schema.costCategories.code, 'OTHER'),
            });
            otherCatId = fallback?.id;
          }
        }

        if (otherCatId && estimates.other && Number(estimates.other) > 0) {
          costEntriesToInsert.push({
            shipmentId: shipment.id,
            costCategoryId: otherCatId,
            createdBy: userId,
            isEstimated: true,
            isItemSpecific: false,
            amountEtb: estimates.other,
            source: 'po_estimate' as any,
            allocationMethod: 'by_value' as any,
          });
        }

        if (costEntriesToInsert.length > 0) {
          await tx.insert(schema.importCostEntries).values(costEntriesToInsert);
        }

        // 6. Update PO Lines shippedQuantity
        for (const itemDto of createDto.items) {
          const poLine = poLineMap.get(itemDto.poLineId);
          if (poLine) {
            const currentShipped = new Decimal(poLine.shippedQuantity || 0);
            const newShipped = currentShipped.plus(itemDto.shippedQuantity);
            await tx
              .update(schema.poLines)
              .set({ shippedQuantity: newShipped.toString() })
              .where(eq(schema.poLines.id, poLine.id));
          }
        }

        // 7. Move every covered PO to 'shipped'
        await tx
          .update(schema.importPurchaseOrders)
          .set({ status: 'shipped' })
          .where(inArray(schema.importPurchaseOrders.id, allPoIds));

        return { shipment, poLcId: shipment.lcId, replayed: false };
      })
      .then(({ shipment, poLcId, replayed }) => {
        if (replayed) return shipment;
        // Emit after transaction commits so LcChargeSyncListener sees the new shipment row
        this.eventEmitter.emit('shipment.created', {
          shipmentId: shipment.id,
          lcId: poLcId,
          createdBy: userId,
        });

        return shipment;
      });
  }

  async findOne(id: string) {
    const shipment = await this.db.query.importShipments.findFirst({
      where: eq(schema.importShipments.id, id),
      with: {
        items: { with: { item: true, poLine: true } },
        costEntries: true,
        commercialInvoices: true,
      },
    });

    if (!shipment) {
      throw new NotFoundException(`Shipment ${id} not found`);
    }

    const items = (shipment.items as any[]) || [];
    const itemsWeightSum = items.reduce(
      (sum: any, item: any) => sum.plus(item.weightKg || 0),
      new Decimal(0),
    );
    const itemsVolumeSum = items.reduce(
      (sum: any, item: any) => sum.plus(item.volumeCbm || 0),
      new Decimal(0),
    );

    // FR-04.1: every PO covered by this shipment (primary included).
    const linkedPos = await this.db
      .select({
        id: schema.importPurchaseOrders.id,
        poNumber: schema.importPurchaseOrders.poNumber,
      })
      .from(schema.shipmentPurchaseOrders)
      .innerJoin(
        schema.importPurchaseOrders,
        eq(schema.shipmentPurchaseOrders.poId, schema.importPurchaseOrders.id),
      )
      .where(eq(schema.shipmentPurchaseOrders.shipmentId, id));

    return {
      ...shipment,
      purchaseOrders: linkedPos,
      totalWeightKg:
        shipment.totalWeightKg ??
        (itemsWeightSum.greaterThan(0) ? itemsWeightSum.toFixed(4) : null),
      totalVolumeCbm:
        shipment.totalVolumeCbm ??
        (itemsVolumeSum.greaterThan(0) ? itemsVolumeSum.toFixed(4) : null),
    };
  }

  async findAll(filters: {
    status?: string;
    poId?: string;
    supplierId?: string;
    etaStart?: string;
    etaEnd?: string;
  }) {
    const conditions = [];
    if (filters.status) {
      if (filters.status.includes(',')) {
        conditions.push(
          inArray(
            schema.importShipments.status,
            filters.status.split(',') as any,
          ),
        );
      } else {
        conditions.push(
          eq(schema.importShipments.status, filters.status as any),
        );
      }
    }
    if (filters.poId)
      conditions.push(
        or(
          eq(schema.importShipments.poId, filters.poId),
          inArray(
            schema.importShipments.id,
            this.db
              .select({ id: schema.shipmentPurchaseOrders.shipmentId })
              .from(schema.shipmentPurchaseOrders)
              .where(eq(schema.shipmentPurchaseOrders.poId, filters.poId)),
          ),
        )!,
      );
    if (filters.supplierId)
      conditions.push(
        eq(schema.importShipments.supplierId, filters.supplierId),
      );
    if (filters.etaStart)
      conditions.push(gte(schema.importShipments.eta, filters.etaStart));
    if (filters.etaEnd)
      conditions.push(lte(schema.importShipments.eta, filters.etaEnd));

    return this.db.query.importShipments.findMany({
      where: conditions.length > 0 ? and(...conditions) : undefined,
      with: {
        po: {
          with: {
            suppliers: {
              columns: { id: true, name: true },
            },
          },
        },
      },
    });
  }

  async update(id: string, updateDto: any) {
    const [updated] = await this.db
      .update(schema.importShipments)
      .set(updateDto)
      .where(eq(schema.importShipments.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundException(`Shipment ${id} not found`);
    }
    return updated;
  }

  async getItems(id: string) {
    return this.db.query.shipmentItems.findMany({
      where: eq(schema.shipmentItems.shipmentId, id),
    });
  }

  async getQuantityCheck(id: string) {
    const items = await this.getItems(id);
    let hasOverShipment = false;
    let hasShortfall = false;

    const details = items.map((i: any) => {
      if (i.quantityFlag === 'over_shipment') hasOverShipment = true;
      if (i.quantityFlag === 'shortfall') hasShortfall = true;
      return {
        shipmentItemId: i.id,
        itemId: i.itemId,
        poLineId: i.poLineId,
        shippedQuantity: i.shippedQuantity,
        quantityFlag: i.quantityFlag,
      };
    });

    return {
      shipmentId: id,
      overallStatus: hasOverShipment
        ? 'over_shipment'
        : hasShortfall
          ? 'shortfall'
          : 'exact',
      details,
    };
  }

  async addClearingAgentInvoice(
    shipmentId: string,
    dto: CreateClearingInvoiceDto,
    userId: string,
  ) {
    return this.db
      .transaction(async (tx) => {
        // 1. Verify shipment exists
        const shipment = await tx.query.importShipments.findFirst({
          where: eq(schema.importShipments.id, shipmentId),
        });
        if (!shipment) {
          throw new NotFoundException('Shipment not found');
        }
        if (shipment.isFinalised) {
          throw new BadRequestException(
            'Cannot add cost entries to a finalized shipment',
          );
        }

        // 2. Find Cost Category for CLEARING_FEE
        let category = await tx.query.costCategories.findFirst({
          where: eq(schema.costCategories.code, 'CLEARING_FEE'),
        });
        if (!category) {
          category = await tx.query.costCategories.findFirst({
            where: eq(schema.costCategories.code, 'CLEARING'),
          });
        }
        if (!category) {
          throw new BadRequestException(
            'Cost category for CLEARING_FEE not found in the system',
          );
        }

        // 3. Compute ETB amount
        const amountEtb = new Decimal(dto.amount).times(dto.fxRate).toString();

        // 4. Insert cost entry
        const [entry] = await tx
          .insert(schema.importCostEntries)
          .values({
            shipmentId,
            costCategoryId: category.id,
            costSubcategory: 'Clearing Agent Invoice',
            providerName: dto.provider,
            invoiceNumber: dto.invoiceNumber,
            invoiceDate: dto.date,
            amountForeign:
              dto.currency.toUpperCase() === 'ETB'
                ? null
                : dto.amount.toString(),
            currency: dto.currency,
            fxRate: dto.fxRate.toString(),
            amountEtb,
            allocationMethod: 'by_value', // Default allocation
            isEstimated: false,
            isItemSpecific: false,
            attachmentKey: dto.attachment || null,
            source: 'manual',
            createdBy: userId,
          })
          .returning();

        return entry;
      })
      .then((entry) => {
        this.eventEmitter.emit('cost.changed', { shipmentId });
        return entry;
      });
  }

  async addCharge(
    shipmentId: string,
    categoryCodes: string[],
    subcategory: string,
    dto: CreateShipmentChargeDto,
    userId: string,
  ) {
    return this.db
      .transaction(async (tx: any) => {
        // 1. Verify shipment
        const shipment = await tx.query.importShipments.findFirst({
          where: eq(schema.importShipments.id, shipmentId),
        });
        if (!shipment) throw new NotFoundException('Shipment not found');
        if (shipment.isFinalised) {
          throw new BadRequestException(
            'Cannot add cost entries to a finalized shipment',
          );
        }

        // 2. Resolve Category
        const categories = await tx.query.costCategories.findMany({
          where: inArray(schema.costCategories.code, categoryCodes),
        });
        if (categories.length === 0) {
          throw new BadRequestException(
            `None of the target categories (${categoryCodes.join(', ')}) were found in the system.`,
          );
        }
        // Pick the first matched category
        const category = categories[0];

        // 3. Compute ETB amount
        const amountEtb = new Decimal(dto.amount).times(dto.fxRate).toString();

        // 4. Insert cost entry using SRS default allocation
        const [entry] = await tx
          .insert(schema.importCostEntries)
          .values({
            shipmentId,
            costCategoryId: category.id,
            costSubcategory: subcategory,
            providerName: dto.provider,
            invoiceNumber: dto.invoiceNumber,
            invoiceDate: dto.date,
            amountForeign:
              dto.currency.toUpperCase() === 'ETB'
                ? null
                : dto.amount.toString(),
            currency: dto.currency,
            fxRate: dto.fxRate.toString(),
            amountEtb,
            allocationMethod: category.defaultAllocationMethod, // Pulls default natively from SRS rule DB
            isEstimated: false,
            isItemSpecific: false,
            attachmentKey: dto.attachment || null,
            source: 'manual',
            createdBy: userId,
          })
          .returning();

        return entry;
      })
      .then((entry) => {
        this.eventEmitter.emit('cost.changed', { shipmentId });
        return entry;
      });
  }

  async getCostEntries(shipmentId: string, isEstimated?: boolean) {
    const conditions = [
      eq(schema.importCostEntries.shipmentId, shipmentId),
      ne(schema.importCostEntries.source, 'commercial_invoice'),
    ];
    if (isEstimated !== undefined) {
      conditions.push(eq(schema.importCostEntries.isEstimated, isEstimated));
    }

    const entries = await this.db.query.importCostEntries.findMany({
      where: and(...conditions),
      with: { costCategory: true },
    });

    if (entries.length > 0 && this.db.query?.shipmentItems?.findMany) {
      const shipmentItemIds = Array.from(
        new Set(entries.map((e: any) => e.shipmentItemId).filter(Boolean)),
      ) as string[];
      if (shipmentItemIds.length > 0) {
        const shipmentItems = await this.db.query.shipmentItems.findMany({
          where: inArray(schema.shipmentItems.id, shipmentItemIds),
          with: { item: true },
        });
        const itemMap = new Map<string, any>(
          shipmentItems.map((si: any) => [si.id, si.item]),
        );
        return entries.map((entry: any) => {
          const item = entry.shipmentItemId
            ? itemMap.get(entry.shipmentItemId)
            : undefined;
          return {
            ...entry,
            itemName: item?.name ?? null,
            itemCode: item?.itemCode ?? null,
          };
        });
      }
    }

    return entries;
  }
}
