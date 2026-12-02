import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

export interface Setting {
  id: string;
  key: string;
  valueNumeric: string | null;
  valueText: string | null;
  description: string;
}

export const useSettings = () => {
  return useQuery<Setting[]>({
    queryKey: ['settings'],
    queryFn: async () => {
      const res = await api.get('/settings');
      return res.data.data || res.data;
    },
  });
};

export const useUpdateSetting = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      key,
      valueNumeric,
      valueText,
    }: {
      key: string;
      valueNumeric?: number;
      valueText?: string;
    }) => api.patch(`/settings/${key}`, { valueNumeric, valueText }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings'] }),
  });
};

/**
 * Reads a numeric policy setting (e.g. 'fx_tolerance_pct'). Users without the
 * settings permission, or a failed request, fall back to the SRS default; the
 * backend always enforces the configured value regardless.
 */
export const usePolicyNumber = (key: string, fallback: number): number => {
  const { data } = useQuery<Setting[]>({
    queryKey: ['settings'],
    queryFn: async () => {
      const res = await api.get('/settings');
      return res.data.data || res.data;
    },
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const raw = data?.find((s) => s.key === key)?.valueNumeric;
  const parsed = raw == null ? NaN : parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
};
