import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test/utils';
import { PurchaseOrderWizard } from '../PurchaseOrderWizard';

vi.mock('@/features/suppliers/api', () => ({
  useSuppliers: () => ({
    data: {
      data: [
        {
          id: 'sup-1',
          name: 'Supplier A',
          country: 'CN',
          defaultCurrency: 'USD',
          isActive: true,
        },
      ],
      total: 1,
    },
    isLoading: false,
  }),
}));

vi.mock('@/features/items/api', () => ({
  useItems: () => ({
    data: {
      data: [
        {
          id: 'item-1',
          itemCode: 'PHN-01',
          name: 'Smartphone X',
          description: 'Android Smartphone',
          unitOfMeasure: 'PCS',
          defaultHsCode: '8517.13.00',
          isActive: true,
          createdAt: '2026-11-01T00:00:00.000Z',
        },
        {
          id: 'item-2',
          itemCode: 'CRATE-01',
          name: 'Storage Crate',
          description: null,
          unitOfMeasure: 'PCS',
          defaultHsCode: '3926.90.90',
          isActive: true,
          createdAt: '2026-11-01T00:00:00.000Z',
        },
      ],
      total: 2,
    },
    isLoading: false,
  }),
}));

vi.mock('@/features/tariffs/api', () => ({
  useTariffs: () => ({
    data: [
      {
        id: 'tar-1',
        hsCode: '8517.13.00',
        description: 'Smartphones',
        dutyStructure: 'ad_valorem',
        dutyRate: '35.000000',
        specificDutyPerUnit: '0',
        exciseRate: '0',
        withholdingRate: '3',
        effectiveFrom: '2026-01-01',
        isActive: true,
      },
      {
        id: 'tar-2',
        hsCode: '3926.90.90',
        description: 'Plastic Crates',
        dutyStructure: 'ad_valorem',
        dutyRate: '30.000000',
        specificDutyPerUnit: '0',
        exciseRate: '0',
        withholdingRate: '3',
        effectiveFrom: '2026-01-01',
        isActive: true,
      },
    ],
  }),
}));

