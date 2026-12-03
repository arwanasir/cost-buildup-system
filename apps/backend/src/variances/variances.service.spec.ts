import { Test, TestingModule } from '@nestjs/testing';
import { VariancesService } from './variances.service';
import { DRIZZLE } from '@/db/db.token';
import { NotificationsService } from '@/notifications/notifications.service';

describe('VariancesService - Evaluate', () => {
  let service: VariancesService;
  let insertedRows: any;
  let insertedNotifications: any;
  const notificationsMock = { create: jest.fn(), notifyRoles: jest.fn() };
  let existingVarianceRows: any[];
  let linkRows: any[];
  let extraPos: any[];

  beforeEach(async () => {
    insertedRows = null;
    insertedNotifications = null;
    notificationsMock.notifyRoles.mockClear();
    existingVarianceRows = [];
    linkRows = [];
    extraPos = [];

    class MockDb {
      transaction(cb: any) {
        return cb(this);
      }
      select() {
        return {
          from: (table: any) => {
            // Check the internal Drizzle table name symbol or fallback
            const t =
              table[Symbol.for('drizzle:Name')] ||
              table.name ||
              table.toString();
            const qb = {
              where: () => qb,
              then: (resolve: any) => {
                if (t === 'import_shipments')
                  return resolve([
                    { id: 'ship-1', poId: 'po-1', shipmentNumber: 'SHP-999' },
                  ]);
                if (t === 'shipment_purchase_orders') return resolve(linkRows);
                if (t === 'import_purchase_orders' && extraPos.length)
                  return resolve(extraPos);
                if (t === 'import_purchase_orders')
                  return resolve([
                    {
                      id: 'po-1',
                      totalValueForeign: '1000',
                      fxRate: '50',
                      estimatedFreightEtb: '20000',
                      estimatedDutyEtb: '20000',
                      estimatedInsuranceEtb: '5000',
                      estimatedOtherChargesEtb: '5000',
                    },
                  ]);
                if (t === 'commercial_invoices')
                  return resolve([
                    {
                      shipmentId: 'ship-1',
                      totalForeign: '1030',
                      fxRate: '50',
                    },
                  ]);
                if (t === 'policy_settings')
                  return resolve([
                    { key: 'variance_threshold_pct', valueNumeric: '2.0' },
                  ]);
                if (t === 'cost_categories')
                  return resolve([
                    { id: 'cat-f', code: 'FREIGHT' },
                    { id: 'cat-d', code: 'CUSTOMS_DUTY' },
                    { id: 'cat-o', code: 'OTHER' },
                    { id: 'cat-vat', code: 'VAT' },
                    { id: 'cat-excise', code: 'EXCISE' },
                  ]);
                if (t === 'cost_variances')
                  return resolve(existingVarianceRows);
                if (t === 'import_cost_entries')
                  return resolve([
                    {
                      costCategoryId: 'cat-f',
                      amountEtb: '22500',
                      isEstimated: false,
                    },
                    {
                      costCategoryId: 'cat-d',
                      amountEtb: '20000',
                      isEstimated: false,
                    },
                    {
                      costCategoryId: 'cat-o',
                      amountEtb: '10000',
                      isEstimated: false,
                    },
                    {
                      costCategoryId: 'cat-vat',
                      amountEtb: '7500',
                      isEstimated: false,
                    },
                    {
                      costCategoryId: 'cat-excise',
                      amountEtb: '20000',
                      isEstimated: false,
                    },
                  ]);
                if (t === 'users')
                  return resolve([{ id: 'fm-1', role: 'finance_manager' }]);
                return resolve([]);
              },
            };
            return qb;
          },
        };
      }
      delete() {
        return { where: () => ({ then: (r: any) => r([]) }) };
      }
      insert(table: any) {
        return {
          values: (vals: any) => {
            const qb = {
              returning: () => {
                insertedRows = vals;
                return { then: (r: any) => r(vals) };
              },
              then: (r: any) => {
                const t = table[Symbol.for('drizzle:Name')] || table.name;
                if (t === 'notifications') {
                  insertedNotifications = vals;
                } else if (!insertedRows) {
                  insertedRows = vals;
                }
                return r(vals);
              },
            };
            return qb;
          },
        };
      }
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
      {
        provide: NotificationsService,
        useValue: notificationsMock,
      },
        VariancesService,
        { provide: DRIZZLE, useValue: new MockDb() },
      ],
    }).compile();

    service = module.get<VariancesService>(VariancesService);
  });

  it('defers variance evaluation until the commercial invoice is uploaded', async () => {
    const dbMock: any = {
      transaction: (callback: (tx: any) => unknown) => callback(dbMock),
      select: () => ({
        from: (table: any) => ({
          where: () => {
            const tableName = table[Symbol.for('drizzle:Name')];
            if (tableName === 'import_shipments') {
              return Promise.resolve([
                { id: 'ship-before-ci', poId: 'po-before-ci' },
              ]);
            }
            if (tableName === 'import_purchase_orders') {
              return Promise.resolve([{ id: 'po-before-ci' }]);
            }
            if (tableName === 'commercial_invoices') {
              return Promise.resolve([]);
            }
            return Promise.resolve([]);
          },
        }),
      }),
    };

    const serviceWithoutInvoice = new VariancesService(dbMock, {
      notifyRoles: jest.fn(),
      create: jest.fn(),
    } as any);
    await expect(
      serviceWithoutInvoice.evaluate('ship-before-ci'),
    ).resolves.toEqual([]);
  });

  it('should compute exact variances, auto-approve 1.5% and pend 2.5% into 5 distinct categories', async () => {
    // Math Setup:
    // Total Estimated Landed Cost = 100,000 ETB
    // Price Est: 50,000 (1000 USD * 50 FX). Act: 51,500 (1030 USD * 50 FX) => Variance +1500 ETB (1.5%) -> Auto Approved
    // Exchange Est: 51,500 (1030 * 50). Act: 51,500 (1030 * 50) => Variance 0 ETB (0%) -> Auto Approved
    // Freight Est: 20,000. Act: 22,500 => Variance +2500 ETB (2.5%) -> Pending Approval
    // Duty Est: 20,000. Act: 20,000 => Variance 0 ETB (0%) -> Auto Approved
    // Other Est: 10,000 (5000+5000). Act: 10,000 => Variance 0 ETB (0%) -> Auto Approved

    await service.evaluate('ship-1');

    expect(insertedRows).toHaveLength(5);

    const priceVar = insertedRows.find((r: any) => r.varianceType === 'price');
    expect(priceVar.estimatedEtb).toBe('50000.0000');
    expect(priceVar.actualEtb).toBe('51500.0000');
    expect(priceVar.varianceEtb).toBe('1500.0000');
    expect(priceVar.variancePct).toBe('1.500000');
    expect(priceVar.status).toBe('auto_approved');

    const exchangeVar = insertedRows.find(
      (r: any) => r.varianceType === 'exchange_rate',
    );
    expect(exchangeVar.varianceEtb).toBe('0.0000');
    expect(exchangeVar.variancePct).toBe('0.000000');
    expect(exchangeVar.status).toBe('auto_approved');

    const freightVar = insertedRows.find(
      (r: any) => r.varianceType === 'freight',
    );
    expect(freightVar.estimatedEtb).toBe('20000.0000');
    expect(freightVar.actualEtb).toBe('22500.0000');
    expect(freightVar.varianceEtb).toBe('2500.0000');
    expect(freightVar.variancePct).toBe('2.500000');
    expect(freightVar.status).toBe('pending_approval');

    const dutyVar = insertedRows.find((r: any) => r.varianceType === 'duty');
    expect(dutyVar.varianceEtb).toBe('0.0000');
    expect(dutyVar.status).toBe('auto_approved');

    const otherVar = insertedRows.find((r: any) => r.varianceType === 'other');
    expect(otherVar.varianceEtb).toBe('0.0000');
    expect(otherVar.status).toBe('auto_approved');

    // Notifications checks
    // Alerts now go through NotificationsService (in-app + email + Telegram).
    expect(notificationsMock.notifyRoles).toHaveBeenCalledTimes(1);
    const [type, entity, params] = notificationsMock.notifyRoles.mock.calls[0];
    expect(type).toBe('variance');
    expect(entity.type).toBe('import_shipment');
    expect(params.amount).toContain('more than 2');
    expect(params.amount).toContain('freight');
  });

  it('preserves an existing approval when recalculated amounts are unchanged', async () => {
    existingVarianceRows = [
      {
        id: 'variance-freight',
        varianceType: 'freight',
        estimatedEtb: '20000.0000',
        actualEtb: '22500.0000',
        status: 'approved',
        approverId: 'fm-1',
        decidedAt: '2026-10-30T12:00:00.000Z',
        comment: 'Reviewed against carrier invoice',
      },
    ];

    await service.evaluate('ship-1');

    const freightVariance = insertedRows.find(
      (row: any) => row.varianceType === 'freight',
    );
    expect(freightVariance).toMatchObject({
      id: 'variance-freight',
      status: 'approved',
      approverId: 'fm-1',
      comment: 'Reviewed against carrier invoice',
    });
  });

  it('sums estimates across every PO linked to a multi-PO shipment', async () => {
    const base = {
      estimatedFreightEtb: '10000',
      estimatedDutyEtb: '10000',
      estimatedInsuranceEtb: '0',
      estimatedOtherChargesEtb: '0',
    };
    linkRows = [{ poId: 'po-1' }, { poId: 'po-2' }];
    extraPos = [
      { id: 'po-1', totalValueForeign: '600', fxRate: '50', ...base },
      { id: 'po-2', totalValueForeign: '400', fxRate: '50', ...base },
    ];

    await service.evaluate('ship-1');

    const price = insertedRows.find((r: any) => r.varianceType === 'price');
    // 1000 USD across both POs x 50, actual 1030 USD x 50.
    expect(price.estimatedEtb).toBe('50000.0000');
    expect(price.actualEtb).toBe('51500.0000');
    const freight = insertedRows.find((r: any) => r.varianceType === 'freight');
    expect(freight.estimatedEtb).toBe('20000.0000');
  });
});
