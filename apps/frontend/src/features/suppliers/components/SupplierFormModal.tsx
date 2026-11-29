import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useForm, useFieldArray, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  type Supplier,
  useCreateSupplier,
  useUpdateSupplier,
  useAddBankAccount,
  useUpdateBankAccount,
  useRemoveBankAccount,
} from '../api';
import { Modal, Button, Input, Select, FormError } from '@/components/ui';
import { api } from '@/lib/api-client';

const CURRENCIES = [
  { label: 'USD', value: 'USD' },
  { label: 'EUR', value: 'EUR' },
  { label: 'GBP', value: 'GBP' },
  { label: 'CNY', value: 'CNY' },
  { label: 'AED', value: 'AED' },
  { label: 'ETB', value: 'ETB' },
];

const bankAccountSchema = z.object({
  id: z.string().optional(), // Existing accounts will have this
  bankName: z.string().trim().min(2, 'Bank name is required'),
  swift: z.string().optional(),
  ibanOrAccount: z.string().trim().min(5, 'IBAN/Account is required'),
  currency: z.string().length(3),
  isDefault: z.boolean().optional(),
});

const supplierSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  country: z.string().optional(),
  tin: z.string().optional(),
  contactPerson: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email('Invalid email address').optional().or(z.literal('')),
  paymentTerms: z.string().optional(),
  defaultCurrency: z.string().min(3).max(3),
  leadTimeDays: z.number().min(0),
  bankAccounts: z.array(bankAccountSchema).optional(),
});

type SupplierFormData = z.infer<typeof supplierSchema>;

interface Props {
  isOpen: boolean;
  onClose: () => void;
  supplier: Supplier | null; // null if creating new
}

