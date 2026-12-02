import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/server';
import { FinalisationPanel } from '../FinalisationPanel';

describe('FinalisationPanel', () => {
  it('renders the finalisation check response object without crashing', async () => {
    server.use(
      http.get(
        'http://localhost:3000/api/v1/import-shipments/shipment-1/finalisation-check',
        () =>
          HttpResponse.json({
            canFinalise: false,
            blockers: ['BR05: Estimated costs need approval'],
          }),
      ),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <FinalisationPanel shipmentId="shipment-1" />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText('Finalisation Blockers Detected'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('BR05: Estimated costs need approval'),
    ).toBeInTheDocument();
  });

  const renderPanel = (payload: object) => {
    server.use(
      http.get(
        'http://localhost:3000/api/v1/import-shipments/shipment-1/finalisation-check',
        () => HttpResponse.json(payload),
      ),
    );
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <FinalisationPanel shipmentId="shipment-1" />
      </QueryClientProvider>,
    );
  };

  it('explains the insurance requirement for CIF without insurance', async () => {
    renderPanel({
      canFinalise: false,
      blockers: ['INCOTERM: This shipment is CIF, which requires insurance.'],
      incoterm: 'CIF',
      insuranceRequired: true,
      hasInsurance: false,
    });
    const box = await screen.findByTestId('incoterm-insurance-requirement');
    expect(box).toHaveTextContent('Insurance required for CIF');
    expect(
      screen.getByText(/Incoterm rule: This shipment is CIF/),
    ).toBeInTheDocument();
  });

  it('shows the requirement as met for CIF with insurance', async () => {
    renderPanel({
      canFinalise: true,
      blockers: [],
      incoterm: 'CIF',
      insuranceRequired: true,
      hasInsurance: true,
    });
    expect(
      await screen.findByText('CIF insurance recorded'),
    ).toBeInTheDocument();
  });

  it('shows no insurance requirement for FOB', async () => {
    renderPanel({
      canFinalise: true,
      blockers: [],
      incoterm: 'FOB',
      insuranceRequired: false,
      hasInsurance: false,
    });
    expect(await screen.findByText('Clear for Finalisation')).toBeInTheDocument();
    expect(
      screen.queryByTestId('incoterm-insurance-requirement'),
    ).not.toBeInTheDocument();
  });
});
