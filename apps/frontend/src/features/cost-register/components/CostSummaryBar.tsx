import { LocalizedText } from '@/components/ui/LocalizedText';
import { useUiText } from '@/lib/ui-text';
import React, { useState } from 'react';
import { type CostSummary } from '../api';
import { Button, Card, Table, Badge } from '@/components/ui';
import { formatAmount4 } from '@/lib/money';

function safeAmount4(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '0.0000';
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return '0.0000';
  try {
    return formatAmount4(String(value));
  } catch {
    return '0.0000';
  }
}

export function CostSummaryBar({ summary }: { summary: CostSummary }) {
  const localize = useUiText();
  const [expanded, setExpanded] = useState(false);

  const estimatedTotalNum = Number(summary?.variance?.estimatedTotalEtb ?? 0);
  const rawVariancePercent = Number(summary?.variance?.variancePercent ?? 0);
  const variancePercent = Number.isFinite(rawVariancePercent)
    ? rawVariancePercent
    : 0;
  const hasEstimates = estimatedTotalNum > 0;
  const varianceBadgeVariant = !hasEstimates
    ? 'secondary'
    : variancePercent > 0
      ? 'danger'
      : variancePercent < 0
        ? 'success'
        : 'secondary';

  return (
    <Card className="overflow-hidden border border-slate-200/90 bg-white shadow-sm">
      {/* KPI Totals Grid — sits in normal document flow so scrolling never blocks the ledger */}
      <div className="grid grid-cols-1 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-y-0 sm:divide-x xl:grid-cols-4">
        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-bold uppercase tracking-[.14em] text-slate-400">
            <LocalizedText text={'Supplier Cost (CI)'} />
          </div>
          <div className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums">
            <span className="mr-1.5 text-xs font-semibold text-slate-400">
              ETB
            </span>
            {safeAmount4(summary.totalSupplierCostEtb)}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-bold uppercase tracking-[.14em] text-slate-400">
            <LocalizedText text={'Additional Charges'} />
          </div>
          <div className="mt-1.5 text-xl font-bold tracking-tight text-teal-700 tabular-nums">
            <span className="mr-1.5 text-xs font-semibold text-teal-600/70">
              ETB
            </span>
            {safeAmount4(summary.totalAdditionalChargesEtb)}
          </div>
        </div>

        <div className="bg-slate-900/[0.025] p-4 sm:p-5">
          <div className="text-[11px] font-bold uppercase tracking-[.14em] text-teal-700">
            <LocalizedText text={'Grand Total Landed Cost'} />
          </div>
          <div className="mt-1.5 text-xl font-extrabold tracking-tight text-slate-900 tabular-nums">
            <span className="mr-1.5 text-xs font-semibold text-teal-700">
              ETB
            </span>
            {safeAmount4(summary.grandTotalEtb)}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[.14em] text-slate-400">
              <LocalizedText text={'Est vs Actual'} />
            </div>
            <div className="mt-1 text-xs font-medium text-slate-600 tabular-nums">
              {safeAmount4(summary?.variance?.estimatedTotalEtb)} /{' '}
              {safeAmount4(summary?.variance?.actualTotalEtb)}
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              {hasEstimates ? (
                <Badge variant={varianceBadgeVariant}>
                  {variancePercent > 0 ? '+' : ''}
                  {safeAmount4(summary?.variance?.varianceAmountEtb)} (
                  {variancePercent.toFixed(2)}%)
                </Badge>
              ) : (
                <Badge variant="secondary">
                  <LocalizedText text={'Actual Only (No Estimates)'} />
                </Badge>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Expand Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 sm:px-5">
        <span className="text-xs font-medium text-slate-500">
          {localize(
            `${summary.chargesByCategory?.length || 0} active cost categories · ${summary.itemPreviews?.length || 0} shipment items`,
          )}
        </span>
        <Button
          type="button"
          variant="outline"
          className="min-h-9 px-3 py-1.5 text-xs"
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? (
            <>
              <span>
                <LocalizedText text={'Hide Breakdown'} />
              </span>
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="m18 15-6-6-6 6" />
              </svg>
            </>
          ) : (
            <>
              <span>
                <LocalizedText text={'View Breakdown & Previews'} />
              </span>
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </>
          )}
        </Button>
      </div>

      {/* Expanded Details Panel */}
      {expanded && (
        <div className="grid grid-cols-1 gap-6 border-t border-slate-200 bg-slate-50/60 p-4 sm:p-5 xl:grid-cols-2">
          {/* Charges by Category */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-100 bg-slate-50/80 px-4 py-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                <LocalizedText text={'Charges by Category'} />
              </h4>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <thead>
                  <tr>
                    <th className="px-3 py-2 text-left text-xs">
                      <LocalizedText text={'Category'} />
                    </th>
                    <th className="px-3 py-2 text-right text-xs">
                      <LocalizedText text={'Estimated'} />
                    </th>
                    <th className="px-3 py-2 text-right text-xs">
                      <LocalizedText text={'Actual'} />
                    </th>
                    <th className="px-3 py-2 text-right text-xs">
                      <LocalizedText text={'Total'} />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y bg-white">
                  {(summary.chargesByCategory || []).map((cat, idx) => {
                    const hasBreakdown =
                      cat.estimatedAmountEtb !== undefined ||
                      cat.actualAmountEtb !== undefined;
                    return (
                      <tr key={cat.categoryId || cat.categoryName || idx}>
                        <td className="px-3 py-2 text-sm font-medium text-slate-800">
                          {cat.categoryName || cat.category || 'Uncategorized'}
                        </td>
                        <td className="px-3 py-2 text-right text-sm text-slate-500 tabular-nums">
                          {hasBreakdown ? safeAmount4(cat.estimatedAmountEtb) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right text-sm font-medium text-slate-700 tabular-nums">
                          {hasBreakdown ? safeAmount4(cat.actualAmountEtb) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right text-sm font-bold text-slate-900 tabular-nums">
                          {safeAmount4(cat.totalAmountEtb ?? cat.amountEtb)}
                        </td>
                      </tr>
                    );
                  })}
                  {(!summary.chargesByCategory ||
                    summary.chargesByCategory.length === 0) && (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3 py-5 text-center text-sm text-slate-400"
                      >
                        <LocalizedText text={'No additional charges recorded.'} />
                      </td>
                    </tr>
                  )}
                </tbody>
              </Table>
            </div>
          </div>

          {/* Per-Unit Preview */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-100 bg-slate-50/80 px-4 py-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                <LocalizedText text={'Per-Unit Landed Cost Preview (Draft)'} />
              </h4>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <thead>
                  <tr>
                    <th className="px-3 py-2 text-left text-xs">
                      <LocalizedText text={'Item'} />
                    </th>
                    <th className="px-3 py-2 text-right text-xs">
                      <LocalizedText text={'CI Value (ETB)'} />
                    </th>
                    <th className="px-3 py-2 text-right text-xs">
                      <LocalizedText text={'Allocated Costs'} />
                    </th>
                    <th className="px-3 py-2 text-right text-xs">
                      <LocalizedText text={'Unit LC (ETB)'} />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y bg-white">
                  {(summary.itemPreviews || []).map((item, idx) => (
                    <tr key={item.shipmentItemId || idx}>
                      <td className="px-3 py-2 text-sm font-medium text-slate-800">
                        <div>{item.itemName || item.itemId}</div>
                        {item.itemCode && (
                          <div className="text-[11px] font-normal text-slate-500">
                            {item.itemCode}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right text-sm text-slate-500 tabular-nums">
                        {safeAmount4(item.ciValueEtb)}
                      </td>
                      <td className="px-3 py-2 text-right text-sm text-slate-500 tabular-nums">
                        {safeAmount4(item.allocatedDraftCostsEtb)}
                      </td>
                      <td className="px-3 py-2 text-right text-sm font-bold text-teal-700 tabular-nums">
                        {safeAmount4(item.perUnitLandedCostEtb)}
                      </td>
                    </tr>
                  ))}
                  {(!summary.itemPreviews ||
                    summary.itemPreviews.length === 0) && (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3 py-5 text-center text-sm text-slate-400"
                      >
                        <LocalizedText text={'No items found in shipment.'} />
                      </td>
                    </tr>
                  )}
                </tbody>
              </Table>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
