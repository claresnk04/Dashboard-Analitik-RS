import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Download, Upload, X } from 'lucide-react';
import { Button } from './Button';

export type ImportTemplateColumn = {
  key: string;
  label?: string;
};

export type ImportModalProps<T extends object> = {
  open: boolean;
  title: string;
  templateColumns: Array<string | ImportTemplateColumn>;
  requiredColumns?: string[];
  sampleRow?: Partial<T> | Record<string, unknown>;
  onClose: () => void;
  onConfirmImport: (rows: T[]) => Promise<void> | void;
};

const PII_HEADER_PATTERN = /\b(?:nama(?:_pasien| pasien)?|patient[\s_-]*name|nik|no[\s_-]*(?:rm|rekam medis)|nomor[\s_-]*(?:rm|rekam medis)|alamat|nominal|no[\s_-]*telepon|telepon)\b/i;

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

function getColumnKey(column: string | ImportTemplateColumn): string {
  return typeof column === 'string' ? column : column.key;
}

function getColumnLabel(column: string | ImportTemplateColumn): string {
  return typeof column === 'string' ? column : column.label || column.key;
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export default function ImportModal<T extends object>({
  open,
  title,
  templateColumns,
  requiredColumns = templateColumns.map(getColumnKey),
  sampleRow = {},
  onClose,
  onConfirmImport,
}: ImportModalProps<T>) {
  const [rows, setRows] = useState<T[]>([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const keys = templateColumns.map(getColumnKey);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !loading) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    dialogRef.current?.focus();
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, loading, onClose]);

  useEffect(() => {
    if (open) {
      setRows([]);
      setFileName('');
      setError('');
      setLoading(false);
    }
  }, [open]);

  if (!open) return null;

  const downloadTemplate = async () => {
    const XLSX = await import('xlsx');
    const example = keys.map((key) => (sampleRow as Record<string, unknown>)[key] ?? '');
    const worksheet = XLSX.utils.aoa_to_sheet([
      templateColumns.map(getColumnLabel),
      example,
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template');
    XLSX.writeFile(workbook, `template-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.xlsx`);
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setRows([]);
    setFileName('');
    setError('');
    if (!file) return;
    const extension = file.name.toLowerCase().split('.').pop();
    if (!extension || !['xlsx', 'xls', 'csv'].includes(extension)) {
      setError('Format file tidak didukung. Pilih file .xlsx, .xls, atau .csv.');
      return;
    }
    try {
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: true });
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!worksheet) throw new Error('File tidak memiliki lembar kerja yang dapat dibaca.');
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
        header: 1,
        defval: '',
        raw: true,
        blankrows: false,
      });
      if (rawRows.length < 2) throw new Error('File harus berisi judul kolom dan minimal satu baris data.');
      const headers = rawRows[0].map(normalizeHeader);
      const piiColumns = headers.filter((header) => PII_HEADER_PATTERN.test(header));
      if (piiColumns.length) {
        throw new Error(`Kolom data sensitif/PII tidak diperbolehkan: ${piiColumns.join(', ')}.`);
      }
      const missing = requiredColumns.filter((column) => !headers.includes(normalizeHeader(column)));
      if (missing.length) throw new Error(`Kolom wajib belum tersedia: ${missing.join(', ')}.`);
      const indexes = Object.fromEntries(keys.map((key) => [key, headers.indexOf(normalizeHeader(key))]));
      const parsed = rawRows.slice(1)
        .filter((row) => row.some((value) => String(value ?? '').trim() !== ''))
        .map((row) => Object.fromEntries(keys.map((key) => [key, row[indexes[key]] ?? ''])) as T);
      if (!parsed.length) throw new Error('Tidak ada baris data yang dapat diimpor.');
      setRows(parsed);
      setFileName(file.name);
    } catch (parseError) {
      setError(parseError instanceof Error ? parseError.message : 'File tidak dapat diproses.');
    }
  };

  const confirm = async () => {
    if (!rows.length) {
      setError('Pilih file yang berisi minimal satu baris data valid.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await onConfirmImport(rows);
      onClose();
    } catch (confirmError) {
      setError(confirmError instanceof Error ? confirmError.message : 'Data gagal disimpan.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl outline-none"
        role="dialog"
        aria-modal="true"
        aria-labelledby="generic-import-title"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">IMPOR DATA</span>
            <h2 id="generic-import-title" className="text-lg font-bold text-slate-900">{title}</h2>
          </div>
          <Button type="button" variant="secondary" size="icon" onClick={onClose} disabled={loading} aria-label="Tutup modal impor">
            <X size={18} />
          </Button>
        </div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          <span>Gunakan data agregat/non-PII. Kolom wajib: <strong>{requiredColumns.join(', ')}</strong></span>
          <Button type="button" variant="outline" size="sm" onClick={downloadTemplate}>
            <Download size={14} /> Unduh Template
          </Button>
        </div>
        <label className="mb-4 flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
          Pilih file Excel atau CSV
          <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} disabled={loading} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold" />
        </label>
        {fileName && <p className="mb-3 text-xs text-slate-600"><strong>{fileName}</strong> · {rows.length} baris siap ditinjau</p>}
        {error && <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700" role="alert"><AlertCircle size={15} className="mt-0.5 shrink-0" /><span>{error}</span></div>}
        {rows.length > 0 && (
          <div className="mb-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-[11px]">
              <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                <tr>{keys.map((key) => <th key={key} className="whitespace-nowrap px-2.5 py-2">{key}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {rows.slice(0, 10).map((row, index) => (
                  <tr key={index}>{keys.map((key) => <td key={key} className="whitespace-nowrap px-2.5 py-2">{displayValue(row[key])}</td>)}</tr>
                ))}
              </tbody>
            </table>
            {rows.length > 10 && <p className="border-t border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">Pratinjau menampilkan 10 dari {rows.length} baris.</p>}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose} disabled={loading}>Batal</Button>
          <Button type="button" variant="primary" size="sm" onClick={confirm} disabled={loading || !rows.length}>
            <Upload size={14} /> {loading ? 'Menyimpan...' : `Konfirmasi Impor (${rows.length})`}
          </Button>
        </div>
      </div>
    </div>
  );
}
