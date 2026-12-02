import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ImportShipmentsService } from './import-shipments.service';
import { ShipmentStatusService } from './shipment-status.service';
import { ShipmentQuantityService } from './shipment-quantity.service';
import { NumberingService } from '@/core/numbering/numbering.service';
import { DRIZZLE } from '@/db/db.token';

describe('Import Shipments Services', () => {
  let shipmentsService: ImportShipmentsService;
  let statusService: ShipmentStatusService;
  let quantityService: ShipmentQuantityService;

  let valuesMock: jest.Mock;
  let updateSetMock: jest.Mock;

  let mockTx: any;
  let mockDb: any;

  beforeEach(async () => {
    jest.clearAllMocks();

    valuesMock = jest.fn().mockReturnValue({
      returning: jest.fn().mockResolvedValue([{ id: 'mock-returned-id' }]),
    });

    updateSetMock = jest.fn().mockReturnValue({
      where: jest.fn().mockReturnValue({
        returning: jest.fn().mockResolvedValue([{ id: 'mock-returned-id' }]),
      }),
    });

    mockTx = {
      query: {
        importPurchaseOrders: { findFirst: jest.fn() },
        poLines: { findMany: jest.fn() },
        costCategories: { findFirst: jest.fn(), findMany: jest.fn() },
        importCostEntries: { findMany: jest.fn() },
        users: { findFirst: jest.fn() },
        importShipments: { findFirst: jest.fn() },
      },
      insert: jest.fn(() => ({ values: valuesMock })),
      update: jest.fn(() => ({ set: updateSetMock })),
      select: jest.fn(() => ({
        from: () => ({
          where: () => ({ for: () => Promise.resolve([{ id: 'po-1' }]) }),
        }),
      })),
    };

    mockDb = {
      transaction: jest.fn((cb) => cb(mockTx)),
      query: mockTx.query,
      insert: mockTx.insert,
      update: mockTx.update,
      select: jest.fn(() => ({
        from: () => ({
          innerJoin: () => ({ where: () => Promise.resolve([]) }),
        }),
      })),
    };

    const mockEventEmitter = { emit: jest.fn() };
    const mockNumberingService = {
      generateNextNumber: jest.fn().mockResolvedValue('SHP-001'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImportShipmentsService,
        ShipmentStatusService,
        ShipmentQuantityService,
        { provide: DRIZZLE, useValue: mockDb },
        { provide: EventEmitter2, useValue: mockEventEmitter },
        { provide: NumberingService, useValue: mockNumberingService },
      ],
    }).compile();

    shipmentsService = module.get<ImportShipmentsService>(
      ImportShipmentsService,
    );
    statusService = module.get<ShipmentStatusService>(ShipmentStatusService);
    quantityService = module.get<ShipmentQuantityService>(
      ShipmentQuantityService,
    );
  });

  describe('PO Validation & Initialization', () => {
    it('should throw BadRequestException if PO is not approved or lc_applied', async () => {
      mockTx.query.importPurchaseOrders.findFirst.mockResolvedValueOnce({
        id: 'po-1',
        status: 'draft',
      });

      await expect(
        shipmentsService.create({ poId: 'po-1', items: [] } as any, 'user-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a multi-PO shipment when the POs have different suppliers (FR-04.1)', async () => {
      mockTx.query.importPurchaseOrders.findFirst.mockResolvedValueOnce({
        id: 'po-1',
        status: 'approved',
        supplierId: 'sup-1',
      });
      mockTx.query.importPurchaseOrders.findMany = jest
        .fn()
        .mockResolvedValue([
          { id: 'po-2', status: 'approved', supplierId: 'sup-2' },
        ]);

      await expect(
        shipmentsService.create(
          { poId: 'po-1', additionalPoIds: ['po-2'], items: [] } as any,
          'user-1',
        ),
      ).rejects.toThrow(/same supplier/);
    });

    it('creates one shipment covering lines from two POs of the same supplier', async () => {
      mockTx.query.importPurchaseOrders.findFirst.mockResolvedValueOnce({
        id: 'po-1',
        status: 'approved',
        supplierId: 'sup-1',
        fxRate: '100',
        estimatedFreightEtb: '0',
      });
      mockTx.query.importPurchaseOrders.findMany = jest.fn().mockResolvedValue([
        {
          id: 'po-2',
          status: 'approved',
          supplierId: 'sup-1',
          fxRate: '110',
          estimatedFreightEtb: '0',
        },
      ]);
      mockTx.query.poLines.findMany.mockResolvedValue([
        {
          id: 'l1',
          poId: 'po-1',
          itemId: 'i1',
          quantity: '10',
          shippedQuantity: '0',
        },
        {
          id: 'l2',
          poId: 'po-2',
          itemId: 'i2',
          quantity: '10',
          shippedQuantity: '0',
        },
      ]);
      mockTx.query.users.findFirst.mockResolvedValue({
        id: 'user-1',
        role: 'procurement_manager',
      });
      mockTx.query.costCategories.findMany.mockResolvedValue([]);

      await shipmentsService.create(
        {
          poId: 'po-1',
          additionalPoIds: ['po-2'],
          items: [
            { poLineId: 'l1', shippedQuantity: 10, ciUnitPrice: 1 },
            { poLineId: 'l2', shippedQuantity: 10, ciUnitPrice: 1 },
          ],
        } as any,
        'user-1',
      );

      const links = valuesMock.mock.calls.find(
        (c) =>
          Array.isArray(c[0]) &&
          c[0][0]?.poId &&
          c[0][0]?.shipmentId &&
          !c[0][0]?.shippedQuantity,
      );
      expect(links?.[0].map((l: any) => l.poId)).toEqual(['po-1', 'po-2']);
      const items = valuesMock.mock.calls.find(
        (c) => Array.isArray(c[0]) && c[0][0]?.shippedQuantity,
      );
      // Each line is converted at its own PO's FX rate.
      expect(items?.[0].map((i: any) => i.ciValueEtb)).toEqual([
        '1000',
        '1100',
      ]);
    });
  });

  describe('Quantity Flags & Estimated Entries', () => {
    it('should calculate quantity flags and create estimated cost entries', async () => {
      mockTx.query.importPurchaseOrders.findFirst.mockResolvedValue({
        id: 'po-1',
        status: 'approved',
        fxRate: '100',
        supplierId: 'sup-1',
        estimatedFreightEtb: '1000',
        estimatedInsuranceEtb: '500',
        estimatedOtherEtb: '200',
      });
      mockTx.query.poLines.findMany.mockResolvedValue([
        {
          id: 'line-1',
          poId: 'po-1',
          itemId: 'item-1',
          quantity: '100',
          shippedQuantity: '50',
          unitPrice: '10',
        },
      ]);
      mockTx.query.users.findFirst.mockResolvedValue({
        id: 'user-1',
        role: 'procurement_manager',
      });
      mockTx.query.costCategories.findFirst.mockResolvedValue({
        id: 'fob-cat',
      });
      mockTx.query.costCategories.findMany.mockResolvedValue([
        { id: 'fob-cat', code: 'FOB' },
        { id: 'freight-cat', code: 'FREIGHT' },
        { id: 'ins-cat', code: 'INSURANCE' },
      ]);

      await shipmentsService.create(
        {
          poId: 'po-1',
          allowOverShipment: true,
          totalWeightKg: 60.25,
          totalVolumeCbm: 12.5,
          items: [{ poLineId: 'line-1', shippedQuantity: 60, ciUnitPrice: 10 }], // 50 + 60 = 110 (over_shipment)
        },
        'user-1',
      );

      const shipmentHeaderValues = valuesMock.mock.calls.find(
        (call) =>
          !Array.isArray(call[0]) && call[0]?.shipmentNumber === 'SHP-001',
      );
      expect(shipmentHeaderValues[0]).toMatchObject({
        totalWeightKg: '60.25',
        totalVolumeCbm: '12.5',
      });

      // 1. Verify over_shipment flag on shipment items
      const shipmentItemValues = valuesMock.mock.calls.find(
        (call) => Array.isArray(call[0]) && call[0][0]?.quantityFlag,
      );
      expect(shipmentItemValues).toBeDefined();
      expect(shipmentItemValues[0][0].quantityFlag).toBe('over_shipment');

      // 2. Verify estimated cost entries (FR-06.3)
      const costEntryValues = valuesMock.mock.calls.find(
        (call) =>
          Array.isArray(call[0]) &&
          call[0].some((c: any) => c.source === 'po_estimate'),
      );
      expect(costEntryValues).toBeDefined();

      const estimatedEntries = costEntryValues[0].filter(
        (c: any) => c.isEstimated === true && c.source === 'po_estimate',
      );
      expect(estimatedEntries.length).toBeGreaterThan(0);
      expect(
        costEntryValues[0].every((entry: any) => entry.createdBy === 'user-1'),
      ).toBe(true);

      expect(
        costEntryValues[0].some(
          (entry: any) => entry.source === 'commercial_invoice',
        ),
      ).toBe(false);
    });
  });

  describe('Cost Entry Categories', () => {
    it('includes the category relation when listing shipment cost entries', async () => {
      const costCategory = { id: 'category-1', name: 'Freight' };
      mockDb.query.importCostEntries.findMany.mockResolvedValue([
        { id: 'entry-1', costCategoryId: costCategory.id, costCategory },
      ]);

      const entries = await shipmentsService.getCostEntries('shipment-1');

      expect(mockDb.query.importCostEntries.findMany).toHaveBeenCalledWith({
        where: expect.anything(),
        with: { costCategory: true },
      });
      expect((entries[0] as any).costCategory.name).toBe('Freight');
    });
  });

  describe('Status Transitions (ShipmentStatusService)', () => {
    it('should transition ordered -> shipped successfully', async () => {
      mockTx.query.importShipments.findFirst.mockResolvedValue({
        id: 'shp-1',
        status: 'ordered',
      });
      await statusService.updateStatus(
        'shp-1',
        { status: 'shipped' } as any,
        'user-1',
      );
      expect(mockTx.update).toHaveBeenCalled();
    });

    it('should throw BadRequestException for invalid transition (ordered -> cleared)', async () => {
      mockTx.query.importShipments.findFirst.mockResolvedValue({
        id: 'shp-1',
        status: 'ordered',
      });
      await expect(
        statusService.updateStatus(
          'shp-1',
          { status: 'cleared' } as any,
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when transitioning to at_customs without actualArrivalDate', async () => {
      mockTx.query.importShipments.findFirst.mockResolvedValue({
        id: 'shp-1',
        status: 'shipped',
      });
      await expect(
        statusService.updateStatus(
          'shp-1',
          { status: 'at_customs' } as any,
          'user-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should allow transition to at_customs when actualArrivalDate is provided', async () => {
      mockTx.query.importShipments.findFirst.mockResolvedValue({
        id: 'shp-1',
        status: 'shipped',
      });
      await statusService.updateStatus(
        'shp-1',
        { status: 'at_customs', actualArrivalDate: '2026-01-01' } as any,
        'user-1',
      );
      expect(updateSetMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'at_customs',
          actualArrivalDate: '2026-01-01',
        }),
      );
    });
  });

  describe('Shipment Weight & Volume Rollup', () => {
    it('auto-sums item weights and volumes in create() when header totals are omitted', async () => {
      mockTx.query.importPurchaseOrders.findFirst.mockResolvedValue({
        id: 'po-1',
        status: 'approved',
        fxRate: '100',
        supplierId: 'sup-1',
      });
      mockTx.query.poLines.findMany.mockResolvedValue([
        {
          id: 'line-1',
          poId: 'po-1',
          itemId: 'item-1',
          quantity: '10',
          shippedQuantity: '0',
          unitPrice: '100',
        },
      ]);
      mockTx.query.users.findFirst.mockResolvedValue({
        id: 'user-1',
        role: 'procurement_manager',
      });
      mockTx.query.costCategories.findMany.mockResolvedValue([]);

      await shipmentsService.create(
        {
          poId: 'po-1',
          items: [
            {
              poLineId: 'line-1',
              shippedQuantity: 5,
              ciUnitPrice: 100,
              weightKg: 12.5,
              volumeCbm: 1.25,
            },
          ],
        } as any,
        'user-1',
      );

      expect(valuesMock).toHaveBeenCalledWith(
        expect.objectContaining({
          totalWeightKg: '12.5',
          totalVolumeCbm: '1.25',
        }),
      );
    });

    it('falls back to summed item weightKg and volumeCbm in findOne() when header fields are null', async () => {
      mockDb.query.importShipments.findFirst.mockResolvedValueOnce({
        id: 'shp-1',
        shipmentNumber: 'SHP-00014',
        totalWeightKg: null,
        totalVolumeCbm: null,
        items: [
          { id: 'si-1', weightKg: '2.5000', volumeCbm: '0.0200' },
          { id: 'si-2', weightKg: '2.5000', volumeCbm: '0.0300' },
        ],
      });

      const shipment = await shipmentsService.findOne('shp-1');
      expect(shipment.totalWeightKg).toBe('5.0000');
      expect(shipment.totalVolumeCbm).toBe('0.0500');
    });
  });

  describe('Record Supplier Dispatch idempotency', () => {
    it('returns the original shipment when the dispatchRequestId was already used', async () => {
      const original = { id: 'ship-1', shipmentNumber: 'SHP-001' };
      mockTx.query.importShipments.findFirst.mockResolvedValue(original);

      const result = await shipmentsService.create(
        {
          poId: 'po-1',
          dispatchRequestId: 'req-1',
          items: [{ poLineId: 'l1', shippedQuantity: 1, ciUnitPrice: 1 }],
        } as any,
        'user-1',
      );

      expect(result).toBe(original);
      expect(mockDb.transaction).not.toHaveBeenCalled();
      expect(mockTx.insert).not.toHaveBeenCalled();
    });

    it('allows a further partial dispatch against a shipped PO', async () => {
      mockTx.query.importShipments.findFirst.mockResolvedValue(undefined);
      mockTx.query.importPurchaseOrders.findFirst.mockResolvedValue({
        id: 'po-1',
        status: 'shipped',
        fxRate: '1',
        supplierId: 's1',
      });
      mockTx.query.poLines.findMany.mockResolvedValue([]);

      // Status check passes; failure comes later from the unknown PO line.
      await expect(
        shipmentsService.create(
          {
            poId: 'po-1',
            items: [{ poLineId: 'l1', shippedQuantity: 1, ciUnitPrice: 1 }],
          } as any,
          'user-1',
        ),
      ).rejects.toThrow('does not belong to the PO');
    });
  });
});
