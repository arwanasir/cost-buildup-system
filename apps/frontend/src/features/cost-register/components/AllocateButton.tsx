import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useState } from 'react';
import { Button, Modal, PermissionGate, Toast } from '@/components/ui';
import {
  useAllocateShipmentCosts,
  useShipmentCostEntries,
  useUpdateCostEntry,
} from '../api';
import { AllocationDrawer } from './AllocationDrawer';

export function AllocateButton({
  shipmentId,
  isFinalised,
}: {
  shipmentId: string;
  isFinalised?: boolean;
}) {
  const localize = useUiText();
  const allocateMutation = useAllocateShipmentCosts();
  const { data: entries } = useShipmentCostEntries(shipmentId);
  const updateMutation = useUpdateCostEntry();
  const hasActiveEntries = Boolean(
    entries?.some((e) => !e.reversedByEntryId && !e.reversesEntryId),
  );

  const [showDrawer, setShowDrawer] = useState(false);
  const [showBR12Warning, setShowBR12Warning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleAllocate = async () => {
    try {
      await allocateMutation.mutateAsync(shipmentId);
      setShowDrawer(true);
    } catch (error: any) {
      const rawMsg = error.response?.data?.message || error.message;
      const msg = Array.isArray(rawMsg) ? rawMsg.join(', ') : String(rawMsg || '');
      if (/missing weights?|missing volumes?|positive weight|positive volume|BR12/i.test(msg)) {
        setShowBR12Warning(true);
      } else {
        setErrorMessage(`Allocation failed: ${msg}`);
      }
    }
  };

  const handleSwitchToByValue = async () => {
    if (!entries) return;

    const problematicEntries = entries.filter(
      (e) =>
        e.allocationMethod === 'by_weight' ||
        e.allocationMethod === 'by_volume',
    );

    try {
      await Promise.all(
        problematicEntries.map((entry) =>
          updateMutation.mutateAsync({
            id: entry.id,
            data: { allocationMethod: 'by_value' },
          }),
        ),
      );

      setShowBR12Warning(false);
      await handleAllocate();
    } catch {
      setErrorMessage('Failed to update cost entries.');
    }
  };

  return (
    <>
      {errorMessage && (
        <Toast
          message={errorMessage}
          type="error"
          onClose={() => setErrorMessage(null)}
        />
      )}

      <Button
        type="button"
        variant="outline"
        onClick={() => setShowDrawer(true)}
        disabled={!hasActiveEntries}
      >
        <LocalizedText text={'View Allocations'} />
      </Button>

      <PermissionGate permission="cost:write">
        <Button
          type="button"
          variant="primary"
          onClick={handleAllocate}
          isLoading={allocateMutation.isPending || updateMutation.isPending}
          disabled={isFinalised || !hasActiveEntries}
        >
          <LocalizedText text={'Allocate Costs'} />
        </Button>
      </PermissionGate>

      <Modal
        isOpen={showBR12Warning}
        onClose={() => setShowBR12Warning(false)}
        title={localize('BR12: Missing Measurements')}
      >
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <p className="mb-2 font-semibold">
            <LocalizedText text={'Cannot allocate by weight or volume.'} />
          </p>
          <p className="mb-3 text-sm">
            <LocalizedText
              text={
                'One or more items in this shipment are missing weight or volume measurements. The system cannot distribute entries assigned as "by_weight" or "by_volume".'
              }
            />
          </p>
          <p className="text-sm">
            <LocalizedText
              text={
                'Would you like to switch those cost entries to "By Value" and allocate automatically?'
              }
            />
          </p>
        </div>

        <div className="flex justify-end gap-3">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setShowBR12Warning(false)}
          >
            <LocalizedText text={'Cancel'} />
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={handleSwitchToByValue}
            isLoading={updateMutation.isPending}
          >
            <LocalizedText text={'Switch to By Value & Retry'} />
          </Button>
        </div>
      </Modal>

      <AllocationDrawer
        shipmentId={shipmentId}
        isOpen={showDrawer}
        onClose={() => setShowDrawer(false)}
      />
    </>
  );
}
