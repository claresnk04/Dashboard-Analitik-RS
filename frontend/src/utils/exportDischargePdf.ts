import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  getBarrierLabel as getDefaultBarrierLabel,
  getStatusLabel,
  isHiddenBarrierCategory,
} from './dischargeLabels';
import type {
  DischargeParetoItem,
  DischargeStatus,
  DischargeSummary,
  DischargeTarget,
} from '../types';

export type DischargePdfReadinessCounts = {
  ready: number;
  blocked: number;
  pending: number;
};

export type ExportDischargePdfInput = {
  targetDate: string;
  lastUpdated: string;
  unitLabel?: string;
  windowLabel?: string;
  summary: DischargeSummary | null;
  readinessSummary: DischargePdfReadinessCounts;
  targets: DischargeTarget[];
  pareto: DischargeParetoItem[];
  getBarrierLabel?: (category: string) => string;
};

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY: number };
};

const BRAND_RGB: [number, number, number] = [77, 107, 42];
const SURFACE_RGB: [number, number, number] = [247, 249, 244];
const TEXT_MUTED_RGB: [number, number, number] = [107, 114, 128];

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
  ];
  if (statuses.some((status) => status === 'BLOCKED')) return 'Terhambat';
  if (statuses.every((status) => status === 'READY' || status === 'NA')) return 'Siap Pulang';
  return 'Menunggu';
}

