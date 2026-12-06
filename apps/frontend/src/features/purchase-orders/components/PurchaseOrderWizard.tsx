import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useEffect, useState } from 'react';
import { useForm, Controller, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Decimal from 'decimal.js';
import {
  Modal,
  Button,
  Input,
  Select,
  DatePicker,
  FxInput,
  Stepper,
  DualAmount,
  ConfirmDialog,
  FormError,
} from '@/components/ui';
import { useSuppliers } from '@/features/suppliers/api';
import { useLatestExchangeRate } from '@/features/exchange-rates/api';
import { useSettings } from '@/features/settings/api';
import { useItems } from '@/features/items/api';
import { useTariffs } from '@/features/tariffs/api';
import { useCreatePurchaseOrder, useSubmitPo } from '../api';

const poWizardSchema = z.object({
  supplierId: z.string().min(1, 'Supplier is required'),
  poDate: z.string().min(1, 'PO Date is required'),
  incoterm: z.enum([
    'EXW',
    'FCA',
    'FAS',
    'FOB',
    'CFR',
    'CIF',
    'CPT',
    'CIP',
    'DAP',
    'DPU',
    'DDP',
  ]),
  countryOfOrigin: z.string().optional(),
  estimatedShipmentDate: z.string().optional(),
  estimatedArrivalDate: z.string().optional(),
  currency: z.string().length(3),
  fxRate: z.number().positive(),
  portOfLoading: z.string().optional(),
  portOfDestination: z.string().optional(),
  notes: z.string().optional(),

  lines: z
    .array(
      z.object({
        itemId: z.string().min(1, 'Item required'),
        description: z.string().optional(),
        quantity: z.number().positive(),
        unitOfMeasure: z.string().min(1),
        unitPrice: z.number().positive(),
        hsCode: z.string().optional(),
        estimatedDutyRate: z.number().min(0).optional(),
      }),
    )
    .min(1, 'At least one line item is required')
    .superRefine((lines, ctx) => {
      const firstIndexByItem = new Map<string, number>();
      lines.forEach((line, index) => {
        if (!line.itemId) return;
        const existingIndex = firstIndexByItem.get(line.itemId);
        if (existingIndex !== undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index, 'itemId'],
            message: `This item is already selected on line ${existingIndex + 1}. Please adjust its quantity instead.`,
          });
        } else {
          firstIndexByItem.set(line.itemId, index);
        }
      });
    }),

  estimatedFreightEtb: z.number().min(0).optional(),
  estimatedInsuranceEtb: z.number().min(0).optional(),
  estimatedOtherChargesEtb: z.number().min(0).optional(),
});

type PoFormData = z.infer<typeof poWizardSchema>;

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const INCOTERMS = [
  { label: 'EXW', value: 'EXW', translate: false },
  { label: 'FCA', value: 'FCA', translate: false },
  { label: 'FAS', value: 'FAS', translate: false },
  { label: 'FOB', value: 'FOB', translate: false },
  { label: 'CFR', value: 'CFR', translate: false },
  { label: 'CIF', value: 'CIF', translate: false },
  { label: 'CPT', value: 'CPT', translate: false },
  { label: 'CIP', value: 'CIP', translate: false },
  { label: 'DAP', value: 'DAP', translate: false },
  { label: 'DPU', value: 'DPU', translate: false },
  { label: 'DDP', value: 'DDP', translate: false },
];

const UOM_OPTIONS = ['PCS', 'KG', 'L', 'BOX', 'SET', 'M', 'TON', 'CBM'];

const normalizeHsCode = (value?: string | null) =>
  value?.trim().toUpperCase() || '';

