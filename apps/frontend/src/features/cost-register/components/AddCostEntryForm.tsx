import { usePolicyNumber } from '@/features/settings/api';
import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Decimal from 'decimal.js';
import { Modal, Input, Button, Select } from '@/components/ui';
import { useCreateCostEntry, type CostEntry } from '../api';
import { useCostCategories } from '@/features/cost-categories/api';
import { useLatestExchangeRate } from '@/features/exchange-rates/api';

const formSchema = z.object({
  costCategoryId: z.string().min(1, 'Category is required'),
  costSubcategory: z.string().optional(),
  providerName: z.string().min(1, 'Provider name is required'),
  invoiceNumber: z.string().min(1, 'Invoice number is required'),
  invoiceDate: z.string().min(1, 'Invoice date is required'),
  currency: z.string().min(1, 'Currency is required'),
  amountForeign: z.number().positive('Amount must be greater than zero'),
  fxRate: z.number().positive('FX Rate must be greater than zero'),
  allocationMethod: z.string().min(1, 'Allocation method is required'),
  isEstimated: z.boolean(),
  includedInInvoice: z.boolean().optional(),
  attachment: z.string().optional(),
});

type FormData = z.infer<typeof formSchema>;

export function AddCostEntryForm({
  isOpen,
  onClose,
  shipmentId,
  existingEntries = [],
}: {
  isOpen: boolean;
  onClose: () => void;
  shipmentId: string;
  existingEntries?: CostEntry[];
}) {
  const localize = useUiText();
  const { data: categories } = useCostCategories();
  const createMutation = useCreateCostEntry();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      costCategoryId: '',
      costSubcategory: '',
      providerName: '',
      invoiceNumber: '',
      invoiceDate: new Date().toISOString().split('T')[0],
      currency: 'ETB',
      amountForeign: 0,
      fxRate: 1.0,
      allocationMethod: 'by_value',
      isEstimated: false,
      includedInInvoice: false,
      attachment: '',
    },
  });

  const selectedCategoryId = form.watch('costCategoryId');
  const isInsuranceCategory =
    categories?.find((c) => c.id === selectedCategoryId)?.code === 'INSURANCE';

  useEffect(() => {
    if (isOpen) {
      setSubmitError(null);
      form.reset({
        costCategoryId: '',
        costSubcategory: '',
        providerName: '',
        invoiceNumber: '',
        invoiceDate: new Date().toISOString().split('T')[0],
        currency: 'ETB',
        amountForeign: 0,
        fxRate: 1.0,
        allocationMethod: 'by_value',
        isEstimated: false,
        includedInInvoice: false,
        attachment: '',
      });
    }
  }, [isOpen, form]);

  const currency = form.watch('currency');
  const fxRate = form.watch('fxRate');
  const amountForeign = form.watch('amountForeign');

  // Sync allocation method based on category selection
  useEffect(() => {
    if (selectedCategoryId && categories) {
      const cat = categories.find((c) => c.id === selectedCategoryId);
      if (cat?.defaultAllocationMethod) {
        form.setValue('allocationMethod', cat.defaultAllocationMethod);
      }
    }
  }, [selectedCategoryId, categories, form]);

  // Sync FX rate based on NBE
  const { data: nbeRate } = useLatestExchangeRate(currency);

  useEffect(() => {
    if (currency === 'ETB') {
      form.setValue('fxRate', 1.0);
    } else if (nbeRate?.rate) {
      form.setValue('fxRate', parseFloat(nbeRate.rate));
    }
  }, [currency, nbeRate, form]);

  // Out of tolerance warning (policy fx_tolerance_pct, default 5%)
  const fxTolerancePct = usePolicyNumber('fx_tolerance_pct', 5);
  const showFxWarning = useMemo(() => {
    if (currency === 'ETB' || !nbeRate?.rate) return false;
    const nbeVal = parseFloat(nbeRate.rate);
    const diffPercent = Math.abs((fxRate - nbeVal) / nbeVal);
    return diffPercent > fxTolerancePct / 100;
  }, [fxRate, nbeRate, currency, fxTolerancePct]);

  // Computed ETB using exact Decimal math
  const computedEtb = useMemo(() => {
    try {
      return new Decimal(amountForeign || 0)
        .times(new Decimal(fxRate || 1))
        .toNumber();
    } catch {
      return 0;
    }
  }, [amountForeign, fxRate]);

  const activeEntries = useMemo(
    () =>
      existingEntries.filter(
        (e) => !e.reversedByEntryId && !e.reversesEntryId,
      ),
    [existingEntries],
  );

  const blockedCategoryReasonById = useMemo(() => {
    const map = new Map<string, string>();
    const catCodeById = new Map(
      (categories || []).map((c) => [c.id, c.code]),
    );
    activeEntries.forEach((e) => {
      const code = e.costCategory?.code || catCodeById.get(e.costCategoryId);
      if (e.source === 'lc_bank_charge') {
        map.set(e.costCategoryId, 'Synced from LC');
      } else if (e.source === 'customs') {
        map.set(e.costCategoryId, 'Synced from Customs');
      } else if (!e.isEstimated && code !== 'OTHER') {
        map.set(e.costCategoryId, 'Already Added');
      }
    });
    return map;
  }, [activeEntries, categories]);

  const onSubmit = async (data: FormData) => {
    setSubmitError(null);
    const blockedReason = blockedCategoryReasonById.get(data.costCategoryId);
    if (blockedReason) {
      setSubmitError(
        localize(
          `This cost category cannot be added twice (${blockedReason}).`,
        ),
      );
      return;
    }

    const normInv = data.invoiceNumber.trim().toLowerCase();
    const dupInvoice = activeEntries.some(
      (e) =>
        e.costCategoryId === data.costCategoryId &&
        (e.invoiceNumber || '').trim().toLowerCase() === normInv,
    );
    if (dupInvoice) {
      setSubmitError(
        localize(
          'A cost entry with this category and invoice number already exists for this shipment.',
        ),
      );
      return;
    }

    try {
      await createMutation.mutateAsync({
        id: shipmentId,
        data: {
          ...data,
          includedInInvoice: isInsuranceCategory
            ? Boolean(data.includedInInvoice)
            : false,
          amountEtb: computedEtb,
        },
        file: attachmentFile,
      });
      setAttachmentFile(null);
      form.reset();
      onClose();
    } catch (e: any) {
      const msg =
        e.response?.data?.message || e.message || 'Failed to save cost entry';
      setSubmitError(Array.isArray(msg) ? msg.join(', ') : msg);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={localize('Add Cost Entry')}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {submitError}
          </div>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Select
            label={localize('Cost Category *')}
            options={[
              { label: '-- Select Cost Category --', value: '' },
              ...(categories
                ?.filter((c) => c.code !== 'FOB' && c.isActive !== false)
                .map((c) => {
                  const reason = blockedCategoryReasonById.get(c.id);
                  return {
                    label: reason
                      ? `${localize(c.name)} (${localize(reason)})`
                      : localize(c.name),
                    value: c.id,
                    disabled: Boolean(reason),
                    translate: false,
                  };
                }) || []),
            ]}
            {...form.register('costCategoryId')}
            error={form.formState.errors.costCategoryId?.message}
          />
          <Input
            label={localize('Subcategory (Optional)')}
            {...form.register('costSubcategory')}
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input
            label={localize('Provider Name *')}
            {...form.register('providerName')}
            error={form.formState.errors.providerName?.message}
          />
          <Select
            label={localize('Allocation Method *')}
            options={[
              { label: 'By Value', value: 'by_value' },
              { label: 'By Weight', value: 'by_weight' },
              { label: 'By Volume', value: 'by_volume' },
              { label: 'By Quantity', value: 'by_quantity' },
              { label: 'Equal Split', value: 'equal_split' },
            ]}
            {...form.register('allocationMethod')}
            error={form.formState.errors.allocationMethod?.message}
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input
            label={localize('Invoice Number *')}
            {...form.register('invoiceNumber')}
            error={form.formState.errors.invoiceNumber?.message}
          />
          <Input
            label={localize('Invoice Date *')}
            type="date"
            {...form.register('invoiceDate')}
            error={form.formState.errors.invoiceDate?.message}
          />
        </div>

        <div className="grid grid-cols-3 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="col-span-3 mb-1 border-b border-slate-200 pb-2">
            <h4 className="text-sm font-semibold text-slate-700">
              <LocalizedText text={'Financials'} />
            </h4>
          </div>
          <Select
            label={localize('Currency *')}
            options={[
              { label: 'ETB', value: 'ETB' },
              { label: 'USD', value: 'USD' },
              { label: 'EUR', value: 'EUR' },
              { label: 'GBP', value: 'GBP' },
              { label: 'AED', value: 'AED' },
              { label: 'CNY', value: 'CNY' },
            ]}
            {...form.register('currency')}
            error={form.formState.errors.currency?.message}
          />
          <Input
            label={localize(
              currency === 'ETB' ? 'Amount (ETB) *' : 'Foreign Amount *',
            )}
            type="number"
            step="0.01"
            {...form.register('amountForeign', { valueAsNumber: true })}
            error={form.formState.errors.amountForeign?.message}
          />
          <div>
            <Input
              label={localize('FX Rate *')}
              type="number"
              step="0.000001"
              {...form.register('fxRate', { valueAsNumber: true })}
              error={form.formState.errors.fxRate?.message}
              disabled={currency === 'ETB'}
            />
            {currency === 'ETB' && (
              <p className="mt-1 text-xs text-slate-500">
                <LocalizedText text={'Local currency (1:1 ETB)'} />
              </p>
            )}
            {showFxWarning && (
              <p className="mt-1 text-xs text-rose-600">
                <LocalizedText
                  text={
                    `Warning: Rate differs by >${fxTolerancePct}% from official NBE rate (`
                  }
                />
                {nbeRate?.rate})
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <span className="text-sm font-medium text-teal-900">
            <LocalizedText text={'Computed ETB Value:'} />
          </span>
          <span className="text-xl font-bold text-teal-900 tabular-nums">
            ETB{' '}
            {computedEtb.toLocaleString(undefined, {
              minimumFractionDigits: 4,
              maximumFractionDigits: 4,
            })}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              {...form.register('isEstimated')}
              className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 h-4 w-4"
            />
            <LocalizedText
              text={'\n            Mark as Estimated / Accrual\n          '}
            />
          </label>
        </div>

        {isInsuranceCategory && (
          <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                {...form.register('includedInInvoice')}
                className="mt-0.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 h-4 w-4"
              />
              <span>
                <strong>
                  {localize('Premium already included in the supplier invoice')}
                </strong>
                <span className="block text-blue-800">
                  {localize(
                    'Tick this for CIF invoices that already include insurance. The entry is kept as evidence but is not added to landed cost again.',
                  )}
                </span>
              </span>
            </label>
          </div>
        )}

        <div>
          <label
            htmlFor="cost-entry-attachment"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            {localize('Supporting Invoice (Optional)')}
          </label>
          <input
            id="cost-entry-attachment"
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            onChange={(e) => setAttachmentFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-gray-700"
          />
        </div>

        <div className="flex justify-end gap-2 pt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={createMutation.isPending}
          >
            <LocalizedText text={'\n            Cancel\n          '} />
          </Button>
          <Button
            type="submit"
            variant="primary"
            isLoading={createMutation.isPending}
          >
            <LocalizedText text={'\n            Save Cost Entry\n          '} />
          </Button>
        </div>
      </form>
    </Modal>
  );
}
