import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useState } from 'react';
import {
  PageHeader,
  Card,
  Badge,
  Button,
  Tabs,
  Table,
  ErrorState,
  PermissionGate,
} from '@/components/ui';
import { useGrns } from '../api';
import { useCapabilities } from '@/features/system/api';
import { useNavigate, useSearchParams } from 'react-router-dom';

export function GoodsReceiptsListPage() {
  const { erpIntegration } = useCapabilities();
  const localize = useUiText();
  const { data: grnsResponse, isLoading, isError, refetch } = useGrns();
  const [searchParams] = useSearchParams();
  const shipmentIdFilter = searchParams.get('shipmentId');
  const [activeTab, setActiveTab] = useState('all');
  const navigate = useNavigate();

  const grns = Array.isArray(grnsResponse)
    ? grnsResponse
    : grnsResponse?.data || [];

  const TABS = [
    { id: 'all', label: 'All' },
    { id: 'draft', label: 'Draft' },
    { id: 'confirmed', label: 'Confirmed' },
    ...(erpIntegration
      ? [
          { id: 'posting_failed', label: 'Posting Failed' },
          { id: 'posted', label: 'Posted' },
        ]
      : []),
    { id: 'flagged_for_adjustment', label: 'Needs Cost Adjustment' },
  ];

  const filteredGrns = grns.filter(
    (grn: any) =>
      (!shipmentIdFilter || grn.shipmentId === shipmentIdFilter) &&
      (activeTab === 'all' || grn.status === activeTab),
  );

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'draft':
        return (
          <Badge variant="default">
            <LocalizedText text={'Draft'} />
          </Badge>
        );
      case 'confirmed':
        return (
          <Badge variant="info">
            <LocalizedText text={'Confirmed'} />
          </Badge>
        );
      case 'posting_failed':
        return (
          <Badge variant="danger">
            <LocalizedText text={'Posting Failed'} />
          </Badge>
        );
      case 'posted':
        return (
          <Badge variant="success">
            <LocalizedText text={'Posted'} />
          </Badge>
        );
      case 'flagged_for_adjustment':
        return (
          <Badge variant="warning">
            <LocalizedText text={'Flagged'} />
          </Badge>
        );
      default:
        return <Badge variant="default">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4">
        <PageHeader
          title={localize('Goods Receipts (GRN)')}
          description={localize(
            erpIntegration
              ? 'Manage inventory receiving, discrepancies, and ERP posting.'
              : 'Manage inventory receiving, discrepancies, and landed unit costs.',
          )}
        />
        <PermissionGate permission="grn:write">
          <Button
            variant="primary"
            onClick={() => navigate('/goods-receipts/new')}
          >
            <LocalizedText text={'\n          + New GRN\n        '} />
          </Button>
        </PermissionGate>
      </div>

      <Card className="p-0 bg-white shadow-sm border overflow-hidden">
        <div className="border-b px-4">
          <Tabs tabs={TABS} activeTab={activeTab} onChange={setActiveTab} />
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-gray-500">
            <LocalizedText
              text={'\n            Loading Goods Receipts...\n          '}
            />
          </div>
        ) : isError ? (
          <ErrorState
            message={localize(
              'The GRN service could not be reached. Try again, or check the API and database services.',
            )}
            onRetry={() => refetch()}
          />
        ) : filteredGrns.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            {localize(`No ${activeTab.replace(/_/g, ' ')} GRNs found.`)}
          </div>
        ) : (
          <>
            {/* Tablet/Mobile Layout (< 768px) */}
            <div className="md:hidden divide-y">
              {filteredGrns.map((grn: any) => (
                <div key={grn.id} className="p-4 hover:bg-gray-50">
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <h3 className="font-bold text-gray-900">
                        {grn.grnNumber}
                      </h3>
                      <p className="text-sm text-gray-500">
                        <LocalizedText
                          text={'\n                        Date: '}
                        />
                        {new Date(grn.receiptDate).toLocaleDateString()}
                      </p>
                    </div>
                    {getStatusBadge(grn.status)}
                  </div>
                  <div className="mt-2 text-sm text-gray-700">
                    <span className="font-medium">
                      <LocalizedText text={'Warehouse:'} />
                    </span>
                    <LocalizedText text={' '} />
                    {grn.warehouseLocation}
                  </div>
                  {grn.usesEstimatedCost && (
                    <div className="mt-1">
                      <span className="inline-flex items-center text-xs font-medium bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded">
                        <LocalizedText
                          text={
                            '\n                        Estimated Costs Applied\n                      '
                          }
                        />
                      </span>
                    </div>
                  )}
                  <div className="mt-4 flex justify-end">
                    <Button
                      variant="outline"
                      onClick={() => navigate(`/goods-receipts/${grn.id}`)}
                    >
                      <LocalizedText
                        text={
                          '\n                      View Details\n                    '
                        }
                      />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Layout (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <thead>
                  <tr className="bg-gray-50 border-b">
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase">
                      <LocalizedText
                        text={
                          '\n                      GRN Number\n                    '
                        }
                      />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase">
                      <LocalizedText
                        text={
                          '\n                      Receipt Date\n                    '
                        }
                      />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase">
                      <LocalizedText
                        text={
                          '\n                      Warehouse\n                    '
                        }
                      />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase">
                      <LocalizedText
                        text={
                          '\n                      Status\n                    '
                        }
                      />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase">
                      <LocalizedText
                        text={
                          '\n                      Flags\n                    '
                        }
                      />
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-gray-600 uppercase">
                      <LocalizedText
                        text={
                          '\n                      Action\n                    '
                        }
                      />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredGrns.map((grn: any) => (
                    <tr key={grn.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-semibold text-gray-900">
                        {grn.grnNumber}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600">
                        {new Date(grn.receiptDate).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600">
                        {grn.warehouseLocation}
                      </td>
                      <td className="px-4 py-3">
                        {getStatusBadge(grn.status)}
                      </td>
                      <td className="px-4 py-3">
                        {grn.usesEstimatedCost ? (
                          <span className="inline-flex items-center text-[10px] font-bold bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded uppercase">
                            <LocalizedText
                              text={
                                '\n                            Est. Cost\n                          '
                              }
                            />
                          </span>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="outline"
                          onClick={() => navigate(`/goods-receipts/${grn.id}`)}
                        >
                          <LocalizedText
                            text={
                              '\n                          View Details\n                        '
                            }
                          />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
