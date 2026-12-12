import { costCategories, policySettings } from '../schema';

/** Starting data every company gets: cost categories and policy settings. */
export const INITIAL_COST_CATEGORIES = [
  {
    code: 'FOB',
    name: 'Free on Board Value',
    description: 'Base purchase price of goods from foreign vendor',
    defaultAllocationMethod: 'by_value',
    isMandatory: true,
  },
  {
    code: 'FREIGHT',
    name: 'International Freight',
    description:
      'Sea, air, or land transportation charges from origin to port of entry',
    defaultAllocationMethod: 'by_weight',
    isMandatory: true,
  },
  {
    code: 'INSURANCE',
    name: 'Marine/Transit Insurance',
    description: 'Insurance coverage during transit',
    defaultAllocationMethod: 'by_value',
    isMandatory: true,
  },
  {
    code: 'CUSTOMS_DUTY',
    name: 'Customs Duty',
    description: 'Basic customs duty applied at port of entry',
    defaultAllocationMethod: 'by_value',
    isMandatory: false,
  },
  {
    code: 'EXCISE',
    name: 'Excise Tax',
    description: 'Excise duty on specific commodities',
    defaultAllocationMethod: 'by_value',
    isMandatory: false,
  },
  {
    code: 'VAT',
    name: 'Value Added Tax (VAT)',
    description: 'Import VAT assessed by customs authority',
    defaultAllocationMethod: 'by_value',
    isMandatory: false,
  },
  {
    code: 'SURTAX',
    name: 'Surtax',
    description: 'Import surtax levied on specific goods',
    defaultAllocationMethod: 'by_value',
    isMandatory: false,
  },
  {
    code: 'PORT_HANDLING',
    name: 'Port & Terminal Handling (ESLSE/DP World)',
    description: 'Port storage, stevedoring, and container handling charges',
    defaultAllocationMethod: 'by_weight',
    isMandatory: false,
  },
  {
    code: 'STORAGE',
    name: 'Storage and Demurrage',
    description: 'Port or terminal storage and demurrage charges',
    defaultAllocationMethod: 'by_value',
    isMandatory: false,
  },
  {
    code: 'DEMURRAGE',
    name: 'Demurrage',
    description: 'Charges for delayed container or cargo handling',
    defaultAllocationMethod: 'by_value',
    isMandatory: false,
  },
  {
    code: 'CLEARING',
    name: 'Customs Clearing Agent Fee',
    description: 'Local customs broker/clearing agent service fees',
    defaultAllocationMethod: 'equal_split',
    isMandatory: false,
  },
  {
    code: 'INLAND_TRANSPORT',
    name: 'Inland Transport & Logistics',
    description: 'Haulage from Djibouti/Mojo dry port to destination warehouse',
    defaultAllocationMethod: 'by_weight',
    isMandatory: false,
  },
  {
    code: 'BANK_CHARGES',
    name: 'Bank & LC Opening Charges',
    description: 'Letter of Credit opening, amendment, and SWIFT charges',
    defaultAllocationMethod: 'by_value',
    isMandatory: false,
  },
  {
    code: 'OTHER',
    name: 'Other Import Costs',
    description:
      'Other import-related charges not covered by a listed category',
    defaultAllocationMethod: 'by_value',
    isMandatory: false,
  },
] as const;

/**
 * Policy settings keys MUST match exactly what each domain service queries.
 * All keys are snake_case to align with database conventions and service lookups.
 *
 * Services and the keys they query:
 *  - variances.service.ts           → variance_threshold_pct
 *  - fx-tolerance.service.ts        → fx_tolerance_pct
 *  - commercial-invoices.service.ts → ci_price_variance_pct
 *  - goods-receipts.service.ts      → ci_price_variance_pct
 *  - landed-cost/finalisation-guard → ci_price_variance_pct
 *  - approval-routing.service.ts    → po_approval_threshold_1, po_approval_threshold_2
 *  - lc-status.service.ts           → lc_gm_threshold
 *  - duty-payments.service.ts       → duty_payment_tolerance_pct
 */
export const DEFAULT_POLICY_SETTINGS = [
  // Variance & tolerance thresholds
  { key: 'variance_threshold_pct', valueNumeric: '2.00' },
  { key: 'fx_tolerance_pct', valueNumeric: '5.00' },
  { key: 'ci_price_variance_pct', valueNumeric: '5.00' },
  { key: 'duty_payment_tolerance_pct', valueNumeric: '1.00' },

  // PO approval tiered thresholds (ETB amounts)
  { key: 'po_approval_threshold_1', valueNumeric: '10000.00' },
  { key: 'po_approval_threshold_2', valueNumeric: '50000.00' },

  // LC approval threshold for General Manager review (ETB)
  { key: 'lc_gm_threshold', valueNumeric: '100000.00' },

  // Document number prefixes
  { key: 'po_number_prefix', valueText: 'PO' },
  { key: 'shipment_number_prefix', valueText: 'SHP' },
  { key: 'grn_number_prefix', valueText: 'GRN-' },
  { key: 'lc_number_prefix', valueText: 'LC' },
  { key: 'claim_number_prefix', valueText: 'CLM' },

  // System defaults
  { key: 'default_currency', valueText: 'ETB' },
];

/**
 * Gives the tenant the db handle is scoped to its own copy of the starting
 * data. Safe to repeat.
 */
export async function seedTenantDefaults(db: any): Promise<void> {
  for (const category of INITIAL_COST_CATEGORIES) {
    await db
      .insert(costCategories)
      .values(category)
      .onConflictDoNothing({
        target: [costCategories.tenantId, costCategories.code],
      });
  }
  await db
    .insert(policySettings)
    .values(DEFAULT_POLICY_SETTINGS)
    .onConflictDoNothing({
      target: [policySettings.tenantId, policySettings.key],
    });
}
