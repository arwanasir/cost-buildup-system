import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/store/auth.store';

export interface PermissionCatalogItem {
  code: string;
  module: string;
  label: string;
  description: string;
}

export interface RoleItem {
  code: string;
  name: string;
  description?: string | null;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
  createdAt?: string;
  updatedAt?: string;
}

async function syncCurrentUserSessionIfAffected(affectedRoleCode?: string) {
  const { user, accessToken, setPermissions } = useAuthStore.getState();
  if (!accessToken || !user) return;
  if (affectedRoleCode && user.role !== affectedRoleCode) return;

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

export const usePermissionCatalog = () => {
  return useQuery<PermissionCatalogItem[]>({
    queryKey: ['permissions', 'catalog'],
    queryFn: async () => {
      const res = await api.get('/permissions');
      return Array.isArray(res.data) ? res.data : (res.data?.data ?? []);
    },
  });
};

export const useRoles = () => {
  return useQuery<RoleItem[]>({
    queryKey: ['roles'],
    queryFn: async () => {
      const res = await api.get('/roles');
      return Array.isArray(res.data) ? res.data : (res.data?.data ?? []);
    },
  });
};

export const useCreateRole = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      name: string;
      code?: string;
      description?: string;
      permissions: string[];
    }) => api.post('/roles', payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
  });
};

export const useUpdateRole = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      code,
      data,
    }: {
      code: string;
      data: { name?: string; description?: string; permissions?: string[] };
    }) => api.patch(`/roles/${code}`, data),
    onSuccess: async (_, { code }) => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      await syncCurrentUserSessionIfAffected(code);
    },
  });
};

export const useUpdateRolePermissions = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      code,
      permissions,
    }: {
      code: string;
      permissions: string[];
    }) => api.put(`/roles/${code}/permissions`, { permissions }),
    onSuccess: async (_, { code }) => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      await syncCurrentUserSessionIfAffected(code);
    },
  });
};

export const useDeleteRole = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => api.delete(`/roles/${code}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
  });
};