export function SupplierFormModal({ isOpen, onClose, supplier }: Props) {
  const localize = useUiText();
  const queryClient = useQueryClient();
  const createMutation = useCreateSupplier();
  const updateMutation = useUpdateSupplier();

  const addBankMutation = useAddBankAccount();
  const updateBankMutation = useUpdateBankAccount();
  const removeBankMutation = useRemoveBankAccount();

  const [activeTab, setActiveTab] = useState<'details' | 'banking'>('details');
  const [submitError, setSubmitError] = useState<unknown>(null);
  const loadedAccountIdsRef = useRef<string[]>([]);
  const createdSupplierIdRef = useRef<string | null>(null);
  const isDirtyRef = useRef(false);

  const clearSubmissionErrors = useCallback(() => {
    setSubmitError(null);
    createMutation.reset();
    updateMutation.reset();
    addBankMutation.reset();
    updateBankMutation.reset();
    removeBankMutation.reset();
  }, [
    createMutation,
    updateMutation,
    addBankMutation,
    updateBankMutation,
    removeBankMutation,
  ]);

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isDirty },
  } = useForm<SupplierFormData>({
    resolver: zodResolver(supplierSchema),
    defaultValues: {
      bankAccounts: [],
    },
  });

  isDirtyRef.current = isDirty;

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'bankAccounts',
  });

  const handleClose = () => {
    setActiveTab('details');
    createdSupplierIdRef.current = null;
    clearSubmissionErrors();
    onClose();
  };

  // Fetch full supplier details (including bank accounts) when opening or switching suppliers
  useEffect(() => {
    if (!isOpen) {
      setActiveTab('details');
      createdSupplierIdRef.current = null;
      clearSubmissionErrors();
      return;
    }

    setActiveTab('details');
    createdSupplierIdRef.current = supplier?.id || null;
    clearSubmissionErrors();

    if (!supplier) {
      loadedAccountIdsRef.current = [];
      reset({
        name: '',
        country: '',
        tin: '',
        contactPerson: '',
        phone: '',
        email: '',
        paymentTerms: 'LC at Sight',
        defaultCurrency: 'USD',
        leadTimeDays: 30,
        bankAccounts: [],
      });
      return;
    }

    let isCancelled = false;
    const mapAccounts = (accounts?: any[]) =>
      (accounts || [])
        .filter((b: any) => b.isActive !== false)
        .map((b: any) => ({
          id: b.id,
          bankName: b.bankName || '',
          swift: b.swift || '',
          ibanOrAccount: b.ibanOrAccount || '',
          currency: b.currency || 'USD',
          isDefault: Boolean(b.isDefault),
        }));

    const initialAccounts = mapAccounts(supplier.bankAccounts);
    loadedAccountIdsRef.current = initialAccounts
      .map((a) => a.id)
      .filter((id): id is string => Boolean(id));

    const toFormValues = (s: any, accounts: ReturnType<typeof mapAccounts>) => ({
      name: s.name || '',
      country: s.country || '',
      tin: s.tin || '',
      contactPerson: s.contactPerson || '',
      phone: s.phone || '',
      email: s.email || '',
      paymentTerms: s.paymentTerms || '',
      defaultCurrency: s.defaultCurrency || 'USD',
      leadTimeDays: Number(s.leadTimeDays ?? 30),
      bankAccounts: accounts,
    });

    const initialFormValues = toFormValues(supplier, initialAccounts);
    reset(initialFormValues);

    api
      .get(`/suppliers/${supplier.id}`)
      .then((res) => {
        if (isCancelled || isDirtyRef.current) return;
        const fullData = res.data;
        const mappedAccounts = mapAccounts(fullData.bankAccounts);
        loadedAccountIdsRef.current = mappedAccounts
          .map((a) => a.id)
          .filter((id): id is string => Boolean(id));

        const fetchedFormValues = toFormValues(fullData, mappedAccounts);
        if (
          JSON.stringify(fetchedFormValues) !==
          JSON.stringify(initialFormValues)
        ) {
          reset(fetchedFormValues);
        }
      })
      .catch((err) => {
        if (!isCancelled) {
          console.error('Failed to load supplier details', err);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [supplier, isOpen, reset]);

  const onInvalid = (formErrors: FieldErrors<SupplierFormData>) => {
    const hasCoreError = Boolean(
      formErrors.name ||
        formErrors.country ||
        formErrors.tin ||
        formErrors.contactPerson ||
        formErrors.phone ||
        formErrors.email ||
        formErrors.paymentTerms ||
        formErrors.defaultCurrency ||
        formErrors.leadTimeDays,
    );
    if (hasCoreError) {
      setActiveTab('details');
    } else if (formErrors.bankAccounts) {
      setActiveTab('banking');
    }
  };

  const onSubmit = async (formData: SupplierFormData) => {
    setSubmitError(null);
    const { bankAccounts, ...rawCoreData } = formData;
    const coreData = {
      name: rawCoreData.name.trim(),
      country: rawCoreData.country?.trim() || undefined,
      tin: rawCoreData.tin?.trim() || undefined,
      contactPerson: rawCoreData.contactPerson?.trim() || undefined,
      phone: rawCoreData.phone?.trim() || undefined,
      email: rawCoreData.email?.trim() || undefined,
      paymentTerms: rawCoreData.paymentTerms?.trim() || undefined,
      defaultCurrency: rawCoreData.defaultCurrency,
      leadTimeDays: Number(rawCoreData.leadTimeDays ?? 0),
    };

    try {
      let supplierId = supplier?.id || createdSupplierIdRef.current || undefined;

      // 1. Save Core Details
      if (supplierId) {
        await updateMutation.mutateAsync({ id: supplierId, data: coreData });
      } else {
        const res = await createMutation.mutateAsync(coreData);
        supplierId = res.data.id;
        createdSupplierIdRef.current = supplierId || null;
      }

      // 2. Sync Bank Accounts
      if (supplierId) {
        const submittedAccounts = bankAccounts || [];

        // Add or Update (strip `id` so UpdateBankAccountDto doesn't reject non-whitelisted properties)
        for (const account of submittedAccounts) {
          const accountPayload = {
            bankName: account.bankName.trim(),
            swift: account.swift?.trim() || undefined,
            ibanOrAccount: account.ibanOrAccount.trim(),
            currency: account.currency,
            isDefault: Boolean(account.isDefault),
          };

          if (account.id) {
            await updateBankMutation.mutateAsync({
              supplierId,
              accountId: account.id,
              data: accountPayload,
            });
          } else {
            await addBankMutation.mutateAsync({
              supplierId,
              data: accountPayload,
            });
          }
        }

        // Delete removed
        if (supplier) {
          const submittedIds = new Set(
            submittedAccounts.map((a) => a.id).filter(Boolean),
          );
          for (const existingId of loadedAccountIdsRef.current) {
            if (!submittedIds.has(existingId)) {
              await removeBankMutation.mutateAsync({
                supplierId,
                accountId: existingId,
              });
            }
          }
        }

        await queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      }

      handleClose();
    } catch (err) {
      setSubmitError(err);
      console.error('Failed to save supplier', err);
    }
  };

  const tabs: Array<{ id: 'details' | 'banking'; label: string }> = [
    { id: 'details', label: 'Supplier Details' },
    { id: 'banking', label: 'Bank Accounts' },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={supplier ? 'Edit Supplier' : 'Add New Supplier'}
      size="xl"
    >
      <div className="mb-6 border-b border-gray-200">
        <nav className="-mb-px flex space-x-8">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`${
                activeTab === tab.id
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
              } whitespace-nowrap border-b-2 py-4 px-1 text-sm font-medium`}
            >
              {localize(tab.label)}
              {tab.id === 'banking' && fields.length > 0 && (
                <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  {fields.length}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      <form
        onSubmit={handleSubmit(onSubmit, onInvalid)}
        onChange={clearSubmissionErrors}
        className="space-y-4"
      >
        <FormError
          error={
            submitError ||
            createMutation.error ||
            updateMutation.error ||
            addBankMutation.error ||
            updateBankMutation.error ||
            removeBankMutation.error
          }
        />

        <div
          className={
            activeTab === 'details'
              ? 'grid grid-cols-1 sm:grid-cols-2 gap-4'
              : 'hidden'
          }
        >
          <Input
            label={localize('Supplier Name *')}
            {...register('name')}
            error={errors.name?.message}
          />
          <Input
            label={localize('Country')}
            {...register('country')}
            error={errors.country?.message}
          />
          <Input
            label={localize('TIN')}
            {...register('tin')}
            error={errors.tin?.message}
          />
          <Input
            label={localize('Contact Person')}
            {...register('contactPerson')}
            error={errors.contactPerson?.message}
          />
          <Input
            label={localize('Email Address')}
            type="email"
            {...register('email')}
            error={errors.email?.message}
          />
          <Input
            label={localize('Phone Number')}
            {...register('phone')}
            error={errors.phone?.message}
          />
          <Input
            label={localize('Payment Terms')}
            {...register('paymentTerms')}
            error={errors.paymentTerms?.message}
            placeholder={localize('e.g. LC at Sight')}
          />
          <Select
            label={localize('Default Currency *')}
            options={CURRENCIES}
            {...register('defaultCurrency')}
            error={errors.defaultCurrency?.message}
          />
          <Input
            label={localize('Lead Time (Days) *')}
            type="number"
            {...register('leadTimeDays', { valueAsNumber: true })}
            error={errors.leadTimeDays?.message}
          />
        </div>

        <div className={activeTab === 'banking' ? 'space-y-4' : 'hidden'}>
          <div className="flex justify-between items-center mb-4">
            <h4 className="text-sm font-medium text-gray-900">
              <LocalizedText
                text={'\n                Manage Banking Instructions\n              '}
              />
            </h4>
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                append({
                  bankName: '',
                  swift: '',
                  ibanOrAccount: '',
                  currency: 'USD',
                  isDefault: false,
                })
              }
            >
              <LocalizedText
                text={'\n                + Add Bank Account\n              '}
              />
            </Button>
          </div>

          {fields.length === 0 ? (
            <p className="text-sm text-gray-500 italic text-center py-4 border rounded-md bg-gray-50">
              <LocalizedText
                text={'\n                No bank accounts added yet.\n              '}
              />
            </p>
          ) : (
            <div className="space-y-4 max-h-[400px] overflow-y-auto pr-2">
              {fields.map((field, index) => {
                const accountCurrency = watch(
                  `bankAccounts.${index}.currency`,
                );
                return (
                  <div
                    key={field.id}
                    className="relative bg-gray-50 border border-gray-200 rounded-md p-4"
                  >
                    <button
                      type="button"
                      onClick={() => remove(index)}
                      className="absolute top-2 right-2 text-red-500 hover:text-red-700 p-1"
                      title="Remove Account"
                    >
                      ✕
                    </button>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
                      <Input
                        label="Bank Name *"
                        {...register(`bankAccounts.${index}.bankName`)}
                        error={errors.bankAccounts?.[index]?.bankName?.message}
                      />
                      <Input
                        label="SWIFT / BIC"
                        {...register(`bankAccounts.${index}.swift`)}
                      />
                      <Input
                        label="IBAN / Account Number *"
                        {...register(`bankAccounts.${index}.ibanOrAccount`)}
                        error={
                          errors.bankAccounts?.[index]?.ibanOrAccount?.message
                        }
                      />
                      <Select
                        label="Currency *"
                        options={CURRENCIES}
                        {...register(`bankAccounts.${index}.currency`)}
                        error={errors.bankAccounts?.[index]?.currency?.message}
                      />

                      <div className="sm:col-span-2 flex items-center gap-2 mt-2">
                        <input
                          type="checkbox"
                          id={`default-bank-${index}`}
                          {...register(`bankAccounts.${index}.isDefault`)}
                          className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                        />
                        <label
                          htmlFor={`default-bank-${index}`}
                          className="text-sm font-medium text-gray-700"
                        >
                          <LocalizedText
                            text={
                              '\n                          Set as default account for'
                            }
                          />
                          <LocalizedText text={' '} />
                          {CURRENCIES.find((c) => c.value === accountCurrency)
                            ?.label || 'this currency'}
                        </label>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-8 pt-5 border-t border-gray-200 sm:flex sm:flex-row-reverse">
          <Button
            type="submit"
            isLoading={
              createMutation.isPending ||
              updateMutation.isPending ||
              addBankMutation.isPending ||
              updateBankMutation.isPending ||
              removeBankMutation.isPending
            }
            className="w-full sm:ml-3 sm:w-auto"
          >
            <LocalizedText
              text={supplier ? 'Save Supplier & Accounts' : 'Create Supplier'}
            />
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={handleClose}
            className="mt-3 w-full sm:mt-0 sm:w-auto"
          >
            <LocalizedText text={'\n            Cancel\n          '} />
          </Button>
        </div>
      </form>
    </Modal>
  );
}
