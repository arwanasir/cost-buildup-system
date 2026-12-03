import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ReportTable } from '../ReportTable';

describe('ReportTable readability', () => {
  it('uses API labels and never prints raw JSON', () => {
    render(
      <ReportTable
        columns={['shipmentNumber', 'details']}
        labels={{ shipmentNumber: 'Shipment No.' }}
        rows={[{ shipmentNumber: 'SHP-1', details: [{ a: 1 }] }]}
      />,
    );
    expect(screen.getByText('Shipment No.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('"a"');
  });

  it('splits multi-section reports into titled tables without empty columns', () => {
    render(
      <ReportTable
        columns={['reportSection', 'period', 'hsCode']}
        rows={[
          { reportSection: 'byPeriod', period: '2026-10', hsCode: null },
          { reportSection: 'byHsCode', period: null, hsCode: '8517' },
        ]}
      />,
    );
    expect(screen.getByText('By Period')).toBeInTheDocument();
    expect(screen.getByText('By Hs Code')).toBeInTheDocument();
    expect(document.querySelectorAll('table')).toHaveLength(2);
  });
});
