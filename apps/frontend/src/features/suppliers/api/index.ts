import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

export interface Supplier {
  id: string;
  name: string;
  country: string | null;
  tin: string | null;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  paymentTerms: string | null;
  defaultCurrency: string;
  leadTimeDays: number;
  isActive: boolean;
  bankAccounts?: BankAccount[];
  createdAt: string;
}

interface FetchSuppliersParams {
  page?: number;
  limit?: number;
  search?: string;
  isActive?: boolean;
}

export const useSuppliers = (params: FetchSuppliersParams = {}) => {
  return useQuery<{ data: Supplier[]; total: number }>({
    queryKey: ['suppliers', params],
    queryFn: async () => {
      const query = new URLSearchParams();
      if (params.page !== undefined)
        query.append('page', params.page.toString());
      if (params.limit !== undefined)
        query.append('limit', params.limit.toString());
      if (params.search) query.append('search', params.search);
      if (params.isActive !== undefined)
        query.append('isActive', params.isActive.toString());

      const res = await api.get(`/suppliers?${query.toString()}`);
      const body = res.data;
      return {
        data: body.data || [],
        total: body.total ?? body.meta?.total ?? body.data?.length ?? 0,
      };
    },
  });
};

export const useCreateSupplier = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Supplier>) => api.post('/suppliers', data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
  });
};

export const useUpdateSupplier = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Supplier> }) =>
      api.patch(`/suppliers/${id}`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
  });
};

export const useDeactivateSupplier = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/suppliers/${id}/deactivate`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
  });
};

export const useReactivateSupplier = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.patch(`/suppliers/${id}/reactivate`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
  });
};

export interface BankAccount {
  id: string;
  bankName: string;
  swift: string | null;
  ibanOrAccount: string;
  currency: string;
  isDefault: boolean;
  isActive?: boolean;
}

export const useAddBankAccount = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      supplierId,
      data,
    }: {
      supplierId: string;
      data: Partial<BankAccount>;
    }) => api.post(`/suppliers/${supplierId}/bank-accounts`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
  });
};

export const useUpdateBankAccount = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      supplierId,
      accountId,
      data,
    }: {
      supplierId: string;
      accountId: string;
      data: Partial<BankAccount>;
    }) =>
      api.patch(`/suppliers/${supplierId}/bank-accounts/${accountId}`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
  });
};

export const useRemoveBankAccount = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      supplierId,
      accountId,
    }: {
      supplierId: string;
      accountId: string;
    }) => api.delete(`/suppliers/${supplierId}/bank-accounts/${accountId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
  });
};

export const useSupplier = (id: string) => {
  return useQuery<Supplier>({
    queryKey: ['suppliers', id],
    queryFn: async () => {
      const res = await api.get(`/suppliers/${id}`);
      return res.data;
    },
    enabled: !!id,
  });
};

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  poDate: string;
  status: string;
  totalAmount: string;
  currency: string;
  createdAt: string;
}

export const useSupplierPurchaseOrders = (id: string, page = 1, limit = 10) => {
  return useQuery<{ data: PurchaseOrder[]; total: number }>({
    queryKey: ['suppliers', id, 'purchase-orders', page, limit],
    queryFn: async () => {
      const res = await api.get(
        `/suppliers/${id}/purchase-orders?page=${page}&limit=${limit}`,
      );
      return res.data;
    },
    enabled: !!id,
  });
};

export interface SupplierPayment {
  id: string;
  supplierId: string;
  supplierBankAccountId: string;
  invoiceReference: string;
  paymentDate: string;
  amount: string;
  currency: string;
  bankPaymentReference: string;
  createdBy: string | null;
  createdAt: string;
  supplier?: {
    id: string;
    name: string;
    supplierCode?: string;
  } | null;
  bankAccount?: {
    id: string;
    bankName: string;
    ibanOrAccount: string;
    swift: string | null;
    currency: string;
  } | null;
  createdByUser?: {
    id: string;
    fullName: string;
    email: string;
  } | null;
}

export interface CreateSupplierPaymentPayload {
  supplierBankAccountId: string;
  invoiceReference: string;
  paymentDate: string;
  amount: number;
  currency: string;
  bankPaymentReference: string;
}

export const useSupplierPayments = (
  supplierId?: string,
  params: { invoiceReference?: string; page?: number; limit?: number } = {},
  enabled = true,
) => {
  return useQuery<{ data: SupplierPayment[]; total: number }>({
    queryKey: ['supplier-payments', supplierId || 'all', params],
    queryFn: async () => {
      const query = new URLSearchParams();
      if (params.invoiceReference?.trim()) {
        query.append('invoiceReference', params.invoiceReference.trim());
      }
      if (params.page !== undefined) {
        query.append('page', String(params.page));
      }
      if (params.limit !== undefined) {
        query.append('limit', String(params.limit));
      }

      const path = supplierId
        ? `/suppliers/${supplierId}/payments`
        : '/suppliers/payments';
      const qs = query.toString();
      const res = await api.get(qs ? `${path}?${qs}` : path);
      const body = res.data;
      return {
        data: body.data || [],
        total: body.total ?? body.meta?.total ?? body.data?.length ?? 0,
      };
    },
    enabled,
  });
};

export const useRecordSupplierPayment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      supplierId,
      data,
    }: {
      supplierId: string;
      data: CreateSupplierPaymentPayload;
    }) => api.post(`/suppliers/${supplierId}/payments`, data),
    onSuccess: (_res, variables) => {
      queryClient.invalidateQueries({ queryKey: ['supplier-payments'] });
      queryClient.invalidateQueries({
        queryKey: ['suppliers', variables.supplierId],
      });
    },
  });
};
