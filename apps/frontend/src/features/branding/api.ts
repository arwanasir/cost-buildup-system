import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

export interface Branding {
  productName: string;
  name: string | null;
  logoUrl: string | null;
  primaryColor: string | null;
  level: 'none' | 'logo' | 'full';
}

const unwrap = (res: any): Branding => res.data?.data ?? res.data;

export const useBranding = () =>
  useQuery<Branding>({
    queryKey: ['branding'],
    queryFn: async () => unwrap(await api.get('/branding')),
    staleTime: 5 * 60 * 1000,
  });

const useBrandingMutation = <T>(fn: (v: T) => Promise<any>) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: T) => unwrap(await fn(v)),
    onSuccess: (data) => qc.setQueryData(['branding'], data),
  });
};

export const useUpdateBranding = () =>
  useBrandingMutation(
    (v: { name?: string | null; primaryColor?: string | null }) =>
      api.put('/branding', v),
  );

export const useUploadLogo = () =>
  useBrandingMutation((file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post('/branding/logo', form);
  });

export const useRemoveLogo = () =>
  useBrandingMutation((_: void) => api.delete('/branding/logo'));
