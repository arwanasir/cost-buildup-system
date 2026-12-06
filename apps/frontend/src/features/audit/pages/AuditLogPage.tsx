import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { api } from '@/lib/api-client';
import {
  Table,
  Button,
  Modal,
  Input,
  Select,
  DatePicker,
  Skeleton,
  ErrorState,
  Badge,
} from '@/components/ui';

interface AuditLog {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorId: string;
  actorName?: string | null;
  beforeValue: any;
  afterValue: any;
  occurredAt: string;
}

const ENTITY_TYPES = [
  { label: 'All Entities', value: '' },
  { label: 'Purchase Order', value: 'PURCHASE_ORDER' },
  { label: 'Letter of Credit', value: 'LETTER_OF_CREDIT' },
  { label: 'Import Shipment', value: 'IMPORT_SHIPMENT' },
  { label: 'Goods Receipt', value: 'GOODS_RECEIPT' },
  { label: 'Cost Register', value: 'COST_REGISTER' },
  { label: 'Policy Setting', value: 'POLICY_SETTING' },
  { label: 'User', value: 'USER' },
  { label: 'Tariff', value: 'TARIFF' },
  { label: 'Supplier', value: 'suppliers' },
  { label: 'Supplier Payment', value: 'supplierPayments' },
];

const ENTITY_LABELS: Record<string, string> = {
  users: 'User',
  importPurchaseOrders: 'Purchase Order',
  importShipments: 'Import Shipment',
  importCostEntries: 'Cost Entry',
  letterOfCredits: 'Letter of Credit',
  lettersOfCredit: 'Letter of Credit',
  goodsReceipts: 'Goods Receipt',
  customsDeclarations: 'Customs Declaration',
  suppliers: 'Supplier',
  supplierPayments: 'Supplier Payment',
  policySettings: 'Policy Setting',
  tariffs: 'Tariff',
};

