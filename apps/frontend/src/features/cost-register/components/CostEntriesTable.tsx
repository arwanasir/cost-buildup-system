import { LocalizedText } from '@/components/ui/LocalizedText';
import { useUiText } from '@/lib/ui-text';
import React from 'react';
import { Table, Badge, Button, PermissionGate } from '@/components/ui';
import { type CostEntry, useCostEntryAttachment } from '../api';
import { useAuthStore } from '@/store/auth.store';
import { formatAmount4, formatFx } from '@/lib/money';

function AttachmentLink({
  entryId,
  hasAttachment,
}: {
  entryId: string;
  hasAttachment: boolean;
}) {
  const { data } = useCostEntryAttachment(entryId, hasAttachment);

  if (!hasAttachment) return <span className="text-slate-400">—</span>;

  return data?.url ? (
    <a
      href={data.url}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-teal-700 hover:underline"
    >
      <LocalizedText text={'View'} />
    </a>
  ) : (
    <span className="text-xs text-slate-400">
      <LocalizedText text={'Loading...'} />
    </span>
  );
}

function getSourceLabel(source?: string): string {
  switch (source) {
    case 'customs':
      return 'Customs';
    case 'lc_bank_charge':
      return 'LC Bank';
    case 'po_estimate':
      return 'PO Estimate';
    case 'manual':
      return 'Manual';
    default:
      return 'System';
  }
}

