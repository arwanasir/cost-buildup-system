import { GoodsReceiptsService } from './goods-receipts.service';
import * as schema from '@/db/schema';

/**
 * FR-09.3 / BR06: confirming a GRN recomputes landed cost inside the same
 * transaction. If that fails the confirmation must roll back and nothing
 * downstream (notifications, ERP posting) may run.
 */
function buildHarness(computeDraft: jest.Mock) {
  const rows = new Map<unknown, any[]>([
    [
      schema.goodsReceipts,
      [{ id: 'grn-1', status: 'draft', shipmentId: 'ship-1', poId: 'po-1' }],
    ],
    [schema.importShipments, [{ id: 'ship-1', isFinalised: false }]],
    [
      schema.goodsReceiptItems,
      [
        {
          id: 'gi-1',
          grnId: 'grn-1',
          shipmentItemId: 'si-1',
          acceptedQuantity: '10',
          rejectedQuantity: '0',
        },
      ],
    ],
    [
      schema.shipmentItems,
      [{ id: 'si-1', poLineId: 'pl-1', shippedQuantity: '10' }],
    ],
    [
      schema.poLines,
      [{ id: 'pl-1', poId: 'po-1', quantity: '10', receivedQuantity: '0' }],
    ],
    [schema.importLandedCostResults, []],
  ]);

  const writes: string[] = [];
  const tx: any = {
    select: () => {
      let joined = false;
      let table: unknown;
      const chain: any = {
        from: (t: unknown) => {
          table = t;
          return chain;
        },
        innerJoin: () => {
          joined = true;
          return chain;
        },
        where: async () =>
          joined
            ? (rows.get(table) ?? []).map((r) => ({
                goods_receipt_items: r,
              }))
            : (rows.get(table) ?? []),
      };
      return chain;
    },
    update: () => ({
      set: () => ({
        where: async () => {
          writes.push('update');
        },
      }),
    }),
    insert: () => ({ values: async () => undefined }),
  };

  let rolledBack = false;
  const db = {
    transaction: async (cb: (t: any) => Promise<unknown>) => {
      try {
        return await cb(tx);
      } catch (err) {
        rolledBack = true;
        throw err;
      }
    },
  };

  const notifyRoles = jest.fn();
  const inventoryPost = jest.fn();
  const financePost = jest.fn();
  const service = new GoodsReceiptsService(
    db as any,
    {} as any,
    { computeDraft } as any,
    { post: inventoryPost } as any,
    { postGrnJournal: financePost } as any,
    { generateNextNumber: jest.fn() } as any,
    { notifyRoles, create: jest.fn() } as any,
  );
  return {
    service,
    notifyRoles,
    inventoryPost,
    financePost,
    wasRolledBack: () => rolledBack,
  };
}

describe('GoodsReceiptsService.confirmGrn rollback', () => {
  it('rolls back and posts nothing when the landed cost recompute fails', async () => {
    const computeDraft = jest.fn().mockRejectedValue(new Error('boom'));
    const h = buildHarness(computeDraft);

    await expect(h.service.confirmGrn('grn-1', 'user-1')).rejects.toThrow(
      'boom',
    );

    expect(computeDraft).toHaveBeenCalledWith('ship-1', expect.anything());
    expect(h.wasRolledBack()).toBe(true);
    expect(h.notifyRoles).not.toHaveBeenCalled();
    expect(h.inventoryPost).not.toHaveBeenCalled();
    expect(h.financePost).not.toHaveBeenCalled();
  });

  it('rolls back when no landed cost exists for a received item', async () => {
    const h = buildHarness(jest.fn().mockResolvedValue(undefined));

    await expect(h.service.confirmGrn('grn-1', 'user-1')).rejects.toThrow(
      /No landed cost/,
    );
    expect(h.wasRolledBack()).toBe(true);
    expect(h.inventoryPost).not.toHaveBeenCalled();
  });
});
