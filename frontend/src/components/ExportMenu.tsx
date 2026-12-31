import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText, FileType } from 'lucide-react';
import { saveAs } from 'file-saver';
import { Button } from './Button';
import {
  createValidatedCsvContent,
  validateExportColumns,
  validateExportSummary,
} from '../utils/exportPrivacy';

export type ExportColumn<T> = {
  key: keyof T | string;
  label: string;
  format?: (value: unknown, row: T) => unknown;
};

export type ExportMenuProps<T extends object> = {
  title: string;
  fileNamePrefix: string;
  columns: ExportColumn<T>[];
  rows: T[];
  summary?: Record<string, unknown>;
  disabled?: boolean;
  className?: string;
};

type ExportFormat = 'pdf' | 'docx' | 'xlsx' | 'csv';

function getFileDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getFileName(prefix: string, extension: ExportFormat): string {
  const safePrefix = String(prefix || 'laporan')
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'laporan';
  return `${safePrefix}-${getFileDate()}.${extension}`;
}

function getValue<T extends object>(row: T, column: ExportColumn<T>): unknown {
  const value = (row as Record<string, unknown>)[String(column.key)];
  return column.format ? column.format(value, row) : value;
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

async function exportPdf<T extends object>(
  title: string,
  columns: ExportColumn<T>[],
  rows: T[],
  summary: Record<string, unknown> | undefined,
  fileName: string
): Promise<void> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableModule.default;
  const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait' });
  doc.setFontSize(15);
  doc.text(title, 14, 16);
  doc.setFontSize(9);
  doc.text(`Dibuat ${new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date())}`, 14, 23);

  const summaryLines = Object.entries(summary || {}).map(([key, value]) => `${key}: ${displayValue(value)}`);
  if (summaryLines.length) {
    doc.text(summaryLines.join('   ·   ').slice(0, 180), 14, 30);
  }

  autoTable(doc, {
    startY: summaryLines.length ? 36 : 29,
    head: [columns.map((column) => column.label)],
    body: rows.map((row) => columns.map((column) => displayValue(getValue(row, column)))),
    styles: { fontSize: 7, cellPadding: 2 },
    headStyles: { fillColor: [77, 107, 42] },
  });
  doc.save(fileName);
}

async function exportWord<T extends object>(
  title: string,
  columns: ExportColumn<T>[],
  rows: T[],
  summary: Record<string, unknown> | undefined,
  fileName: string
): Promise<void> {
  const {
    Document,
    Packer,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import('docx');
  const summaryText = Object.entries(summary || {})
    .map(([key, value]) => `${key}: ${displayValue(value)}`)
    .join(' · ');
  const tableRows = [
    new TableRow({
      children: columns.map((column) => new TableCell({
        children: [new Paragraph({ children: [new TextRun({ text: column.label, bold: true })] })],
      })),
    }),
    ...rows.map((row) => new TableRow({
      children: columns.map((column) => new TableCell({
        children: [new Paragraph(displayValue(getValue(row, column)))],
      })),
    })),
  ];
  const document = new Document({
    sections: [{
      children: [
        new Paragraph({ children: [new TextRun({ text: title, bold: true, size: 28 })] }),
        ...(summaryText ? [new Paragraph(summaryText)] : []),
        new Table({ rows: tableRows, width: { size: 100, type: WidthType.PERCENTAGE } }),
      ],
    }],
  });
  saveAs(await Packer.toBlob(document), fileName);
}

async function exportExcel<T extends object>(
  title: string,
  columns: ExportColumn<T>[],
  rows: T[],
  summary: Record<string, unknown> | undefined,
  fileName: string
): Promise<void> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();
  const data = rows.map((row) => Object.fromEntries(
    columns.map((column) => [column.label, getValue(row, column)])
  ));
  const worksheet = XLSX.utils.json_to_sheet(data);
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Data');
  if (summary && Object.keys(summary).length) {
    const summarySheet = XLSX.utils.aoa_to_sheet([
      ['Ringkasan', 'Nilai'],
      ...Object.entries(summary).map(([key, value]) => [key, displayValue(value)]),
    ]);
    XLSX.utils.book_append_sheet(workbook, summarySheet, 'Ringkasan');
  }
  XLSX.writeFile(workbook, fileName);
}

