import {
  columnLabel,
  isInternalIdColumn,
  sectionLabel,
  summariseArray,
} from './report-presentation';

describe('report presentation', () => {
  it('humanises column keys', () => {
    expect(columnLabel('totalCiValue')).toBe('Total CI Value');
    expect(columnLabel('percentages.customsDutyPct')).toBe('Customs Duty %');
    expect(columnLabel('categoryTotals.Customs Duty')).toBe('Customs Duty');
    expect(columnLabel('amountEtb')).toBe('Amount ETB');
    expect(columnLabel('leadTime.averageDaysLate')).toBe(
      'Lead Time – Average Days Late',
    );
  });

  it('humanises section names', () => {
    expect(sectionLabel('byPeriod')).toBe('By Period');
  });

  it('flags internal id columns', () => {
    expect(isInternalIdColumn('id')).toBe(true);
    expect(isInternalIdColumn('shipmentId')).toBe(true);
    expect(isInternalIdColumn('shipmentNumber')).toBe(false);
  });

  it('summarises lists without emitting JSON', () => {
    expect(
      summariseArray([{ poNumber: 'PO-1', poId: 'x' }, { poNumber: 'PO-2' }]),
    ).toBe('PO-1, PO-2');
    expect(summariseArray([{ amountEtb: '1', costCategoryId: 'x' }])).toBe(
      undefined,
    );
    expect(summariseArray([])).toBe(undefined);
  });
});
