import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/utils';
import { SupplierPaymentsPanel } from '../SupplierPaymentsPanel';
import { useAuthStore } from '@/store/auth.store';
import type { Supplier } from '../../api';

const API_URL = 'http://localhost:3000/api/v1';

const SUPPLIER_ID = '11111111-1111-4111-8111-111111111111';
const USD_ACCOUNT_ID = '22222222-2222-4222-8222-222222222222';
const EUR_ACCOUNT_ID = '33333333-3333-4333-8333-333333333333';

const mockSupplier: Supplier = {
  id: SUPPLIER_ID,
  name: 'EuroTrade Machinery GmbH',
  country: 'Germany',
  tin: 'DE-998877',
  contactPerson: 'Klaus',
  phone: '+49-1234',
  email: 'klaus@eurotrade.de',
  paymentTerms: 'TT 30',
  defaultCurrency: 'USD',
  leadTimeDays: 25,
  isActive: true,
  createdAt: '2026-11-01T00:00:00.000Z',
  bankAccounts: [
    {
      id: USD_ACCOUNT_ID,
      bankName: 'Citibank USD Account',
      swift: 'CITIUS33',
      ibanOrAccount: 'US-00112233',
      currency: 'USD',
      isDefault: true,
    },
    {
      id: EUR_ACCOUNT_ID,
      bankName: 'Deutsche Bank EUR Account',
      swift: 'DEUTDEFF',
      ibanOrAccount: 'DE89370400440532013000',
      currency: 'EUR',
      isDefault: false,
    },
  ],
};