export default function ExportMenu<T extends object>({
  title,
  fileNamePrefix,
  columns,
  rows,
  summary,
  disabled = false,
  className = '',
}: ExportMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const [loadingFormat, setLoadingFormat] = useState<ExportFormat | null>(null);
  const [downloadError, setDownloadError] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);
  const hasRows = rows.length > 0 && columns.length > 0;
  const privacyError = validateExportColumns(columns) || validateExportSummary(summary);
  const fileNames = useMemo(() => ({
    pdf: getFileName(fileNamePrefix, 'pdf'),
    docx: getFileName(fileNamePrefix, 'docx'),
    xlsx: getFileName(fileNamePrefix, 'xlsx'),
    csv: getFileName(fileNamePrefix, 'csv'),
  }), [fileNamePrefix]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const download = async (format: ExportFormat) => {
    const currentPrivacyError = validateExportColumns(columns) || validateExportSummary(summary);
    if (currentPrivacyError) {
      setDownloadError(currentPrivacyError);
      return;
    }
    setDownloadError('');
    if (!hasRows) return;
    setLoadingFormat(format);
    try {
      if (format === 'csv') {
        const csvContent = createValidatedCsvContent(
          columns.map((column) => column.label),
          rows.map((row) => columns.map((column) => displayValue(getValue(row, column))))
        );
        saveAs(new Blob([csvContent], { type: 'text/csv;charset=utf-8' }), fileNames.csv);
      } else if (format === 'pdf') {
        await exportPdf(title, columns, rows, summary, fileNames.pdf);
      } else if (format === 'docx') {
        await exportWord(title, columns, rows, summary, fileNames.docx);
      } else {
        await exportExcel(title, columns, rows, summary, fileNames.xlsx);
      }
      setOpen(false);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Ekspor gagal disiapkan.');
    } finally {
      setLoadingFormat(null);
    }
  };

  const options: { format: ExportFormat; label: string; description: string; icon: React.ReactNode }[] = [
    { format: 'pdf', label: 'PDF (.pdf)', description: 'Laporan siap cetak', icon: <FileText size={16} className="text-rose-600" /> },
    { format: 'docx', label: 'Word (.docx)', description: 'Dokumen yang bisa diedit', icon: <FileType size={16} className="text-sky-600" /> },
    { format: 'xlsx', label: 'Excel (.xlsx)', description: 'Data dalam lembar kerja', icon: <FileSpreadsheet size={16} className="text-emerald-700" /> },
    { format: 'csv', label: 'CSV (.csv)', description: 'Data mentah UTF-8', icon: <FileText size={16} className="text-slate-600" /> },
  ];

  return (
    <div className={`relative ${className}`} ref={menuRef}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        isActive={open}
        onClick={() => setOpen((current) => !current)}
        disabled={disabled || !hasRows || Boolean(loadingFormat) || Boolean(privacyError)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Download size={14} />
        {loadingFormat ? `Menyiapkan ${loadingFormat.toUpperCase()}...` : 'Unduh File'}
        <ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </Button>
      {(privacyError || downloadError) && (
        <p className="absolute right-0 top-full z-40 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700" role="alert">
          {privacyError || downloadError}
        </p>
      )}
      {open && (
        <div
          role="menu"
          aria-label="Pilih format file unduhan"
          className="absolute left-0 right-auto z-40 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg sm:left-auto sm:right-0"
        >
          {options.map((option) => (
            <Button
              key={option.format}
              type="button"
              role="menuitem"
              variant="secondary"
              size="sm"
              className="!h-auto w-full !justify-start !py-2 text-left"
              onClick={() => download(option.format)}
              disabled={Boolean(loadingFormat)}
            >
              {option.icon}
              <span className="flex flex-col">
                <span className="text-xs font-semibold text-slate-900">{option.label}</span>
                <span className="text-[11px] text-slate-500">{option.description}</span>
              </span>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
