import { Test, TestingModule } from '@nestjs/testing';
import { CommercialInvoicesService } from './commercial-invoices.service';
import { DRIZZLE } from '@/db/db.token';
import { NotificationsService } from '@/notifications/notifications.service';
import { EventEmitter2 } from '@nestjs/event-emitter';

const notificationsMock = { create: jest.fn(), notifyRoles: jest.fn() };

describe('CommercialInvoicesService', () => {
  let service: CommercialInvoicesService;
  let mockTx: any;
  let mockDb: any;
  let valuesMock: jest.Mock;
  let deleteWhereMock: jest.Mock;
  let updateSetMock: jest.Mock;

  beforeEach(async () => {
    jest.clearAllMocks();

    valuesMock = jest.fn().mockReturnValue({
      returning: jest.fn().mockResolvedValue([{ id: 'ci-1' }]),
    });
    deleteWhereMock = jest.fn().mockResolvedValue(true);
    updateSetMock = jest.fn().mockReturnValue({
      where: jest.fn().mockReturnValue({
        returning: jest
          .fn()
          .mockResolvedValue([
            { id: 'ci-1', acknowledgedAt: new Date().toISOString() },
          ]),
      }),
    });

    mockTx = {
      query: {
        importShipments: { findFirst: jest.fn() },
        shipmentItems: { findMany: jest.fn() },
        poLines: { findMany: jest.fn() },
        costCategories: { findFirst: jest.fn() },
        policySettings: { findFirst: jest.fn() },
        users: { findMany: jest.fn() },
      },
      insert: jest.fn(() => ({ values: valuesMock })),
      delete: jest.fn(() => ({ where: deleteWhereMock })),
      update: jest.fn(() => ({ set: updateSetMock })),
    };

    mockDb = {
      transaction: jest.fn((cb) => cb(mockTx)),
      update: mockTx.update,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
      {
        provide: NotificationsService,
        useValue: notificationsMock,
      },
        CommercialInvoicesService,
        { provide: DRIZZLE, useValue: mockDb },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
      ],
    }).compile();

    service = module.get<CommercialInvoicesService>(CommercialInvoicesService);
  });

  const setupMockData = () => {
    mockTx.query.importShipments.findFirst.mockResolvedValue({
      id: 'shp-1',
      supplierId: 'sup-1',
    });
    // PO Line expected = 100 qty * $10 = $1000
    mockTx.query.poLines.findMany.mockResolvedValue([
      { id: 'line-1', unitPrice: '10' },
    ]);
    mockTx.query.shipmentItems.findMany.mockResolvedValue([
      { id: 'item-1', poLineId: 'line-1', shippedQuantity: '100' },
    ]);
    mockTx.query.costCategories.findFirst.mockResolvedValue({
      id: 'fob-cat',
      code: 'FOB',
    });
    // Policy threshold is 5%
    mockTx.query.policySettings.findFirst.mockResolvedValue({
      key: 'ci_price_variance_pct',
      valueNumeric: '5',
    });
    mockTx.query.users.findMany.mockResolvedValue([{ id: 'mgr-1' }]);
  };

  describe('create() BR11 & Actual Costs', () => {
    it('updates the invoice base without creating a duplicate FOB cost and auto-acknowledges a 4% variance', async () => {
      setupMockData();

      const dto = {
        invoiceNumber: 'INV-001',
        invoiceDate: '2026-01-01',
        currency: 'USD',
        fxRate: 120, // To ETB
        items: [{ shipmentItemId: 'item-1', ciUnitPrice: 10.4 }], // $1040 total. Variance = (1040-1000)/1000 = 4%
      };

      await service.create('shp-1', dto);

      expect(mockTx.delete).not.toHaveBeenCalled();
      expect(
        valuesMock.mock.calls.some(
          (call) =>
            Array.isArray(call[0]) &&
            call[0].some((entry: any) => entry.source === 'commercial_invoice'),
        ),
      ).toBe(false);

      // Verify BR11 - 4% is under 5% threshold
      const ciHeaderCall = valuesMock.mock.calls.find(
        (call) =>
          !Array.isArray(call[0]) && call[0]?.invoiceNumber === 'INV-001',
      );
      expect(ciHeaderCall).toBeDefined();
      const ciHeader = ciHeaderCall[0];
      expect(ciHeader.priceVariancePct).toBe('4');
      expect(ciHeader.acknowledgedAt).not.toBeNull(); // Auto-acknowledged

      // Verify no notifications fired
      expect(notificationsMock.notifyRoles).not.toHaveBeenCalled();
    });

    it('should block GRN (null acknowledge) and fire BR11 alert for a 6% variance', async () => {
      setupMockData();

      const dto = {
        invoiceNumber: 'INV-002',
        invoiceDate: '2026-01-01',
        currency: 'USD',
        fxRate: 120,
        items: [{ shipmentItemId: 'item-1', ciUnitPrice: 10.6 }], // $1060 total. Variance = (1060-1000)/1000 = 6%
      };

      await service.create('shp-1', dto);

      // 1. Verify BR11 - 6% exceeds 5% threshold
      const ciHeaderCall = valuesMock.mock.calls.find(
        (call) =>
          !Array.isArray(call[0]) && call[0]?.invoiceNumber === 'INV-002',
      );
      expect(ciHeaderCall).toBeDefined();
      expect(ciHeaderCall[0].priceVariancePct).toBe('6');
      expect(ciHeaderCall[0].acknowledgedAt).toBeNull(); // GRN BLOCKED

      // 2. Verify notifications fired
      expect(notificationsMock.notifyRoles).toHaveBeenCalledWith(
        'price_variance',
        expect.objectContaining({ type: 'commercial_invoices' }),
        expect.objectContaining({
          entityName: expect.stringContaining('INV-002'),
        }),
      );
    });
  });

  describe('acknowledgeVariance()', () => {
    it('should set acknowledgedAt and clear the GRN block', async () => {
      await service.acknowledgeVariance('ci-1', 'mgr-1');

      expect(updateSetMock).toHaveBeenCalledWith(
        expect.objectContaining({
          varianceAcknowledgedBy: 'mgr-1',
        }),
      );
      // Check that acknowledgedAt was set
      const setCallArg = updateSetMock.mock.calls[0][0];
      expect(setCallArg.acknowledgedAt).toBeDefined();
      expect(setCallArg.acknowledgedAt).not.toBeNull();
    });
  });
});