describe('SupplierPaymentsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'fin-user-1',
        email: 'finance.officer@company.com',
        fullName: 'Finance Officer',
        role: 'finance_officer',
      },
      permissions: [
        'supplier_payments:read',
        'supplier_payments:write',
      ],
      accessToken: 'test-token',
      initialized: true,
    });
  });

  it('filters bank accounts by selected currency and records partial payments into payment history', async () => {
    const paymentsStore: any[] = [];
    let postedBody: any = null;

    server.use(
      http.get(`${API_URL}/suppliers`, () =>
        HttpResponse.json({ data: [mockSupplier], total: 1 }),
      ),
      http.get(`${API_URL}/suppliers/${SUPPLIER_ID}/payments`, () =>
        HttpResponse.json({
          data: paymentsStore,
          total: paymentsStore.length,
        }),
      ),
      http.post(
        `${API_URL}/suppliers/${SUPPLIER_ID}/payments`,
        async ({ request }) => {
          postedBody = await request.json();
          const chosenAcc = mockSupplier.bankAccounts!.find(
            (a) => a.id === postedBody.supplierBankAccountId,
          );
          const created = {
            id: `pay-${paymentsStore.length + 1}`,
            supplierId: SUPPLIER_ID,
            supplierBankAccountId: postedBody.supplierBankAccountId,
            invoiceReference: postedBody.invoiceReference,
            paymentDate: postedBody.paymentDate,
            amount: Number(postedBody.amount).toFixed(4),
            currency: postedBody.currency,
            bankPaymentReference: postedBody.bankPaymentReference,
            createdBy: 'fin-user-1',
            createdAt: '2026-12-01T12:00:00.000Z',
            bankAccount: chosenAcc,
            createdByUser: {
              id: 'fin-user-1',
              fullName: 'Finance Officer',
              email: 'finance.officer@company.com',
            },
          };
          paymentsStore.unshift(created);
          return HttpResponse.json(created, { status: 201 });
        },
      ),
    );

    renderWithProviders(<SupplierPaymentsPanel fixedSupplier={mockSupplier} />);

    const bankSelect = screen.getByLabelText(
      /Supplier Bank Account/i,
    ) as HTMLSelectElement;
    const currencySelect = screen.getByLabelText(
      /Payment Currency/i,
    ) as HTMLSelectElement;

    // Default currency is USD -> only USD account is offered, not EUR account
    expect(currencySelect.value).toBe('USD');
    let optionTexts = Array.from(bankSelect.options).map((o) => o.text);
    expect(optionTexts.some((t) => t.includes('Citibank USD Account'))).toBe(
      true,
    );
    expect(
      optionTexts.some((t) => t.includes('Deutsche Bank EUR Account')),
    ).toBe(false);

    // Switch currency to EUR -> only EUR account is offered, not USD account
    fireEvent.change(currencySelect, { target: { value: 'EUR' } });
    optionTexts = Array.from(bankSelect.options).map((o) => o.text);
    expect(
      optionTexts.some((t) => t.includes('Deutsche Bank EUR Account')),
    ).toBe(true);
    expect(optionTexts.some((t) => t.includes('Citibank USD Account'))).toBe(
      false,
    );

    // Reject zero/negative amount on submit
    fireEvent.change(screen.getByLabelText(/Invoice \/ Reference/i), {
      target: { value: 'INV-EUR-100' },
    });
    fireEvent.change(screen.getByLabelText(/Amount/i), {
      target: { value: '0' },
    });
    fireEvent.change(bankSelect, { target: { value: EUR_ACCOUNT_ID } });
    fireEvent.change(screen.getByLabelText(/Bank Payment Reference/i), {
      target: { value: 'FT-EUR-7788' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));

    expect(
      await screen.findByText(/Amount must be greater than zero/i),
    ).toBeInTheDocument();
    expect(postedBody).toBeNull();

    // Valid EUR payment submits cleanly and shows in history
    fireEvent.change(screen.getByLabelText(/Amount/i), {
      target: { value: '1250.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));

    await waitFor(() => {
      expect(postedBody).toEqual(
        expect.objectContaining({
          supplierBankAccountId: EUR_ACCOUNT_ID,
          invoiceReference: 'INV-EUR-100',
          amount: 1250.5,
          currency: 'EUR',
          bankPaymentReference: 'FT-EUR-7788',
        }),
      );
    });

    expect(await screen.findByText('FT-EUR-7788')).toBeInTheDocument();
    expect(screen.getByText('INV-EUR-100')).toBeInTheDocument();
    expect(screen.getByText('1,250.5000 EUR')).toBeInTheDocument();
    expect(screen.getByText('Finance Officer')).toBeInTheDocument();
  });

  it('hides the payment recording form when the user lacks supplier_payments:write', async () => {
    useAuthStore.setState({
      user: {
        id: 'auditor-1',
        email: 'auditor@company.com',
        fullName: 'Internal Auditor',
        role: 'auditor',
      },
      permissions: ['supplier_payments:read'],
      accessToken: 'test-token',
      initialized: true,
    });

    server.use(
      http.get(`${API_URL}/suppliers`, () =>
        HttpResponse.json({ data: [mockSupplier], total: 1 }),
      ),
      http.get(`${API_URL}/suppliers/${SUPPLIER_ID}/payments`, () =>
        HttpResponse.json({
          data: [
            {
              id: 'pay-existing',
              supplierId: SUPPLIER_ID,
              supplierBankAccountId: USD_ACCOUNT_ID,
              invoiceReference: 'INV-AUD-1',
              paymentDate: '2026-12-01',
              amount: '400.0000',
              currency: 'USD',
              bankPaymentReference: 'FT-AUD-1',
              createdBy: 'fin-user-1',
              createdAt: '2026-12-01T10:00:00.000Z',
              bankAccount: mockSupplier.bankAccounts![0],
              createdByUser: {
                id: 'fin-user-1',
                fullName: 'Finance Officer',
                email: 'finance.officer@company.com',
              },
            },
          ],
          total: 1,
        }),
      ),
    );

    renderWithProviders(<SupplierPaymentsPanel fixedSupplier={mockSupplier} />);

    expect(await screen.findByText('FT-AUD-1')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Record Payment/i }),
    ).not.toBeInTheDocument();
  });
});