function entityLabel(type: string): string {
  if (ENTITY_LABELS[type]) return ENTITY_LABELS[type];
  return type
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

function humaniseField(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(displayValue).join(', ');
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${humaniseField(k)}: ${displayValue(v)}`)
      .join('; ');
  }
  return String(value);
}

/** Before/after values as a readable table of changed fields. */
function AuditDiff({ before, after }: { before: any; after: any }) {
  const isRecord = (v: unknown): v is Record<string, unknown> =>
    !!v && typeof v === 'object' && !Array.isArray(v);
  const b = isRecord(before) ? before : {};
  const a = isRecord(after) ? after : {};
  const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)]));
  const changed =
    isRecord(before) && isRecord(after)
      ? keys.filter((k) => displayValue(b[k]) !== displayValue(a[k]))
      : keys;

  if (changed.length === 0) {
    return (
      <p className="text-sm text-gray-500">
        <LocalizedText text="No field changes were recorded for this entry." />
      </p>
    );
  }

  return (
    <div className="max-h-96 overflow-auto rounded-md border border-gray-200">
      <table className="min-w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs uppercase text-gray-600">
          <tr>
            <th className="px-3 py-2">
              <LocalizedText text="Field" />
            </th>
            <th className="px-3 py-2">
              <LocalizedText text="Before State" />
            </th>
            <th className="px-3 py-2">
              <LocalizedText text="After State" />
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {changed.map((key) => (
            <tr key={key}>
              <td className="px-3 py-2 font-medium text-gray-800">
                {humaniseField(key)}
              </td>
              <td className="px-3 py-2 text-red-700">{displayValue(b[key])}</td>
              <td className="px-3 py-2 text-green-700">
                {displayValue(a[key])}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AuditLogPage() {
  const localize = useUiText();
  const [filters, setFilters] = useState({
    entity_type: '',
    entity_id: '',
    actor_id: '',
    from: '',
    to: '',
  });

  const [appliedFilters, setAppliedFilters] = useState(filters);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);

  const { data, isLoading, isError, refetch } = useQuery<{
    data: AuditLog[];
    total: number;
  }>({
    queryKey: ['auditLogs', appliedFilters],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (appliedFilters.entity_type)
        params.append('entity_type', appliedFilters.entity_type);
      if (appliedFilters.entity_id)
        params.append('entity_id', appliedFilters.entity_id);
      if (appliedFilters.actor_id)
        params.append('actor_id', appliedFilters.actor_id);
      if (appliedFilters.from) params.append('from', appliedFilters.from);
      if (appliedFilters.to) params.append('to', appliedFilters.to);
      params.append('limit', '50'); // limit to 50 for now

      const res = await api.get(`/audit?${params.toString()}`);
      return res.data;
    },
  });

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedFilters(filters);
  };

  const handleClearFilters = () => {
    const cleared = {
      entity_type: '',
      entity_id: '',
      actor_id: '',
      from: '',
      to: '',
    };
    setFilters(cleared);
    setAppliedFilters(cleared);
  };

  const columns = [
    {
      header: 'Timestamp',
      accessor: (row: AuditLog) =>
        format(new Date(row.occurredAt), 'yyyy-MM-dd HH:mm:ss'),
    },
    {
      header: 'Action',
      accessor: (row: AuditLog) => (
        <Badge
          variant={
            row.action === 'create'
              ? 'success'
              : row.action === 'update'
                ? 'warning'
                : 'danger'
          }
        >
          <LocalizedText text={row.action.toUpperCase()} />
        </Badge>
      ),
    },
    {
      header: 'Entity Type',
      accessor: (row: AuditLog) => entityLabel(row.entityType),
    },
    {
      header: 'Entity ID',
      accessor: (row: AuditLog) => (
        <span className="font-mono text-xs" title={row.entityId}>
          {row.entityId ? `#${row.entityId.slice(0, 8)}` : '-'}
        </span>
      ),
    },
    {
      header: 'User',
      accessor: (row: AuditLog) =>
        row.actorName ? (
          <span title={row.actorId}>{row.actorName}</span>
        ) : (
          <span className="font-mono text-xs">{row.actorId}</span>
        ),
    },
    {
      header: 'Payload',
      accessor: (row: AuditLog) => (
        <button
          onClick={() => setSelectedLog(row)}
          className="text-blue-600 hover:text-blue-900 font-medium text-sm underline"
        >
          <LocalizedText text={'\n          View Diff\n        '} />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="sm:flex sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">
            <LocalizedText
              text={'\n            System Audit Log\n          '}
            />
          </h1>
          <p className="mt-2 text-sm text-gray-700">
            <LocalizedText
              text={
                '\n            Immutable ledger of all critical system mutations. Restricted to\n            System Admin and Finance Manager.\n          '
              }
            />
          </p>
        </div>
      </div>

      <div className="bg-white shadow sm:rounded-lg border border-gray-200">
        <form
          onSubmit={handleApplyFilters}
          className="p-4 space-y-4 sm:space-y-0 sm:flex sm:gap-4 sm:items-end"
        >
          <Select
            label={localize('Entity Type')}
            options={ENTITY_TYPES}
            value={filters.entity_type}
            onChange={(e) =>
              setFilters({ ...filters, entity_type: e.target.value })
            }
          />
          <Input
            label={localize('Entity ID')}
            placeholder={localize('Paste a full reference code')}
            value={filters.entity_id}
            onChange={(e) =>
              setFilters({ ...filters, entity_id: e.target.value })
            }
          />
          <Input
            label={localize('Actor ID')}
            placeholder={localize('Paste a full reference code')}
            value={filters.actor_id}
            onChange={(e) =>
              setFilters({ ...filters, actor_id: e.target.value })
            }
          />
          <DatePicker
            label={localize('From Date')}
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
          <DatePicker
            label={localize('To Date')}
            value={filters.to}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
          <div className="flex gap-2">
            <Button type="submit">
              <LocalizedText text={'Filter'} />
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={handleClearFilters}
            >
              <LocalizedText text={'\n              Clear\n            '} />
            </Button>
          </div>
        </form>
      </div>

      {isLoading ? (
        <Skeleton className="h-[600px] w-full" />
      ) : isError ? (
        <ErrorState
          message={localize(
            'Failed to load audit logs. Ensure you have the correct permissions.',
          )}
          onRetry={() => refetch()}
        />
      ) : (
        <Table columns={columns} data={data?.data || []} />
      )}

      {selectedLog && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedLog(null)}
          title={`${localize(selectedLog.action.replace(/_/g, ' '))} - ${localize(entityLabel(selectedLog.entityType))}`}
        >
          <div className="space-y-4">
            <AuditDiff
              before={selectedLog.beforeValue}
              after={selectedLog.afterValue}
            />

            <div className="mt-5 sm:mt-6">
              <Button onClick={() => setSelectedLog(null)} className="w-full">
                <LocalizedText
                  text={'\n                Close Viewer\n              '}
                />
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