export function PurchaseOrderWizard({ isOpen, onClose }: Props) {
  const localize = useUiText();
  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState<PoFormData | null>(null);
  const [validationMessage, setValidationMessage] = useState<string | null>(
    null,
  );

  // Queries
  const { data: activeSuppliers, isLoading: isLoadingSuppliers } = useSuppliers(
    { isActive: true, limit: 100 },
  );
  const { data: activeItems, isLoading: isLoadingItems } = useItems({
    isActive: true,
    limit: 1000,
  });
  const { data: settings } = useSettings();
  const { data: tariffs } = useTariffs();

  const fxToleranceSetting = settings?.find(
    (s: any) => s.key === 'fx_tolerance_pct',
  )?.valueNumeric;
  const fxTolerancePct = fxToleranceSetting
    ? parseFloat(fxToleranceSetting)
    : 5;

  const threshold1Setting = settings?.find(
    (s: any) => s.key === 'po_approval_threshold_1',
  )?.valueNumeric;
  const threshold2Setting = settings?.find(
    (s: any) => s.key === 'po_approval_threshold_2',
  )?.valueNumeric;
  const threshold1 = threshold1Setting ? parseFloat(threshold1Setting) : 10000;
  const threshold2 = threshold2Setting ? parseFloat(threshold2Setting) : 50000;

  const createMutation = useCreatePurchaseOrder();
  const submitMutation = useSubmitPo();

  const {
    register,
    control,
    handleSubmit,
    trigger,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<PoFormData>({
    resolver: zodResolver(poWizardSchema),
    mode: 'onBlur',
    defaultValues: {
      supplierId: '',
      incoterm: 'FOB',
      countryOfOrigin: '',
      estimatedShipmentDate: '',
      estimatedArrivalDate: '',
      currency: 'USD',
      fxRate: 1,
      portOfLoading: '',
      portOfDestination: '',
      notes: '',
      lines: [{ itemId: '', quantity: 0, unitOfMeasure: 'PCS', unitPrice: 0 }],
      estimatedFreightEtb: 0,
      estimatedInsuranceEtb: 0,
      estimatedOtherChargesEtb: 0,
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  const watchSupplierId = watch('supplierId');
  const watchIncoterm = watch('incoterm');
  const watchCurrency = watch('currency');
  const watchFxRate = watch('fxRate');
  const lines = watch('lines') || [];

  const watchFreight = watch('estimatedFreightEtb');
  const watchInsurance = watch('estimatedInsuranceEtb');

  const { data: latestRate } = useLatestExchangeRate(watchCurrency);
  const { data: usdRate } = useLatestExchangeRate('USD');

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      reset({
        supplierId: '',
        poDate: new Date().toISOString().split('T')[0],
        incoterm: 'FOB',
        countryOfOrigin: '',
        estimatedShipmentDate: '',
        estimatedArrivalDate: '',
        currency: 'USD',
        fxRate: 1,
        portOfLoading: '',
        portOfDestination: '',
        notes: '',
        lines: [
          { itemId: '', quantity: 0, unitOfMeasure: 'PCS', unitPrice: 0 },
        ],
        estimatedFreightEtb: 0,
        estimatedInsuranceEtb: 0,
        estimatedOtherChargesEtb: 0,
      });
    }
  }, [isOpen, reset]);

  useEffect(() => {
    if (watchSupplierId && activeSuppliers?.data) {
      const selectedSupplier = activeSuppliers.data.find(
        (s: any) => s.id === watchSupplierId,
      );
      if (selectedSupplier?.defaultCurrency) {
        setValue('currency', selectedSupplier.defaultCurrency, {
          shouldValidate: true,
        });
      }
      if (selectedSupplier?.country) {
        setValue('countryOfOrigin', selectedSupplier.country);
      }
    }
  }, [watchSupplierId, activeSuppliers, setValue]);

  useEffect(() => {
    if (!isOpen) return;
    if (latestRate && latestRate.rate) {
      setValue('fxRate', parseFloat(latestRate.rate), { shouldValidate: true });
    } else if (watchCurrency === 'ETB') {
      setValue('fxRate', 1, { shouldValidate: true });
    }
  }, [isOpen, latestRate, watchCurrency, setValue]);

  const itemsList = activeItems?.data || [];

  const handleSelectItem = (index: number, itemId: string) => {
    setValue(`lines.${index}.itemId`, itemId, {
      shouldValidate: true,
      shouldDirty: true,
    });

    if (lines.length > 1) {
      void trigger('lines');
    }

    const item = itemsList.find((i) => i.id === itemId);
    if (!item) return;

    setValue(`lines.${index}.description`, item.description || '');
    setValue(
      `lines.${index}.unitOfMeasure`,
      item.unitOfMeasure?.trim() || 'PCS',
      { shouldValidate: true },
    );

    const matchedTariff = tariffs?.find(
      (t) => normalizeHsCode(t.hsCode) === normalizeHsCode(item.defaultHsCode),
    );
    const resolvedHsCode =
      matchedTariff?.hsCode || item.defaultHsCode?.trim() || '';
    setValue(`lines.${index}.hsCode`, resolvedHsCode);

    const resolvedDutyRate =
      matchedTariff && matchedTariff.dutyStructure !== 'specific'
        ? parseFloat(matchedTariff.dutyRate || '0')
        : 0;
    setValue(
      `lines.${index}.estimatedDutyRate`,
      Number.isFinite(resolvedDutyRate) ? resolvedDutyRate : 0,
    );
  };

  const handleSelectHsCode = (index: number, hsCode: string) => {
    setValue(`lines.${index}.hsCode`, hsCode, { shouldDirty: true });
    const matchedTariff = tariffs?.find(
      (t) => normalizeHsCode(t.hsCode) === normalizeHsCode(hsCode),
    );
    if (matchedTariff) {
      const resolvedDutyRate =
        matchedTariff.dutyStructure !== 'specific'
          ? parseFloat(matchedTariff.dutyRate || '0')
          : 0;
      setValue(
        `lines.${index}.estimatedDutyRate`,
        Number.isFinite(resolvedDutyRate) ? resolvedDutyRate : 0,
      );
    }
  };

  const onNext = async () => {
    setValidationMessage(null);
    const fieldsByStep: Record<number, (keyof PoFormData)[]> = {
      1: ['supplierId', 'poDate', 'incoterm', 'currency', 'fxRate'],
      2: ['lines'],
      3: [
        'estimatedFreightEtb',
        'estimatedInsuranceEtb',
        'estimatedOtherChargesEtb',
      ],
    } as const;
    const fieldsForStep = fieldsByStep[step as keyof typeof fieldsByStep];

    if (fieldsForStep && !(await trigger(fieldsForStep))) {
      setValidationMessage(
        'Please complete the required fields before continuing.',
      );
      return;
    }

    setStep((currentStep) => Math.min(currentStep + 1, 4));
  };

  const handleInvalidSubmit = (invalidFields: typeof errors) => {
    setValidationMessage(
      'Please correct the highlighted fields before saving.',
    );
    if (
      invalidFields.supplierId ||
      invalidFields.poDate ||
      invalidFields.incoterm ||
      invalidFields.currency ||
      invalidFields.fxRate
    ) {
      setStep(1);
    } else if (invalidFields.lines) {
      setStep(2);
    } else {
      setStep(3);
    }
  };

  const onFinalSubmit = async (
    data: PoFormData,
    submitType: 'draft' | 'submit',
  ) => {
    try {
      setIsSubmitting(true);

      const payload = {
        supplierId: data.supplierId,
        poDate: new Date(data.poDate).toISOString(),
        incoterm: data.incoterm,
        countryOfOrigin: data.countryOfOrigin,
        estimatedShipmentDate: data.estimatedShipmentDate
          ? new Date(data.estimatedShipmentDate).toISOString()
          : undefined,
        estimatedArrivalDate: data.estimatedArrivalDate
          ? new Date(data.estimatedArrivalDate).toISOString()
          : undefined,
        currency: data.currency,
        fxRate: data.fxRate,
        portOfLoading: data.portOfLoading,
        portOfDestination: data.portOfDestination,
        notes: data.notes,
        estimatedFreightEtb: data.estimatedFreightEtb || 0,
        estimatedInsuranceEtb: data.estimatedInsuranceEtb || 0,
        estimatedOtherChargesEtb: data.estimatedOtherChargesEtb || 0,
        lines: data.lines.map((l) => ({
          itemId: l.itemId,
          description: l.description,
          quantity: l.quantity,
          unitOfMeasure: l.unitOfMeasure,
          unitPrice: l.unitPrice,
          hsCode: l.hsCode,
          estimatedDutyRate: l.estimatedDutyRate || 0,
        })),
      };

      const res = await createMutation.mutateAsync(payload as any);

      if (submitType === 'submit' && res?.data?.id) {
        await submitMutation.mutateAsync(res.data.id);
      }

      setConfirmSubmit(null);
      onClose();
    } catch (e) {
      console.error('Failed to create PO', e);
    } finally {
      setIsSubmitting(false);
    }
  };

  const supplierOptions = (activeSuppliers?.data || []).map((s: any) => ({
    label: `${s.name} (${s.country || 'Unknown'})`,
    value: s.id,
    translate: false,
  }));

  let fxWarning = null;
  if (latestRate && watchFxRate) {
    const officialRate = parseFloat(latestRate.rate);
    const diff = Math.abs(watchFxRate - officialRate);
    const diffPct = (diff / officialRate) * 100;
    if (diffPct > fxTolerancePct) {
      fxWarning = `Warning: Entered rate diverges by ${diffPct.toFixed(2)}% from NBE official rate (${officialRate}). Threshold is ${fxTolerancePct}%.`;
    }
  }

  if (
    !fxWarning &&
    !latestRate &&
    watchCurrency &&
    watchCurrency !== 'ETB' &&
    Number(watchFxRate) === 1
  ) {
    fxWarning = `No NBE rate is on file for ${watchCurrency}. Please enter today's ${watchCurrency} to ETB rate - 1 would value this order at the foreign amount.`;
  }

  // Cost Computations
  const totalFobFcx = lines.reduce(
    (acc, line) =>
      acc.plus(new Decimal(line.quantity || 0).mul(line.unitPrice || 0)),
    new Decimal(0),
  );
  const totalFobEtb = totalFobFcx.mul(watchFxRate || 1);
  const freightEtb = watchFreight || 0;
  const insuranceEtb = watchInsurance || 0;

  const totalCifEtb =
    watchIncoterm === 'CIF'
      ? totalFobEtb
      : totalFobEtb.plus(freightEtb).plus(insuranceEtb);

  let totalDutyPreview = new Decimal(0);
  lines.forEach((line) => {
    const lineFobFcx = new Decimal(line.quantity || 0).mul(line.unitPrice || 0);
    const ratio = totalFobFcx.isZero()
      ? new Decimal(0)
      : lineFobFcx.div(totalFobFcx);

    const lineFobEtb = lineFobFcx.mul(watchFxRate || 1);
    const lineFreightEtb = new Decimal(freightEtb).mul(ratio);
    const lineInsuranceEtb = new Decimal(insuranceEtb).mul(ratio);

    const lineCifEtb =
      watchIncoterm === 'CIF'
        ? lineFobEtb
        : lineFobEtb.plus(lineFreightEtb).plus(lineInsuranceEtb);
    const dutyRate = new Decimal(line.estimatedDutyRate || 0).div(100);

    totalDutyPreview = totalDutyPreview.plus(lineCifEtb.mul(dutyRate));
  });

  // Approver Determination (FR-02.2): thresholds are in USD, same as the server.
  let approvalValueUsd = totalFobEtb;
  if (watchCurrency === 'USD') {
    approvalValueUsd = totalFobFcx;
  } else if (usdRate?.rate && parseFloat(usdRate.rate) > 0) {
    approvalValueUsd = totalFobEtb.div(usdRate.rate);
  }

  let requiredRole = 'Finance Officer';
  if (approvalValueUsd.gte(threshold1) && approvalValueUsd.lte(threshold2)) {
    requiredRole = 'Finance Manager';
  } else if (approvalValueUsd.gt(threshold2)) {
    requiredRole = 'General Manager';
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={localize('Purchase Order Creation Wizard')}
      size="5xl"
    >
      <div className="mb-6">
        <Stepper
          currentStepIndex={step - 1}
          steps={[
            {
              id: 'header',
              label: 'PO Header',
              status:
                step === 1 ? 'current' : step > 1 ? 'complete' : 'upcoming',
            },
            {
              id: 'lines',
              label: 'Line Items',
              status:
                step === 2 ? 'current' : step > 2 ? 'complete' : 'upcoming',
            },
            {
              id: 'costs',
              label: 'Estimated Costs',
              status:
                step === 3 ? 'current' : step > 3 ? 'complete' : 'upcoming',
            },
            {
              id: 'review',
              label: 'Review & Submit',
              status:
                step === 4 ? 'current' : step > 4 ? 'complete' : 'upcoming',
            },
          ]}
        />
      </div>

      <form
        onSubmit={
          step === 4
            ? (e) => e.preventDefault()
            : (e) => {
                e.preventDefault();
                void onNext();
              }
        }
        className="space-y-6"
      >
        <FormError error={createMutation.error || submitMutation.error} />
        {validationMessage && (
          <p
            role="alert"
            className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
          >
            {localize(validationMessage)}
          </p>
        )}
        {/* Step 1: Header */}
        {step === 1 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
            <Select
              label={localize('Supplier *')}
              options={[
                {
                  label: localize('-- Select a Supplier --'),
                  value: '',
                  translate: false,
                },
                ...supplierOptions,
              ]}
              {...register('supplierId')}
              error={errors.supplierId?.message}
              disabled={isLoadingSuppliers}
            />
            <DatePicker
              label={localize('PO Date *')}
              {...register('poDate')}
              error={errors.poDate?.message}
            />
            <Select
              label={localize('Incoterm *')}
              options={INCOTERMS}
              {...register('incoterm')}
              error={errors.incoterm?.message}
            />
            <Input
              label={localize('Country of Origin')}
              {...register('countryOfOrigin')}
              error={errors.countryOfOrigin?.message}
            />
            <DatePicker
              label={localize('Estimated Shipment Date')}
              {...register('estimatedShipmentDate')}
              error={errors.estimatedShipmentDate?.message}
            />
            <DatePicker
              label={localize('Estimated Arrival Date')}
              {...register('estimatedArrivalDate')}
              error={errors.estimatedArrivalDate?.message}
            />
            <Input
              label={localize('Currency')}
              {...register('currency')}
              error={errors.currency?.message}
              readOnly
              className="bg-gray-50"
            />
            <div>
              <Controller
                name="fxRate"
                control={control}
                render={({ field }) => (
                  <FxInput
                    label="Exchange Rate (FX) *"
                    value={field.value}
                    onChange={(event) => {
                      const rawValue = event.currentTarget.value;
                      field.onChange(rawValue === '' ? 0 : Number(rawValue));
                    }}
                    currency={watchCurrency}
                    error={errors.fxRate?.message}
                  />
                )}
              />
              {fxWarning && (
                <p className="mt-1 text-xs text-amber-600 font-medium">
                  {fxWarning}
                </p>
              )}
            </div>
            <Input
              label={localize('Port of Loading')}
              {...register('portOfLoading')}
              error={errors.portOfLoading?.message}
            />
            <Input
              label={localize('Port of Destination')}
              {...register('portOfDestination')}
              error={errors.portOfDestination?.message}
            />
          </div>
        )}

        {/* Step 2: Lines */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="flex justify-between items-center mb-4">
              <h4 className="text-sm font-medium text-gray-900">
                <LocalizedText
                  text={
                    '\n                Purchase Order Lines\n              '
                  }
                />
              </h4>
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  append({
                    itemId: '',
                    quantity: 0,
                    unitOfMeasure: 'PCS',
                    unitPrice: 0,
                  })
                }
              >
                <LocalizedText
                  text={'\n                + Add Line Item\n              '}
                />
              </Button>
            </div>
            <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
              {fields.map((field, index) => {
                const selectedItemId = watch(`lines.${index}.itemId`) || '';
                const selectedHsCode = watch(`lines.${index}.hsCode`) || '';
                const selectedUom =
                  watch(`lines.${index}.unitOfMeasure`) || 'PCS';
                const lineTotal = new Decimal(
                  watch(`lines.${index}.quantity`) || 0,
                )
                  .mul(new Decimal(watch(`lines.${index}.unitPrice`) || 0))
                  .toFixed(4);

                const duplicateOfLineIndex = selectedItemId
                  ? lines.findIndex(
                      (l, idx) => idx !== index && l.itemId === selectedItemId,
                    )
                  : -1;
                const duplicateItemMessage =
                  duplicateOfLineIndex !== -1
                    ? `${localize('This item is already selected on line')} ${duplicateOfLineIndex + 1}. ${localize('Please adjust its quantity instead.')}`
                    : undefined;

                const itemOptions = itemsList.map((item) => {
                  const usedOnLineIndex = lines.findIndex(
                    (l, idx) => idx !== index && l.itemId === item.id,
                  );
                  const baseLabel = `${item.itemCode} - ${item.name}`;
                  return {
                    label:
                      usedOnLineIndex !== -1
                        ? `${baseLabel} (${localize('Already on line')} ${usedOnLineIndex + 1})`
                        : baseLabel,
                    value: item.id,
                    translate: false,
                  };
                });

                const tariffCodes = Array.from(
                  new Set([
                    ...(tariffs || []).map((tariff) => tariff.hsCode),
                    ...(selectedHsCode ? [selectedHsCode] : []),
                  ]),
                );

                const uomOptions = Array.from(
                  new Set([
                    ...UOM_OPTIONS,
                    ...(selectedUom ? [selectedUom] : []),
                  ]),
                ).map((uom) => ({
                  label: uom,
                  value: uom,
                  translate: false,
                }));

                return (
                  <div
                    key={field.id}
                    className="relative bg-gray-50 border border-gray-200 rounded-md p-4"
                  >
                    <button
                      type="button"
                      onClick={() => remove(index)}
                      className="absolute top-2 right-2 text-red-500 hover:text-red-700 font-bold"
                    >
                      ✕
                    </button>
                    <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
                      <div className="md:col-span-2">
                        <Select
                          label={localize('Item *')}
                          options={[
                            {
                              label: localize('-- Select an Item --'),
                              value: '',
                              translate: false,
                            },
                            ...itemOptions,
                          ]}
                          value={selectedItemId}
                          onChange={(e) =>
                            handleSelectItem(index, e.target.value)
                          }
                          error={
                            errors.lines?.[index]?.itemId?.message ||
                            duplicateItemMessage
                          }
                          disabled={isLoadingItems}
                        />
                      </div>
                      <div className="md:col-span-2">
                        <Input
                          label={localize('Description')}
                          placeholder={localize(
                            'Auto-filled from item (if set)',
                          )}
                          {...register(`lines.${index}.description`)}
                        />
                      </div>
                      <div className="md:col-span-1">
                        <Select
                          label={localize('HS Code')}
                          options={[
                            {
                              label: localize('Select HS Code'),
                              value: '',
                              translate: false,
                            },
                            ...tariffCodes.map((hsCode) => ({
                              label: hsCode,
                              value: hsCode,
                              translate: false,
                            })),
                          ]}
                          value={selectedHsCode}
                          onChange={(e) =>
                            handleSelectHsCode(index, e.target.value)
                          }
                        />
                      </div>
                      <div className="md:col-span-1">
                        <Input
                          label={localize('Duty Rate (%)')}
                          type="number"
                          step="0.01"
                          {...register(`lines.${index}.estimatedDutyRate`, {
                            valueAsNumber: true,
                          })}
                        />
                      </div>
                      <div className="md:col-span-2">
                        <Input
                          label={localize('Quantity *')}
                          type="number"
                          step="0.01"
                          {...register(`lines.${index}.quantity`, {
                            valueAsNumber: true,
                          })}
                          error={errors.lines?.[index]?.quantity?.message}
                        />
                      </div>
                      <div className="md:col-span-1">
                        <Select
                          label={localize('UOM *')}
                          options={uomOptions}
                          {...register(`lines.${index}.unitOfMeasure`)}
                          error={errors.lines?.[index]?.unitOfMeasure?.message}
                        />
                      </div>
                      <div className="md:col-span-2">
                        <Input
                          label={`Unit Price (${watchCurrency}) *`}
                          type="number"
                          step="0.01"
                          {...register(`lines.${index}.unitPrice`, {
                            valueAsNumber: true,
                          })}
                          error={errors.lines?.[index]?.unitPrice?.message}
                        />
                      </div>
                      <div className="md:col-span-1 flex flex-col justify-end pb-2 text-right">
                        <span className="text-xs text-gray-500 uppercase">
                          <LocalizedText
                            text={
                              '\n                          Line Total\n                        '
                            }
                          />
                        </span>
                        <span className="font-mono font-medium text-lg text-gray-900">
                          {lineTotal}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 3: Costs */}
        {step === 3 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-4">
              <h4 className="text-lg font-medium text-gray-900">
                <LocalizedText
                  text={
                    '\n                Estimated Logistics Costs (ETB)\n              '
                  }
                />
              </h4>
              <Input
                label={localize('Estimated Freight (ETB)')}
                type="number"
                step="0.01"
                {...register('estimatedFreightEtb', { valueAsNumber: true })}
              />
              <Input
                label={localize('Estimated Insurance (ETB)')}
                type="number"
                step="0.01"
                {...register('estimatedInsuranceEtb', { valueAsNumber: true })}
              />
              <Input
                label={localize('Other Charges (ETB)')}
                type="number"
                step="0.01"
                {...register('estimatedOtherChargesEtb', {
                  valueAsNumber: true,
                })}
              />
            </div>
          </div>
        )}

        {/* Step 4: Review */}
        {step === 4 && (
          <div className="space-y-8">
            <div>
              <h3 className="text-lg leading-6 font-medium text-gray-900">
                <LocalizedText
                  text={
                    '\n                Final Financial Summary\n              '
                  }
                />
              </h3>
              <p className="mt-1 max-w-2xl text-sm text-gray-500">
                <LocalizedText
                  text={
                    '\n                Review the total projected cost boundaries for this Purchase\n                Order.\n              '
                  }
                />
              </p>
            </div>

            <dl className="grid grid-cols-1 gap-x-4 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-1">
                <dt className="text-sm font-medium text-gray-500">
                  <LocalizedText
                    text={
                      '\n                  Total Purchase Value (FOB)\n                '
                    }
                  />
                </dt>
                <dd className="mt-1 text-sm text-gray-900">
                  <DualAmount
                    amountForeign={totalFobFcx.toFixed(4)}
                    amountEtb={totalFobEtb.toFixed(4)}
                    currency={watchCurrency}
                  />
                </dd>
              </div>
              <div className="sm:col-span-1">
                <dt className="text-sm font-medium text-gray-500">
                  <LocalizedText
                    text={
                      '\n                  Total Landed Estimate (CIF)\n                '
                    }
                  />
                </dt>
                <dd className="mt-1 text-sm text-gray-900">
                  <DualAmount
                    amountForeign={totalFobFcx.toFixed(4)}
                    amountEtb={totalCifEtb.toFixed(4)}
                    currency={watchCurrency}
                  />
                </dd>
              </div>
              <div className="sm:col-span-1">
                <dt className="text-sm font-medium text-gray-500">
                  <LocalizedText
                    text={
                      '\n                  Projected Customs Duty\n                '
                    }
                  />
                </dt>
                <dd className="mt-1 text-xl font-bold font-mono text-red-600">
                  {totalDutyPreview.toFixed(4)}{' '}
                  <LocalizedText text={' ETB\n                '} />
                </dd>
              </div>
            </dl>

            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 flex items-center justify-between">
              <div>
                <h4 className="text-blue-800 font-medium text-sm">
                  <LocalizedText
                    text={
                      '\n                  Approval Routing\n                '
                    }
                  />
                </h4>
                <p className="text-blue-600 text-xs mt-1">
                  <LocalizedText
                    text={'\n                  Based on the PO value of'}
                  />
                  <LocalizedText text={' '} />
                  <span className="font-mono">
                    USD {approvalValueUsd.toFixed(4)}
                  </span>
                  <LocalizedText
                    text={
                      '\n                  , this PO will route to:\n                '
                    }
                  />
                </p>
              </div>
              <div className="px-4 py-2 bg-white rounded-md shadow-sm border border-blue-100 font-semibold text-blue-900 text-sm">
                {requiredRole}
              </div>
            </div>
          </div>
        )}

        {/* Controls */}
        <div className="mt-8 pt-5 border-t border-gray-200 flex justify-between">
          {step > 1 ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setValidationMessage(null);
                setStep((currentStep) => currentStep - 1);
              }}
              disabled={isSubmitting}
            >
              <LocalizedText
                text={'\n              &larr; Previous\n            '}
              />
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              <LocalizedText text={'\n              Cancel\n            '} />
            </Button>
          )}

          {step < 4 ? (
            <Button
              type="button"
              variant="primary"
              onClick={() => void onNext()}
              disabled={isSubmitting}
            >
              <LocalizedText
                text={'\n              Next Step &rarr;\n            '}
              />
            </Button>
          ) : (
            <div className="flex gap-3">
              <Button
                type="button"
                variant="secondary"
                onClick={handleSubmit(
                  (d) => onFinalSubmit(d, 'draft'),
                  handleInvalidSubmit,
                )}
                isLoading={isSubmitting || submitMutation.isPending}
              >
                <LocalizedText
                  text={'\n                Save as Draft\n              '}
                />
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={handleSubmit((d) => {
                  setValidationMessage(null);
                  setConfirmSubmit(d);
                }, handleInvalidSubmit)}
                isLoading={isSubmitting || submitMutation.isPending}
              >
                <LocalizedText
                  text={'\n                Submit for Approval\n              '}
                />
              </Button>
            </div>
          )}
        </div>
      </form>

      {confirmSubmit && (
        <ConfirmDialog
          isOpen={true}
          title={localize('Submit Purchase Order')}
          message={`${localize('Are you sure you want to route this Purchase Order to')} ${localize(requiredRole)}? ${localize('You will no longer be able to edit the items once submitted.')}`}
          confirmText={localize('Submit for Approval')}
          isLoading={isSubmitting}
          onConfirm={() => onFinalSubmit(confirmSubmit, 'submit')}
          onClose={() => setConfirmSubmit(null)}
        />
      )}
    </Modal>
  );
}
