import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

export interface Capabilities {
  erpIntegration: boolean;
}

/**
 * Optional integrations of this deployment. While loading (or if the call
 * fails) the ERP is treated as absent, so ERP controls never flash up.
 */
export const useCapabilities = (): Capabilities => {
  const { data } = useQuery<Capabilities>({
    queryKey: ['system', 'capabilities'],
    queryFn: () => api.get('/system/capabilities').then((res) => res.data),
    staleTime: Infinity,
  });
  return { erpIntegration: data?.erpIntegration ?? false };
};
