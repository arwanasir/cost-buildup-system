import { Test, TestingModule } from '@nestjs/testing';
import { LettersOfCreditService } from './letters-of-credit.service';
import { LcStatusService } from './lc-status.service';
import { DRIZZLE } from '@/db/db.token';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BadRequestException } from '@nestjs/common';
import { validate } from 'class-validator';
import { CreateLcDto } from './dto/create-lc.dto';

describe('Letters Of Credit Module Tests', () => {
  let lcService: LettersOfCreditService;
  let statusService: LcStatusService;
  let mockDb: any;
  let mockTx: any;

  beforeEach(async () => {
    mockTx = {
      query: {
        importPurchaseOrders: { findMany: jest.fn() },
        policySettings: { findFirst: jest.fn() },
        lettersOfCredit: { findFirst: jest.fn() },
      },
      insert: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      returning: jest.fn(),
    };

    mockDb = {
      transaction: jest.fn(async (cb) => cb(mockTx)),
      query: {
        lettersOfCredit: {
          findFirst: jest.fn(),
          findMany: jest.fn(),
        },
      },
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      returning: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LettersOfCreditService,
        LcStatusService,
        { provide: DRIZZLE, useValue: mockDb },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
      ],
    }).compile();

    lcService = module.get<LettersOfCreditService>(LettersOfCreditService);
    statusService = module.get<LcStatusService>(LcStatusService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('LettersOfCreditService', () => {
    it('returns LC rows with supplier and linked PO summaries', async () => {
      const rows = [{ id: 'lc1', supplier: { name: 'Supplier' }, pos: [] }];
      mockDb.query.lettersOfCredit.findMany.mockResolvedValue(rows);

      await expect(lcService.findAll({})).resolves.toBe(rows);
      expect(mockDb.query.lettersOfCredit.findMany).toHaveBeenCalledWith({
        where: undefined,
        with: {
          supplier: { columns: { id: true, name: true, country: true } },
          pos: { columns: { id: true, poNumber: true } },
        },
      });
    });

    it('should reject creation if any PO already has an LC (BR08)', async () => {
      mockTx.query.importPurchaseOrders.findMany.mockResolvedValue([
        { id: 'po1', supplierId: 'sup1', status: 'approved', lcId: null },
        {
          id: 'po2',
          supplierId: 'sup1',
          status: 'approved',
          lcId: 'existing-lc-id',
        }, // Fails BR08
      ]);

      const dto = { poIds: ['po1', 'po2'] } as any;

      await expect(lcService.create(dto, 'user1')).rejects.toThrow(
        new BadRequestException(
          'Purchase Order po2 already has an LC attached (BR08)',
        ),
      );
    });

    it('sets linked POs to lc_applied when an LC is created (FR-02.3)', async () => {
      mockTx.query.importPurchaseOrders.findMany.mockResolvedValue([
        { id: 'po1', supplierId: 'sup1', status: 'approved', lcId: null },
      ]);
      mockTx.returning.mockResolvedValue([{ id: 'lc1' }]);

      await lcService.create(
        {
          poIds: ['po1'],
          lcNumber: 'LC-TEST-001',
          issuingBank: 'Demo Bank',
          advisingBank: 'Advising Bank',
          lcType: 'sight',
          amountForeign: 1000,
          currency: 'USD',
          fxRate: 120,
          openingDate: '2026-11-01',
          expiryDate: '2027-02-01',
          lastShipmentDate: '2027-01-01',
          presentationPeriodDays: 21,
          incoterm: 'CIF',
          partialShipmentAllowed: true,
          transhipmentAllowed: false,
        } as any,
        'user1',
      );

      expect(mockTx.set).toHaveBeenCalledWith(
        expect.objectContaining({ lcId: 'lc1', status: 'lc_applied' }),
      );
    });

    it('should validate dates correctly in CreateLcDto (DTO Date Validators)', async () => {
      const dto = new CreateLcDto();
      dto.openingDate = '2026-05-01';
      dto.expiryDate = '2026-04-01'; // Fails: must be after openingDate
      dto.lastShipmentDate = '2026-06-01'; // Fails: must be before expiryDate

      const errors = await validate(dto, { skipMissingProperties: true });
      const expiryError = errors.find((e) => e.property === 'expiryDate');
      const shipmentError = errors.find(
        (e) => e.property === 'lastShipmentDate',
      );

      expect(expiryError?.constraints?.isAfterDate).toBeDefined();
      expect(shipmentError?.constraints?.isBeforeDate).toBeDefined();
    });
  });

  describe('LcStatusService', () => {
    it('should block transition from applied to opened if GM approval is required but missing', async () => {
      mockTx.query.lettersOfCredit.findFirst.mockResolvedValue({
        id: 'lc1',
        status: 'applied',
        amountEtb: '1000000',
        gmApprovedBy: null,
      });

      mockTx.query.policySettings.findFirst.mockResolvedValue({
        valueNumeric: '500000', // threshold is 500k, amount is 1M
      });

      await expect(
        statusService.transition('lc1', 'opened', 'user1'),
      ).rejects.toThrow(
        new BadRequestException(
          'GM Approval is required before opening this LC',
        ),
      );
    });

    it('should allow transition from applied to opened if GM approval is met', async () => {
      mockTx.query.lettersOfCredit.findFirst.mockResolvedValue({
        id: 'lc1',
        status: 'applied',
        amountEtb: '1000000',
        gmApprovedBy: 'gm-user-id', // Approved!
      });

      mockTx.query.policySettings.findFirst.mockResolvedValue({
        valueNumeric: '500000',
      });

      mockTx.returning.mockResolvedValue([{ id: 'lc1', status: 'opened' }]);

      const result = await statusService.transition('lc1', 'opened', 'user1');
      expect(result.status).toBe('opened');
      expect(mockTx.update).toHaveBeenCalled();
    });

    it('should enforce every status transition order (rejecting out-of-order)', async () => {
      mockTx.query.lettersOfCredit.findFirst.mockResolvedValue({
        id: 'lc1',
        status: 'applied', // currently applied
      });

      // Trying to jump to docs_received (invalid)
      await expect(
        statusService.transition('lc1', 'docs_received', 'user1'),
      ).rejects.toThrow(
        /Invalid status transition from applied to docs_received/,
      );
    });

    it('should allow every valid status transition order', async () => {
      // We can just verify ALLOWED_TRANSITIONS logic via unit test wrapper
      const validTransitions = [
        { from: 'applied', to: 'opened' },
        { from: 'opened', to: 'advised' },
        { from: 'advised', to: 'docs_submitted' },
        { from: 'docs_submitted', to: 'docs_received' },
        { from: 'docs_received', to: 'docs_checked' },
        { from: 'docs_checked', to: 'accepted' },
        { from: 'accepted', to: 'payment_authorised' },
        { from: 'payment_authorised', to: 'settled' },
      ];

      for (const t of validTransitions) {
        mockTx.query.lettersOfCredit.findFirst.mockResolvedValueOnce({
          id: 'lc_test',
          status: t.from,
          amountEtb: '100', // bypass GM gate
          gmApprovedBy: null,
        });
        mockTx.query.policySettings.findFirst.mockResolvedValueOnce({
          valueNumeric: '500',
        });
        mockTx.returning.mockResolvedValueOnce([
          { id: 'lc_test', status: t.to },
        ]);

        const result = await statusService.transition('lc_test', t.to, 'user1');
        expect(result.status).toBe(t.to);
      }
    });

    it('blocks direct status transition to amended and requires amendment fee to advance from amended', async () => {
      mockTx.query.lettersOfCredit.findFirst.mockResolvedValueOnce({
        id: 'lc1',
        status: 'opened',
      });
      await expect(
        statusService.transition('lc1', 'amended', 'user1'),
      ).rejects.toThrow(BadRequestException);

      mockTx.query.lettersOfCredit.findFirst.mockResolvedValueOnce({
        id: 'lc1',
        status: 'amended',
      });
      mockTx.query.lcAmendments = {
        findMany: jest.fn().mockResolvedValueOnce([{ id: 'amd-1' }]),
      };
      mockTx.query.lcBankCharges = {
        findMany: jest.fn().mockResolvedValueOnce([]),
      };

      await expect(
        statusService.transition('lc1', 'docs_submitted', 'user1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('forbids transitioning backward from amended to advised', async () => {
      mockTx.query.lettersOfCredit.findFirst.mockResolvedValueOnce({
        id: 'lc1',
        status: 'amended',
      });

      await expect(
        statusService.transition('lc1', 'advised', 'user1'),
      ).rejects.toThrow(/Invalid status transition from amended to advised/);
    });

    it('blocks advancing to docs_submitted unless all required docs are marked as received', async () => {
      mockTx.query.lettersOfCredit.findFirst.mockResolvedValueOnce({
        id: 'lc1',
        status: 'advised',
      });
      mockTx.query.lcRequiredDocuments = {
        findMany: jest.fn().mockResolvedValueOnce([
          { id: 'doc-1', isRequired: true, isReceived: false, objectKey: null },
        ]),
      };

      await expect(
        statusService.transition('lc1', 'docs_submitted', 'user1'),
      ).rejects.toThrow(BadRequestException);

      mockTx.query.lettersOfCredit.findFirst.mockResolvedValueOnce({
        id: 'lc1',
        status: 'advised',
      });
      mockTx.query.lcRequiredDocuments = {
        findMany: jest.fn().mockResolvedValueOnce([
          {
            id: 'doc-1',
            isRequired: true,
            isReceived: true,
            objectKey: null,
          },
        ]),
      };
      mockTx.returning.mockResolvedValueOnce([
        { id: 'lc1', status: 'docs_submitted' },
      ]);

      const updated = await statusService.transition(
        'lc1',
        'docs_submitted',
        'user1',
      );
      expect(updated.status).toBe('docs_submitted');
    });

    it('saves discrepancyNotes when transitioning to discrepancies_found', async () => {
      mockTx.query.lettersOfCredit.findFirst.mockResolvedValueOnce({
        id: 'lc1',
        status: 'docs_checked',
      });
      mockTx.query.lcRequiredDocuments = {
        findMany: jest.fn().mockResolvedValueOnce([
          {
            id: 'doc-1',
            isRequired: true,
            isReceived: true,
            objectKey: 'letters-of-credit/lc1/bl/file.pdf',
          },
        ]),
      };
      mockTx.returning.mockResolvedValueOnce([
        {
          id: 'lc1',
          status: 'discrepancies_found',
          discrepancyNotes: 'Late presentation',
        },
      ]);

      await statusService.transition(
        'lc1',
        'discrepancies_found',
        'user1',
        'Late presentation',
      );
      expect(mockTx.set).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'discrepancies_found',
          discrepancyNotes: 'Late presentation',
        }),
      );
    });
  });

  describe('LC Amendment Fee, Bank Charges & Document Guards', () => {
    it('rejects amend() without a positive amendmentFeeEtb', async () => {
      mockTx.query.lettersOfCredit.findFirst.mockResolvedValueOnce({
        id: 'lc1',
        status: 'opened',
      });
      mockTx.query.lcAmendments = {
        findMany: jest.fn().mockResolvedValueOnce([]),
      };

      await expect(
        lcService.amend(
          'lc1',
          { description: 'Extend expiry' } as any,
          'user1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects re-amending an LC that was already amended or already has an amendment fee', async () => {
      mockTx.query.lettersOfCredit.findFirst.mockResolvedValueOnce({
        id: 'lc1',
        status: 'amended',
      });
      await expect(
        lcService.amend(
          'lc1',
          { description: 'Second amend', amendmentFeeEtb: 500 } as any,
          'user1',
        ),
      ).rejects.toThrow(/already been amended/i);

      mockTx.query.lettersOfCredit.findFirst.mockResolvedValueOnce({
        id: 'lc1',
        status: 'advised',
      });
      mockTx.query.lcAmendments = {
        findMany: jest.fn().mockResolvedValueOnce([{ id: 'amd-1' }]),
      };
      await expect(
        lcService.amend(
          'lc1',
          { description: 'Second amend', amendmentFeeEtb: 500 } as any,
          'user1',
        ),
      ).rejects.toThrow(/already been amended/i);

      mockTx.query.lettersOfCredit.findFirst.mockResolvedValueOnce({
        id: 'lc1',
        status: 'advised',
      });
      mockTx.query.lcAmendments = {
        findMany: jest.fn().mockResolvedValueOnce([]),
      };
      mockTx.query.lcBankCharges = {
        findMany: jest.fn().mockResolvedValueOnce([
          { id: 'chg-1', chargeType: 'amendment_fee', amountEtb: '1000.0000' },
        ]),
      };
      await expect(
        lcService.amend(
          'lc1',
          { description: 'Duplicate fee amend', amendmentFeeEtb: 500 } as any,
          'user1',
        ),
      ).rejects.toThrow(/amendment fee has already been recorded/i);
    });

    it('rejects adding amendment_fee through general bank charges', async () => {
      await expect(
        lcService.addCharge(
          'lc1',
          {
            chargeType: 'amendment_fee' as any,
            amountEtb: 500,
            chargeDate: '2026-11-29',
          },
          'user1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects adding a duplicate bank charge type on the same LC', async () => {
      mockTx.query.lettersOfCredit.findFirst.mockResolvedValueOnce({
        id: 'lc1',
        issuingBank: 'CBE',
      });
      mockTx.query.lcBankCharges = {
        findMany: jest.fn().mockResolvedValueOnce([
          { id: 'chg-1', chargeType: 'opening_fee', amountEtb: '1000.0000' },
        ]),
      };

      await expect(
        lcService.addCharge(
          'lc1',
          {
            chargeType: 'opening_fee' as any,
            amountEtb: 500,
            chargeDate: '2026-11-29',
          },
          'user1',
        ),
      ).rejects.toThrow(/already been recorded for this LC/i);
    });

    it('allows marking a document received directly via switch without requiring LC upload', async () => {
      mockDb.query.lcRequiredDocuments = {
        findFirst: jest.fn().mockResolvedValueOnce({
          id: 'doc-1',
          lcId: 'lc1',
          objectKey: null,
        }),
      };
      mockDb.returning.mockResolvedValueOnce([
        { id: 'doc-1', lcId: 'lc1', isReceived: true },
      ]);

      const updated = await lcService.markDocumentReceived('lc1', 'doc-1', true);
      expect(updated.isReceived).toBe(true);
    });
  });
});
