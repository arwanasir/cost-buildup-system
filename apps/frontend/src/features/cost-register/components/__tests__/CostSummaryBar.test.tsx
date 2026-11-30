import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CostSummaryBar } from '../CostSummaryBar';

describe('CostSummaryBar', () => {
  it('opens View Breakdown & Previews cleanly without crashing and displays item and category names', () => {
    render(
      <CostSummaryBar
        summary={{
          shipmentId: 'ship-1',
          totalSupplierCostEtb: '100000.0000',
          totalAdditionalChargesEtb: '5500.0000',
          grandTotalEtb: '105500.0000',
          chargesByCategory: [
            {
              categoryId: 'cat-1',
              categoryName: 'International Freight',
              estimatedAmountEtb: '0.0000',
              actualAmountEtb: '5500.0000',
              totalAmountEtb: '5500.0000',
            },
            {
              category: 'Legacy Bank Fee',
              amountEtb: '500.0000',
            },
          ],
          variance: {
            estimatedTotalEtb: '5000.0000',
            actualTotalEtb: '5500.0000',
            varianceAmountEtb: '500.0000',
            variancePercent: '10.00',
          },
          itemPreviews: [
            {
              shipmentItemId: 'si-1',
              itemId: 'uuid-item-1',
              itemName: 'Business Laptop Pro',
              itemCode: 'ITM-001',
              ciValueEtb: '100000.0000',
              allocatedDraftCostsEtb: '5500.0000',
              totalItemLandedCostEtb: '105500.0000',
              perUnitLandedCostEtb: '10550.0000',
            },
          ],
        }}
      />,
    );

    const toggle = screen.getByRole('button', {
      name: /View Breakdown & Previews/i,
    });
    fireEvent.click(toggle);

    expect(screen.getByText('Charges by Category')).toBeInTheDocument();
    expect(screen.getByText('International Freight')).toBeInTheDocument();
    expect(screen.getByText('Legacy Bank Fee')).toBeInTheDocument();
    expect(screen.getByText('Business Laptop Pro')).toBeInTheDocument();
    expect(screen.getByText('ITM-001')).toBeInTheDocument();
    expect(screen.queryByText('uuid-item-1')).not.toBeInTheDocument();
  });

  it('shows Actual Only label when no estimated costs exist', () => {
    render(
      <CostSummaryBar
        summary={{
          shipmentId: 'ship-1',
          totalSupplierCostEtb: '100000.0000',
          totalAdditionalChargesEtb: '2500.0000',
          grandTotalEtb: '102500.0000',
          chargesByCategory: [],
          variance: {
            estimatedTotalEtb: '0.0000',
            actualTotalEtb: '2500.0000',
            varianceAmountEtb: '2500.0000',
            variancePercent: '0.00',
          },
          itemPreviews: [],
        }}
      />,
    );

    expect(screen.getByText('Actual Only (No Estimates)')).toBeInTheDocument();
  });
});
