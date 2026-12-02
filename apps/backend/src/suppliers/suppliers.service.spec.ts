import { Test, TestingModule } from '@nestjs/testing';
import { SuppliersService } from './suppliers.service';
import { DRIZZLE } from '@/db/db.token';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

describe('SuppliersService', () => {
  let service: SuppliersService;
  let db: any;

  const returningInsertMock = jest.fn();
  const valuesInsertMock = jest
    .fn()
    .mockReturnValue({ returning: returningInsertMock });
  const insertMock = jest.fn().mockReturnValue({ values: valuesInsertMock });

  const returningUpdateMock = jest.fn();
  const whereUpdateMock = jest
    .fn()
    .mockReturnValue({ returning: returningUpdateMock });
  const setUpdateMock = jest.fn().mockReturnValue({ where: whereUpdateMock });
  const updateMock = jest.fn().mockReturnValue({ set: setUpdateMock });

  const whereSelectMock = jest.fn();
  const fromSelectMock = jest
    .fn()
    .mockReturnValue({ where: whereSelectMock });
  const selectMock = jest.fn().mockReturnValue({ from: fromSelectMock });

  const mockDb = {
    query: {
      suppliers: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
      },
      suppliersBankAccounts: {
        findFirst: jest.fn(),
      },
      supplierPayments: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
      },
    },
    insert: insertMock,
    update: updateMock,
    select: selectMock,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SuppliersService,
        {
          provide: DRIZZLE,
          useValue: mockDb,
        },
      ],
    }).compile();

    service = module.get<SuppliersService>(SuppliersService);
    db = module.get(DRIZZLE);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should successfully create a supplier', async () => {
      db.query.suppliers.findFirst.mockResolvedValue(null);
      returningInsertMock.mockResolvedValue([
        { id: 'sup-1', name: 'Test Supplier' },
      ]);

      const result = await service.create(
        {
          name: 'Test Supplier',
          tin: '123456789',
          defaultCurrency: 'USD',
          leadTimeDays: 10,
          email: 'test@sup.com',
        } as any,
        'user-1',
      );

      expect(db.query.suppliers.findFirst).toHaveBeenCalled();
      expect(insertMock).toHaveBeenCalled();
      expect(result).toEqual({ id: 'sup-1', name: 'Test Supplier' });
    });

    it('should throw ConflictException if TIN already exists', async () => {
      db.query.suppliers.findFirst.mockResolvedValue({
        id: 'sup-1',
        tin: '123456789',
      });

      await expect(
        service.create(
          {
            name: 'Another Supplier',
            tin: '123456789',
            defaultCurrency: 'USD',
            leadTimeDays: 5,
          } as any,
          'user-1',
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('findAll', () => {
    it('should return suppliers with pagination and metadata', async () => {
      db.query.suppliers.findMany.mockResolvedValue([{ id: 'sup-1' }]);

      const result = await service.findAll(1, 10, undefined, true);
      expect(result).toEqual({
        data: [{ id: 'sup-1' }],
        meta: { page: 1, limit: 10 },
      });
      expect(db.query.suppliers.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 10, offset: 0 }),
      );
    });

    it('should filter out inactive suppliers when isActive=true', async () => {
      db.query.suppliers.findMany.mockResolvedValue([{ id: 'active-sup' }]);

      await service.findAll(1, 10, undefined, true);

      expect(db.query.suppliers.findMany).toHaveBeenCalled();
      const callArg = db.query.suppliers.findMany.mock.calls[0][0];
      expect(callArg.where).toBeDefined();
    });
  });

  describe('recordPayment & findSupplierPayments', () => {
    const supplierId = '11111111-1111-4111-8111-111111111111';
    const otherSupplierId = '22222222-2222-4222-8222-222222222222';
    const usdAccountId = '33333333-3333-4333-8333-333333333333';
    const eurAccountId = '44444444-4444-4444-8444-444444444444';
    const otherSupplierAccountId = '55555555-5555-4555-8555-555555555555';

    it('records payment against matching supplier bank account & currency with 4-decimal amount and audit fields', async () => {
      db.query.suppliers.findFirst.mockResolvedValue({
        id: supplierId,
        name: 'Global Steel Ltd',
        bankAccounts: [
          { id: usdAccountId, supplierId, currency: 'USD', bankName: 'Citibank' },
          { id: eurAccountId, supplierId, currency: 'EUR', bankName: 'Deutsche Bank' },
        ],
      });
      db.query.suppliersBankAccounts.findFirst.mockResolvedValue({
        id: eurAccountId,
        supplierId,
        currency: 'EUR',
        bankName: 'Deutsche Bank',
        ibanOrAccount: 'DE89370400440532013000',
      });
      returningInsertMock.mockResolvedValue([
        {
          id: 'pay-1',
          supplierId,
          supplierBankAccountId: eurAccountId,
          invoiceReference: 'INV-2026-01',
          paymentDate: '2026-12-01',
          amount: '1250.5000',
          currency: 'EUR',
          bankPaymentReference: 'FT-EUR-9001',
          createdBy: 'finance-user-1',
        },
      ]);
      db.query.supplierPayments.findFirst.mockResolvedValue({
        id: 'pay-1',
        supplierId,
        supplierBankAccountId: eurAccountId,
        invoiceReference: 'INV-2026-01',
        paymentDate: '2026-12-01',
        amount: '1250.5000',
        currency: 'EUR',
        bankPaymentReference: 'FT-EUR-9001',
        createdBy: 'finance-user-1',
        createdAt: '2026-12-01T10:00:00.000Z',
        bankAccount: {
          id: eurAccountId,
          bankName: 'Deutsche Bank',
          ibanOrAccount: 'DE89370400440532013000',
          swift: 'DEUTDEFF',
          currency: 'EUR',
        },
        createdByUser: {
          id: 'finance-user-1',
          fullName: 'Finance Officer',
          email: 'finance.officer@company.com',
        },
      });

      const result = await service.recordPayment(
        supplierId,
        {
          supplierBankAccountId: eurAccountId,
          invoiceReference: 'INV-2026-01',
          paymentDate: '2026-12-01',
          amount: 1250.5,
          currency: 'eur',
          bankPaymentReference: 'FT-EUR-9001',
        },
        'finance-user-1',
      );

      expect(valuesInsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          supplierId,
          supplierBankAccountId: eurAccountId,
          invoiceReference: 'INV-2026-01',
          paymentDate: '2026-12-01',
          amount: '1250.5000',
          currency: 'EUR',
          bankPaymentReference: 'FT-EUR-9001',
          createdBy: 'finance-user-1',
          updatedBy: 'finance-user-1',
        }),
      );
      expect(result.bankPaymentReference).toBe('FT-EUR-9001');
      expect((result as any).bankAccount?.currency).toBe('EUR');
    });

    it('supports multiple partial payment records for the same invoice reference', async () => {
      db.query.suppliers.findFirst.mockResolvedValue({ id: supplierId });
      db.query.suppliersBankAccounts.findFirst.mockResolvedValue({
        id: usdAccountId,
        supplierId,
        currency: 'USD',
      });
      returningInsertMock
        .mockResolvedValueOnce([{ id: 'pay-part-1', amount: '500.0000' }])
        .mockResolvedValueOnce([{ id: 'pay-part-2', amount: '700.0000' }]);
      db.query.supplierPayments.findFirst
        .mockResolvedValueOnce({
          id: 'pay-part-1',
          invoiceReference: 'INV-PARTIAL-01',
          amount: '500.0000',
        })
        .mockResolvedValueOnce({
          id: 'pay-part-2',
          invoiceReference: 'INV-PARTIAL-01',
          amount: '700.0000',
        });

      const first = await service.recordPayment(
        supplierId,
        {
          supplierBankAccountId: usdAccountId,
          invoiceReference: 'INV-PARTIAL-01',
          paymentDate: '2026-12-01',
          amount: 500,
          currency: 'USD',
          bankPaymentReference: 'TT-1',
        },
        'finance-user-1',
      );
      const second = await service.recordPayment(
        supplierId,
        {
          supplierBankAccountId: usdAccountId,
          invoiceReference: 'INV-PARTIAL-01',
          paymentDate: '2026-12-02',
          amount: 700,
          currency: 'USD',
          bankPaymentReference: 'TT-2',
        },
        'finance-user-1',
      );

      expect(first.id).toBe('pay-part-1');
      expect(second.id).toBe('pay-part-2');
      expect(insertMock).toHaveBeenCalledTimes(2);
    });

    it('rejects a bank account belonging to a different supplier', async () => {
      db.query.suppliers.findFirst.mockResolvedValue({ id: supplierId });
      db.query.suppliersBankAccounts.findFirst.mockResolvedValue({
        id: otherSupplierAccountId,
        supplierId: otherSupplierId,
        currency: 'USD',
      });

      await expect(
        service.recordPayment(
          supplierId,
          {
            supplierBankAccountId: otherSupplierAccountId,
            invoiceReference: 'INV-1',
            paymentDate: '2026-12-01',
            amount: 100,
            currency: 'USD',
            bankPaymentReference: 'REF-1',
          },
          'finance-user-1',
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'Selected bank account does not belong to this supplier',
        ),
      );
      expect(insertMock).not.toHaveBeenCalled();
    });

    it('rejects a currency mismatch between payment currency and bank account currency', async () => {
      db.query.suppliers.findFirst.mockResolvedValue({ id: supplierId });
      db.query.suppliersBankAccounts.findFirst.mockResolvedValue({
        id: eurAccountId,
        supplierId,
        currency: 'EUR',
      });

      await expect(
        service.recordPayment(
          supplierId,
          {
            supplierBankAccountId: eurAccountId,
            invoiceReference: 'INV-2',
            paymentDate: '2026-12-01',
            amount: 250,
            currency: 'USD',
            bankPaymentReference: 'REF-2',
          },
          'finance-user-1',
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'Bank account currency (EUR) does not match payment currency (USD)',
        ),
      );
      expect(insertMock).not.toHaveBeenCalled();
    });

    it.each([0, -50, -0.0001])(
      'rejects zero or negative payment amount: %s',
      async (invalidAmount) => {
        db.query.suppliers.findFirst.mockResolvedValue({ id: supplierId });

        await expect(
          service.recordPayment(
            supplierId,
            {
              supplierBankAccountId: usdAccountId,
              invoiceReference: 'INV-3',
              paymentDate: '2026-12-01',
              amount: invalidAmount,
              currency: 'USD',
              bankPaymentReference: 'REF-3',
            },
            'finance-user-1',
          ),
        ).rejects.toThrow(BadRequestException);
        expect(insertMock).not.toHaveBeenCalled();
      },
    );

    it('throws NotFoundException when bank account does not exist', async () => {
      db.query.suppliers.findFirst.mockResolvedValue({ id: supplierId });
      db.query.suppliersBankAccounts.findFirst.mockResolvedValue(null);

      await expect(
        service.recordPayment(
          supplierId,
          {
            supplierBankAccountId: usdAccountId,
            invoiceReference: 'INV-4',
            paymentDate: '2026-12-01',
            amount: 100,
            currency: 'USD',
            bankPaymentReference: 'REF-4',
          },
          'finance-user-1',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lists recorded payments for a supplier', async () => {
      db.query.suppliers.findFirst.mockResolvedValue({ id: supplierId });
      whereSelectMock.mockResolvedValue([{ count: 1 }]);
      db.query.supplierPayments.findMany.mockResolvedValue([
        {
          id: 'pay-1',
          supplierId,
          invoiceReference: 'INV-1',
          amount: '100.0000',
          currency: 'USD',
          bankPaymentReference: 'FT-1',
        },
      ]);

      const result = await service.findSupplierPayments(supplierId);

      expect(result.total).toBe(1);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].bankPaymentReference).toBe('FT-1');
    });
  });
});
