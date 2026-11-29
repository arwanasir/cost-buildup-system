import { useUiText } from '@/lib/ui-text';
import { LocalizedText } from '@/components/ui/LocalizedText';
import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Button,
  Input,
  Modal,
  Badge,
  Skeleton,
  ErrorState,
  DualAmount,
  PermissionGate,
  Toast,
  FormError,
} from '@/components/ui';
import { BankChargesPanel } from '../components/BankChargesPanel';
import { RequiredDocumentsChecklist } from '../components/RequiredDocumentsChecklist';
import {
  useLetterOfCredit,
  useUpdateLcStatus,
  useGmApproveLc,
  useAmendLc,
  type LcStatus,
} from '../api';
import { useSettings } from '@/features/settings/api';
import { BackButton } from '@/components/ui/BackButton';
import { formatAmount4 } from '@/lib/money';

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  applied: ['opened'],
  opened: ['advised', 'amended'],
  advised: ['docs_submitted', 'amended'],
  amended: ['docs_submitted'],
  docs_submitted: ['docs_received'],
  docs_received: ['docs_checked'],
  docs_checked: ['accepted', 'discrepancies_found'],
  discrepancies_found: ['accepted', 'docs_checked'],
  accepted: ['payment_authorised'],
  payment_authorised: ['settled'],
  settled: [],
};

const STATUS_PIPELINE = [
  'applied',
  'opened',
  'advised',
  'amended',
  'docs_submitted',
  'docs_received',
  'docs_checked',
  'discrepancies_found',
  'accepted',
  'payment_authorised',
  'settled',
];

const amendSchema = z.object({
  amountDelta: z.number().optional(),
  newExpiryDate: z.string().optional(),
  newLastShipmentDate: z.string().optional(),
  description: z.string().min(1, 'Reason for amendment is required'),
  amendmentFeeEtb: z
    .number({ message: 'Amendment fee (ETB) is strictly required' })
    .positive('Amendment fee must be greater than zero'),
});
type AmendFormData = z.infer<typeof amendSchema>;

const DOC_GATED_TARGETS = new Set([
  'docs_submitted',
  'docs_received',
  'docs_checked',
  'accepted',
  'discrepancies_found',
  'payment_authorised',
  'settled',
]);

