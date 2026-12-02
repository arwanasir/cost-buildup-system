import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { format } from 'date-fns';
import {
  useRecordSupplierPayment,
  useSupplier,
  useSupplierPayments,
  useSuppliers,
  type BankAccount,
  type Supplier,
  type SupplierPayment,
} from '../api';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  FormError,
  Input,
  PermissionGate,
  Select,
  Skeleton,
  Table,
  Toast,
} from '@/components/ui';
import { LocalizedText } from '@/components/ui/LocalizedText';
import { useUiText } from '@/lib/ui-text';
import { formatAmount4 } from '@/lib/money';

const STANDARD_CURRENCIES = ['USD', 'EUR', 'GBP', 'CNY', 'AED', 'ETB'];

const paymentFormSchema = z.object({
  supplierId: z.string().uuid('Please select a supplier'),
  invoiceReference: z
    .string()
    .trim()
    .min(1, 'Invoice / reference is required')
    .max(100, 'Invoice reference must be at most 100 characters'),
  paymentDate: z.string().min(1, 'Payment date is required'),
  currency: z.string().trim().length(3, 'Select a 3-letter currency'),
  amount: z.coerce
    .number()
    .refine(
      (v) => Number.isFinite(v) && v > 0,
      'Amount must be greater than zero',
    ),
  supplierBankAccountId: z
    .string()
    .uuid('Please select a matching supplier bank account'),
  bankPaymentReference: z
    .string()
    .trim()
    .min(1, 'Bank payment reference is required')
    .max(150, 'Bank payment reference must be at most 150 characters'),
});

interface SupplierPaymentsPanelProps {
  fixedSupplier?: Supplier;
}