export function exportDischargePdf({
  targetDate,
  lastUpdated,
  unitLabel = 'Semua unit',
  windowLabel = 'Semua waktu',
  summary,
  readinessSummary,
  targets,
  pareto,
  getBarrierLabel = getDefaultBarrierLabel,
}: ExportDischargePdfInput): string {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const safeDate = getSafeFileDate(targetDate);
  const fileName = `laporan-pasien-pulang-${safeDate}.pdf`;

  // Header laporan
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(17, 24, 39);
  doc.text('Laporan Pelacakan Pasien Pulang', marginX, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...TEXT_MUTED_RGB);
  doc.text(
    `Tanggal Rencana Pulang: ${safeDate}  |  Unit: ${unitLabel}  |  Waktu Pulang: ${windowLabel}`,
    marginX,
    21
  );
  doc.text(
    `Diperbarui: ${formatJakartaDateTime(lastUpdated)} WIB  |  Diunduh: ${formatJakartaDateTime(new Date().toISOString())} WIB  |  Tanpa Data Identitas Pasien`,
    marginX,
    26
  );

  doc.setDrawColor(...BRAND_RGB);
  doc.setLineWidth(0.6);
  doc.line(marginX, 29, pageWidth - marginX, 29);

  // 1. Ringkasan KPI (tabel kecil)
  const medianTurnaround = summary?.median_turnaround_minutes;
  const medianLabel = medianTurnaround === null || medianTurnaround === undefined
    ? '—'
    : `${Number(medianTurnaround).toLocaleString('id-ID')} mnt`;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text('Ringkasan KPI', marginX, 36);

  autoTable(doc, {
    startY: 38,
    margin: { left: marginX, right: marginX },
    head: [[
      'Rencana Pulang',
      'Siap Pulang',
      'Terhambat',
      'Menunggu',
      'Sudah Keluar',
      'Rata-rata Durasi Proses',
    ]],
    body: [[
      Number(summary?.total_targets ?? targets.length).toLocaleString('id-ID'),
      readinessSummary.ready.toLocaleString('id-ID'),
      readinessSummary.blocked.toLocaleString('id-ID'),
      readinessSummary.pending.toLocaleString('id-ID'),
      Number(summary?.total_discharged ?? 0).toLocaleString('id-ID'),
      medianLabel,
    ]],
    theme: 'grid',
    headStyles: {
      fillColor: BRAND_RGB,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      halign: 'center',
    },
    bodyStyles: {
      fontSize: 9.5,
      fontStyle: 'bold',
      textColor: [17, 24, 39],
      halign: 'center',
      fillColor: SURFACE_RGB,
    },
  });

  // 2. Ringkasan Hambatan (Pareto)
  let nextY = (doc.lastAutoTable?.finalY ?? 55) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text('Ringkasan Hambatan Terbanyak', marginX, nextY);

  const visiblePareto = pareto.filter((item) => !isHiddenBarrierCategory(item.category));
  if (visiblePareto.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...TEXT_MUTED_RGB);
    doc.text('Belum ada hambatan yang tercatat pada periode dan filter ini.', marginX, nextY + 5);
    nextY += 11;
  } else {
    autoTable(doc, {
      startY: nextY + 2,
      margin: { left: marginX, right: marginX },
      head: [['Kategori Hambatan', 'Jumlah', 'Persentase (%)', 'Kumulatif (%)']],
      body: visiblePareto.map((item) => [
        getBarrierLabel(item.category),
        Number(item.count || 0).toLocaleString('id-ID'),
        `${Number(item.percentage || 0).toFixed(1)}%`,
        `${Number(item.cumulative_percentage || 0).toFixed(1)}%`,
      ]),
      theme: 'striped',
      headStyles: {
        fillColor: [199, 104, 61],
        textColor: [255, 255, 255],
        fontSize: 8.5,
      },
      bodyStyles: {
        fontSize: 8.5,
        textColor: [17, 24, 39],
      },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
      },
    });
    nextY = (doc.lastAutoTable?.finalY ?? nextY) + 8;
  }

  // 3. Tabel daftar episode_code
  if (nextY > pageHeight - 35) {
    doc.addPage();
    nextY = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text(`Daftar Pasien Rencana Pulang (${targets.length})`, marginX, nextY);

  autoTable(doc, {
    startY: nextY + 2,
    margin: { left: marginX, right: marginX, bottom: 14 },
    head: [[
      'Kode Pasien',
      'Status',
      'Visite Dokter',
      'Instruksi Pulang',
      'Jam Keluar Aktual',
      'Farmasi',
      'Admin/BPJS',
    ]],
    body: targets.length > 0
      ? targets.map((row) => [
        row.episode_code,
        getReadinessLabel(row),
        formatJakartaDateTime(row.doctor_visit_at),
        formatJakartaDateTime(row.discharge_order_at),
        row.actual_discharge_at ? formatJakartaDateTime(row.actual_discharge_at) : 'Belum keluar',
        getStatusLabel(row.status_farmasi || 'PENDING'),
        getStatusLabel(row.status_admin_bpjs || 'PENDING'),
      ])
      : [['Tidak ada pasien rencana pulang pada tanggal ini.', '—', '—', '—', '—', '—', '—']],
    theme: 'grid',
    headStyles: {
      fillColor: BRAND_RGB,
      textColor: [255, 255, 255],
      fontSize: 8.5,
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [17, 24, 39],
      cellPadding: 2.2,
    },
    alternateRowStyles: {
      fillColor: SURFACE_RGB,
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 34 },
      1: { cellWidth: 26 },
      2: { cellWidth: 42 },
      3: { cellWidth: 42 },
      4: { cellWidth: 42 },
      5: { halign: 'center', cellWidth: 24 },
      6: { halign: 'center', cellWidth: 28 },
    },
  });

  // Footer halaman
  const totalPages = doc.getNumberOfPages();
  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
    doc.setPage(pageNumber);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUTED_RGB);
    doc.text(
      'Dashboard Analitik RS — Laporan Pelacakan Pasien Pulang (tanpa data identitas pasien)',
      marginX,
      pageHeight - 6
    );
    doc.text(
      `Halaman ${pageNumber} dari ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 6,
      { align: 'right' }
    );
  }

  // Unduh langsung di browser (client-side), bukan disimpan di server/VPS.
  doc.save(fileName);
  return fileName;
}
