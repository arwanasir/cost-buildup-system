import { Injectable, Inject } from '@nestjs/common';
import { and, eq, gte, inArray, lte, ne, sql } from 'drizzle-orm';
import { DRIZZLE } from '@/db/db.token';
import * as schema from '@/db/schema';

@Injectable()
export class DashboardService {
  constructor(@Inject(DRIZZLE) private readonly db: any) {}

  async getSummary() {
    const today = new Date().toISOString().slice(0, 10);
    const through30Days = new Date();
    through30Days.setUTCDate(through30Days.getUTCDate() + 30);
    const lastDay = through30Days.toISOString().slice(0, 10);

    const [pendingPos] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.importPurchaseOrders)
      .where(eq(schema.importPurchaseOrders.status, 'pending_approval'));

    const [expiringLcs] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.lettersOfCredit)
      .where(
        and(
          ne(schema.lettersOfCredit.status, 'settled'),
          gte(schema.lettersOfCredit.expiryDate, today),
          lte(schema.lettersOfCredit.expiryDate, lastDay),
        ),
      );

    const [shipmentsAtCustoms] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.importShipments)
      .where(eq(schema.importShipments.status, 'at_customs'));

    const [registersPendingFinalisation] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.importShipments)
      .where(
        and(
          inArray(schema.importShipments.status, [
            'cleared',
            'partially_received',
            'received',
          ]),
          eq(schema.importShipments.isFinalised, false),
        ),
      );

    const [pendingVariances] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.costVariances)
      .where(eq(schema.costVariances.status, 'pending_approval'));

    const [failedGoodsReceipts] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.goodsReceipts)
      .where(eq(schema.goodsReceipts.status, 'posting_failed'));

    return {
      pendingPurchaseOrders: Number(pendingPos?.count ?? 0),
      expiringLettersOfCredit: Number(expiringLcs?.count ?? 0),
      shipmentsAtCustoms: Number(shipmentsAtCustoms?.count ?? 0),
      registersPendingFinalisation: Number(
        registersPendingFinalisation?.count ?? 0,
      ),
      pendingVariances: Number(pendingVariances?.count ?? 0),
      failedGoodsReceipts: Number(failedGoodsReceipts?.count ?? 0),
    };
  }
}
