import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test/utils';
import { AddCostEntryForm } from '../AddCostEntryForm';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';

const API_URL = 'http://localhost:3000/api/v1';

describe('AddCostEntryForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays FX tolerance warning when rate diverges >5%', async () => {
    server.use(
      http.get(`${API_URL}/cost-categories`, () => {
        return HttpResponse.json({ data: [] });
      }),
      http.get(`${API_URL}/nbe-rates/latest`, () => {
        return HttpResponse.json({ rate: '100.00' });
      }),
    );

    const { container } = renderWithProviders(
      <AddCostEntryForm isOpen={true} onClose={() => {}} shipmentId="ship-1" />,
    );

    // Select USD to trigger NBE rate fetch
    const currencySelect = container.querySelector(
      'select[name="currency"]',
    ) as HTMLSelectElement;
    fireEvent.change(currencySelect, { target: { value: 'USD' } });

    // Wait for FX rate input to automatically populate to 100
    const fxRateInput = container.querySelector(
      'input[name="fxRate"]',
    ) as HTMLInputElement;
    await waitFor(() => {
      expect(fxRateInput.value).toBe('100');
    });

    // Warning should not be visible yet
    expect(
      screen.queryByText(
        /Warning: Rate differs by >5% from official NBE rate/i,
      ),
    ).not.toBeInTheDocument();

    // Change rate to 106 (>5% difference)
    fireEvent.change(fxRateInput, { target: { value: '106' } });

    expect(
      await screen.findByText(
        /Warning: Rate differs by >5% from official NBE rate/i,
      ),
    ).toBeInTheDocument();
  });

  it('marks synced and already-recorded categories as disabled to prevent duplicates', async () => {
    server.use(
      http.get(`${API_URL}/cost-categories`, () =>
        HttpResponse.json([
          {
            id: 'cat-bank',
            code: 'BANK_CHARGES',
            name: 'Bank & LC Opening Charges',
            isActive: true,
          },
          {
            id: 'cat-clearing',
            code: 'CLEARING',
            name: 'Customs Clearing Agent Fee',
            isActive: true,
          },
          {
            id: 'cat-transport',
            code: 'INLAND_TRANSPORT',
            name: 'Inland Transport',
            isActive: true,
          },
        ]),
      ),
    );

    const existingEntries: any[] = [
      {
        id: 'e1',
        shipmentId: 'ship-1',
        costCategoryId: 'cat-bank',
        source: 'lc_bank_charge',
        isEstimated: false,
        reversedByEntryId: null,
        reversesEntryId: null,
      },
      {
        id: 'e2',
        shipmentId: 'ship-1',
        costCategoryId: 'cat-clearing',
        source: 'manual',
        isEstimated: false,
        reversedByEntryId: null,
        reversesEntryId: null,
      },
    ];

    const { container } = renderWithProviders(
      <AddCostEntryForm
        isOpen={true}
        onClose={() => {}}
        shipmentId="ship-1"
        existingEntries={existingEntries}
      />,
    );

    const catSelect = container.querySelector(
      'select[name="costCategoryId"]',
    ) as HTMLSelectElement;

    await waitFor(() => {
      expect(catSelect.options.length).toBeGreaterThan(1);
    });

    const bankOption = Array.from(catSelect.options).find(
      (o) => o.value === 'cat-bank',
    );
    const clearingOption = Array.from(catSelect.options).find(
      (o) => o.value === 'cat-clearing',
    );
    const transportOption = Array.from(catSelect.options).find(
      (o) => o.value === 'cat-transport',
    );

    expect(bankOption?.disabled).toBe(true);
    expect(bankOption?.textContent).toMatch(/Synced from LC/i);
    expect(clearingOption?.disabled).toBe(true);
    expect(clearingOption?.textContent).toMatch(/Already Added/i);
    expect(transportOption?.disabled).toBe(false);
  });
});