describe('PurchaseOrderWizard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('updates stepper progress, uses supplier/incoterm/item/UOM dropdowns, and autofills HS code, duty rate, and description', async () => {
    renderWithProviders(
      <PurchaseOrderWizard isOpen={true} onClose={() => {}} />,
    );

    // Step 1 active in Stepper
    expect(await screen.findByText('PO Header')).toBeInTheDocument();
    const stepsNav = screen.getByRole('navigation', { name: 'Progress' });
    let stepItems = stepsNav.querySelectorAll('li');
    expect(stepItems[0]).toHaveAttribute('aria-current', 'step');
    expect(stepItems[1]).not.toHaveAttribute('aria-current', 'step');

    // Supplier is a select dropdown showing active suppliers
    const supplierSelect = screen.getByLabelText(/Supplier \*/i) as HTMLSelectElement;
    expect(supplierSelect.tagName).toBe('SELECT');
    expect(screen.getByRole('option', { name: 'Supplier A (CN)' })).toBeInTheDocument();
    fireEvent.change(supplierSelect, { target: { value: 'sup-1' } });

    // Incoterm includes all 11 Incoterms (including FCA, FAS, CIP, DPU, DDP)
    const incotermSelect = screen.getByLabelText(/Incoterm \*/i) as HTMLSelectElement;
    ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'].forEach(
      (code) => {
        expect(
          Array.from(incotermSelect.options).some((opt) => opt.value === code),
        ).toBe(true);
      },
    );
    fireEvent.change(incotermSelect, { target: { value: 'FOB' } });

    // Move to Step 2
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));

    // Item select dropdown should have a visible label and list items
    const itemSelect = (await screen.findByLabelText(/Item \*/i)) as HTMLSelectElement;
    expect(itemSelect.tagName).toBe('SELECT');

    // Stepper updated to Step 2
    stepItems = stepsNav.querySelectorAll('li');
    expect(stepItems[0]).not.toHaveAttribute('aria-current', 'step');
    expect(stepItems[1]).toHaveAttribute('aria-current', 'step');

    // Select item-1 (with description + HS code 8517.13.00 -> 35% duty)
    fireEvent.change(itemSelect, { target: { value: 'item-1' } });

    const descInput = screen.getByLabelText(/^Description$/i) as HTMLInputElement;
    const hsSelect = screen.getByLabelText(/^HS Code$/i) as HTMLSelectElement;
    const dutyInput = screen.getByLabelText(/Duty Rate \(%\)/i) as HTMLInputElement;
    const uomSelect = screen.getByLabelText(/UOM \*/i) as HTMLSelectElement;

    expect(descInput.value).toBe('Android Smartphone');
    expect(hsSelect.value).toBe('8517.13.00');
    expect(dutyInput.value).toBe('35');
    expect(uomSelect.tagName).toBe('SELECT');
    expect(uomSelect.value).toBe('PCS');

    // Select item-2 (no description on item -> description becomes empty, HS/duty update)
    fireEvent.change(itemSelect, { target: { value: 'item-2' } });
    expect(descInput.value).toBe('');
    expect(hsSelect.value).toBe('3926.90.90');
    expect(dutyInput.value).toBe('30');

    // Live line total updates when entering quantity and unit price
    const lineTotalElements = screen.getAllByText(/Line Total/i);
    const lineTotalParent = lineTotalElements[0].parentElement;
    const qtyInputs = screen.getAllByLabelText(/Quantity/i);
    const priceInputs = screen.getAllByLabelText(/Unit Price/i);
    fireEvent.change(qtyInputs[0], { target: { value: '10' } });
    fireEvent.change(priceInputs[0], { target: { value: '50' } });

    await waitFor(() => {
      expect(lineTotalParent).toHaveTextContent(/500\.00/);
    });

    // Advance to Step 3 and Step 4 and verify Stepper highlights each stage
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));
    await screen.findByText(/Estimated Logistics Costs/i);
    stepItems = stepsNav.querySelectorAll('li');
    expect(stepItems[2]).toHaveAttribute('aria-current', 'step');

    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));
    await screen.findByText(/Final Financial Summary/i);
    stepItems = stepsNav.querySelectorAll('li');
    expect(stepItems[3]).toHaveAttribute('aria-current', 'step');

    // Step navigation back
    fireEvent.click(screen.getByRole('button', { name: /Previous/i }));
    expect(await screen.findByText(/Estimated Logistics Costs/i)).toBeInTheDocument();
  });

  it('shows validation errors instead of silently ignoring an incomplete step', async () => {
    renderWithProviders(
      <PurchaseOrderWizard isOpen={true} onClose={() => {}} />,
    );

    expect(document.querySelector('.max-w-5xl')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /Next Step/i }));

    expect(
      await screen.findByText(/Please complete the required fields/i),
    ).toBeInTheDocument();
    expect(await screen.findByText('Supplier is required')).toBeInTheDocument();
    expect(screen.getByText('PO Header')).toBeInTheDocument();
  });

  it('warns immediately and blocks advancing when the same item is selected on two lines', async () => {
    renderWithProviders(
      <PurchaseOrderWizard isOpen={true} onClose={() => {}} />,
    );

    const supplierSelect = (await screen.findByLabelText(/Supplier \*/i)) as HTMLSelectElement;
    fireEvent.change(supplierSelect, { target: { value: 'sup-1' } });
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));

    const firstItemSelect = (await screen.findByLabelText(/Item \*/i)) as HTMLSelectElement;
    fireEvent.change(firstItemSelect, { target: { value: 'item-1' } });
    fireEvent.change(screen.getAllByLabelText(/Quantity/i)[0], {
      target: { value: '5' },
    });
    fireEvent.change(screen.getAllByLabelText(/Unit Price/i)[0], {
      target: { value: '10' },
    });

    // Add a second line item and select the same item
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Line Item/i }));
    const itemSelects = screen.getAllByLabelText(/Item \*/i) as HTMLSelectElement[];
    fireEvent.change(itemSelects[1], { target: { value: 'item-1' } });

    expect(
      await screen.findByText(/This item is already selected on line 1/i),
    ).toBeInTheDocument();

    // Trying to advance to Step 3 must remain blocked on Step 2
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));
    expect(
      await screen.findByText(/Please complete the required fields/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Estimated Logistics Costs/i)).not.toBeInTheDocument();
  });
});
