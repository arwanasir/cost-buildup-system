import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  useCreateDeclaration,
  useCustomsShipmentContext,
  type CreateDeclarationDto,
} from '../api';
import { useShipments } from '@/features/import-shipments/api';
import { usePurchaseOrder } from '@/features/purchase-orders/api';
import { useLatestExchangeRate } from '@/features/exchange-rates/api';
import { Button, Input, Select, PermissionGate } from '@/components/ui';

const createDeclarationSchema = z.object({
  shipmentId: z.string().uuid('Please select a valid shipment'),
  declarationNumber: z.string().min(1, 'Declaration number is required'),
  declarationDate: z.string().min(1, 'Declaration date is required'),
  clearingAgent: z.string().optional(),
  fxRate: z.number().positive('FX Rate must be positive'),
});

type FormData = z.infer<typeof createDeclarationSchema>;

export function CustomsCreatePage() {
  const localize = useUiText();
  const navigate = useNavigate();
  const createMutation = useCreateDeclaration();

  // Fetch only shipments that are either shipped or at_customs
  const { data: shipmentsData, isLoading: loadingShipments } = useShipments({
    status: 'shipped,at_customs',
  });
  const shipments = shipmentsData?.data || [];

  const form = useForm<FormData>({
    resolver: zodResolver(createDeclarationSchema),
    defaultValues: {
      shipmentId: '',
      declarationNumber: '',
      declarationDate: new Date().toISOString().split('T')[0],
      clearingAgent: '',
      fxRate: 1,
    },
  });

  const selectedShipmentId = form.watch('shipmentId');
  const selectedShipment = shipments.find((s) => s.id === selectedShipmentId);
  const { data: shipmentContext, isLoading: loadingContext } =
    useCustomsShipmentContext(selectedShipmentId || '');
  const { data: linkedPo } = usePurchaseOrder(
    !loadingContext && !shipmentContext?.poId ? selectedShipment?.poId || '' : '',
  );
  const linkedCurrency =
    shipmentContext?.currency ||
    (selectedShipment as any)?.po?.currency ||
    linkedPo?.currency ||
    '';
  const { data: latestRate } = useLatestExchangeRate(
    shipmentContext?.latestFxRate ? '' : linkedCurrency,
  );

  useEffect(() => {
    if (!selectedShipmentId) return;
    if (shipmentContext?.fxRate && shipmentContext.fxRate > 0) {
      form.setValue('fxRate', shipmentContext.fxRate, {
        shouldValidate: true,
      });
      return;
    }
    const normalizedCurrency = linkedCurrency.trim().toUpperCase();
    if (!normalizedCurrency) return;
    if (normalizedCurrency === 'ETB') {
      form.setValue('fxRate', 1, { shouldValidate: true });
    } else if (latestRate?.rate) {
      form.setValue('fxRate', parseFloat(latestRate.rate), {
        shouldValidate: true,
      });
    } else if (
      (selectedShipment as any)?.po?.fxRate ||
      linkedPo?.fxRate
    ) {
      form.setValue(
        'fxRate',
        parseFloat((selectedShipment as any)?.po?.fxRate || linkedPo?.fxRate),
        {
          shouldValidate: true,
        },
      );
    }
  }, [
    selectedShipmentId,
    shipmentContext,
    linkedCurrency,
    latestRate,
    selectedShipment,
    linkedPo?.fxRate,
    form,
  ]);

  const onSubmit = async (data: FormData) => {
    try {
      const payload: CreateDeclarationDto = {
        shipmentId: data.shipmentId,
        declarationNumber: data.declarationNumber,
        declarationDate: data.declarationDate,
        clearingAgent: data.clearingAgent,
        fxRate: data.fxRate,
      };

      const result = await createMutation.mutateAsync(payload);
      // Navigate to the newly created declaration's detail page
      navigate(`/customs/${result.id}`);
    } catch (err) {
      console.error('Failed to create declaration:', err);
    }
  };
  const createError = createMutation.error as any;
  const createErrorMessage =
    createError?.response?.data?.message || createError?.message;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 md:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">
          <LocalizedText
            text={'\n          Create Customs Declaration\n        '}
          />
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          <LocalizedText
            text={
              '\n          Register a new customs declaration for a shipment that has arrived at\n          customs.\n        '
            }
          />
        </p>
      </div>

      <div className="bg-white shadow-sm rounded-lg border border-gray-200">
        <form onSubmit={form.handleSubmit(onSubmit)} className="p-6 space-y-6">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            {/* Shipment Selection */}
            <div className="sm:col-span-2">
              <Select
                label={localize('Select Shipment *')}
                {...form.register('shipmentId')}
                disabled={loadingShipments}
                error={form.formState.errors.shipmentId?.message}
                options={[
                  { label: '-- Select a Shipment --', value: '' },
                  ...shipments.map((shipment) => ({
                    value: shipment.id,
                    label: `${shipment.shipmentNumber || shipment.id.substring(0, 8)}${shipment.blNumber ? ` (B/L: ${shipment.blNumber})` : ''} - ${localize(shipment.status.replaceAll('_', ' '))}`,
                    translate: false,
                  })),
                ]}
              />
              {selectedShipment && (
                <div className="mt-3 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-xs text-blue-900 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <span className="text-blue-700">PO: </span>
                    <span className="font-semibold">
                      {shipmentContext?.poNumbers?.length
                        ? shipmentContext.poNumbers.join(', ')
                        : shipmentContext?.poNumber ||
                        linkedPo?.poNumber ||
                        (selectedShipment as any)?.po?.poNumber ||
                        selectedShipment.poId.substring(0, 8)}
                    </span>
                  </div>
                  <div>
                    <span className="text-blue-700">Supplier: </span>
                    <span className="font-semibold">
                      {shipmentContext?.supplierName ||
                        linkedPo?.supplier?.name ||
                        (selectedShipment as any)?.po?.suppliers?.name ||
                        '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-blue-700">Incoterm: </span>
                    <span className="font-semibold">
                      {shipmentContext?.incoterm ||
                        selectedShipment.incoterm ||
                        linkedPo?.incoterm ||
                        '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-blue-700">Currency / Rate: </span>
                    <span className="font-semibold font-mono">
                      {linkedCurrency || '—'}
                      {shipmentContext?.latestFxRate || latestRate?.rate
                        ? ` @ ${shipmentContext?.latestFxRate || latestRate?.rate}`
                        : shipmentContext?.fxRate
                          ? ` @ ${shipmentContext.fxRate}`
                          : ''}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <Input
              label={localize('Declaration Number')}
              placeholder={localize('e.g. DEC-2026-001')}
              {...form.register('declarationNumber')}
              error={form.formState.errors.declarationNumber?.message}
            />

            <Input
              label={localize('Declaration Date')}
              type="date"
              {...form.register('declarationDate')}
              error={form.formState.errors.declarationDate?.message}
            />

            <Input
              label={localize('Clearing Agent (Optional)')}
              placeholder={localize('Agent Name')}
              {...form.register('clearingAgent')}
              error={form.formState.errors.clearingAgent?.message}
            />

            <Input
              label={localize('FX Rate (to ETB)')}
              type="number"
              step="0.000001"
              {...form.register('fxRate', { valueAsNumber: true })}
              error={form.formState.errors.fxRate?.message}
            />
          </div>

          <div className="pt-4 border-t border-gray-200 flex justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => navigate('/customs')}
            >
              <LocalizedText text={'\n              Cancel\n            '} />
            </Button>
            <PermissionGate permission="customs:write">
              <Button
                type="submit"
                variant="primary"
                isLoading={createMutation.isPending}
              >
                <LocalizedText
                  text={'\n                Create Declaration\n              '}
                />
              </Button>
            </PermissionGate>
          </div>
          {createErrorMessage && (
            <p role="alert" className="text-sm text-red-700">
              <LocalizedText text={'Could not create declaration:'} />{' '}
              {Array.isArray(createErrorMessage)
                ? createErrorMessage.join(', ')
                : createErrorMessage}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
