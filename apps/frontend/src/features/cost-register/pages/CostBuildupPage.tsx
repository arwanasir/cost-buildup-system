import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHeader, Badge, Button, Card, Input, Select } from '@/components/ui';
import { useShipments } from '@/features/import-shipments/api';
import { CostRegister } from '../components/CostRegister';

export function CostBuildupPage() {
  const localize = useUiText();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: shipmentsResponse, isLoading } = useShipments();
  const [selectedShipmentId, setSelectedShipmentId] = useState<string>(
    () => searchParams.get('shipmentId') || '',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [showDirectory, setShowDirectory] = useState(
    () => !searchParams.get('shipmentId'),
  );

  const shipments = useMemo(
    () =>
      Array.isArray(shipmentsResponse)
        ? shipmentsResponse
        : (shipmentsResponse as any)?.data || [],
    [shipmentsResponse],
  );

  const selectedShipment = useMemo(
    () => shipments.find((s: any) => s.id === selectedShipmentId),
    [shipments, selectedShipmentId],
  );

  const filteredShipments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return shipments;
    return shipments.filter((s: any) =>
      [s.shipmentNumber, s.po?.poNumber, s.status, s.vesselName, s.blNumber]
        .filter(Boolean)
        .some((v: string) => v.toLowerCase().includes(q)),
    );
  }, [shipments, searchQuery]);

  const selectShipment = (id: string) => {
    setSelectedShipmentId(id);
    if (id) {
      setSearchParams({ shipmentId: id });
      setShowDirectory(false);
    } else {
      setSearchParams({});
      setShowDirectory(true);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={localize('Costing & Valuation')}
        title={localize('Cost Buildup & Register')}
        description={localize(
          'Record all import charges per shipment, allocate shared costs across items, and preview landed unit costs.',
        )}
        actions={
          selectedShipment ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link to={`/shipments/${encodeURIComponent(selectedShipment.id)}`}>
                <Button type="button" variant="outline">
                  <LocalizedText text={'Shipment Details'} />
                </Button>
              </Link>
              <Link
                to={`/landed-cost?shipmentId=${encodeURIComponent(selectedShipment.id)}`}
              >
                <Button type="button" variant="primary">
                  <LocalizedText text={'Go to Landed Cost →'} />
                </Button>
              </Link>
            </div>
          ) : undefined
        }
      />

      {/* Shipment Switcher & Active Context Strip */}
      <Card className="border border-slate-200/90 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-end">
            <div className="w-full max-w-md">
              <Select
                label={localize('Active Shipment')}
                value={selectedShipmentId}
                onChange={(e) => selectShipment(e.target.value)}
                options={[
                  { label: '-- Select a Shipment --', value: '' },
                  ...shipments.map((s: any) => ({
                    label: `${s.shipmentNumber}${s.po?.poNumber ? ` · PO ${s.po.poNumber}` : ''} (${localize(String(s.status || '').replaceAll('_', ' '))})`,
                    value: s.id,
                    translate: false,
                  })),
                ]}
              />
            </div>

            {selectedShipment && (
              <div className="flex flex-wrap items-center gap-2 pb-1">
                <Badge
                  variant={
                    selectedShipment.status === 'cleared' ||
                    selectedShipment.status === 'received'
                      ? 'success'
                      : 'info'
                  }
                >
                  {localize(
                    String(selectedShipment.status || '').replaceAll('_', ' '),
                  )}
                </Badge>
                {selectedShipment.isFinalised ? (
                  <Badge variant="success">
                    <LocalizedText text={'Finalised'} />
                  </Badge>
                ) : (
                  <Badge variant="warning">
                    <LocalizedText text={'Open Register'} />
                  </Badge>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowDirectory((prev) => !prev)}
            >
              <LocalizedText
                text={
                  showDirectory ? 'Hide Shipment List' : 'Browse All Shipments'
                }
              />
            </Button>
          </div>
        </div>

        {/* Searchable Shipment Directory Cards (shown initially or on toggle) */}
        {showDirectory && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-800">
                  <LocalizedText text={'Select a Shipment'} />
                </h3>
                <p className="text-xs text-slate-500">
                  <LocalizedText
                    text={
                      'Choose any shipment below to record charges and run cost allocation.'
                    }
                  />
                </p>
              </div>
              <div className="w-full sm:w-72">
                <Input
                  placeholder={localize(
                    'Search by Shipment #, PO #, BL, or status...',
                  )}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            {isLoading ? (
              <div className="py-8 text-center text-sm text-slate-500">
                <LocalizedText text={'Loading shipments...'} />
              </div>
            ) : filteredShipments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
                <LocalizedText text={'No shipments match your search.'} />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {filteredShipments.map((shipment: any) => {
                  const isSelected = selectedShipmentId === shipment.id;
                  return (
                    <button
                      key={shipment.id}
                      type="button"
                      onClick={() => selectShipment(shipment.id)}
                      className={`group rounded-xl border p-4 text-left transition-all ${
                        isSelected
                          ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-500/30'
                          : 'border-slate-200 bg-white hover:border-teal-400 hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="mb-2 flex items-start justify-between gap-2">
                        <span className="font-bold text-slate-900 group-hover:text-teal-800">
                          {shipment.shipmentNumber}
                        </span>
                        <Badge
                          variant={
                            shipment.status === 'cleared' ||
                            shipment.status === 'received'
                              ? 'success'
                              : 'secondary'
                          }
                        >
                          {localize(
                            String(shipment.status || '').replaceAll('_', ' '),
                          )}
                        </Badge>
                      </div>
                      <div className="mb-3 space-y-1 text-xs text-slate-500">
                        <div>
                          <LocalizedText text={'PO: '} />
                          <span className="font-semibold text-slate-700">
                            {shipment.po?.poNumber || 'N/A'}
                          </span>
                        </div>
                        {shipment.blNumber && (
                          <div>
                            <LocalizedText text={'BL: '} />
                            <span>{shipment.blNumber}</span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between">
                        {shipment.isFinalised ? (
                          <Badge variant="success">
                            <LocalizedText text={'Finalised'} />
                          </Badge>
                        ) : (
                          <Badge variant="warning">
                            <LocalizedText text={'Open Register'} />
                          </Badge>
                        )}
                        <span className="text-xs font-semibold text-teal-700 opacity-85 group-hover:opacity-100">
                          <LocalizedText text={'Open Register →'} />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Main Full-Width Cost Register Workspace */}
      {selectedShipmentId ? (
        <CostRegister
          shipmentId={selectedShipmentId}
          isFinalised={selectedShipment?.isFinalised}
        />
      ) : (
        !showDirectory && (
          <Card className="border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="text-sm font-medium text-slate-600">
              <LocalizedText
                text={
                  'Select a shipment above to view and manage its cost buildup register.'
                }
              />
            </p>
          </Card>
        )
      )}
    </div>
  );
}
