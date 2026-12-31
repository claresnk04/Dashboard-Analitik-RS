export const EXPORT_PRIVACY_ERROR =
  'Ekspor diblokir karena kolom atau ringkasan berpotensi memuat data pribadi atau nominal.';

type ExportPrivacyColumn = {
  key: unknown;
  label: unknown;
};

const BLOCKED_EXPORT_PATTERNS = [
  /\b(?:nama pasien|pasien name|patient name)\b/,
  /\b(?:no|nomor) rm\b|\b(?:no|nomor) rekam medis\b|\brekam medis\b|\bmedical record(?: number| no)?\b|\bmrn\b/,
  /\bnik\b|\bnational id(?:entification)?(?: number)?\b/,
  /\balamat\b|\baddress\b/,
  /\b(?:no|nomor) (?:telepon|telp|hp|handphone|ponsel)\b|\b(?:telepon|telp|telephone|phone|handphone|ponsel|mobile)\b/,
  /\bnominal\b|\bamount\b|\bharga\b|\bprice\b|\bbiaya\b|\btarif\b|\btagihan\b|\bpembayaran\b/,
  /\b(?:no|nomor) sep\b|\bsep (?:number|no)\b/,
];

export function normalizeExportKey(value: unknown): string {
  return String(value ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('id-ID')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\bn i k\b/g, 'nik')
    .replace(/\br m\b/g, 'rm')
    .replace(/\bs e p\b/g, 'sep');
}

function isBlockedExportName(value: unknown): boolean {
  const normalized = normalizeExportKey(value);
  return BLOCKED_EXPORT_PATTERNS.some((pattern) => pattern.test(normalized));
}

function privacyErrorIfBlocked(values: readonly unknown[]): string | null {
  return values.some(isBlockedExportName) ? EXPORT_PRIVACY_ERROR : null;
}

export function validateExportColumns(columns: readonly ExportPrivacyColumn[]): string | null {
  return privacyErrorIfBlocked(columns.flatMap(({ key, label }) => [key, label]));
}

export function validateExportHeaders(headers: readonly unknown[]): string | null {
  return privacyErrorIfBlocked(headers);
}

export function validateExportSummary(
  summary: Record<string, unknown> | null | undefined
): string | null {
  return privacyErrorIfBlocked(summary ? Object.keys(summary) : []);
}

function csvValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? JSON.stringify(value) ?? String(value) : String(value);
}

function escapeCsvValue(value: unknown): string {
  const text = csvValue(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function createValidatedCsvContent(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[]
): string {
  const validationError = validateExportHeaders(headers);
  if (validationError) throw new Error(validationError);
  return `\uFEFF${[
    headers.map(escapeCsvValue).join(','),
    ...rows.map((row) => row.map(escapeCsvValue).join(',')),
  ].join('\r\n')}`;
}

export function downloadValidatedCsv(
  fileName: string,
  headers: readonly string[],
  rows: readonly (readonly unknown[])[]
): string {
  const blob = new Blob([createValidatedCsvContent(headers, rows)], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
  return fileName;
}

export function assertExportHeaders(headers: readonly string[]): void {
  const validationError = validateExportHeaders(headers);
  if (validationError) throw new Error(validationError);
}
