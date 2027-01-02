export const HANDOVER_WRITE_ROLES = ['pelayanan_igd', 'farmasi', 'admin_it'] as const;
export const HANDOVER_READ_ROLES = [
  'manajemen',
  'pelayanan_igd',
  'farmasi',
  'kasir',
  'dokter',
  'admin_it',
] as const;
export const VALID_SHIFTS = ['Pagi', 'Sore', 'Malam'] as const;
export const VALID_PRIORITIES = ['NORMAL', 'URGENT'] as const;
export const MAX_HANDOVER_NOTE_LENGTH = 500;

export type HandoverInput = {
  note?: unknown;
  priority?: unknown;
  shift?: unknown;
  petugas?: { nama?: unknown; shift?: unknown } | null;
};

export type ValidatedHandoverNote = {
  note: string;
  priority: 'NORMAL' | 'URGENT';
  shift: 'Pagi' | 'Sore' | 'Malam';
  authorName: string;
};

export function validateHandoverNoteInput(
  body: HandoverInput | null | undefined,
  fallbackAuthor: string
): { value: ValidatedHandoverNote } | { error: string } {
  const rawNote = body?.note;
  if (typeof rawNote !== 'string') {
    return { error: 'Catatan operan wajib diisi.' };
  }
  const trimmedNote = rawNote.trim();
  if (trimmedNote.length === 0) {
    return { error: 'Catatan operan wajib diisi.' };
  }
  if (trimmedNote.length > MAX_HANDOVER_NOTE_LENGTH) {
    return { error: `Catatan operan maksimal ${MAX_HANDOVER_NOTE_LENGTH} karakter.` };
  }

  const rawPriority = body?.priority === undefined || body?.priority === null || body?.priority === ''
    ? 'NORMAL'
    : String(body.priority).toUpperCase();
  if (!VALID_PRIORITIES.includes(rawPriority as 'NORMAL' | 'URGENT')) {
    return { error: 'Prioritas catatan harus NORMAL atau URGENT.' };
  }

  const candidateShift = body?.shift ?? body?.petugas?.shift ?? 'Pagi';
  if (typeof candidateShift !== 'string' || !VALID_SHIFTS.includes(candidateShift as 'Pagi' | 'Sore' | 'Malam')) {
    return { error: 'Shift harus salah satu dari: Pagi, Sore, Malam.' };
  }

  const rawAuthor = typeof body?.petugas?.nama === 'string' && body.petugas.nama.trim()
    ? body.petugas.nama.trim()
    : fallbackAuthor.trim();
  const authorName = (rawAuthor || 'Petugas Shift').slice(0, 100);

  return {
    value: {
      note: trimmedNote,
      priority: rawPriority as 'NORMAL' | 'URGENT',
      shift: candidateShift as 'Pagi' | 'Sore' | 'Malam',
      authorName,
    },
  };
}