export function SupplierPaymentsPanel({
  fixedSupplier,
}: SupplierPaymentsPanelProps) {
  const localize = useUiText();

  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(
    fixedSupplier?.id || '',
  );
  const [invoiceReference, setInvoiceReference] = useState('');
  const [paymentDate, setPaymentDate] = useState(
    () => new Date().toISOString().split('T')[0],
  );
  const [currency, setCurrency] = useState<string>(
    fixedSupplier?.defaultCurrency || 'USD',
  );
  const [amount, setAmount] = useState('');
  const [supplierBankAccountId, setSupplierBankAccountId] = useState('');
  const [bankPaymentReference, setBankPaymentReference] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [historySearch, setHistorySearch] = useState('');
  const [historyPage, setHistoryPage] = useState(1);

  useEffect(() => {
    if (fixedSupplier?.id) {
      setSelectedSupplierId(fixedSupplier.id);
      setCurrency(fixedSupplier.defaultCurrency || 'USD');
      setSupplierBankAccountId('');
      setFieldErrors({});
    }
  }, [fixedSupplier?.id, fixedSupplier?.defaultCurrency]);

  const { data: suppliersResponse } = useSuppliers(
    { page: 1, limit: 1000, isActive: true },
  );
  const suppliers = suppliersResponse?.data || [];

  const { data: loadedSupplier } = useSupplier(
    fixedSupplier ? '' : selectedSupplierId,
  );
  const activeSupplier = fixedSupplier || loadedSupplier;

  const currencyOptions = useMemo(() => {
    const codes = new Set(STANDARD_CURRENCIES);
    if (activeSupplier?.defaultCurrency) {
      codes.add(activeSupplier.defaultCurrency.trim().toUpperCase());
    }
    for (const acc of activeSupplier?.bankAccounts || []) {
      if (acc.currency) codes.add(acc.currency.trim().toUpperCase());
    }
    return Array.from(codes).map((code) => ({
      label: code,
      value: code,
      translate: false,
    }));
  }, [activeSupplier]);

  const matchingAccounts: BankAccount[] = useMemo(() => {
    const targetCurrency = currency.trim().toUpperCase();
    return (activeSupplier?.bankAccounts || []).filter(
      (acc) =>
        acc.isActive !== false &&
        acc.currency.trim().toUpperCase() === targetCurrency,
    );
  }, [activeSupplier, currency]);

  // Clear selected bank account whenever supplier/currency changes and it no longer matches
  useEffect(() => {
    if (
      supplierBankAccountId &&
      !matchingAccounts.some((acc) => acc.id === supplierBankAccountId)
    ) {
      setSupplierBankAccountId('');
    }
  }, [matchingAccounts, supplierBankAccountId]);

  const {
    data: paymentsData,
    isLoading: isPaymentsLoading,
    isError: isPaymentsError,
    refetch: refetchPayments,
  } = useSupplierPayments(selectedSupplierId || undefined, {
    invoiceReference: historySearch || undefined,
    page: historyPage,
    limit: 10,
  });

  const recordMutation = useRecordSupplierPayment();

  const handleSupplierChange = (newSupplierId: string) => {
    setSelectedSupplierId(newSupplierId);
    setSupplierBankAccountId('');
    setHistoryPage(1);
    setFieldErrors((prev) => ({ ...prev, supplierId: '', supplierBankAccountId: '' }));
    recordMutation.reset();

    const matched = suppliers.find((s) => s.id === newSupplierId);
    if (matched?.defaultCurrency) {
      setCurrency(matched.defaultCurrency.trim().toUpperCase());
    }
  };

  const handleCurrencyChange = (newCurrency: string) => {
    setCurrency(newCurrency);
    setSupplierBankAccountId('');
    setFieldErrors((prev) => ({
      ...prev,
      currency: '',
      supplierBankAccountId: '',
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    recordMutation.reset();

    const parsed = paymentFormSchema.safeParse({
      supplierId: selectedSupplierId,
      invoiceReference,
      paymentDate,
      currency,
      amount,
      supplierBankAccountId,
      bankPaymentReference,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || '');
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});

    await recordMutation.mutateAsync({
      supplierId: parsed.data.supplierId,
      data: {
        supplierBankAccountId: parsed.data.supplierBankAccountId,
        invoiceReference: parsed.data.invoiceReference,
        paymentDate: parsed.data.paymentDate,
        amount: parsed.data.amount,
        currency: parsed.data.currency.toUpperCase(),
        bankPaymentReference: parsed.data.bankPaymentReference,
      },
    });

    setAmount('');
    setBankPaymentReference('');
    setSupplierBankAccountId('');
    setToastMessage('Supplier payment recorded.');
  };

  const payments = paymentsData?.data || [];
  const totalPayments = paymentsData?.total || 0;

  const historyColumns = [
    {
      header: 'Payment Date',
      accessor: (row: SupplierPayment) => (
        <span className="whitespace-nowrap font-medium">
          {row.paymentDate
            ? format(new Date(`${row.paymentDate}T00:00:00`), 'yyyy-MM-dd')
            : '-'}
        </span>
      ),
    },
    ...(!fixedSupplier
      ? [
          {
            header: 'Supplier',
            accessor: (row: SupplierPayment) =>
              row.supplier ? (
                <Link
                  to={`/suppliers/${row.supplier.id}`}
                  className="font-medium text-blue-600 hover:underline"
                >
                  {row.supplier.name}
                </Link>
              ) : (
                '-'
              ),
          },
        ]
      : []),
    {
      header: 'Invoice / Ref',
      accessor: (row: SupplierPayment) => (
        <span className="font-mono font-semibold">{row.invoiceReference}</span>
      ),
    },
    {
      header: 'Amount',
      align: 'right' as const,
      accessor: (row: SupplierPayment) => (
        <span className="font-mono font-semibold">
          {formatAmount4(row.amount)} {row.currency}
        </span>
      ),
    },
    {
      header: 'Bank Account',
      accessor: (row: SupplierPayment) =>
        row.bankAccount ? (
          <div className="text-xs leading-5">
            <div className="font-semibold text-[var(--app-ink)]">
              {row.bankAccount.bankName}{' '}
              <Badge variant="primary" className="ml-1">
                {row.bankAccount.currency}
              </Badge>
            </div>
            <div className="font-mono text-[var(--app-muted)]">
              {row.bankAccount.ibanOrAccount}
              {row.bankAccount.swift ? ` · ${row.bankAccount.swift}` : ''}
            </div>
          </div>
        ) : (
          '-'
        ),
    },
    {
      header: 'Bank Payment Ref',
      accessor: (row: SupplierPayment) => (
        <span className="font-mono text-xs font-semibold">
          {row.bankPaymentReference}
        </span>
      ),
    },
    {
      header: 'Recorded By',
      accessor: (row: SupplierPayment) => (
        <div className="text-xs leading-5">
          <div className="font-medium text-[var(--app-ink)]">
            {row.createdByUser?.fullName ||
              row.createdByUser?.email ||
              row.createdBy ||
              '-'}
          </div>
          <div className="text-[var(--app-muted)]">
            {row.createdAt
              ? format(new Date(row.createdAt), 'yyyy-MM-dd HH:mm')
              : '-'}
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {toastMessage && (
        <Toast
          type="success"
          message={toastMessage}
          onClose={() => setToastMessage(null)}
        />
      )}

      <PermissionGate permission="supplier_payments:write">
        <Card>
          <Card.Header>
            <div>
              <h3 className="text-base font-bold text-[var(--app-ink)]">
                <LocalizedText text="Record Supplier Payment" />
              </h3>
              <p className="mt-0.5 text-xs text-[var(--app-muted)]">
                <LocalizedText text="Offline payment log only — no bank transfer or payment gateway call is initiated." />
              </p>
            </div>
            <Badge variant="info" dot>
              <LocalizedText text="Partial Payments Supported" />
            </Badge>
          </Card.Header>

          <Card.Body>
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {recordMutation.error && <FormError error={recordMutation.error} />}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {fixedSupplier ? (
                  <div>
                    <label className="mb-1.5 block text-[13px] font-semibold text-[var(--app-ink2)]">
                      {localize('Supplier')}
                    </label>
                    <div
                      className="flex min-h-10 items-center justify-between rounded-[10px] border px-3.5 py-2 text-sm font-semibold"
                      style={{
                        backgroundColor: 'var(--app-surface2)',
                        borderColor: 'var(--app-line)',
                        color: 'var(--app-ink)',
                      }}
                    >
                      <span>{fixedSupplier.name}</span>
                      <Badge variant="default">
                        {fixedSupplier.defaultCurrency}
                      </Badge>
                    </div>
                  </div>
                ) : (
                  <Select
                    label="Supplier *"
                    value={selectedSupplierId}
                    onChange={(e) => handleSupplierChange(e.target.value)}
                    error={fieldErrors.supplierId}
                    options={[
                      { label: 'Select a supplier...', value: '' },
                      ...suppliers.map((s) => ({
                        label: `${s.name} (${s.defaultCurrency})`,
                        value: s.id,
                        translate: false,
                      })),
                    ]}
                  />
                )}

                <Input
                  label="Invoice / Reference *"
                  placeholder="e.g. INV-2026-001"
                  value={invoiceReference}
                  onChange={(e) => {
                    setInvoiceReference(e.target.value);
                    setFieldErrors((prev) => ({
                      ...prev,
                      invoiceReference: '',
                    }));
                  }}
                  error={fieldErrors.invoiceReference}
                />

                <Input
                  label="Payment Date *"
                  type="date"
                  value={paymentDate}
                  onChange={(e) => {
                    setPaymentDate(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, paymentDate: '' }));
                  }}
                  error={fieldErrors.paymentDate}
                />

                <Select
                  label="Payment Currency *"
                  value={currency}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  error={fieldErrors.currency}
                  options={currencyOptions}
                />

                <Input
                  label="Amount *"
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  placeholder="0.0000"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, amount: '' }));
                  }}
                  rightAddon={<span className="text-xs font-bold">{currency}</span>}
                  error={fieldErrors.amount}
                />

                <Select
                  label="Supplier Bank Account *"
                  value={supplierBankAccountId}
                  onChange={(e) => {
                    setSupplierBankAccountId(e.target.value);
                    setFieldErrors((prev) => ({
                      ...prev,
                      supplierBankAccountId: '',
                    }));
                  }}
                  disabled={!selectedSupplierId || matchingAccounts.length === 0}
                  error={fieldErrors.supplierBankAccountId}
                  hint={
                    !selectedSupplierId
                      ? 'Choose a supplier first to view matching accounts.'
                      : matchingAccounts.length === 0
                        ? `No active bank accounts in ${currency} for this supplier.`
                        : `Showing ${matchingAccounts.length} account(s) in ${currency}.`
                  }
                  options={
                    matchingAccounts.length === 0
                      ? [
                          {
                            label: selectedSupplierId
                              ? `No ${currency} accounts available`
                              : 'Select supplier first',
                            value: '',
                            translate: false,
                          },
                        ]
                      : [
                          {
                            label: `Select ${currency} account...`,
                            value: '',
                            translate: false,
                          },
                          ...matchingAccounts.map((acc) => ({
                            label: `${acc.bankName} — ${acc.ibanOrAccount} (${acc.currency.trim()})${acc.isDefault ? ' [Default]' : ''}`,
                            value: acc.id,
                            translate: false,
                          })),
                        ]
                  }
                />

                <div className="md:col-span-2 lg:col-span-3">
                  <Input
                    label="Bank Payment Reference *"
                    placeholder="e.g. FT-2026-99412 / TT Advice Number"
                    value={bankPaymentReference}
                    onChange={(e) => {
                      setBankPaymentReference(e.target.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        bankPaymentReference: '',
                      }));
                    }}
                    error={fieldErrors.bankPaymentReference}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[var(--app-line)] pt-4">
                <Button
                  type="submit"
                  isLoading={recordMutation.isPending}
                >
                  <LocalizedText text="Record Payment" />
                </Button>
              </div>
            </form>
          </Card.Body>
        </Card>
      </PermissionGate>

      <Card>
        <Card.Header className="flex-wrap">
          <div>
            <h3 className="text-base font-bold text-[var(--app-ink)]">
              <LocalizedText text="Payment History" />
            </h3>
            <p className="mt-0.5 text-xs text-[var(--app-muted)]">
              <LocalizedText text="Recorded payments, selected bank accounts, bank references, and audit creator details." />
            </p>
          </div>
          <div className="w-full sm:w-64">
            <Input
              placeholder="Filter by invoice reference..."
              value={historySearch}
              onChange={(e) => {
                setHistorySearch(e.target.value);
                setHistoryPage(1);
              }}
            />
          </div>
        </Card.Header>

        <Card.Body className="space-y-4">
          {isPaymentsLoading ? (
            <Skeleton className="h-56 w-full" />
          ) : isPaymentsError ? (
            <ErrorState
              message="Failed to load supplier payments"
              onRetry={() => refetchPayments()}
            />
          ) : payments.length === 0 ? (
            <EmptyState
              title="No supplier payments recorded"
              description={
                selectedSupplierId
                  ? 'No payments match this supplier or invoice filter yet.'
                  : 'Select a supplier above or record a payment to see it in the history.'
              }
            />
          ) : (
            <>
              <Table columns={historyColumns} data={payments} />
              {totalPayments > 10 && (
                <div className="flex items-center justify-between border-t border-[var(--app-line)] pt-3 text-xs text-[var(--app-muted)]">
                  <span>
                    <LocalizedText text="Total: " />
                    {totalPayments}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={historyPage === 1}
                      onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    >
                      <LocalizedText text="Previous" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={historyPage * 10 >= totalPayments}
                      onClick={() => setHistoryPage((p) => p + 1)}
                    >
                      <LocalizedText text="Next" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </Card.Body>
      </Card>
    </div>
  );
}
