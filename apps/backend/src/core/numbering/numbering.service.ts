import { Injectable, Inject } from '@nestjs/common';
import { DRIZZLE, DrizzleDB } from '@/db/db.token';
import * as schema from '@/db/schema';
import { eq } from 'drizzle-orm';
import { sql } from 'drizzle-orm';

export type NumberingType = 'po' | 'shipment' | 'lc' | 'grn';

@Injectable()
export class NumberingService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async generateNextNumber(type: NumberingType): Promise<string> {
    let prefixKey = '';
    let defaultPrefix = '';

    switch (type) {
      case 'po':
        prefixKey = 'po_number_prefix';
        defaultPrefix = 'PO-';
        break;
      case 'shipment':
        prefixKey = 'shipment_number_prefix';
        defaultPrefix = 'SHP-';
        break;
      case 'lc':
        prefixKey = 'lc_number_prefix';
        defaultPrefix = 'LC-';
        break;
      case 'grn':
        prefixKey = 'grn_number_prefix';
        defaultPrefix = 'GRN-';
        break;
    }

    // 1. Next number for this tenant. The counter row belongs to the tenant
    //    (tenant_id fills from the request), so numbering is per customer.
    const res = await this.db.execute(sql`
      INSERT INTO tenant_counters (counter_type, last_value)
      VALUES (${type}, 1)
      ON CONFLICT (tenant_id, counter_type)
      DO UPDATE SET last_value = tenant_counters.last_value + 1
      RETURNING last_value
    `);
    const nextVal = String((res as any).rows[0].last_value);

    // 2. Get prefix configuration from policy_settings
    const setting = await this.db.query.policySettings.findFirst({
      where: eq(schema.policySettings.key, prefixKey),
    });

    const prefix = setting?.valueText || defaultPrefix;

    // 3. Format Number (e.g. PO-00001)
    const padded = nextVal.padStart(5, '0');
    return `${prefix}${padded}`;
  }
}
