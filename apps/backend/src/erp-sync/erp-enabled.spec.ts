jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: { EVERY_MINUTE: '* * * * *' },
}));

import { UnauthorizedException } from '@nestjs/common';
import { ApiKeyGuard } from '../auth/guards/api-key.guard';
import { isErpEnabled } from './erp-enabled';
import { InventoryPostingService } from './inventory-posting.service';
import { FinancePostingService } from './finance-posting.service';
import { SyncDispatcher } from './sync-dispatcher.service';

describe('standalone mode (no ERP configured)', () => {
  const saved = {
    base: process.env.ERP_BASE_URL,
    key: process.env.ERP_API_KEY,
  };
  beforeEach(() => {
    delete process.env.ERP_BASE_URL;
    delete process.env.ERP_API_KEY;
  });
  afterAll(() => {
    process.env.ERP_BASE_URL = saved.base;
    process.env.ERP_API_KEY = saved.key;
  });

  it('is enabled only when both the URL and the key are set', () => {
    expect(isErpEnabled({})).toBe(false);
    expect(isErpEnabled({ ERP_BASE_URL: 'https://erp.example.com' })).toBe(
      false,
    );
    expect(isErpEnabled({ ERP_API_KEY: 'k' })).toBe(false);
    expect(isErpEnabled({ ERP_BASE_URL: ' ', ERP_API_KEY: 'k' })).toBe(false);
    expect(
      isErpEnabled({
        ERP_BASE_URL: 'https://erp.example.com',
        ERP_API_KEY: 'k',
      }),
    ).toBe(true);
  });

  it('never touches the database or ERP when posting', async () => {
    const db = new Proxy(
      {},
      {
        get: () => {
          throw new Error('database must not be used');
        },
      },
    );
    const inventory = new InventoryPostingService(db, {} as any, {} as any);
    const finance = new FinancePostingService(
      db,
      {} as any,
      {} as any,
      inventory,
    );
    await expect(inventory.post('grn-1')).resolves.toBeUndefined();
    await expect(
      inventory.postFinalCostAdjustment('grn-1', 'adj-1'),
    ).resolves.toBeUndefined();
    await expect(finance.postGrnJournal('grn-1')).resolves.toBeUndefined();
    await expect(
      finance.postQueuedJournalLog('log-1'),
    ).resolves.toBeUndefined();
    await expect(
      new SyncDispatcher(db, finance, inventory).dispatch(),
    ).resolves.toBeUndefined();
  });

  it('rejects every inbound ERP call because no key exists', () => {
    const guard = new ApiKeyGuard({ get: () => undefined } as any);
    const ctx: any = {
      switchToHttp: () => ({
        getRequest: () => ({ headers: { 'x-api-key': 'default-erp-key' } }),
      }),
    };
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });
});
