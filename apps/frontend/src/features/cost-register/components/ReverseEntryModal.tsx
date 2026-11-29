import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal, Input, Button } from '@/components/ui';
import { useReverseCostEntry, type CostEntry } from '../api';
import { formatAmount4 } from '@/lib/money';

const formSchema = z.object({
  reason: z
    .string()
    .min(
      5,
      'A detailed reason (min 5 characters) is required for audit trails.',
    ),
});

type FormData = z.infer<typeof formSchema>;

export function ReverseEntryModal({
  entry,
  isOpen,
  onClose,
}: {
  entry: CostEntry | null;
  isOpen: boolean;
  onClose: () => void;
}) {
  const localize = useUiText();
  const reverseMutation = useReverseCostEntry();
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      reason: '',
    },
  });

  React.useEffect(() => {
    if (isOpen) {
      setSubmitError(null);
      form.reset();
    }
  }, [isOpen, form]);

  const onSubmit = async (data: FormData) => {
    if (!entry) return;
    setSubmitError(null);
    try {
      await reverseMutation.mutateAsync({
        id: entry.id,
        data: { reason: data.reason },
      });
      onClose();
    } catch (e: any) {
      const msg =
        e.response?.data?.message || e.message || 'Failed to reverse cost entry';
      setSubmitError(Array.isArray(msg) ? msg.join(', ') : msg);
    }
  };

  if (!entry) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={localize('Reverse Cost Entry')}
    >
      <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-800">
        <strong className="block mb-1">
          <LocalizedText
            text={'\n          WARNING: Secure Financial Reversal\n        '}
          />
        </strong>
        <LocalizedText
          text={
            '\n        You are about to cryptographically reverse an actualized ledger entry\n        (ETB '
          }
        />
        {formatAmount4(entry.amountEtb)}
        <LocalizedText
          text={
            '). This will create a\n        negative offset entry and flag the original entry as reversed. This\n        action is permanently audited.\n      '
          }
        />
      </div>

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {submitError}
          </div>
        )}
        <Input
          label={localize('Reversal Reason (Audit Trail) *')}
          {...form.register('reason')}
          error={form.formState.errors.reason?.message}
        />

        <div className="flex justify-end gap-2 pt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={reverseMutation.isPending}
          >
            <LocalizedText text={'\n            Cancel\n          '} />
          </Button>
          <Button
            type="submit"
            variant="danger"
            isLoading={reverseMutation.isPending}
          >
            <LocalizedText
              text={'\n            Execute Reversal\n          '}
            />
          </Button>
        </div>
      </form>
    </Modal>
  );
}
