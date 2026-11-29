import { LocalizedText } from '@/components/ui/LocalizedText';
import { useUiText } from '@/lib/ui-text';
import React, { useState } from 'react';
import { Button, Card, PermissionGate, Toast } from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  useShipmentCostEntries,
  useDeleteCostEntry,
  useShipmentCostSummary,
  type CostEntry,
} from '../api';
import {
  ClearingAgentInvoiceForm,
  PortChargesForm,
  StorageChargesForm,
} from '@/features/import-shipments/components/cost-register/ChargeForms';
import { CostSummaryBar } from './CostSummaryBar';
import { CostEntriesTable } from './CostEntriesTable';
import { AddCostEntryForm } from './AddCostEntryForm';
import { MarkActualModal } from './MarkActualModal';
import { ReverseEntryModal } from './ReverseEntryModal';
import { AllocateButton } from './AllocateButton';

export function CostRegister({
  shipmentId,
  isFinalised,
}: {
  shipmentId: string;
  isFinalised?: boolean;
}) {
  const localize = useUiText();
  const { data: entries, isLoading: loadingEntries } =
    useShipmentCostEntries(shipmentId);
  const { data: summary, isLoading: loadingSummary } =
    useShipmentCostSummary(shipmentId);

  const deleteMutation = useDeleteCostEntry();

  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const handleDeleteRequest = (id: string) => {
    setDeleteTargetId(id);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTargetId) return;
    try {
      await deleteMutation.mutateAsync(deleteTargetId);
      setDeleteTargetId(null);
    } catch (error: any) {
      const msg =
        error.response?.data?.message ||
        error.message ||
        'Failed to delete cost entry';
      setFeedbackError(Array.isArray(msg) ? msg.join(', ') : msg);
      setDeleteTargetId(null);
    }
  };

  const handleDeleteCancel = () => {
    setDeleteTargetId(null);
  };

  const [activeForm, setActiveForm] = useState<
    'clearing' | 'port' | 'storage' | 'general' | null
  >(null);
  const [markActualEntry, setMarkActualEntry] = useState<CostEntry | null>(
    null,
  );
  const [reverseEntry, setReverseEntry] = useState<CostEntry | null>(null);

  const activeEntries = (entries || []).filter(
    (e) => !e.reversedByEntryId && !e.reversesEntryId,
  );
  const blockedCategoryCodes = new Set(
    activeEntries
      .filter(
        (e) =>
          e.source === 'customs' ||
          e.source === 'lc_bank_charge' ||
          !e.isEstimated,
      )
      .map((e) => e.costCategory?.code)
      .filter((code): code is string => Boolean(code) && code !== 'OTHER'),
  );
  const hasClearing = blockedCategoryCodes.has('CLEARING');
  const hasPort = blockedCategoryCodes.has('PORT_HANDLING');
  const hasStorage = blockedCategoryCodes.has('STORAGE');

  if (loadingEntries || loadingSummary) {
    return (
      <Card className="p-8 text-center text-sm text-slate-500">
        <LocalizedText text={'Loading Cost Register...'} />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {feedbackError && (
        <Toast
          message={feedbackError}
          type="error"
          onClose={() => setFeedbackError(null)}
        />
      )}

      {/* Finalised Notice Banner */}
      {isFinalised && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-900">
          <svg
            className="h-5 w-5 shrink-0 text-emerald-600"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <span>
            <LocalizedText
              text={
                'This shipment cost buildup is finalised and locked. New entries cannot be added; use authorised reversal entries if adjustments are needed.'
              }
            />
          </span>
        </div>
      )}

      {/* Non-sticky Summary KPI Strip + Expandable Category Breakdown & Item Preview */}
      {summary && <CostSummaryBar summary={summary} />}

      {/* Clear Add Costs & Allocation Action Toolbar */}
      <Card className="border border-slate-200/90 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-[.14em] text-slate-400">
              <LocalizedText text={'Record Import Charges'} />
            </div>
            <PermissionGate permission="cost:write">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="primary"
                  disabled={isFinalised}
                  onClick={() => setActiveForm('general')}
                >
                  <LocalizedText text={'+ Add Cost Entry'} />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isFinalised || hasClearing}
                  onClick={() => setActiveForm('clearing')}
                >
                  <LocalizedText
                    text={
                      hasClearing
                        ? '+ Clearing Invoice (Added)'
                        : '+ Clearing Invoice'
                    }
                  />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isFinalised || hasPort}
                  onClick={() => setActiveForm('port')}
                >
                  <LocalizedText
                    text={hasPort ? '+ Port Charges (Added)' : '+ Port Charges'}
                  />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isFinalised || hasStorage}
                  onClick={() => setActiveForm('storage')}
                >
                  <LocalizedText
                    text={
                      hasStorage
                        ? '+ Storage Charges (Added)'
                        : '+ Storage Charges'
                    }
                  />
                </Button>
              </div>
            </PermissionGate>
          </div>

          <div className="space-y-1.5 border-t border-slate-100 pt-3 xl:border-t-0 xl:border-l xl:pl-5 xl:pt-0">
            <div className="text-[11px] font-bold uppercase tracking-[.14em] text-slate-400">
              <LocalizedText text={'Cost Allocation'} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AllocateButton
                shipmentId={shipmentId}
                isFinalised={isFinalised}
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Full-Width Cost Entries Ledger */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              <LocalizedText text={'Cost Entries Ledger'} />
            </h3>
            <p className="text-xs text-slate-500">
              {localize(
                `${entries?.length || 0} recorded entries grouped by cost category`,
              )}
            </p>
          </div>
        </div>

        <CostEntriesTable
          entries={entries || []}
          onDelete={handleDeleteRequest}
          onMarkActual={setMarkActualEntry}
          onReverse={setReverseEntry}
          isFinalised={isFinalised}
        />
      </div>

      {/* Styled confirmation dialog */}
      <ConfirmDialog
        isOpen={!!deleteTargetId}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Cost Entry"
        message="Are you sure you want to delete this cost entry? This action cannot be undone."
        confirmText="Delete"
        cancelText="Cancel"
        isDestructive={true}
        isLoading={deleteMutation.isPending}
      />

      <ClearingAgentInvoiceForm
        isOpen={activeForm === 'clearing'}
        onClose={() => setActiveForm(null)}
        shipmentId={shipmentId}
        existingEntries={activeEntries}
      />
      <PortChargesForm
        isOpen={activeForm === 'port'}
        onClose={() => setActiveForm(null)}
        shipmentId={shipmentId}
        existingEntries={activeEntries}
      />
      <StorageChargesForm
        isOpen={activeForm === 'storage'}
        onClose={() => setActiveForm(null)}
        shipmentId={shipmentId}
        existingEntries={activeEntries}
      />
      <AddCostEntryForm
        isOpen={activeForm === 'general'}
        onClose={() => setActiveForm(null)}
        shipmentId={shipmentId}
        existingEntries={activeEntries}
      />
      <MarkActualModal
        entry={markActualEntry}
        isOpen={!!markActualEntry}
        onClose={() => setMarkActualEntry(null)}
      />
      <ReverseEntryModal
        entry={reverseEntry}
        isOpen={!!reverseEntry}
        onClose={() => setReverseEntry(null)}
      />
    </div>
  );
}
