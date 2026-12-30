export const DISCHARGE_IMPORT_COLUMNS = [
  'episode_code',
  'target_date',
  'id_poli',
  'doctor_visit_at',
  'discharge_order_at',
  'status_admin_bpjs',
  'status_farmasi',
  'status_lab_penunjang',
] as const;

export type DischargeImportStatus = 'PENDING' | 'READY' | 'BLOCKED' | 'NA';

export type DischargeImportRow = {
  episode_code: string;
  target_date: string;
  id_poli: number | null;
  doctor_visit_at: string | null;
  discharge_order_at: string | null;
  status_admin_bpjs: DischargeImportStatus;
  status_farmasi: DischargeImportStatus;
  status_lab_penunjang: DischargeImportStatus;
};

function normalizeSensitiveHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .toLocaleLowerCase('id-ID')
    .replace(/[_\W]+/g, ' ')
    .trim();
}

function isSensitiveHeader(value: string): boolean {
  const header = normalizeSensitiveHeader(value);
  return header === 'nama'
    || /\bnama pasien\b|\bpatient name\b/.test(header)
    || /\b(?:no|nomor) rm\b|\b(?:no|nomor) rekam medis\b|\brekam medis\b/.test(header)
    || /\bnik\b|\bnominal\b/.test(header);
}

