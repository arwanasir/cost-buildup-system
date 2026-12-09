/**
 * The ERP integration is optional. A deployment without an ERP runs the product
 * standalone: landed costs are calculated and kept here, and nothing is posted
 * to an external system. The integration is on only when both settings exist.
 */
export function isErpEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.ERP_BASE_URL?.trim() && env.ERP_API_KEY?.trim());
}

export const ERP_DISABLED_MESSAGE =
  'ERP integration is not configured for this deployment. Costs are kept in this system only.';
