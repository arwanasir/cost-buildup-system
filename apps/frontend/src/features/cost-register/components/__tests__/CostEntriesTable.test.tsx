import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/utils';
import { CostEntriesTable } from '../CostEntriesTable';
import { type CostEntry } from '../../api';

describe('CostEntriesTable', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hides duplicated foreign amount for legacy ETB entries and displays numeric foreign amount for USD entries', () => {
    const entries: CostEntry[] = [
      {
        id: 'etb-1',
        shipmentId: 'ship-1',
        costCategoryId: 'cat-freight',
        costSubcategory: 'Inland Freight',
        providerName: 'Ethio Logistics',
        invoiceNumber: 'INV-800',
        invoiceDate: '2026-11-28',
        // Simulate legacy DB row where amountForeign was stored equal to amountEtb
        amountForeign: '800.0000',
        currency: 'ETB',
        fxRate: '1.000000',
        amountEtb: '800.0000',
        isEstimated: false,
        source: 'manual',
        allocationMethod: 'cif_value',
        attachmentKey: null,
        createdAt: '2026-11-28T00:00:00.000Z',
        costCategory: { id: 'cat-freight', name: 'Freight' },
      },
      {
        id: 'usd-1',
        shipmentId: 'ship-1',
        costCategoryId: 'cat-freight',
        costSubcategory: 'Ocean Freight',
        providerName: 'Maersk',
        invoiceNumber: 'INV-100',
        invoiceDate: '2026-11-28',
        amountForeign: '100.0000',
        currency: 'USD',
        fxRate: '120.000000',
        amountEtb: '12000.0000',
        isEstimated: false,
        source: 'manual',
        allocationMethod: 'cif_value',
        attachmentKey: null,
        createdAt: '2026-11-28T00:00:00.000Z',
        costCategory: { id: 'cat-freight', name: 'Freight' },
      },
    ];

    renderWithProviders(
      <CostEntriesTable
        entries={entries}
        onDelete={vi.fn()}
        onMarkActual={vi.fn()}
        onReverse={vi.fn()}
      />,
    );

    // ETB entry should render "Local (ETB)" instead of repeating 800.0000 in Foreign Amount
    expect(screen.getByText('Local (ETB)')).toBeInTheDocument();
    // 800.0000 should only appear once (ETB Amount column), not twice
    expect(screen.getAllByText('800.0000')).toHaveLength(1);

    // USD entry shows both foreign and ETB amounts
    expect(screen.getByText('100.0000')).toBeInTheDocument();
    expect(screen.getByText('USD')).toBeInTheDocument();
    expect(screen.getByText('12,000.0000')).toBeInTheDocument();
  });

  it('renders item label, ERCA Customs Authority, Actual + Customs badges, and lock icon for customs item-specific rows', () => {
    const entries: CostEntry[] = [
      {
        id: 'customs-1',
        shipmentId: 'ship-1',
        costCategoryId: 'cat-duty',
        costSubcategory: 'Customs Duty',
        providerName: null,
        invoiceNumber: null,
        invoiceDate: null,
        amountForeign: null,
        currency: 'ETB',
        fxRate: '1.000000',
        amountEtb: '4500.0000',
        isEstimated: false,
        isItemSpecific: true,
        shipmentItemId: 'item-1',
        itemName: 'Industrial Generator',
        itemCode: 'GEN-500',
        source: 'customs',
        allocationMethod: 'item_specific',
        attachmentKey: null,
        createdAt: '2026-11-28T00:00:00.000Z',
        costCategory: { id: 'cat-duty', name: 'Customs Duty' },
      },
    ];

    renderWithProviders(
      <CostEntriesTable
        entries={entries}
        onDelete={vi.fn()}
        onMarkActual={vi.fn()}
        onReverse={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/Industrial Generator \(GEN-500\)/),
    ).toBeInTheDocument();
    expect(screen.getByText('ERCA Customs Authority')).toBeInTheDocument();
    expect(screen.getByText('Actual')).toBeInTheDocument();
    expect(screen.getByText('Customs')).toBeInTheDocument();
    expect(screen.getByLabelText('Locked cost entry')).toBeInTheDocument();
    expect(screen.queryByText('Delete')).not.toBeInTheDocument();
  });
});