export function LetterOfCreditDetailPage() {
  const localize = useUiText();
  const { id } = useParams<{ id: string }>();
  const { data: lcData, isLoading, isError, refetch } = useLetterOfCredit(id!);
  const { data: settingsData } = useSettings();

  const updateStatus = useUpdateLcStatus();
  const gmApprove = useGmApproveLc();
  const amendLc = useAmendLc();

  const [isAmendModalOpen, setAmendModalOpen] = useState(false);
  const [isDiscrepancyModalOpen, setDiscrepancyModalOpen] = useState(false);
  const [discrepancyRemarks, setDiscrepancyRemarks] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const amendForm = useForm<AmendFormData>({
    resolver: zodResolver(amendSchema),
  });

  const lc = lcData;
  if (isLoading) return <Skeleton className="h-[800px] w-full" />;
  if (isError || !lc)
    return (
      <ErrorState
        message={localize('Failed to load LC')}
        onRetry={() => refetch()}
      />
    );

  const settings = settingsData || [];
  const gmThresholdSetting = settings.find(
    (s: any) => s.key === 'lc_gm_threshold',
  );
  const gmThreshold = gmThresholdSetting
    ? parseFloat(gmThresholdSetting.valueNumeric!)
    : 10000000;
  const needsGmApproval = parseFloat(lc.amountEtb) > gmThreshold;
  const canAdvance =
    lc.status === 'applied' ? !needsGmApproval || !!lc.gmApprovedBy : true;

  const allowedNext = ALLOWED_TRANSITIONS[lc.status] || [];
  const alreadyAmended =
    lc.status === 'amended' ||
    (lc.amendments?.length ?? 0) > 0 ||
    (lc.charges || []).some(
      (c: any) => c.chargeType === 'amendment_fee' && Number(c.amountEtb) > 0,
    );
  const visibleNext = allowedNext.filter(
    (next) => !(next === 'amended' && alreadyAmended),
  );
  const requiredDocs = (lc.documents || []).filter(
    (d) => d.isRequired !== false,
  );
  const docsMissingUploadCount = requiredDocs.filter(
    (d) => !d.objectKey,
  ).length;
  const docsNotReceivedCount = requiredDocs.filter(
    (d) => !d.isReceived,
  ).length;
  const docsAllReady =
    docsMissingUploadCount === 0 && docsNotReceivedCount === 0;
  const hasDocGatedNext = visibleNext.some((next) =>
    DOC_GATED_TARGETS.has(next),
  );

  const handleAdvanceStatus = async (nextStatus: string, remarks?: string) => {
    setActionError(null);

    if (DOC_GATED_TARGETS.has(nextStatus) && !docsAllReady) {
      setActionError(
        localize(
          'All required documents must be uploaded and marked as received (switch ON) before advancing.',
        ),
      );
      return;
    }

    if (nextStatus === 'discrepancies_found' && remarks === undefined) {
      setDiscrepancyRemarks(lc.discrepancyNotes || '');
      setDiscrepancyModalOpen(true);
      return;
    }

    try {
      await updateStatus.mutateAsync({
        id: lc.id,
        status: nextStatus as LcStatus,
        remarks,
      });
      if (nextStatus === 'discrepancies_found') {
        setDiscrepancyModalOpen(false);
        setDiscrepancyRemarks('');
      }
    } catch (e: any) {
      const msg =
        e?.response?.data?.message ||
        e?.message ||
        'Failed to advance LC status.';
      setActionError(Array.isArray(msg) ? msg.join(', ') : msg);
    }
  };

  const handleAmendSubmit = async (data: AmendFormData) => {
    if (amendLc.isPending || alreadyAmended) return;
    setActionError(null);
    amendLc.reset();
    try {
      await amendLc.mutateAsync({
        id: lc.id,
        data: {
          ...data,
          newExpiryDate: data.newExpiryDate
            ? new Date(data.newExpiryDate).toISOString()
            : undefined,
          newLastShipmentDate: data.newLastShipmentDate
            ? new Date(data.newLastShipmentDate).toISOString()
            : undefined,
        },
      });
      setAmendModalOpen(false);
      amendForm.reset();
    } catch (e: any) {
      const msg =
        e?.response?.data?.message ||
        e?.message ||
        'Failed to submit amendment.';
      setActionError(Array.isArray(msg) ? msg.join(', ') : msg);
    }
  };

  return (
    <div className="max-w-7xl mx-auto py-8 space-y-6">
      <BackButton to="/letters-of-credit" label="Back to letters of credit" />
      {actionError && (
        <Toast
          message={actionError}
          type="error"
          duration={6000}
          onClose={() => setActionError(null)}
        />
      )}
      {/* Header */}
      <div className="md:flex md:items-center md:justify-between bg-white p-6 rounded-lg shadow border border-gray-200">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl font-bold leading-7 text-gray-900 sm:truncate sm:text-3xl sm:tracking-tight flex items-center gap-4">
            {lc.lcNumber || 'DRAFT LC'}
            <Badge variant="info">
              {localize(lc.status.replaceAll('_', ' '))}
            </Badge>
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {lc.supplier?.name && (
              <>
                <LocalizedText text={'Supplier:'} />{' '}
                <span className="font-medium text-gray-900">
                  {lc.supplier.name}
                </span>{' '}
                |{' '}
              </>
            )}
            <LocalizedText text={'Issuing Bank:'} />{' '}
            <span className="font-medium text-gray-900">{lc.issuingBank}</span>{' '}
            | <LocalizedText text={'Type:'} />{' '}
            <span className="font-medium text-gray-900">
              {localize(lc.lcType.replaceAll('_', ' '))}
            </span>
            {lc.incoterm && (
              <>
                {' '}
                | <LocalizedText text={'Incoterm:'} />{' '}
                <span className="font-medium text-gray-900">{lc.incoterm}</span>
              </>
            )}
          </p>
        </div>
        <div className="mt-4 flex md:ml-4 md:mt-0 gap-3">
          {needsGmApproval && !lc.gmApprovedBy && lc.status === 'applied' && (
            <PermissionGate permission="lc:approve">
              <Button
                onClick={() => gmApprove.mutate(lc.id)}
                isLoading={gmApprove.isPending}
                variant="warning"
              >
                <LocalizedText
                  text={'\n                GM Approve\n              '}
                />
              </Button>
            </PermissionGate>
          )}

          {/* Advance Status Dropdown or Buttons */}
          {canAdvance &&
            visibleNext.map((next) =>
              next === 'amended' ? (
                <PermissionGate permission="lc:write" key={next}>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      amendLc.reset();
                      setAmendModalOpen(true);
                    }}
                  >
                    <LocalizedText
                      text={
                        '\n                    Amend LC\n                  '
                      }
                    />
                  </Button>
                </PermissionGate>
              ) : (
                <PermissionGate permission="lc:write" key={next}>
                  <Button
                    variant={
                      next === 'discrepancies_found' ? 'warning' : 'primary'
                    }
                    onClick={() => handleAdvanceStatus(next)}
                    isLoading={updateStatus.isPending}
                  >
                    <LocalizedText text={'Advance to '} />
                    {localize(next.replaceAll('_', ' '))}
                  </Button>
                </PermissionGate>
              ),
            )}
        </div>
      </div>

      {hasDocGatedNext && !docsAllReady && (
        <div
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <LocalizedText
            text={
              'Upload every required document and ensure its Received switch is ON before advancing to document presentation stages.'
            }
          />
        </div>
      )}

      {(lc.status === 'discrepancies_found' || lc.discrepancyNotes) && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <strong className="font-semibold">
            <LocalizedText text={'Discrepancy Found:'} />
          </strong>{' '}
          {lc.discrepancyNotes ||
            localize('No discrepancy description recorded.')}
        </div>
      )}

      {/* 11-Step Timeline */}
      <div className="bg-white p-6 rounded-lg shadow border border-gray-200 overflow-x-auto">
        <h3 className="text-lg font-medium leading-6 text-gray-900 mb-4">
          <LocalizedText text={'\n          Lifecycle Timeline\n        '} />
        </h3>
        <nav aria-label={localize('Progress')}>
          <ol role="list" className="flex items-center">
            {STATUS_PIPELINE.map((step, stepIdx) => {
              const isActive = lc.status === step;
              const isPast = STATUS_PIPELINE.indexOf(lc.status) > stepIdx;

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
        {/* Left Column: Financials & Dates */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white shadow overflow-hidden sm:rounded-lg border border-gray-200">
            <div className="px-4 py-5 sm:px-6 flex justify-between">
              <h3 className="text-lg leading-6 font-medium text-gray-900">
                <LocalizedText
                  text={'\n                Financial Value\n              '}
                />
              </h3>
            </div>
            <div className="border-t border-gray-200 px-4 py-5 sm:p-0">
              <dl className="sm:divide-y sm:divide-gray-200">
                <div className="py-4 sm:py-5 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
                  <dt className="text-sm font-medium text-gray-500">
                    <LocalizedText
                      text={
                        '\n                    LC Amount\n                  '
                      }
                    />
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2">
                    <DualAmount
                      amountForeign={lc.amountForeign}
                      amountEtb={lc.amountEtb}
                      currency={lc.currency}
                    />
                  </dd>
                </div>
                <div className="py-4 sm:py-5 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
                  <dt className="text-sm font-medium text-gray-500">
                    <LocalizedText text={'FX Rate'} />
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2 font-mono">
                    {lc.fxRate}
                  </dd>
                </div>
                <div className="py-4 sm:py-5 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
                  <dt className="text-sm font-medium text-gray-500">
                    <LocalizedText
                      text={
                        '\n                    Expiry Date\n                  '
                      }
                    />
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2">
                    {new Date(lc.expiryDate).toLocaleDateString()}
                  </dd>
                </div>
                <div className="py-4 sm:py-5 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
                  <dt className="text-sm font-medium text-gray-500">
                    <LocalizedText
                      text={
                        '\n                    Last Shipment Date\n                  '
                      }
                    />
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2">
                    {lc.lastShipmentDate
                      ? new Date(lc.lastShipmentDate).toLocaleDateString()
                      : 'N/A'}
                  </dd>
                </div>
                <div className="py-4 sm:py-5 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-6">
                  <dt className="text-sm font-medium text-gray-500">
                    <LocalizedText
                      text={
                        '\n                    GM Approval Status\n                  '
                      }
                    />
                  </dt>
                  <dd className="mt-1 text-sm text-gray-900 sm:mt-0 sm:col-span-2">
                    {needsGmApproval ? (
                      lc.gmApprovedBy ? (
                        <Badge variant="success">
                          <LocalizedText text={'Approved'} />
                        </Badge>
                      ) : (
                        <Badge variant="warning">
                          <LocalizedText text={'Pending Approval'} />
                        </Badge>
                      )
                    ) : (
                      <span className="text-gray-500">
                        <LocalizedText
                          text={
                            '\n                        Not Required (Below Threshold)\n                      '
                          }
                        />
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="bg-white shadow overflow-hidden sm:rounded-lg border border-gray-200">
            <div className="px-4 py-5 sm:px-6">
              <h3 className="text-lg leading-6 font-medium text-gray-900">
                <LocalizedText
                  text={'\n                Amendments Tracking\n              '}
                />
              </h3>
            </div>
            <div className="border-t border-gray-200 px-4 py-5">
              {lc.amendments?.length === 0 ? (
                <p className="text-sm text-gray-500">
                  <LocalizedText
                    text={
                      '\n                  No amendments have been made.\n                '
                    }
                  />
                </p>
              ) : (
                <ul className="space-y-4">
                  {lc.amendments?.map((amd) => (
                    <li
                      key={amd.id}
                      className="bg-gray-50 p-4 rounded border border-gray-200"
                    >
                      <div className="flex justify-between">
                        <span className="font-medium text-sm text-gray-900">
                          {amd.description}
                        </span>
                        <span className="text-xs text-gray-500">
                          {new Date(amd.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <div className="mt-2 text-sm text-gray-700 flex gap-4">
                        {amd.amountDelta && (
                          <span>
                            <LocalizedText
                              text={
                                '\n                            Amount Delta:'
                              }
                            />
                            <LocalizedText text={' '} />
                            <span className="font-mono">
                              {formatAmount4(amd.amountDelta)}
                            </span>
                          </span>
                        )}
                        {amd.newExpiryDate && (
                          <span>
                            <LocalizedText
                              text={'\n                            New Expiry:'}
                            />
                            <LocalizedText text={' '} />
                            {new Date(amd.newExpiryDate).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        <BankChargesPanel lc={lc} />

        {/* Right Column: Documents */}
        <div className="space-y-6">
          <RequiredDocumentsChecklist lc={lc} />
        </div>
      </div>

      {/* Amend Modal */}
      <Modal
        isOpen={isAmendModalOpen}
        onClose={() => setAmendModalOpen(false)}
        title={localize('Amend Letter of Credit')}
      >
        <form
          onSubmit={amendForm.handleSubmit(handleAmendSubmit)}
          className="space-y-4 mt-4"
        >
          <FormError error={amendLc.error} />
          <Input
            label={localize('Reason for Amendment *')}
            {...amendForm.register('description')}
            error={amendForm.formState.errors.description?.message}
          />
          <Input
            label={localize('Amount Delta (Foreign)')}
            type="number"
            step="0.01"
            {...amendForm.register('amountDelta', {
              setValueAs: (v) => (v === '' || Number.isNaN(Number(v)) ? undefined : Number(v)),
            })}
          />
          <Input
            label={localize('Amendment Fee (ETB) *')}
            type="number"
            step="0.01"
            {...amendForm.register('amendmentFeeEtb', { valueAsNumber: true })}
            error={amendForm.formState.errors.amendmentFeeEtb?.message}
          />
          <Input
            label={localize('New Expiry Date')}
            type="date"
            {...amendForm.register('newExpiryDate')}
          />
          <Input
            label={localize('New Last Shipment Date')}
            type="date"
            {...amendForm.register('newLastShipmentDate')}
          />

          <div className="mt-5 sm:mt-6 flex gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAmendModalOpen(false)}
              className="w-full"
            >
              <LocalizedText text={'\n              Cancel\n            '} />
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              isLoading={amendLc.isPending}
            >
              <LocalizedText
                text={'\n              Submit Amendment\n            '}
              />
            </Button>
          </div>
        </form>
      </Modal>

      {/* Discrepancy Found Modal */}
      <Modal
        isOpen={isDiscrepancyModalOpen}
        onClose={() => setDiscrepancyModalOpen(false)}
        title={localize('Record Document Discrepancy')}
      >
        <div className="space-y-4 mt-4">
          <p className="text-sm text-gray-600">
            <LocalizedText
              text={
                'Specify any discrepancies found during bank document inspection (if any).'
              }
            />
          </p>
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700">
              <LocalizedText text={'Discrepancy Found (if any)'} />
            </label>
            <textarea
              rows={3}
              className="block w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              placeholder={localize(
                'e.g. Late presentation, spelling mismatch on B/L, or leave blank if none',
              )}
              value={discrepancyRemarks}
              onChange={(e) => setDiscrepancyRemarks(e.target.value)}
            />
          </div>
          <div className="flex gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDiscrepancyModalOpen(false)}
              className="w-full"
            >
              <LocalizedText text={'Cancel'} />
            </Button>
            <Button
              type="button"
              variant="warning"
              className="w-full"
              isLoading={updateStatus.isPending}
              onClick={() =>
                handleAdvanceStatus('discrepancies_found', discrepancyRemarks)
              }
            >
              <LocalizedText text={'Save & Mark Discrepancies Found'} />
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
