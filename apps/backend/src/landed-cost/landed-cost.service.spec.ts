import { Test, TestingModule } from '@nestjs/testing';
import { LandedCostService } from './landed-cost.service';
import { AllocationService } from '@/allocation/allocation.service';
import { FinalisationGuardService } from './finalisation-guard.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DRIZZLE } from '@/db/db.token';
import { PgDialect } from 'drizzle-orm/pg-core';

describe('LandedCostService (TC-COST01, AC05)', () => {
  let service: LandedCostService;
  let txMock: any;
  let dbMock: any;
  let allocateShipmentMock: jest.Mock;

  beforeEach(async () => {
    allocateShipmentMock = jest.fn().mockResolvedValue(true);
    txMock = {
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn(),
      delete: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      onConflictDoUpdate: jest.fn().mockResolvedValue(undefined),
    };

    dbMock = {
      transaction: jest.fn(async (cb) => cb(txMock)),
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LandedCostService,
        {
          provide: AllocationService,
          useValue: { allocateShipment: allocateShipmentMock },
        },
        {
          provide: FinalisationGuardService,
          useValue: { check: jest.fn().mockResolvedValue([]) },
        },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
        { provide: DRIZZLE, useValue: dbMock },
      ],
    }).compile();

    service = module.get<LandedCostService>(LandedCostService);
  });

  it('computes all cost categories and uses accepted quantities for posted GRNs', async () => {
    // 1. Mock 5 Shipment Items
    const mockItems = [
      {
        id: 'item-1',
        shipmentId: 'ship-1',
        ciValueEtb: '1000.0000',
        shippedQuantity: '10',
      },
      {
        id: 'item-2',
        shipmentId: 'ship-1',
        ciValueEtb: '2000.0000',
        shippedQuantity: '20',
      },
      {
        id: 'item-3',
        shipmentId: 'ship-1',
        ciValueEtb: '3000.0000',
        shippedQuantity: '30',
      },
      {
        id: 'item-4',
        shipmentId: 'ship-1',
        ciValueEtb: '4000.0000',
        shippedQuantity: '40',
      },
      {
        id: 'item-5',
        shipmentId: 'ship-1',
        ciValueEtb: '5000.0000',
        shippedQuantity: '50',
      },
    ];

    // 2. Mock Cross-Matrix Allocations (Balanced perfectly for Reconciliation)
    const mockAllocations = [
      ...mockItems.map((item) => ({
        shipmentItemId: item.id,
        allocatedEtb: item.ciValueEtb,
        categoryCode: 'FOB',
        source: 'commercial_invoice',
      })),
      ...['FREIGHT', 'INSURANCE', 'PORT_HANDLING', 'BANK_CHARGES'].flatMap(
        (category) => [
          {
            shipmentItemId: 'item-1',
            allocatedEtb: '100.0000',
            categoryCode: category,
          },
          {
            shipmentItemId: 'item-2',
            allocatedEtb: '200.0000',
            categoryCode: category,
          },
          {
            shipmentItemId: 'item-3',
            allocatedEtb: '300.0000',
            categoryCode: category,
          },
          {
            shipmentItemId: 'item-4',
            allocatedEtb: '400.0000',
            categoryCode: category,
          },
          {
            shipmentItemId: 'item-5',
            allocatedEtb: '500.0000',
            categoryCode: category,
          },
        ],
      ),
      ...['CLEARING', 'OTHER'].flatMap((category) => [
        {
          shipmentItemId: 'item-1',
          allocatedEtb: '100.0000',
          categoryCode: category,
        },
        {
          shipmentItemId: 'item-2',
          allocatedEtb: '100.0000',
          categoryCode: category,
        },
        {
          shipmentItemId: 'item-3',
          allocatedEtb: '100.0000',
          categoryCode: category,
        },
        {
          shipmentItemId: 'item-4',
          allocatedEtb: '100.0000',
          categoryCode: category,
        },
        {
          shipmentItemId: 'item-5',
          allocatedEtb: '100.0000',
          categoryCode: category,
        },
      ]),
      {
        shipmentItemId: 'item-1',
        allocatedEtb: '750.0000',
        categoryCode: 'CUSTOMS_DUTY',
      },
      {
        shipmentItemId: 'item-2',
        allocatedEtb: '750.0000',
        categoryCode: 'VAT',
      },
      {
        shipmentItemId: 'item-2',
        allocatedEtb: '100.0000',
        categoryCode: 'EXCISE',
      },
    ];

    // 3. Mock Active Cost Entries for the 0.0001 Reconciliation Check
    // (4 base rules * 1500) + (2 extra * 500) + 750 + 750 = 8500
    const mockActiveEntries = [
      { amountEtb: '1500.0000' },
      { amountEtb: '1500.0000' },
      { amountEtb: '1500.0000' },
      { amountEtb: '1500.0000' },
      { amountEtb: '500.0000' },
      { amountEtb: '500.0000' },
      { amountEtb: '750.0000' },
      { amountEtb: '750.0000' },
      { amountEtb: '100.0000' },
      { amountEtb: '15000.0000', source: 'commercial_invoice' },
      // Negative counter-entry of a reversed cost: never allocated, so the
      // reconciliation must ignore it (regression: reversal blocked GRN confirm).
      { amountEtb: '-300.0000', reversesEntryId: 'reversed-entry' },
    ];

    let whereCount = 0;
    dbMock.where.mockResolvedValueOnce([{ isFinalised: false }]);
    txMock.where.mockImplementation(() => {
      whereCount++;
      if (whereCount === 1) return Promise.resolve(mockItems); // shipmentItems
      if (whereCount === 2)
        return Promise.resolve([
          {
            id: 'grn-1',
            status: 'posted',
            shipmentId: 'ship-1',
          },
        ]); // GRN uses accepted quantities, excluding rejected units
      if (whereCount === 3)
        return Promise.resolve([
          {
            shipmentItemId: 'item-1',
            acceptedQuantity: '4',
            receivedQuantity: '5',
          },
        ]);
      if (whereCount === 4) return Promise.resolve(mockAllocations); // costAllocations
      if (whereCount === 5) return Promise.resolve(mockActiveEntries); // activeEntries check
      if (whereCount === 6)
        return Promise.resolve([
          {
            shipmentItemId: 'item-1',
            postedToInventory: true,
            postedAt: '2026-11-01T10:00:00.000Z',
            inventoryTransactionId: 'INV-TXN-001',
          },
        ]); // preserve existing inventory posting metadata
      return Promise.resolve(true); // delete
    });

    const results = await service.computeDraft('ship-1');

    const grnStatusFilter = txMock.where.mock.calls[1][0];
    const compiledGrnFilter = new PgDialect().sqlToQuery(grnStatusFilter);
    expect(compiledGrnFilter.params).toEqual(
      expect.arrayContaining(['posted']),
    );

    // Assert overall structural integrity
    expect(results).toHaveLength(5);
    expect(txMock.insert).toHaveBeenCalled();
    expect(txMock.values).toHaveBeenCalledTimes(1);
    expect(txMock.values.mock.calls[0][0]).toHaveLength(5);

    // Assert Item 1: Complete 4.1.4 Mapping with Item-Specific Duty
    const item1 = results.find((r: any) => r.shipmentItemId === 'item-1');
    expect(item1).toBeDefined();
    expect(item1.quantityReceived).toBe('4.0000');
    expect(item1.ciValueEtb).toBe('1000.0000');
    expect(item1.customsDutyEtb).toBe('750.0000'); // Explicit item-specific duty
    expect(item1.importVatEtb).toBe('0.0000');
    expect(item1.freightAllocatedEtb).toBe('100.0000');
    expect(item1.insuranceAllocatedEtb).toBe('100.0000');
    expect(item1.portChargesAllocatedEtb).toBe('100.0000');
    expect(item1.bankChargesAllocatedEtb).toBe('100.0000');
    expect(item1.clearingFeeAllocatedEtb).toBe('100.0000');
    expect(item1.otherChargesAllocatedEtb).toBe('100.0000');
    // Total = 1000 + 4*100 + 2*100 + 750 = 2350
    expect(item1.totalLandedCostEtb).toBe('2350.0000');
    // Per unit uses accepted units only, not the rejected received unit.
    expect(item1.perUnitLandedCostEtb).toBe('587.5000');
    expect(item1.postedToInventory).toBe(true);
    expect(item1.postedAt).toBe('2026-11-01T10:00:00.000Z');
    expect(item1.inventoryTransactionId).toBe('INV-TXN-001');
    expect(txMock.delete).not.toHaveBeenCalled();
    expect(txMock.onConflictDoUpdate).toHaveBeenCalledTimes(1);
    expect(txMock.onConflictDoUpdate.mock.calls[0][0].set).not.toHaveProperty(
      'postedToInventory',
    );

    // Assert Item 2: Mixed Mapping with Item-Specific VAT
    const item2 = results.find((r: any) => r.shipmentItemId === 'item-2');
    expect(item2.customsDutyEtb).toBe('0.0000');
    expect(item2.importVatEtb).toBe('750.0000'); // Explicit item-specific VAT
    expect(item2.freightAllocatedEtb).toBe('200.0000');
    expect(item2.otherChargesAllocatedEtb).toBe('200.0000');
    // Excise stays in other charges; it must not inflate the VAT line.
    // Total = 2000 + 4*200 + 2*100 + 750 VAT + 100 excise = 3850
    expect(item2.totalLandedCostEtb).toBe('3850.0000');
    // Per unit = 3850 / 20 = 192.500000
    expect(item2.perUnitLandedCostEtb).toBe('192.5000');

    // Assert Item 5: Perfect math resolution up to 6dp precision
    const item5 = results.find((r: any) => r.shipmentItemId === 'item-5');
    // Total = 5000 + 4*500 + 2*100 = 7200
    expect(item5.totalLandedCostEtb).toBe('7200.0000');
    // Per unit = 7200 / 50 = 144.000000
    expect(item5.perUnitLandedCostEtb).toBe('144.0000');
  });

  it('does not allocate or recompute after landed cost finalisation', async () => {
    dbMock.where.mockResolvedValueOnce([{ isFinalised: true }]);

    await expect(service.computeDraft('ship-final')).rejects.toThrow(
      'Finalised landed costs are locked',
    );
    expect(allocateShipmentMock).not.toHaveBeenCalled();
    expect(dbMock.transaction).not.toHaveBeenCalled();
  });
});
