import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import * as path from 'path';
import { sectionLabel } from './report-presentation';

interface ExportData {
  columns: string[];
  labels?: Record<string, string>;
  rows: any[];
  totals?: any;
  title?: string;
}

/** Columns with no value in any row (e.g. fields of another report section). */
function usedColumns(data: ExportData): string[] {
  return data.columns.filter((column) =>
    data.rows.some(
      (row) =>
        row[column] !== null && row[column] !== undefined && row[column] !== '',
    ),
  );
}

function headerFor(data: ExportData, column: string): string {
  return data.labels?.[column] ?? formatHeader(column);
}

function formatHeader(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function isMoneyColumn(key: string): boolean {
  return /etb|amount|cost|value|duty|vat|freight|insurance|bank.?charges|port.?charges|clearing.?fee|other.?charges|price|commission|fee/i.test(
    key,
  );
}

function cellValue(value: unknown, column?: string): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (column === 'reportSection' && typeof value === 'string') {
    return sectionLabel(value);
  }
  // Never leak raw JSON into a document a person will read.
  if (typeof value === 'object') return '';
  return value as string | number | boolean;
}

@Injectable()
export class ReportExportService {
  async toExcel(data: ExportData): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Report');
    const columns = usedColumns(data);

    worksheet.columns = columns.map((column) => ({
      header: headerFor(data, column),
      key: column,
      width: 25,
      style: isMoneyColumn(column) ? { numFmt: '#,##0.0000' } : undefined,
    }));

    for (const row of data.rows) {
      worksheet.addRow(
        Object.fromEntries(
          columns.map((column) => [column, cellValue(row[column], column)]),
        ),
      );
    }

    if (data.totals && Object.keys(data.totals).length > 0) {
      worksheet.addRow({});
      worksheet.addRow({ ...data.totals, [columns[0]]: 'TOTALS' });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return buffer as unknown as Buffer;
  }

  async toPdf(data: ExportData): Promise<Buffer> {
    const used = usedColumns(data);
    const columns = used.length
      ? used
      : data.columns.length
        ? data.columns
        : ['data'];
    const body: any[][] = [
      columns.map((column) => ({
        text: headerFor(data, column),
        style: 'tableHeader',
      })),
    ];

    for (const row of data.rows) {
      body.push(
        columns.map((column) => {
          return cellValue(row[column], column);
        }),
      );
    }

    const docDefinition = {
      pageOrientation: columns.length > 5 ? 'landscape' : 'portrait',
      pageSize: 'A4',
      pageMargins: [24, 32, 24, 32],
      content: [
        { text: data.title ?? 'Report', style: 'header' },
        {
          table: {
            headerRows: 1,
            widths: Array(columns.length).fill('*'),
            body,
          },
          layout: 'lightHorizontalLines',
        },
      ],
      defaultStyle: { font: 'Roboto', fontSize: 8 },
      styles: {
        header: { fontSize: 16, bold: true, margin: [0, 0, 0, 12] },
        tableHeader: { bold: true, fontSize: 9, color: '#111827' },
      },
    };

    const pdfMake = require('pdfmake');
    const fontsPath = path.resolve(
      path.dirname(require.resolve('pdfmake')),
      '../fonts/Roboto',
    );
    pdfMake.fonts = {
      Roboto: {
        normal: path.join(fontsPath, 'Roboto-Regular.ttf'),
        bold: path.join(fontsPath, 'Roboto-Medium.ttf'),
        italics: path.join(fontsPath, 'Roboto-Italic.ttf'),
        bolditalics: path.join(fontsPath, 'Roboto-MediumItalic.ttf'),
      },
    };

    const document = pdfMake.createPdf(docDefinition as any);
    return document.getBuffer();
  }
}
