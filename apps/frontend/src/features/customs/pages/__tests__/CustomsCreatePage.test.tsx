import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/utils';
import { CustomsCreatePage } from '../CustomsCreatePage';
import { useAuthStore } from '@/store/auth.store';

const API_URL = 'http://localhost:3000/api/v1';

describe('CustomsCreatePage Auto-Fill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'user-1',
        email: 'customs@company.com',
        fullName: 'Customs Officer',
        role: 'customs_officer',
        permissions: ['customs:read', 'customs:write', 'shipment:read'],
      },
      accessToken: 'test-token',
      isAuthenticated: true,
    });

    server.use(
      http.get(`${API_URL}/import-shipments`, () =>
        HttpResponse.json([
          {
            id: '11111111-1111-1111-1111-111111111111',
            shipmentNumber: 'SHP-2026-01',
            poId: 'po-1',
            blNumber: 'BL-999',
            incoterm: 'CIF',
            status: 'at_customs',
          },
        ]),
      ),
    );
  });

  it('auto-populates FX Rate from customs shipment-context without needing po:read or rates:read', async () => {
    server.use(
      http.get(
        `${API_URL}/customs/shipment-context/11111111-1111-1111-1111-111111111111`,
        () =>
          HttpResponse.json({
            shipmentId: '11111111-1111-1111-1111-111111111111',
            shipmentNumber: 'SHP-2026-01',
            incoterm: 'CIF',
            poId: 'po-1',
            poNumber: 'PO-2026-001',
            supplierName: 'Global Tech',
            currency: 'EUR',
            poFxRate: '140.000000',
            latestFxRate: '142.760000',
            latestRateDate: '2026-09-01',
            fxRate: 142.76,
          }),
      ),
    );

    renderWithProviders(<CustomsCreatePage />);

    const shipmentSelect = (await screen.findByLabelText(
      /Select Shipment \*/i,
    )) as HTMLSelectElement;

    await waitFor(() => {
      expect(
        Array.from(shipmentSelect.options).some(
          (o) => o.value === '11111111-1111-1111-1111-111111111111',
        ),
      ).toBe(true);
    });

    fireEvent.change(shipmentSelect, {
      target: { value: '11111111-1111-1111-1111-111111111111' },
    });

    await waitFor(() => {
      expect(screen.getByText('PO-2026-001')).toBeInTheDocument();
      expect(screen.getByText('Global Tech')).toBeInTheDocument();
      expect(
        (screen.getByLabelText(/FX Rate \(to ETB\)/i) as HTMLInputElement).value,
      ).toBe('142.76');
    });
  });

  it('falls back to PO + NBE latest rate endpoints if shipment-context returns 404', async () => {
    server.use(
      http.get(
        `${API_URL}/customs/shipment-context/11111111-1111-1111-1111-111111111111`,
        () => HttpResponse.json({ message: 'Not found' }, { status: 404 }),
      ),
      http.get(`${API_URL}/purchase-orders/po-1`, () =>
        HttpResponse.json({
          id: 'po-1',
          poNumber: 'PO-2026-001',
          currency: 'USD',
          fxRate: '120.000000',
          incoterm: 'CIF',
          suppliers: { id: 'sup-1', name: 'Global Tech' },
        }),
      ),
      http.get(`${API_URL}/nbe-rates/latest`, ({ request }) => {
        const url = new URL(request.url);
        const currency = url.searchParams.get('currency') || 'USD';
        return HttpResponse.json({
          currency,
          rate: currency === 'USD' ? '125.75' : '1',
          rateDate: '2026-11-29',
        });
      }),
    );

    renderWithProviders(<CustomsCreatePage />);

    const shipmentSelect = (await screen.findByLabelText(
      /Select Shipment \*/i,
    )) as HTMLSelectElement;

    await waitFor(() => {
      expect(
        Array.from(shipmentSelect.options).some(
          (o) => o.value === '11111111-1111-1111-1111-111111111111',
        ),
      ).toBe(true);
    });

    fireEvent.change(shipmentSelect, {
      target: { value: '11111111-1111-1111-1111-111111111111' },
    });

    await waitFor(() => {
      expect(
        (screen.getByLabelText(/FX Rate \(to ETB\)/i) as HTMLInputElement).value,
      ).toBe('125.75');
    });
  });
});
