import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/utils';
import { SupplierFormModal } from '../SupplierFormModal';
import type { Supplier } from '../../api';

const API_URL = 'http://localhost:3000/api/v1';

const supplierA: Supplier = {
  id: 'sup-a',
  name: 'Supplier Alpha',
  country: 'China',
  tin: 'TIN-A',
  contactPerson: 'Alice',
  phone: '111',
  email: 'alice@alpha.com',
  paymentTerms: 'LC at Sight',
  defaultCurrency: 'USD',
  leadTimeDays: 30,
  isActive: true,
  bankAccounts: [
    {
      id: 'bank-1',
      bankName: 'Demo Bank Shanghai',
      swift: 'DBSHCNSH',
      ibanOrAccount: '1234567890',
      currency: 'USD',
      isDefault: true,
    },
  ],
  createdAt: '2026-11-01T00:00:00.000Z',
};

const supplierB: Supplier = {
  id: 'sup-b',
  name: 'Supplier Beta',
  country: 'Germany',
  tin: 'TIN-B',
  contactPerson: 'Bob',
  phone: '222',
  email: 'bob@beta.com',
  paymentTerms: 'TT',
  defaultCurrency: 'EUR',
  leadTimeDays: 20,
  isActive: true,
  bankAccounts: [],
  createdAt: '2026-11-02T00:00:00.000Z',
};

describe('SupplierFormModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads saved bank accounts without isActive and saves new + updated accounts without sending id on PATCH', async () => {
    let createdBankBody: any = null;
    let patchedBankBody: any = null;

    server.use(
      http.get(`${API_URL}/suppliers/${supplierA.id}`, () => {
        return HttpResponse.json(supplierA);
      }),
      http.patch(`${API_URL}/suppliers/${supplierA.id}`, () => {
        return HttpResponse.json(supplierA);
      }),
      http.patch(
        `${API_URL}/suppliers/${supplierA.id}/bank-accounts/bank-1`,
        async ({ request }) => {
          patchedBankBody = await request.json();
          return HttpResponse.json({ id: 'bank-1', ...patchedBankBody });
        },
      ),
      http.post(
        `${API_URL}/suppliers/${supplierA.id}/bank-accounts`,
        async ({ request }) => {
          createdBankBody = await request.json();
          return HttpResponse.json({ id: 'bank-2', ...createdBankBody });
        },
      ),
    );

    const onClose = vi.fn();
    renderWithProviders(
      <SupplierFormModal isOpen={true} onClose={onClose} supplier={supplierA} />,
    );

    // Switch to Bank Accounts tab
    fireEvent.click(screen.getByRole('button', { name: /Bank Accounts/i }));

    // Existing bank account without `isActive` property must appear
    expect(
      await screen.findByDisplayValue('Demo Bank Shanghai'),
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue('1234567890')).toBeInTheDocument();

    // Add a second bank account
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Bank Account/i }));

    const bankNameInputs = screen.getAllByLabelText(/Bank Name \*/i);
    const ibanInputs = screen.getAllByLabelText(/IBAN \/ Account Number \*/i);
    fireEvent.change(bankNameInputs[1], {
      target: { value: 'Commercial Bank' },
    });
    fireEvent.change(ibanInputs[1], { target: { value: '9988776655' } });

    fireEvent.click(
      screen.getByRole('button', { name: /Save Supplier & Accounts/i }),
    );

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });

    expect(patchedBankBody).toEqual({
      bankName: 'Demo Bank Shanghai',
      swift: 'DBSHCNSH',
      ibanOrAccount: '1234567890',
      currency: 'USD',
      isDefault: true,
    });
    expect(patchedBankBody).not.toHaveProperty('id');

    expect(createdBankBody).toEqual({
      bankName: 'Commercial Bank',
      ibanOrAccount: '9988776655',
      currency: 'USD',
      isDefault: false,
    });
  });

  it('resets active tab back to Supplier Details when closing one supplier and opening another', async () => {
    server.use(
      http.get(`${API_URL}/suppliers/${supplierA.id}`, () =>
        HttpResponse.json(supplierA),
      ),
      http.get(`${API_URL}/suppliers/${supplierB.id}`, () =>
        HttpResponse.json(supplierB),
      ),
    );

    const onClose = vi.fn();
    function TestHost() {
      const [open, setOpen] = React.useState(true);
      const [current, setCurrent] = React.useState<Supplier>(supplierA);
      return (
        <div>
          <button type="button" onClick={() => setOpen(false)}>
            host-close
          </button>
          <button
            type="button"
            onClick={() => {
              setCurrent(supplierB);
              setOpen(true);
            }}
          >
            host-open-b
          </button>
          <SupplierFormModal
            isOpen={open}
            onClose={onClose}
            supplier={current}
          />
        </div>
      );
    }

    renderWithProviders(<TestHost />);

    // Navigate to Bank Accounts while viewing supplierA
    fireEvent.click(screen.getByRole('button', { name: /Bank Accounts/i }));
    expect(
      await screen.findByDisplayValue('Demo Bank Shanghai'),
    ).toBeInTheDocument();

    // Close modal, then open supplierB
    fireEvent.click(screen.getByRole('button', { name: 'host-close' }));
    fireEvent.click(screen.getByRole('button', { name: 'host-open-b' }));

    // Must reset to Supplier Details tab and show supplierB's name visibly (not hidden)
    const nameInput = await screen.findByDisplayValue('Supplier Beta');
    expect(nameInput).toBeVisible();
    const bankingHeading = screen.getByText(/Manage Banking Instructions/i);
    expect(bankingHeading.closest('div.hidden')).not.toBeNull();
  });

  it('clears the duplicate TIN server error immediately when the user edits the TIN', async () => {
    server.use(
      http.post(`${API_URL}/suppliers`, () => {
        return HttpResponse.json(
          { message: 'Supplier with this TIN already exists' },
          { status: 409 },
        );
      }),
    );

    renderWithProviders(
      <SupplierFormModal isOpen={true} onClose={vi.fn()} supplier={null} />,
    );

    const nameInput = screen.getByLabelText(/Supplier Name \*/i);
    const tinInput = screen.getByLabelText(/^TIN$/i);

    fireEvent.change(nameInput, { target: { value: 'New Vendor' } });
    fireEvent.change(tinInput, { target: { value: 'TEST-TIN-001' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Supplier/i }));

    expect(
      await screen.findByText(/Supplier with this TIN already exists/i),
    ).toBeInTheDocument();

    // Typing a new TIN must clear the server error banner immediately
    fireEvent.change(tinInput, { target: { value: 'TEST-TIN-002' } });

    await waitFor(() => {
      expect(
        screen.queryByText(/Supplier with this TIN already exists/i),
      ).not.toBeInTheDocument();
    });
  });
});
