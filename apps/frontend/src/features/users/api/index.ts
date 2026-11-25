import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/store/auth.store';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: string;
  roleName?: string;
  permissions?: string[];
  department?: string;
  preferredLanguage?: string;
  telegramChatId?: string | null;
  isActive: boolean;
}

export const useUsers = (options?: { enabled?: boolean }) => {
  return useQuery<User[]>({
    queryKey: ['users'],
    queryFn: async () => {
      const res = await api.get('/users');
      return res.data.data || res.data;
    },
    enabled: options?.enabled ?? true,
  });
};

export const useCreateUser = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => api.post('/users', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
  });
};

export const useUpdateUser = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) =>
      api.patch(`/users/${id}`, data),
    onSuccess: async (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      const { user, accessToken, setPermissions } = useAuthStore.getState();
      if (accessToken && user?.id === id) {
        try {
          const res = await api.get<{
            role?: string;
            roleName?: string;
            permissions?: string[];
          }>('/auth/me');
          setPermissions(
            res.data?.permissions ?? [],
            res.data?.role,
            res.data?.roleName,
          );
        } catch {
          // Keep existing session state if background sync fails
        }
      }
    },
  });
};

export const useResetPassword = () => {
  return useMutation({
    mutationFn: ({ id, newPassword }: { id: string; newPassword: string }) =>
      api.post(`/users/${id}/reset-password`, { newPassword }),
  });
};

export const useDeactivateUser = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post(`/users/${id}/deactivate`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
};
