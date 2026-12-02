import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/server';
import { AllocationDrawer } from '../AllocationDrawer';

describe('AllocationDrawer', () => {
  it('resolves the cost category name from its ID when the entry has no relation', async () => {
    server.use(
      http.get(
        'http://localhost:3000/api/v1/import-shipments/shipment-1/allocations',
        () =>
          HttpResponse.json([
            {
              id: 'allocation-1',
              costEntryId: 'entry-1',
              shipmentItemId: 'shipment-item-1',
              allocationMethod: 'by_value',
              allocatedEtb: '125.0000',
              isResidualHolder: false,
              itemDetail: {
                itemId: 'ITEM-1',
                ciValueEtb: '1000.0000',
                weightKg: null,
                volumeCbm: null,
                quantity: '2',
              },
            },
          ]),
      ),
      http.get(
        'http://localhost:3000/api/v1/import-shipments/shipment-1/cost-entries',
        () =>
          HttpResponse.json([{ id: 'entry-1', costCategoryId: 'category-1' }]),
      ),
      http.get('http://localhost:3000/api/v1/cost-categories', () =>
        HttpResponse.json([
          {
            id: 'category-1',
            code: 'FREIGHT',
            name: 'Freight',
            defaultAllocationMethod: 'by_value',
            isItemSpecific: false,
            isActive: true,
            sortOrder: 1,
          },
        ]),
      ),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AllocationDrawer
          shipmentId="shipment-1"
          isOpen
          onClose={() => undefined}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Freight')).toBeInTheDocument();
    expect(screen.queryByText('Unknown Cost')).not.toBeInTheDocument();
  });

  it('displays the human-readable item name and code instead of the raw UUID', async () => {
    server.use(
      http.get(
        'http://localhost:3000/api/v1/import-shipments/shipment-2/allocations',
        () =>
          HttpResponse.json([
            {
              id: 'allocation-2',
              costEntryId: 'entry-2',
              shipmentItemId: 'shipment-item-2',
              allocationMethod: 'by_weight',
              allocatedEtb: '450.0000',
              isResidualHolder: false,
              itemName: 'Industrial Generator',
              itemCode: 'ITM-GEN-01',
              costCategoryName: 'International Freight',
              itemDetail: {
                itemId: '8a1b2c3d-4e5f-6789-abcd-ef0123456789',
                ciValueEtb: '50000.0000',
                weightKg: '120',
                volumeCbm: '2.5',
                shippedQuantity: '5',
              },
            },
          ]),
      ),
      http.get(
        'http://localhost:3000/api/v1/import-shipments/shipment-2/cost-entries',
        () => HttpResponse.json([]),
      ),
      http.get('http://localhost:3000/api/v1/cost-categories', () =>
        HttpResponse.json([]),
      ),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AllocationDrawer
          shipmentId="shipment-2"
          isOpen
          onClose={() => undefined}
        />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText('Industrial Generator'),
    ).toBeInTheDocument();
    expect(screen.getByText('(ITM-GEN-01)')).toBeInTheDocument();
    expect(screen.getByText('International Freight')).toBeInTheDocument();
    expect(
      screen.queryByText('8a1b2c3d-4e5f-6789-abcd-ef0123456789'),
    ).not.toBeInTheDocument();
  });
});
