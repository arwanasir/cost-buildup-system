import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useShipment, type Shipment } from '../api';
import { Badge, Skeleton, ErrorState } from '@/components/ui';
import { ChangeStatusButton } from '../components/ChangeStatusButton';
import { DocumentsTab } from '../components/DocumentsTab';
import { CommercialInvoiceTab } from '../components/CommercialInvoiceTab';
import { usePurchaseOrder } from '@/features/purchase-orders/api';
import { BackButton } from '@/components/ui/BackButton';
import { useAuthStore } from '@/store/auth.store';

const STATUS_PIPELINE = [
  'ordered',
  'shipped',
  'at_customs',
  'cleared',
  'partially_received',
  'received',
];

export function ShipmentDetailPage() {
  const localize = useUiText();
  const { id } = useParams<{ id: string }>();
  const { data: shipmentData, isLoading, isError, refetch } = useShipment(id!);
  const hasPermission = useAuthStore((state) => state.hasPermission);

  const [activeTab, setActiveTab] = useState<
    'documents' | 'invoice' | 'costs' | 'landed' | 'grn'
  >('documents');

  const shipment = shipmentData?.data;

  // We can fetch PO to show PO info if needed, or rely on Shipment items
  const { data: poData } = usePurchaseOrder(shipment?.poId || '');
  const po = poData;

  if (isLoading) return <Skeleton className="h-[800px] w-full" />;
  if (isError || !shipment)
    return (
      <ErrorState
        message={localize('Failed to load shipment')}
        onRetry={() => refetch()}
      />
    );

  const currentIndex = STATUS_PIPELINE.indexOf(shipment.status);
  const nextStatus = STATUS_PIPELINE[currentIndex + 1] as
    Shipment['status'] | undefined;

  const itemWeightSum = (shipment.items || []).reduce(
    (sum, item) => sum + (Number(item.weightKg) || 0),
    0,
  );
  const itemVolumeSum = (shipment.items || []).reduce(
    (sum, item) => sum + (Number(item.volumeCbm) || 0),
    0,
  );
  const resolvedTotalWeightKg =
    shipment.totalWeightKg && Number(shipment.totalWeightKg) > 0
      ? shipment.totalWeightKg
      : itemWeightSum > 0
        ? itemWeightSum.toFixed(4)
        : null;
  const resolvedTotalVolumeCbm =
    shipment.totalVolumeCbm && Number(shipment.totalVolumeCbm) > 0
      ? shipment.totalVolumeCbm
      : itemVolumeSum > 0
        ? itemVolumeSum.toFixed(4)
        : null;

  return (
    <div className="max-w-7xl mx-auto py-8 space-y-6">
      <BackButton to="/shipments" label="Back to shipments" />
      {/* Header */}
      <div className="md:flex md:items-center md:justify-between bg-white p-6 rounded-lg shadow border border-gray-200">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl font-bold leading-7 text-gray-900 sm:truncate sm:text-3xl sm:tracking-tight flex items-center gap-4">
            {shipment.shipmentNumber || 'DRAFT SHIPMENT'}
            <Badge variant="info">
              {localize(shipment.status.replaceAll('_', ' '))}
            </Badge>
          </h2>
          <p className="mt-1 text-sm text-gray-500 flex gap-4">
            <span>
              B/L:
              <LocalizedText text={' '} />
              <strong className="text-gray-900">
                {shipment.blNumber || 'Pending'}
              </strong>
            </span>
            <span>
              <LocalizedText text={'\n              Vessel:'} />
              <LocalizedText text={' '} />
              <strong className="text-gray-900">
                {shipment.vesselName || 'Pending'}
              </strong>
            </span>
            <span>
              <LocalizedText text={'\n              Incoterm:'} />
              <LocalizedText text={' '} />
              <strong className="text-gray-900">{shipment.incoterm}</strong>
            </span>
          </p>
        </div>
        <div className="mt-4 flex md:ml-4 md:mt-0 gap-3">
          {nextStatus && (
            <ChangeStatusButton
              shipmentId={shipment.id}
              nextStatus={nextStatus}
            />
          )}
        </div>
      </div>

      {/* 6-Step Timeline */}
      <div className="bg-white p-6 rounded-lg shadow border border-gray-200 overflow-x-auto">
        <h3 className="text-lg font-medium leading-6 text-gray-900 mb-4">
          <LocalizedText text={'\n          Transit Lifecycle\n        '} />
        </h3>
        <nav aria-label={localize('Progress')}>
          <ol role="list" className="flex items-center">
            {STATUS_PIPELINE.map((step, stepIdx) => {
              const isActive = shipment.status === step;
              const isPast = STATUS_PIPELINE.indexOf(shipment.status) > stepIdx;

              return (
                <li
                  key={step}
                  className={`relative pr-8 sm:pr-20 ${stepIdx === STATUS_PIPELINE.length - 1 ? 'pr-0 sm:pr-0' : ''}`}
                >
                  <div
                    className="absolute inset-0 flex items-center"
                    aria-hidden="true"
                  >
                    <div
                      className={`h-0.5 w-full ${isPast ? 'bg-blue-600' : 'bg-gray-200'}`}
                    />
                  </div>
                  <div
                    className={`relative flex h-8 w-8 items-center justify-center rounded-full border-2 ${
                      isActive
                        ? 'border-blue-600 bg-white'
                        : isPast
                          ? 'border-blue-600 bg-blue-600'
                          : 'border-gray-300 bg-white'
                    }`}
                  >
                    {isPast ? (
                      <svg
                        className="h-5 w-5 text-white"
                        viewBox="0 0 20 20"
                        fill="currentColor"
                      >
                        <path
                          fillRule="evenodd"
                          d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z"
                          clipRule="evenodd"
                        />
                      </svg>
                    ) : isActive ? (
                      <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                    ) : (
                      <span className="h-2.5 w-2.5 rounded-full bg-transparent" />
                    )}
                  </div>
                  <span className="absolute -bottom-6 -ml-4 text-xs font-medium text-gray-500 whitespace-nowrap">
                    {localize(step.replaceAll('_', ' '))}
                  </span>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Details */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white shadow overflow-hidden sm:rounded-lg border border-gray-200">
            <div className="px-4 py-5 sm:px-6">
              <h3 className="text-lg leading-6 font-medium text-gray-900">
                <LocalizedText
                  text={
                    '\n                Routing & Release Info\n              '
                  }
                />
              </h3>
            </div>
            <div className="border-t border-gray-200 px-4 py-5 sm:p-0">
              <dl className="sm:divide-y sm:divide-gray-200">
                <div className="py-4 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
                  <dt className="text-sm font-medium text-gray-500">
                    <LocalizedText text={'Route'} />
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2">
                    {shipment.portOfLoading || 'Unknown'} ➔
                    <LocalizedText text={' '} />
                    {shipment.portOfDestination || 'Unknown'}
                  </dd>
                </div>
                <div className="py-4 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
                  <dt className="text-sm font-medium text-gray-500">
                    <LocalizedText
                      text={
                        '\n                    Estimated Arrival (ETA)\n                  '
                      }
                    />
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2 font-mono">
                    {shipment.eta
                      ? new Date(shipment.eta).toLocaleDateString()
                      : 'N/A'}
                  </dd>
                </div>
                <div className="py-4 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
                  <dt className="text-sm font-medium text-gray-500">
                    <LocalizedText
                      text={
                        '\n                    Containers\n                  '
                      }
                    />
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2">
                    <div className="flex flex-wrap gap-2">
                      {shipment.containerNumbers?.map((c) => (
                        <span
                          key={c}
                          className="px-2 py-1 text-xs font-medium bg-gray-100 border rounded"
                        >
                          {c}
                        </span>
                      ))}
                      {(!shipment.containerNumbers ||
                        shipment.containerNumbers.length === 0) &&
                        'No containers logged.'}
                    </div>
                  </dd>
                </div>
                <div className="py-4 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
                  <dt className="text-sm font-medium text-gray-500">
                    <LocalizedText
                      text={
                        '\n                    Physical Dimensions\n                  '
                      }
                    />
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2">
                    <LocalizedText
                      text={
                        resolvedTotalWeightKg
                          ? `${resolvedTotalWeightKg} KG`
                          : 'Unknown KG'
                      }
                    />
                    <LocalizedText text={' '} />
                    /<LocalizedText text={' '} />
                    <LocalizedText
                      text={
                        resolvedTotalVolumeCbm
                          ? `${resolvedTotalVolumeCbm} CBM`
                          : 'Unknown CBM'
                      }
                    />
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="bg-white shadow overflow-hidden sm:rounded-lg border border-gray-200">
            <div className="px-4 py-5 sm:px-6">
              <h3 className="text-lg leading-6 font-medium text-gray-900">
                <LocalizedText
                  text={'\n                Line Items Manifest\n              '}
                />
              </h3>
            </div>
            <div className="border-t border-gray-200">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase"
                    >
                      <LocalizedText
                        text={
                          '\n                      Item\n                    '
                        }
                      />
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase"
                    >
                      <LocalizedText
                        text={
                          '\n                      Shipped Qty\n                    '
                        }
                      />
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase"
                    >
                      <LocalizedText
                        text={
                          '\n                      Unit Price\n                    '
                        }
                      />
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase"
                    >
                      <LocalizedText text={'Weight (KG)'} />
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase"
                    >
                      <LocalizedText text={'Volume (CBM)'} />
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase"
                    >
                      <LocalizedText text={'Quantity vs PO'} />
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {shipment.items?.map((item) => {
                    const poLine = po?.poLines?.find(
                      (l: any) => l.id === item.poLineId,
                    );
                    return (
                      <tr key={item.id}>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {poLine?.item?.name || 'Unknown Item'}
                          <LocalizedText text={' '} />
                          <span className="text-xs text-gray-500 block">
                            {poLine?.item?.itemCode}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-mono">
                          {item.shippedQuantity}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-mono">
                          {item.ciUnitPrice}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-mono">
                          {item.weightKg ?? '—'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-mono">
                          {item.volumeCbm ?? '—'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm">
                          {(() => {
                            // FR-04.3: flag over-shipments and shortfalls.
                            const ordered = Number(poLine?.quantity ?? 0);
                            const shippedTotal = Number(
                              poLine?.shippedQuantity ?? item.shippedQuantity,
                            );
                            if (!ordered) return '—';
                            if (shippedTotal > ordered)
                              return (
                                <span className="font-medium text-rose-700">
                                  Over-shipment (+{shippedTotal - ordered})
                                </span>
                              );
                            if (shippedTotal < ordered)
                              return (
                                <span className="font-medium text-amber-700">
                                  Shortfall ({ordered - shippedTotal} outstanding)
                                </span>
                              );
                            return (
                              <span className="font-medium text-emerald-700">
                                Complete
                              </span>
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column: Linking */}
        <div className="space-y-6">
          <div className="bg-white shadow overflow-hidden sm:rounded-lg border border-gray-200">
            <div className="px-4 py-5 sm:px-6 border-b border-gray-200">
              <h3 className="text-lg leading-6 font-medium text-gray-900">
                <LocalizedText
                  text={'\n                Linked Records\n              '}
                />
              </h3>
            </div>
            <div className="px-4 py-5 space-y-4">
              <div className="p-3 border rounded bg-blue-50">
                <p className="text-xs text-blue-800 font-bold uppercase mb-1">
                  <LocalizedText
                    text={
                      '\n                  Purchase Order\n                '
                    }
                  />
                </p>
                {po?.id && hasPermission('po:read') ? (
                  <Link
                    to={`/purchase-orders/${po.id}`}
                    className="text-sm font-medium text-blue-900 hover:underline"
                  >
                    {po.poNumber}
                  </Link>
                ) : (
                  <span className="text-sm font-medium text-blue-900">
                    {po?.poNumber || localize('Loading...')}
                  </span>
                )}
                {((shipment as any).purchaseOrders || [])
                  .filter((p: any) => p.id !== po?.id)
                  .map((p: any) => (
                    <div key={p.id}>
                      {hasPermission('po:read') ? (
                        <Link
                          to={`/purchase-orders/${p.id}`}
                          className="text-sm font-medium text-blue-900 hover:underline"
                        >
                          {p.poNumber}
                        </Link>
                      ) : (
                        <span className="text-sm font-medium text-blue-900">
                          {p.poNumber}
                        </span>
                      )}
                    </div>
                  ))}
              </div>

              {shipment.lcId && (
                <div className="p-3 border rounded bg-indigo-50">
                  <p className="text-xs text-indigo-800 font-bold uppercase mb-1">
                    <LocalizedText
                      text={
                        '\n                    Letter of Credit\n                  '
                      }
                    />
                  </p>
                  {hasPermission('lc:read') ? (
                    <Link
                      to={`/letters-of-credit/${shipment.lcId}`}
                      className="text-sm font-medium text-indigo-900 hover:underline"
                    >
                      <LocalizedText
                        text={'\n                    View Instrument (ID: '}
                      />
                      {shipment.lcId.split('-')[0]})
                    </Link>
                  ) : (
                    <span className="text-sm font-medium text-indigo-900">
                      {shipment.lcId.split('-')[0]}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Core Operational Tabs */}
      <div className="bg-white shadow rounded-lg border border-gray-200 mt-8">
        <div className="border-b border-gray-200 px-4">
          <nav
            className="-mb-px flex space-x-8 overflow-x-auto"
            aria-label={localize('Tabs')}
          >
            {[
              { id: 'documents', label: 'Documents' },
              { id: 'invoice', label: 'Commercial Invoice' },
              { id: 'costs', label: 'Cost Register' },
              { id: 'landed', label: 'Landed Cost' },
              { id: 'grn', label: 'Goods Receipt' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`
                  whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm
                  ${
                    activeTab === tab.id
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }
                `}
              >
                <LocalizedText text={tab.label} />
              </button>
            ))}
          </nav>
        </div>

        <div className="p-6">
          {activeTab === 'documents' && (
            <DocumentsTab shipmentId={shipment.id} />
          )}
          {activeTab === 'invoice' && (
            <CommercialInvoiceTab shipment={shipment} />
          )}
          {activeTab === 'costs' && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-6">
              <h3 className="text-lg font-semibold text-gray-900">
                <LocalizedText text="Shipment Cost Register" />
              </h3>
              <p className="mt-2 max-w-2xl text-sm text-gray-600">
                <LocalizedText text="Review and enter this shipment's charges, allocate shared costs, and check the cost ledger." />
              </p>
              <Link
                to={`/cost-buildup?shipmentId=${encodeURIComponent(shipment.id)}`}
                className="mt-4 inline-flex items-center rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              >
                <LocalizedText text="Open this shipment's cost register" />
              </Link>
            </div>
          )}
          {activeTab === 'landed' && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-6">
              <h3 className="text-lg font-semibold text-gray-900">
                <LocalizedText text="Landed Cost Calculation" />
              </h3>
              <p className="mt-2 max-w-2xl text-sm text-gray-600">
                <LocalizedText text="Compute this shipment's per-item landed cost, review allocation results, and check finalisation requirements." />
              </p>
              <Link
                to={`/landed-cost?shipmentId=${encodeURIComponent(shipment.id)}`}
                className="mt-4 inline-flex items-center rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
              >
                <LocalizedText text="Open this shipment's landed cost" />
              </Link>
            </div>
          )}
          {activeTab === 'grn' && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-6">
              <h3 className="text-lg font-semibold text-gray-900">
                <LocalizedText text="Goods Receipt Notes" />
              </h3>
              <p className="mt-2 max-w-2xl text-sm text-gray-600">
                <LocalizedText text="Create a receipt for this shipment or review its existing receipts, inspection results, and inventory posting status." />
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link
                  to={`/goods-receipts/new?shipmentId=${encodeURIComponent(shipment.id)}`}
                  className="inline-flex items-center rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  <LocalizedText text="Create GRN for this shipment" />
                </Link>
                <Link
                  to={`/goods-receipts?shipmentId=${encodeURIComponent(shipment.id)}`}
                  className="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  <LocalizedText text="View this shipment's GRNs" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
