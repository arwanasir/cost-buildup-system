import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { ShipmentDetailPage } from '../ShipmentDetailPage';
import { useAuthStore } from '@/store/auth.store';

const API_URL = 'http://localhost:3000/api/v1';

const renderDetail = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={['/shipments/shp-1']}>
      <QueryClientProvider client={queryClient}>
        <Routes>
          <Route path="/shipments/:id" element={<ShipmentDetailPage />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
};

describe('ShipmentDetailPage KG/CBM Display', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'user-1',
        email: 'admin@company.com',
        fullName: 'Admin',
        role: 'system_admin',
      },
      permissions: ['shipment:read', 'po:read'],
      accessToken: 'test-token',
      initialized: true,
    });
  });

  it('displays summed KG and CBM from items when header totals are null and shows item KG/CBM columns', async () => {
    server.use(
      http.get(`${API_URL}/import-shipments/shp-1`, () =>
        HttpResponse.json({
          id: 'shp-1',
          shipmentNumber: 'SHP-00014',
          poId: 'po-1',
          lcId: null,
          supplierId: 'sup-1',
          status: 'ordered',
          incoterm: 'CIF',
          totalWeightKg: null,
          totalVolumeCbm: null,
          items: [
            {
              id: 'si-1',
              poLineId: 'line-1',
              shippedQuantity: '5',
              ciUnitPrice: '100',
              weightKg: '5.0000',
              volumeCbm: '0.0500',
            },
          ],
        }),
      ),
      http.get(`${API_URL}/purchase-orders/po-1`, () =>
        HttpResponse.json({
          id: 'po-1',
          poNumber: 'PO-2026-01',
          poLines: [
            {
              id: 'line-1',
              item: { name: 'Laptop', itemCode: 'ITM-01' },
            },
          ],
        }),
      ),
    );

    renderDetail();

    expect(await screen.findByText('SHP-00014')).toBeInTheDocument();
    expect(screen.getByText(/5\.0000 KG/i)).toBeInTheDocument();
    expect(screen.getByText(/0\.0500 CBM/i)).toBeInTheDocument();
    expect(screen.getByText('Weight (KG)')).toBeInTheDocument();
    expect(screen.getByText('Volume (CBM)')).toBeInTheDocument();
  });
});
