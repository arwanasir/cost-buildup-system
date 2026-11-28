import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LandedCostResultsTable } from '../LandedCostResultsTable';

describe('LandedCostResultsTable', () => {
  it('renders item name and code instead of raw item UUID', () => {
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <LandedCostResultsTable
          data={[
            {
              id: 'lc-1',
              shipmentId: 'ship-1',
              itemId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
              itemName: 'Business Laptop Pro',
              itemCode: 'ITM-001',
              hsCode: '8471.30.00',
              poLineId: 'po-line-1',
              shipmentItemId: 'ship-item-1',
              quantityReceived: '10',
              ciValueEtb: '100000.0000',
              customsDutyEtb: '0.0000',
              importVatEtb: '15000.0000',
              freightAllocatedEtb: '2500.0000',
              insuranceAllocatedEtb: '500.0000',
              bankChargesAllocatedEtb: '300.0000',
              portChargesAllocatedEtb: '400.0000',
              clearingFeeAllocatedEtb: '200.0000',
              otherChargesAllocatedEtb: '0.0000',
              totalLandedCostEtb: '118900.0000',
              perUnitLandedCostEtb: '11890.0000',
              isEstimated: false,
              isFinalised: false,
              computedAt: '2026-11-28T08:00:00.000Z',
            },
          ]}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Business Laptop Pro')).toBeInTheDocument();
    expect(screen.getByText('ITM-001 · HS 8471.30.00')).toBeInTheDocument();
    expect(
      screen.queryByText('f47ac10b-58cc-4372-a567-0e02b2c3d479'),
    ).not.toBeInTheDocument();
  });
});
