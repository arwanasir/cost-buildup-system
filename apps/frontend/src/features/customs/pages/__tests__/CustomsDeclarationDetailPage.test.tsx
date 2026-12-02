import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { CustomsDeclarationDetailPage } from '../CustomsDeclarationDetailPage';
import { useAuthStore } from '@/store/auth.store';

const API_URL = 'http://localhost:3000/api/v1';

const renderDetail = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={['/customs/decl-1']}>
      <QueryClientProvider client={queryClient}>
        <Routes>
          <Route
            path="/customs/:id"
            element={<CustomsDeclarationDetailPage />}
          />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
};

const baseDeclaration = {
  id: 'decl-1',
  shipmentId: 'shp-1',
  declarationNumber: 'DEC-2026-001',
  declarationDate: '2026-11-29',
  clearingAgent: 'Abyssinia Clearing',
  cifValueEtb: '100000.0000',
  totalDutyEtb: '15000.0000',
  totalVatEtb: '17250.0000',
  totalExciseEtb: '0.0000',
  totalWithholdingEtb: '3000.0000',
  totalAssessmentEtb: '35250.0000',
  status: 'draft',
  shipment: {
    po: {
      currency: 'USD',
    },
  },
  items: [
    {
      id: 'item-1',
      declarationId: 'decl-1',
      shipmentItemId: 'si-1',
      hsCode: '8471.30',
      dutyStructure: 'ad_valorem',
      dutyRate: '15.0000',
      specificDutyPerUnit: '0.0000',
      cifValueEtb: '100000.0000',
      dutyEtb: '15000.0000',
      vatRate: '15.0000',
      vatEtb: '17250.0000',
      exciseRate: '0.0000',
      exciseEtb: '0.0000',
      withholdingRate: '3.0000',
      withholdingEtb: '3000.0000',
      isRateOverridden: false,
      overrideReason: null,
      shipmentItem: {
        shippedQuantity: '5',
        ciUnitPrice: '200',
        poLine: {
          item: { name: 'Laptop Computers' },
        },
      },
    },
  ],
  payments: [],
};

describe('CustomsDeclarationDetailPage Items & Actions Column', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'user-1',
        email: 'customs@company.com',
        fullName: 'Customs Officer',
        role: 'customs_officer',
      },
      permissions: ['customs:read', 'customs:write'],
      accessToken: 'test-token',
      initialized: true,
    });
  });

  it('shows Actions column and Override Rate button when declaration is in draft', async () => {
    server.use(
      http.get(`${API_URL}/customs/decl-1`, () =>
        HttpResponse.json(baseDeclaration),
      ),
    );

    renderDetail();

    expect(await screen.findByText('Laptop Computers')).toBeInTheDocument();
    expect(screen.getByText('Actions')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Override Rate/i }),
    ).toBeInTheDocument();
  });

  it('hides the empty Actions column once declaration is released', async () => {
    server.use(
      http.get(`${API_URL}/customs/decl-1`, () =>
        HttpResponse.json({ ...baseDeclaration, status: 'released' }),
      ),
    );

    renderDetail();

    expect(await screen.findByText('Laptop Computers')).toBeInTheDocument();
    expect(screen.queryByText('Actions')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Override Rate/i }),
    ).not.toBeInTheDocument();
  });

  it('shows the saved release date, reference and officer once released', async () => {
    server.use(
      http.get(`${API_URL}/customs/decl-1`, () =>
        HttpResponse.json({
          ...baseDeclaration,
          status: 'released',
          releaseDate: '2026-11-30',
          releaseReference: 'REL-777',
          customsOfficer: 'Officer John',
        }),
      ),
    );

    renderDetail();

    const record = await screen.findByTestId('customs-release-record');
    expect(record).toHaveTextContent('2026-11-30');
    expect(record).toHaveTextContent('REL-777');
    expect(record).toHaveTextContent('Officer John');
  });

  it('sends the optional Customs Officer in the release request', async () => {
    let body: any;
    server.use(
      http.get(`${API_URL}/customs/decl-1`, () =>
        HttpResponse.json({ ...baseDeclaration, status: 'paid' }),
      ),
      http.post(`${API_URL}/customs/decl-1/release`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...baseDeclaration, status: 'released' });
      }),
    );

    renderDetail();
    await userEvent.click(
      await screen.findByRole('button', { name: /Release Shipment/i }),
    );
    await userEvent.type(
      screen.getByLabelText(/Release Reference/i),
      'REL-1',
    );
    await userEvent.type(
      screen.getByLabelText(/Customs Officer/i),
      'Officer John',
    );
    await userEvent.click(
      screen.getByRole('button', { name: /Confirm Release/i }),
    );

    await waitFor(() => expect(body).toBeDefined());
    expect(body.customsOfficer).toBe('Officer John');
    expect(body.releaseReference).toBe('REL-1');
  });
});
