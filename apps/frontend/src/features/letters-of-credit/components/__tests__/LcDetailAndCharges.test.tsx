import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/utils';
import { BankChargesPanel } from '../BankChargesPanel';
import { RequiredDocumentsChecklist } from '../RequiredDocumentsChecklist';
import { LetterOfCreditDetailPage } from '../../pages/LetterOfCreditDetailPage';
import type { LetterOfCredit } from '../../api';
import { useAuthStore } from '@/store/auth.store';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const renderDetailRoute = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={['/letters-of-credit/lc-1']}>
      <QueryClientProvider client={queryClient}>
        <Routes>
          <Route
            path="/letters-of-credit/:id"
            element={<LetterOfCreditDetailPage />}
          />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
};

const API_URL = 'http://localhost:3000/api/v1';

const baseLc: LetterOfCredit = {
  id: 'lc-1',
  poId: 'po-1',
  supplierId: 'sup-1',
  lcNumber: 'LC-2026-01',
  issuingBank: 'Commercial Bank of Ethiopia',
  advisingBank: null,
  lcType: 'sight',
  amountForeign: '1000.0000',
  currency: 'USD',
  fxRate: '200.000000',
  amountEtb: '200000.0000',
  openingDate: '2026-11-01',
  expiryDate: '2027-01-01',
  lastShipmentDate: null,
  presentationPeriodDays: 21,
  incoterm: 'FOB',
  partialShipmentAllowed: true,
  status: 'advised',
  marginDepositEtb: null,
  openingChargeEtb: null,
  documents: [
    {
      id: 'doc-1',
      lcId: 'lc-1',
      documentType: 'bl',
      isRequired: true,
      isReceived: false,
      objectKey: null,
      fileName: null,
    },
  ],
};

describe('LC BankChargesPanel & RequiredDocumentsChecklist', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'user-1',
        email: 'admin@company.com',
        fullName: 'Admin',
        role: 'system_admin',
        permissions: ['lc:read', 'lc:write', 'lc:approve'],
      },
      accessToken: 'test-token',
      isAuthenticated: true,
    });
  });

  it('includes acceptance commission and excludes amendment fee from bank charges dropdown', async () => {
    server.use(
      http.get(`${API_URL}/letters-of-credit/lc-1/charges`, () =>
        HttpResponse.json([]),
      ),
    );

    renderWithProviders(<BankChargesPanel lc={baseLc} />);

    fireEvent.click(await screen.findByRole('button', { name: /Record Charge/i }));

    const chargeSelect = screen.getByLabelText(/Charge Type \*/i) as HTMLSelectElement;
    const values = Array.from(chargeSelect.options).map((o) => o.value);

    expect(values).toContain('acceptance_commission');
    expect(values).not.toContain('amendment_fee');
  });

  it('shows Required and Pending badges, requires upload before marking received, and updates on upload', async () => {
    let uploadCalled = false;
    server.use(
      http.post(
        `${API_URL}/letters-of-credit/lc-1/documents/doc-1/upload`,
        () => {
          uploadCalled = true;
          return HttpResponse.json({
            id: 'doc-1',
            lcId: 'lc-1',
            documentType: 'bl',
            isRequired: true,
            isReceived: true,
            objectKey: 'letters-of-credit/lc-1/bl/doc.pdf',
            fileName: 'bl-copy.pdf',
          });
        },
      ),
    );

    const { container } = renderWithProviders(
      <RequiredDocumentsChecklist lc={baseLc} />,
    );

    expect(screen.getByText('Required')).toBeInTheDocument();
    expect(screen.getAllByText(/Pending/i).length).toBeGreaterThan(0);

    // Toggling switch without uploading file warns user instead of allowing
    const toggleBtn = screen.getByRole('switch');
    fireEvent.click(toggleBtn);
    expect(
      await screen.findByText(
        /Please upload the document file before marking it as received/i,
      ),
    ).toBeInTheDocument();

    // Uploading a file posts to /documents/doc-1/upload
    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const file = new File(['pdf-bytes'], 'bl-copy.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(uploadCalled).toBe(true);
    });
  });

  it('hides Advance to advised after amending and hides Amend LC once an amendment or amendment fee exists', async () => {
    server.use(
      http.get(`${API_URL}/settings`, () => HttpResponse.json([])),
      http.get(`${API_URL}/letters-of-credit/lc-1/charges`, () =>
        HttpResponse.json([]),
      ),
      http.get(`${API_URL}/letters-of-credit/lc-1`, () =>
        HttpResponse.json({
          ...baseLc,
          status: 'amended',
          amendments: [
            {
              id: 'amd-1',
              amendmentNo: 1,
              description: 'Extend shipment',
              amountDelta: '0.0000',
              createdAt: '2026-11-29T00:00:00Z',
            },
          ],
          charges: [
            {
              id: 'chg-1',
              chargeType: 'amendment_fee',
              amountEtb: '1500.0000',
              chargeDate: '2026-11-29',
            },
          ],
        }),
      ),
    );

    renderDetailRoute();

    await screen.findByText('LC-2026-01');
    expect(
      screen.getByRole('button', { name: /Advance to docs submitted/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Advance to advised/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Amend LC/i }),
    ).not.toBeInTheDocument();
  });

  it('hides Amend LC even in advised status if an amendment was already recorded', async () => {
    server.use(
      http.get(`${API_URL}/settings`, () => HttpResponse.json([])),
      http.get(`${API_URL}/letters-of-credit/lc-1/charges`, () =>
        HttpResponse.json([]),
      ),
      http.get(`${API_URL}/letters-of-credit/lc-1`, () =>
        HttpResponse.json({
          ...baseLc,
          status: 'advised',
          amendments: [
            {
              id: 'amd-1',
              amendmentNo: 1,
              description: 'Already amended',
              amountDelta: '0.0000',
              createdAt: '2026-11-29T00:00:00Z',
            },
          ],
          charges: [],
        }),
      ),
    );

    renderDetailRoute();

    await screen.findByText('LC-2026-01');
    expect(
      screen.queryByRole('button', { name: /Amend LC/i }),
    ).not.toBeInTheDocument();
  });
});