function isValidDateParts(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function formatDate(year: number, month: number, day: number, rowNumber: number): string {
  if (!isValidDateParts(year, month, day)) {
    throw new Error(`Baris ${rowNumber}: target_date bukan tanggal kalender yang valid.`);
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseTargetDate(value: unknown, XLSX: typeof import('xlsx'), rowNumber: number): string {
  if (typeof value === 'number') {
    const parts = XLSX.SSF.parse_date_code(value);
    if (parts) return formatDate(parts.y, parts.m, parts.d, rowNumber);
  } else if (typeof value === 'string') {
    const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) return formatDate(Number(match[1]), Number(match[2]), Number(match[3]), rowNumber);
  }
  throw new Error(`Baris ${rowNumber}: target_date wajib memakai format YYYY-MM-DD atau sel tanggal Excel.`);
}

function parseTimestamp(value: unknown, XLSX: typeof import('xlsx'), rowNumber: number, column: string): string | null {
  if (value === null || value === undefined || String(value).trim() === '') return null;

  if (typeof value === 'number') {
    const parts = XLSX.SSF.parse_date_code(value);
    if (parts) {
      formatDate(parts.y, parts.m, parts.d, rowNumber);
      const date = new Date(Date.UTC(parts.y, parts.m - 1, parts.d, parts.H - 7, parts.M, Math.floor(parts.S)));
      return date.toISOString();
    }
  } else if (typeof value === 'string') {
    const match = value.trim().match(
      /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/
    );
    if (match) {
      const [, datePart, hour, minute, second = '0', fraction = '', timezone] = match;
      const [year, month, day] = datePart.split('-').map(Number);
      formatDate(year, month, day, rowNumber);
      if (hour === undefined) {
        return new Date(`${datePart}T00:00:00+07:00`).toISOString();
      }
      if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) {
        throw new Error(`Baris ${rowNumber}: ${column} bukan waktu yang valid.`);
      }
      const localTimestamp = `${datePart}T${hour}:${minute}:${second}${fraction}${timezone || '+07:00'}`;
      const date = new Date(localTimestamp);
      if (!Number.isNaN(date.getTime())) return date.toISOString();
    }
  }

  throw new Error(`Baris ${rowNumber}: ${column} harus berupa tanggal/waktu ISO atau sel tanggal Excel.`);
}

function parseStatus(value: unknown, rowNumber: number, column: string): DischargeImportStatus {
  const status = String(value ?? '').trim().toUpperCase() || 'PENDING';
  if (['PENDING', 'READY', 'BLOCKED', 'NA'].includes(status)) {
    return status as DischargeImportStatus;
  }
  throw new Error(`Baris ${rowNumber}: ${column} hanya boleh berisi PENDING, READY, BLOCKED, atau NA.`);
}

export async function parseDischargeImportFile(file: File): Promise<DischargeImportRow[]> {
  const extension = file.name.toLocaleLowerCase('id-ID').split('.').pop();
  if (!extension || !['xlsx', 'xls', 'csv'].includes(extension)) {
    throw new Error('Format file tidak didukung. Pilih file .xlsx, .xls, atau .csv.');
  }

  const XLSX = await import('xlsx');
  let workbook: ReturnType<typeof XLSX.read>;
  try {
    workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: true });
  } catch {
    throw new Error('File tidak dapat dibaca. Pastikan file Excel atau CSV tidak rusak.');
  }
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = firstSheetName ? workbook.Sheets[firstSheetName] : undefined;
  if (!worksheet) throw new Error('File tidak memiliki lembar kerja yang dapat dibaca.');

  const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    raw: true,
    blankrows: false,
  });
  if (rows.length < 2) throw new Error('File harus berisi judul kolom dan minimal satu baris data.');

  const headers = rows[0].map((value) => String(value ?? '').replace(/^\uFEFF/, '').trim().toLocaleLowerCase('id-ID'));
  const sensitiveColumns = headers.filter((header) => isSensitiveHeader(header));
  if (sensitiveColumns.length) {
    throw new Error(`Kolom data sensitif/PII tidak diperbolehkan: ${sensitiveColumns.join(', ')}.`);
  }

  const missingColumns = DISCHARGE_IMPORT_COLUMNS.filter((column) => !headers.includes(column));
  if (missingColumns.length) {
    throw new Error(`Kolom wajib belum tersedia: ${missingColumns.join(', ')}.`);
  }

  const indexes = Object.fromEntries(
    DISCHARGE_IMPORT_COLUMNS.map((column) => [column, headers.indexOf(column)])
  ) as Record<(typeof DISCHARGE_IMPORT_COLUMNS)[number], number>;
  const importedKeys = new Set<string>();
  const importedRows: DischargeImportRow[] = [];

  rows.slice(1).forEach((row, index) => {
    const rowNumber = index + 2;
    if (row.every((value) => String(value ?? '').trim() === '')) return;

    const episodeCode = String(row[indexes.episode_code] ?? '').trim();
    if (!episodeCode || episodeCode.length > 64) {
      throw new Error(`Baris ${rowNumber}: episode_code wajib diisi (maksimal 64 karakter).`);
    }
    const targetDate = parseTargetDate(row[indexes.target_date], XLSX, rowNumber);
    const idPoliValue = String(row[indexes.id_poli] ?? '').trim();
    const idPoli = idPoliValue ? Number(idPoliValue) : null;
    if (idPoli !== null && (!Number.isInteger(idPoli) || idPoli <= 0)) {
      throw new Error(`Baris ${rowNumber}: id_poli harus berupa bilangan bulat positif atau dikosongkan.`);
    }

    const duplicateKey = `${episodeCode.toLocaleLowerCase('id-ID')}|${targetDate}`;
    if (importedKeys.has(duplicateKey)) {
      throw new Error(`Baris ${rowNumber}: episode_code dan target_date duplikat di dalam file.`);
    }
    importedKeys.add(duplicateKey);

    importedRows.push({
      episode_code: episodeCode,
      target_date: targetDate,
      id_poli: idPoli,
      doctor_visit_at: parseTimestamp(row[indexes.doctor_visit_at], XLSX, rowNumber, 'doctor_visit_at'),
      discharge_order_at: parseTimestamp(row[indexes.discharge_order_at], XLSX, rowNumber, 'discharge_order_at'),
      status_admin_bpjs: parseStatus(row[indexes.status_admin_bpjs], rowNumber, 'status_admin_bpjs'),
      status_farmasi: parseStatus(row[indexes.status_farmasi], rowNumber, 'status_farmasi'),
      status_lab_penunjang: parseStatus(row[indexes.status_lab_penunjang], rowNumber, 'status_lab_penunjang'),
    });
  });

  if (!importedRows.length) throw new Error('Tidak ada baris data discharge yang dapat diimpor.');
  return importedRows;
}

export async function downloadDischargeImportTemplate(targetDate: string): Promise<void> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.aoa_to_sheet([
    [...DISCHARGE_IMPORT_COLUMNS],
    ['EP-CONTOH-001', targetDate, '', '', '', 'PENDING', 'PENDING', 'PENDING'],
  ]);
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Template Discharge');
  XLSX.writeFile(workbook, `template-discharge-${targetDate}.xlsx`);
}
