import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal, Input, Button } from '@/components/ui';
import { useCreateCostEntry, type CostEntry } from '@/features/cost-register/api';
import { useCostCategories } from '@/features/cost-categories/api';

const chargeSchema = z.object({
  providerName: z.string().min(1, 'Provider name is required'),
  invoiceNumber: z.string().min(1, 'Invoice number is required'),
  invoiceDate: z.string().min(1, 'Invoice date is required'),
  amountEtb: z.number().positive('Amount must be positive'),
  attachment: z.string().optional(),
});

type ChargeFormData = z.infer<typeof chargeSchema>;

interface BaseChargeFormProps {
  isOpen: boolean;
  onClose: () => void;
  shipmentId: string;
  categoryCode: string;
  fallbackCategoryCode?: string;
  costSubcategory?: string;
  title: string;
  existingEntries?: CostEntry[];
}

function GenericChargeForm({
  isOpen,
  onClose,
  shipmentId,
  categoryCode,
  fallbackCategoryCode,
  costSubcategory,
  title,
  existingEntries = [],
}: BaseChargeFormProps) {
  const localize = useUiText();
  const { data: categories } = useCostCategories();
  const createMutation = useCreateCostEntry();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const category = useMemo(() => {
    return (
      categories?.find((c) => c.code === categoryCode) ||
      (fallbackCategoryCode
        ? categories?.find((c) => c.code === fallbackCategoryCode)
        : undefined)
    );
  }, [categories, categoryCode, fallbackCategoryCode]);

  const form = useForm<ChargeFormData>({
    resolver: zodResolver(chargeSchema),
    defaultValues: {
      providerName: '',
      invoiceNumber: '',
      invoiceDate: new Date().toISOString().split('T')[0],
      amountEtb: 0,
      attachment: '',
    },
  });

  useEffect(() => {
    if (isOpen) {
      setSubmitError(null);
      form.reset({
        providerName: '',
        invoiceNumber: '',
        invoiceDate: new Date().toISOString().split('T')[0],
        amountEtb: 0,
        attachment: '',
      });
    }
  }, [isOpen, form]);

  const duplicateExisting = useMemo(() => {
    if (!category) return undefined;
    return existingEntries.find(
      (e) =>
        !e.reversedByEntryId &&
        !e.reversesEntryId &&
        e.costCategoryId === category.id &&
        (e.source === 'customs' ||
          e.source === 'lc_bank_charge' ||
          !e.isEstimated),
    );
  }, [category, existingEntries]);

  const onSubmit = async (data: ChargeFormData) => {
    if (!category) return;
    if (duplicateExisting) {
      setSubmitError(
        localize(
          `A charge for "${category.name}" is already recorded or synced on this shipment.`,
        ),
      );
      return;
    }
    setSubmitError(null);
    try {
      await createMutation.mutateAsync({
        id: shipmentId,
        data: {
          shipmentId,
          costCategoryId: category.id,
          costSubcategory,
          providerName: data.providerName,
          invoiceNumber: data.invoiceNumber,
          invoiceDate: data.invoiceDate,
          amountForeign: data.amountEtb,
          amountEtb: data.amountEtb,
          currency: 'ETB',
          fxRate: 1,
          isEstimated: false,
          attachment: data.attachment,
        },
      });
      onClose();
    } catch (e: any) {
      const msg =
        e.response?.data?.message || e.message || 'Failed to record charge entry';
      setSubmitError(Array.isArray(msg) ? msg.join(', ') : msg);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={localize(title)}>
      {!category ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <LocalizedText text={'Error: Cost category "'} />
          {categoryCode}
          <LocalizedText text={'" not found in system.'} />
        </div>
      ) : (
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              {submitError}
            </div>
          )}
          <Input
            label={localize('Provider Name *')}
            {...form.register('providerName')}
            error={form.formState.errors.providerName?.message}
          />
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
          <Input
            label={localize('Amount (ETB) *')}
            type="number"
            step="0.01"
            {...form.register('amountEtb', { valueAsNumber: true })}
            error={form.formState.errors.amountEtb?.message}
          />
          <Input
            label={localize('Attachment URL (Optional)')}
            {...form.register('attachment')}
            error={form.formState.errors.attachment?.message}
          />

          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={createMutation.isPending}
            >
              <LocalizedText text={'\n              Cancel\n            '} />
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={createMutation.isPending}
            >
              <LocalizedText
                text={'\n              Record Entry\n            '}
              />
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

// Exported specialized wrappers
export const ClearingAgentInvoiceForm = (
  props: Omit<BaseChargeFormProps, 'categoryCode' | 'title'>,
) => (
  <GenericChargeForm
    {...props}
    categoryCode="CLEARING"
    title="Record Clearing Agent Invoice"
  />
);

export const PortChargesForm = (
  props: Omit<BaseChargeFormProps, 'categoryCode' | 'title'>,
) => (
  <GenericChargeForm
    {...props}
    categoryCode="PORT_HANDLING"
    title="Record Port Handling Charges"
  />
);

export const StorageChargesForm = (
  props: Omit<
    BaseChargeFormProps,
    'categoryCode' | 'fallbackCategoryCode' | 'costSubcategory' | 'title'
  >,
) => (
  <GenericChargeForm
    {...props}
    categoryCode="STORAGE"
    fallbackCategoryCode="PORT_HANDLING"
    costSubcategory="Demurrage/Storage"
    title="Record Warehouse/Storage Charges"
  />
);
