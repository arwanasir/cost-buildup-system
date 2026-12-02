import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/utils';
import { ShipmentCreatePage } from './ShipmentCreatePage';
import { useAuthStore } from '@/store/auth.store';

const API_URL = 'http://localhost:3000/api/v1';

describe('ShipmentCreatePage PO Dropdown & Auto-Fill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'user-1',
        email: 'admin@company.com',
        fullName: 'Admin',
        role: 'system_admin',
        permissions: ['shipment:write', 'po:read'],
      },
      accessToken: 'test-token',
      isAuthenticated: true,
    });

    server.use(
      http.get(`${API_URL}/purchase-orders`, ({ request }) => {
        const url = new URL(request.url);
        const status = url.searchParams.get('status');
        if (status === 'approved') {
          return HttpResponse.json({
            data: [
              {
                id: 'po-1',
                poNumber: 'PO-2026-001',
                status: 'approved',
                currency: 'USD',
                fxRate: '120.500000',
                totalAmount: '5000.0000',
                incoterm: 'CIF',
                portOfLoading: 'Shanghai Port',
                portOfDestination: 'Modjo Dry Port',
                estimatedArrivalDate: '2026-12-20',
                lcId: 'lc-1',
                suppliers: { id: 'sup-1', name: 'Global Tech' },
              },
            ],
            total: 1,
          });
        }
        return HttpResponse.json({ data: [], total: 0 });
      }),
      http.get(`${API_URL}/letters-of-credit`, () =>
        HttpResponse.json({
          data: [
            {
              id: 'lc-1',
              lcNumber: 'LC-2026-88',
              lcType: 'sight',
            },
          ],
          total: 1,
        }),
      ),
      http.get(`${API_URL}/purchase-orders/po-1`, () =>
        HttpResponse.json({
          id: 'po-1',
          poNumber: 'PO-2026-001',
          status: 'approved',
          currency: 'USD',
          fxRate: '120.500000',
          totalValueForeign: '5000.0000',
          incoterm: 'CIF',
          portOfLoading: 'Shanghai Port',
          portOfDestination: 'Modjo Dry Port',
          estimatedArrivalDate: '2026-12-20',
          lcId: 'lc-1',
          suppliers: { id: 'sup-1', name: 'Global Tech' },
          poLines: [
            {
              id: 'line-1',
              itemId: 'item-1',
              quantity: '10',
              shippedQuantity: '2',
              unitPrice: '500.00',
              unitOfMeasure: 'PCS',
              item: { id: 'item-1', name: 'Server Rack', itemCode: 'ITM-01' },
            },
          ],
        }),
      ),
    );
  });

  it('uses a Select dropdown for PO and auto-fills header and line items from PO', async () => {
    renderWithProviders(<ShipmentCreatePage />);

    const poSelect = (await screen.findByLabelText(
      /Purchase Order \*/i,
    )) as HTMLSelectElement;
    expect(poSelect.tagName).toBe('SELECT');

    await waitFor(() => {
      expect(
        Array.from(poSelect.options).some((opt) => opt.value === 'po-1'),
      ).toBe(true);
    });

    fireEvent.change(poSelect, { target: { value: 'po-1' } });

    await waitFor(() => {
      expect(
        (screen.getByLabelText(/Port of Loading/i) as HTMLInputElement).value,
      ).toBe('Shanghai Port');
      expect(
        (screen.getByLabelText(/Port of Destination/i) as HTMLInputElement)
          .value,
      ).toBe('Modjo Dry Port');
      expect(
        (screen.getByLabelText(/Incoterm/i) as HTMLSelectElement).value,
      ).toBe('CIF');
      expect(
        (
          screen.getByLabelText(
            /Estimated Time of Arrival/i,
          ) as HTMLInputElement
        ).value,
      ).toBe('2026-12-20');
    });

    expect(screen.getByText('Global Tech')).toBeInTheDocument();
    expect(screen.getByText(/LC-2026-88/i)).toBeInTheDocument();

    // Advance to Step 2 and verify outstanding qty (10 - 2 = 8) & unitPrice (500) auto-filled
    fireEvent.click(screen.getByRole('button', { name: /Next: Allocate Items/i }));

    await waitFor(() => {
      expect(screen.getByText('Server Rack')).toBeInTheDocument();
    });

    const spinButtons = screen.getAllByRole('spinbutton') as HTMLInputElement[];
    // Header has Total Weight, Total Volume (2), Step 2 line has shippedQty, ciUnitPrice, weightKg, volumeCbm
    const values = spinButtons.map((el) => el.value);
    expect(values).toContain('8');
    expect(values).toContain('500');
  });
});
