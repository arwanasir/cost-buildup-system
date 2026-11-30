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

  it('disables already-recorded charge types when recording a new charge and allows editing existing charges', async () => {
    server.use(
      http.get(`${API_URL}/letters-of-credit/lc-1/charges`, () =>
        HttpResponse.json([
          {
            id: 'chg-1',
            lcId: 'lc-1',
            chargeType: 'opening_fee',
            amountEtb: '1200.0000',
            chargeDate: '2026-11-29',
            bankReference: 'REF-1',
          },
        ]),
      ),
    );

    renderWithProviders(<BankChargesPanel lc={baseLc} />);

    fireEvent.click(await screen.findByRole('button', { name: /Record Charge/i }));

    const chargeSelect = screen.getByLabelText(/Charge Type \*/i) as HTMLSelectElement;
    const openingOption = Array.from(chargeSelect.options).find(
      (o) => o.value === 'opening_fee',
    );
    const swiftOption = Array.from(chargeSelect.options).find(
      (o) => o.value === 'swift',
    );
    expect(openingOption?.disabled).toBe(true);
    expect(openingOption?.textContent).toMatch(/Already Recorded/i);
    expect(swiftOption?.disabled).toBe(false);
    // Defaults to first unrecorded charge type
    expect(chargeSelect.value).toBe('advising_confirmation_fee');

    // Editing the existing opening_fee enables its own charge type
    fireEvent.click(screen.getByRole('button', { name: /Edit/i }));
    const editSelect = screen.getByLabelText(/Charge Type \*/i) as HTMLSelectElement;
    const editOpeningOption = Array.from(editSelect.options).find(
      (o) => o.value === 'opening_fee',
    );
    expect(editOpeningOption?.disabled).toBe(false);
    expect(editSelect.value).toBe('opening_fee');
  });

  it('shows Required and Pending badges and allows toggling the Received switch directly without upload', async () => {
    let receivedPatchBody: any = null;
    server.use(
      http.patch(
        `${API_URL}/letters-of-credit/lc-1/documents/doc-1`,
        async ({ request }) => {
          receivedPatchBody = await request.json();
          return HttpResponse.json({
            id: 'doc-1',
            lcId: 'lc-1',
            documentType: 'bl',
            isRequired: true,
            isReceived: true,
          });
        },
      ),
    );

    const { container } = renderWithProviders(
      <RequiredDocumentsChecklist lc={baseLc} />,
    );

    expect(screen.getByText('Required')).toBeInTheDocument();
    expect(screen.getAllByText(/Pending/i).length).toBeGreaterThan(0);
    expect(container.querySelector('input[type="file"]')).toBeNull();

    // Toggling switch directly marks document received without needing an upload
    const toggleBtn = screen.getByRole('switch');
    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(receivedPatchBody).toEqual({ isReceived: true });
    });
  });

  it('blocks advancing to docs_submitted while a required document switch is not received', async () => {
    let statusPatchCalled = false;
    server.use(
      http.get(`${API_URL}/settings`, () => HttpResponse.json([])),
      http.get(`${API_URL}/letters-of-credit/lc-1/charges`, () =>
        HttpResponse.json([]),
      ),
      http.get(`${API_URL}/letters-of-credit/lc-1`, () =>
        HttpResponse.json(baseLc),
      ),
      http.patch(`${API_URL}/letters-of-credit/lc-1/status`, () => {
        statusPatchCalled = true;
        return HttpResponse.json({ ...baseLc, status: 'docs_submitted' });
      }),
    );

    renderDetailRoute();

    const advanceBtn = await screen.findByRole('button', {
      name: /Advance to docs submitted/i,
    });
    fireEvent.click(advanceBtn);

    expect(
      await screen.findByText(
        /All required documents must be marked as received \(switch ON\) before advancing\./i,
      ),
    ).toBeInTheDocument();
    expect(statusPatchCalled).toBe(false);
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