export function CostEntriesTable({
  entries,
  onDelete,
  onMarkActual,
  onReverse,
  isFinalised,
}: {
  entries: CostEntry[];
  onDelete: (id: string) => void;
  onMarkActual: (entry: CostEntry) => void;
  onReverse: (entry: CostEntry) => void;
  isFinalised?: boolean;
}) {
  const localize = useUiText();
  const hasCostApprovePermission = useAuthStore((s) =>
    s.hasPermission('cost:approve'),
  );

  const grouped = entries.reduce(
    (acc, entry) => {
      const cat = entry.costCategory?.name || 'Uncategorized';
      if (!acc[cat]) acc[cat] = [];
      acc[cat].push(entry);
      return acc;
    },
    {} as Record<string, CostEntry[]>,
  );

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <Table>
        <thead>
          <tr className="border-b bg-slate-50">
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
              <LocalizedText text={'Details & Status'} />
            </th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
              <LocalizedText text={'Provider & Invoice'} />
            </th>
            <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-600">
              <LocalizedText text={'Foreign Amount'} />
            </th>
            <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-600">
              <LocalizedText text={'FX Rate'} />
            </th>
            <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-600">
              <LocalizedText text={'ETB Amount'} />
            </th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
              <LocalizedText text={'Allocation Method'} />
            </th>
            <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider text-slate-600">
              <LocalizedText text={'Attachment'} />
            </th>
            <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-600">
              <LocalizedText text={'Actions'} />
            </th>
          </tr>
        </thead>
        <tbody className="divide-y bg-white">
          {Object.entries(grouped).map(([categoryName, catEntries]) => {
            const categorySubtotal = catEntries.reduce((sum, entry) => {
              if (entry.reversedByEntryId || entry.reversesEntryId) return sum;
              return sum + (parseFloat(entry.amountEtb || '0') || 0);
            }, 0);

            return (
              <React.Fragment key={categoryName}>
                <tr className="bg-slate-100/90">
                  <td
                    colSpan={4}
                    className="px-4 py-2.5 font-bold text-slate-800"
                  >
                    <span>{categoryName}</span>
                    <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200">
                      {catEntries.length}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-bold text-teal-800 tabular-nums">
                    ETB {formatAmount4(categorySubtotal.toFixed(4))}
                  </td>
                  <td colSpan={3} />
                </tr>

                {catEntries.map((entry) => {
                  const isManual = entry.source === 'manual';
                  const isReversed = Boolean(entry.reversedByEntryId);
                  const isReversal = Boolean(entry.reversesEntryId);
                  const isSystem = !isManual;
                  const isEtb = entry.currency?.toUpperCase() === 'ETB';
                  const hasForeignValue = !isEtb && entry.amountForeign != null;
                  const canEditOrDelete =
                    !isFinalised && isManual && !isReversed && !isReversal;

                  const fallbackDetail =
                    entry.source === 'customs'
                      ? 'ERCA Customs Tax'
                      : entry.source === 'lc_bank_charge'
                        ? 'LC Bank Charge'
                        : entry.source === 'po_estimate'
                          ? 'Estimated at PO'
                          : categoryName;

                  const providerDisplay =
                    entry.providerName ||
                    (entry.source === 'customs'
                      ? 'ERCA Customs Authority'
                      : '—');

                  return (
                    <tr
                      key={entry.id}
                      className={`transition-colors hover:bg-slate-50/80 ${
                        isReversed ? 'opacity-60' : ''
                      }`}
                    >
                      <td className="px-4 py-3 align-top">
                        <div className="font-semibold text-slate-900">
                          {entry.costSubcategory || localize(fallbackDetail)}
                        </div>
                        {entry.itemName && (
                          <div className="mt-1 text-xs font-medium text-teal-800">
                            <LocalizedText text={'Item:'} /> {entry.itemName}
                            {entry.itemCode ? ` (${entry.itemCode})` : ''}
                          </div>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {isReversed ? (
                            <Badge variant="secondary">
                              <LocalizedText text={'Reversed'} />
                            </Badge>
                          ) : isReversal ? (
                            <Badge variant="danger">
                              <LocalizedText text={'Reversal'} />
                            </Badge>
                          ) : entry.isEstimated ? (
                            <Badge variant="warning">
                              <LocalizedText text={'Estimated'} />
                            </Badge>
                          ) : (
                            <Badge variant="success">
                              <LocalizedText text={'Actual'} />
                            </Badge>
                          )}
                          {entry.includedInInvoice && (
                            <Badge variant="info">
                              <LocalizedText text={'In invoice value'} />
                            </Badge>
                          )}
                          {!isManual && (
                            <Badge variant="secondary">
                              <LocalizedText text={getSourceLabel(entry.source)} />
                            </Badge>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top">
                        <div className="font-medium text-slate-800">
                          {providerDisplay}
                        </div>
                        <div className="text-xs text-slate-500">
                          {entry.invoiceNumber || '—'}
                        </div>
                        {entry.invoiceDate && (
                          <div className="text-[11px] text-slate-400">
                            {entry.invoiceDate}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right align-top tabular-nums">
                        {hasForeignValue ? (
                          <>
                            <div className="font-semibold text-slate-700">
                              {formatAmount4(entry.amountForeign!)}
                            </div>
                            <div className="text-xs text-slate-500">
                              {entry.currency}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="font-medium text-slate-400">—</div>
                            <div className="text-[11px] text-slate-400">
                              <LocalizedText text={'Local (ETB)'} />
                            </div>
                          </>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right align-top text-slate-600 tabular-nums">
                        {isEtb ? '1.000000' : formatFx(entry.fxRate)}
                      </td>

                      <td
                        className={`px-4 py-3 text-right align-top font-bold tabular-nums ${
                          isReversed
                            ? 'text-slate-400 line-through'
                            : isReversal
                              ? 'text-rose-700'
                              : 'text-slate-900'
                        }`}
                      >
                        {formatAmount4(entry.amountEtb)}
                      </td>

                      <td className="px-4 py-3 align-top">
                        <Badge variant="default" className="text-xs font-normal">
                          {entry.allocationMethod.replaceAll('_', ' ')}
                        </Badge>
                      </td>

                      <td className="px-4 py-3 text-center align-top">
                        <AttachmentLink
                          entryId={entry.id}
                          hasAttachment={Boolean(
                            entry.attachmentKey || entry.attachment,
                          )}
                        />
                      </td>

                      <td className="px-4 py-3 text-right align-top">
                        <div className="flex justify-end gap-2">
                          {canEditOrDelete ? (
                            <>
                              {entry.isEstimated && (
                                <PermissionGate permission="cost:write">
                                  <Button
                                    variant="primary"
                                    onClick={() => onMarkActual(entry)}
                                  >
                                    <LocalizedText text={'Mark Actual'} />
                                  </Button>
                                </PermissionGate>
                              )}
                              {!entry.isEstimated && hasCostApprovePermission && (
                                <Button
                                  variant="outline"
                                  className="min-h-0 px-2.5 py-1 text-xs border-amber-300 text-amber-800 hover:bg-amber-50"
                                  onClick={() => onReverse(entry)}
                                >
                                  <LocalizedText text={'Reverse'} />
                                </Button>
                              )}
                              <PermissionGate permission="cost:write">
                                <Button
                                  variant="outline"
                                  onClick={() => onDelete(entry.id)}
                                >
                                  <LocalizedText text={'Delete'} />
                                </Button>
                              </PermissionGate>
                            </>
                          ) : (
                            <span
                              title={localize(
                                isFinalised
                                  ? 'Locked (Shipment finalised)'
                                  : isSystem
                                    ? 'Locked (Auto-generated system entry)'
                                    : 'Locked (Reversed / reversal entry)',
                              )}
                              aria-label={localize('Locked cost entry')}
                              className="inline-flex items-center justify-center rounded-lg bg-slate-100 p-1.5 text-slate-500"
                            >
                              <svg
                                className="h-4 w-4"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <rect
                                  x="3"
                                  y="11"
                                  width="18"
                                  height="11"
                                  rx="2"
                                />
                                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                              </svg>
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          })}
          {entries.length === 0 && (
            <tr>
              <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                <LocalizedText text={'No cost entries recorded yet.'} />
              </td>
            </tr>
          )}
        </tbody>
      </Table>
    </div>
  );
}
