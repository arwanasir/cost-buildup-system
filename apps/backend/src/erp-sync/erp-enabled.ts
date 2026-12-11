import {
  currentTenantId,
  DEFAULT_TENANT_ID,
  isMultiTenant,
} from '@/tenancy/tenant-context';

/**
 * The ERP integration is optional. A deployment without an ERP runs the product
 * standalone: landed costs are calculated and kept here, and nothing is posted
 * to an external system. The integration is on only when both settings exist.
 *
 * The ERP settings belong to the operator's own deployment, so in a multi-tenant
 * installation only the default tenant uses them. Every other company runs
 * standalone until per-company ERP connections exist.
 */
export function isErpEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (isMultiTenant(env) && currentTenantId() !== DEFAULT_TENANT_ID) {
    return false;
  }
  return Boolean(env.ERP_BASE_URL?.trim() && env.ERP_API_KEY?.trim());
}

export const ERP_DISABLED_MESSAGE =
  'ERP integration is not configured for this deployment. Costs are kept in this system only.';
