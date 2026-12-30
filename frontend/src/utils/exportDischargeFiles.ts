import {
  getBarrierLabel as getDefaultBarrierLabel,
  getStatusLabel,
} from './dischargeLabels';
import type { ExportDischargePdfInput } from './exportDischargePdf';
import type { DischargeStatus, DischargeTarget } from '../types';

export type ExportDischargeFormat = 'pdf' | 'docx' | 'xlsx' | 'csv';

function formatJakartaDateTime(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function getJakartaTodayIso(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

function getSafeFileDate(targetDate?: string): string {
  const candidate = String(targetDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
    return candidate;
  }
  return getJakartaTodayIso();
}

function getReadinessLabel(row: DischargeTarget): string {
  const statuses: DischargeStatus[] = [
    row.status_admin_bpjs,
    row.status_farmasi,
    row.status_lab_penunjang,
    row.status_transportasi,
  ];
  if (statuses.some((status) => status === 'BLOCKED')) return 'Terhambat';
  if (statuses.every((status) => status === 'READY' || status === 'NA')) return 'Siap Pulang';
  return 'Menunggu';
}

function getMedianLabel(input: ExportDischargePdfInput): string {
  const median = input.summary?.median_turnaround_minutes;
  if (median === null || median === undefined) return '—';
  return `${Number(median).toLocaleString('id-ID')} mnt`;
}

function formatBarrierSummary(
  row: DischargeTarget,
  barrierLabelFn: (category: string) => string
): string {
  if (!row.barriers?.length) return 'Tidak ada';
  return row.barriers
    .map((barrier) => barrierLabelFn(barrier.category))
    .join('; ');
}

function escapeCsvValue(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function exportDischargeCsv(input: ExportDischargePdfInput): string {
  const barrierLabelFn = input.getBarrierLabel || getDefaultBarrierLabel;
  const safeDate = getSafeFileDate(input.targetDate);
  const fileName = `laporan-pasien-pulang-${safeDate}.csv`;

  const headers = [
    'Kode Pasien',
    'Unit/Poli',
    'Status Kesiapan',
    'Admin/BPJS',
    'Farmasi',
    'Lab/Penunjang',
    'Transportasi',
    'Hambatan',
    'Visite Dokter',
    'Instruksi Pulang',
    'Jam Keluar Aktual',
  ];

  const lines = input.targets.map((row) => [
    row.episode_code,
    row.nama_poli || '—',
    getReadinessLabel(row),
    getStatusLabel(row.status_admin_bpjs || 'PENDING'),
    getStatusLabel(row.status_farmasi || 'PENDING'),
    getStatusLabel(row.status_lab_penunjang || 'PENDING'),
    getStatusLabel(row.status_transportasi || 'PENDING'),
    formatBarrierSummary(row, barrierLabelFn),
    formatJakartaDateTime(row.doctor_visit_at),
    formatJakartaDateTime(row.discharge_order_at),
    row.actual_discharge_at ? formatJakartaDateTime(row.actual_discharge_at) : 'Belum keluar',
  ].map(escapeCsvValue).join(','));

  const csv = `\uFEFF${[headers.map(escapeCsvValue).join(','), ...lines].join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return fileName;
}

export async function exportDischargeXlsx(input: ExportDischargePdfInput): Promise<string> {
  const XLSX = await import('@e965/xlsx');
  const barrierLabelFn = input.getBarrierLabel || getDefaultBarrierLabel;
  const safeDate = getSafeFileDate(input.targetDate);
  const fileName = `laporan-pasien-pulang-${safeDate}.xlsx`;

  const workbook = XLSX.utils.book_new();

  // Sheet 1: Ringkasan
  const summaryRows = [
    ['Laporan Pelacakan Pasien Pulang'],
    ['Tanggal Rencana Pulang', safeDate],
    ['Unit/Poli', input.unitLabel || 'Semua unit'],
    ['Waktu Pulang', input.windowLabel || 'Semua waktu'],
    ['Diperbarui', `${formatJakartaDateTime(input.lastUpdated)} WIB`],
    ['Diunduh', `${formatJakartaDateTime(new Date().toISOString())} WIB`],
    ['Catatan Privasi', 'Hanya kode samaran pasien, tanpa nama atau nomor rekam medis.'],
    [],
    ['Indikator', 'Nilai'],
    ['Rencana Pulang', Number(input.summary?.total_targets ?? input.targets.length)],
    ['Siap Pulang', input.readinessSummary.ready],
    ['Terhambat', input.readinessSummary.blocked],
    ['Menunggu', input.readinessSummary.pending],
    ['Sudah Keluar', Number(input.summary?.total_discharged ?? 0)],
    ['Rata-rata Durasi Proses', getMedianLabel(input)],
  ];
  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 28 }, { wch: 52 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Ringkasan');

  // Sheet 2: Daftar Pasien
  const patientHeader = [
    'Kode Pasien',
    'Unit/Poli',
    'Status Kesiapan',
    'Admin/BPJS',
    'Farmasi',
    'Lab/Penunjang',
    'Transportasi',
    'Visite Dokter',
    'Instruksi Pulang',
    'Jam Keluar Aktual',
    'Hambatan',
  ];
  const patientRows = input.targets.map((row) => [
    row.episode_code,
    row.nama_poli || '—',
    getReadinessLabel(row),
    getStatusLabel(row.status_admin_bpjs || 'PENDING'),
    getStatusLabel(row.status_farmasi || 'PENDING'),
    getStatusLabel(row.status_lab_penunjang || 'PENDING'),
    getStatusLabel(row.status_transportasi || 'PENDING'),
    formatJakartaDateTime(row.doctor_visit_at),
    formatJakartaDateTime(row.discharge_order_at),
    row.actual_discharge_at ? formatJakartaDateTime(row.actual_discharge_at) : 'Belum keluar',
    formatBarrierSummary(row, barrierLabelFn),
  ]);
  const patientSheet = XLSX.utils.aoa_to_sheet([patientHeader, ...patientRows]);
  patientSheet['!cols'] = [
    { wch: 16 },
    { wch: 20 },
    { wch: 15 },
    { wch: 13 },
    { wch: 13 },
    { wch: 15 },
    { wch: 14 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(workbook, patientSheet, 'Daftar Pasien');

  // Sheet 3: Hambatan
  const barrierHeader = ['Kategori Hambatan', 'Jumlah', 'Persentase (%)', 'Kumulatif (%)'];
  const barrierRows = input.pareto.length > 0
    ? input.pareto.map((item) => [
      barrierLabelFn(item.category),
      Number(item.count || 0),
      Number(Number(item.percentage || 0).toFixed(1)),
      Number(Number(item.cumulative_percentage || 0).toFixed(1)),
    ])
    : [['Belum ada hambatan yang tercatat pada periode ini.', 0, 0, 0]];
  const barrierSheet = XLSX.utils.aoa_to_sheet([barrierHeader, ...barrierRows]);
  barrierSheet['!cols'] = [{ wch: 34 }, { wch: 12 }, { wch: 16 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(workbook, barrierSheet, 'Hambatan');

  XLSX.writeFile(workbook, fileName);
  return fileName;
}

export async function exportDischargeDocx(input: ExportDischargePdfInput): Promise<string> {
  const [docx, fileSaver] = await Promise.all([
    import('docx'),
    import('file-saver'),
  ]);
  const {
    AlignmentType,
    Document,
    HeadingLevel,
    Packer,
    PageOrientation,
    Paragraph,
    ShadingType,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = docx;
  const saveAs = fileSaver.saveAs || fileSaver.default;

  const barrierLabelFn = input.getBarrierLabel || getDefaultBarrierLabel;
  const safeDate = getSafeFileDate(input.targetDate);
  const fileName = `laporan-pasien-pulang-${safeDate}.docx`;

  const brandFill = '4D6B2A';
  const surfaceFill = 'F7F9F4';
  const barrierFill = 'C7683D';

  const makeHeaderCell = (text: string, fill = brandFill) => new TableCell({
    shading: { type: ShadingType.CLEAR, color: 'auto', fill },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({ text, bold: true, color: 'FFFFFF', size: 18 }),
        ],
      }),
    ],
  });

  const makeBodyCell = (
    text: string,
    { bold = false, align = AlignmentType.LEFT, fill }: {
      bold?: boolean;
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
      fill?: string;
    } = {}
  ) => new TableCell({
    shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined,
    children: [
      new Paragraph({
        alignment: align,
        children: [new TextRun({ text, bold, size: 17, color: '111827' })],
      }),
    ],
  });

  const kpiTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          makeHeaderCell('Rencana Pulang'),
          makeHeaderCell('Siap Pulang'),
          makeHeaderCell('Terhambat'),
          makeHeaderCell('Menunggu'),
          makeHeaderCell('Sudah Keluar'),
          makeHeaderCell('Rata-rata Durasi'),
        ],
      }),
      new TableRow({
        children: [
          makeBodyCell(Number(input.summary?.total_targets ?? input.targets.length).toLocaleString('id-ID'), { bold: true, align: AlignmentType.CENTER, fill: surfaceFill }),
          makeBodyCell(input.readinessSummary.ready.toLocaleString('id-ID'), { bold: true, align: AlignmentType.CENTER, fill: surfaceFill }),
          makeBodyCell(input.readinessSummary.blocked.toLocaleString('id-ID'), { bold: true, align: AlignmentType.CENTER, fill: surfaceFill }),
          makeBodyCell(input.readinessSummary.pending.toLocaleString('id-ID'), { bold: true, align: AlignmentType.CENTER, fill: surfaceFill }),
          makeBodyCell(Number(input.summary?.total_discharged ?? 0).toLocaleString('id-ID'), { bold: true, align: AlignmentType.CENTER, fill: surfaceFill }),
          makeBodyCell(getMedianLabel(input), { bold: true, align: AlignmentType.CENTER, fill: surfaceFill }),
        ],
      }),
    ],
  });

  const barrierTable = input.pareto.length > 0
    ? new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeHeaderCell('Kategori Hambatan', barrierFill),
            makeHeaderCell('Jumlah', barrierFill),
            makeHeaderCell('Persentase (%)', barrierFill),
            makeHeaderCell('Kumulatif (%)', barrierFill),
          ],
        }),
        ...input.pareto.map((item, idx) => new TableRow({
          children: [
            makeBodyCell(barrierLabelFn(item.category), { fill: idx % 2 === 1 ? surfaceFill : undefined }),
            makeBodyCell(Number(item.count || 0).toLocaleString('id-ID'), { align: AlignmentType.RIGHT, fill: idx % 2 === 1 ? surfaceFill : undefined }),
            makeBodyCell(`${Number(item.percentage || 0).toFixed(1)}%`, { align: AlignmentType.RIGHT, fill: idx % 2 === 1 ? surfaceFill : undefined }),
            makeBodyCell(`${Number(item.cumulative_percentage || 0).toFixed(1)}%`, { align: AlignmentType.RIGHT, fill: idx % 2 === 1 ? surfaceFill : undefined }),
          ],
        })),
      ],
    })
    : null;

  const patientTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          makeHeaderCell('Kode Pasien'),
          makeHeaderCell('Unit'),
          makeHeaderCell('Status'),
          makeHeaderCell('Admin/BPJS'),
          makeHeaderCell('Farmasi'),
          makeHeaderCell('Lab'),
          makeHeaderCell('Transport'),
          makeHeaderCell('Visite'),
          makeHeaderCell('Instruksi Pulang'),
          makeHeaderCell('Jam Keluar Aktual'),
        ],
      }),
      ...(input.targets.length > 0
        ? input.targets.map((row, idx) => {
          const fill = idx % 2 === 1 ? surfaceFill : undefined;
          return new TableRow({
            children: [
              makeBodyCell(row.episode_code, { bold: true, fill }),
              makeBodyCell(row.nama_poli || '—', { fill }),
              makeBodyCell(getReadinessLabel(row), { align: AlignmentType.CENTER, fill }),
              makeBodyCell(getStatusLabel(row.status_admin_bpjs || 'PENDING'), { align: AlignmentType.CENTER, fill }),
              makeBodyCell(getStatusLabel(row.status_farmasi || 'PENDING'), { align: AlignmentType.CENTER, fill }),
              makeBodyCell(getStatusLabel(row.status_lab_penunjang || 'PENDING'), { align: AlignmentType.CENTER, fill }),
              makeBodyCell(getStatusLabel(row.status_transportasi || 'PENDING'), { align: AlignmentType.CENTER, fill }),
              makeBodyCell(formatJakartaDateTime(row.doctor_visit_at), { fill }),
              makeBodyCell(formatJakartaDateTime(row.discharge_order_at), { fill }),
              makeBodyCell(
                row.actual_discharge_at ? formatJakartaDateTime(row.actual_discharge_at) : 'Belum keluar',
                { fill }
              ),
            ],
          });
        })
        : [
          new TableRow({
            children: [
              new TableCell({
                columnSpan: 10,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new TextRun({ text: 'Tidak ada pasien rencana pulang pada tanggal ini.', size: 17 })],
                  }),
                ],
              }),
            ],
          }),
        ]),
    ],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
          },
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { after: 100 },
            children: [new TextRun({ text: 'Laporan Pelacakan Pasien Pulang', bold: true })],
          }),
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: `Tanggal Rencana Pulang: ${safeDate}  |  Unit: ${input.unitLabel || 'Semua unit'}  |  Waktu Pulang: ${input.windowLabel || 'Semua waktu'}`,
                size: 19,
                color: '4B5563',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `Diperbarui: ${formatJakartaDateTime(input.lastUpdated)} WIB  |  Diunduh: ${formatJakartaDateTime(new Date().toISOString())} WIB  |  Tanpa data identitas pasien`,
                size: 18,
                color: '6B7280',
              }),
            ],
          }),
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 120, after: 100 },
            children: [new TextRun({ text: 'Ringkasan KPI', bold: true })],
          }),
          kpiTable,
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 220, after: 100 },
            children: [new TextRun({ text: 'Ringkasan Hambatan Terbanyak', bold: true })],
          }),
          barrierTable || new Paragraph({
            spacing: { after: 120 },
            children: [new TextRun({ text: 'Belum ada hambatan yang tercatat pada periode ini.', size: 18, color: '6B7280' })],
          }),
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 220, after: 100 },
            children: [new TextRun({ text: `Daftar Pasien Rencana Pulang (${input.targets.length})`, bold: true })],
          }),
          patientTable,
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, fileName);
  return fileName;
}
