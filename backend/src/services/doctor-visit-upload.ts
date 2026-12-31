export const MAX_DOCTOR_VISIT_UPLOAD_BYTES = 10 * 1024 * 1024;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export const DOCTOR_VISIT_UPLOAD_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'application/pdf',
] as const;

export function getDoctorVisitUploadSource(mimetype: string): 'FOTO' | 'DOKUMEN' | null {
  if (mimetype === 'image/jpeg' || mimetype === 'image/png') return 'FOTO';
  if (mimetype === 'application/pdf') return 'DOKUMEN';
  return null;
}

export function hasValidDoctorVisitUploadSignature(mimetype: string, buffer: Buffer): boolean {
  if (mimetype === 'image/jpeg') {
    return buffer.length >= 3
      && buffer[0] === 0xff
      && buffer[1] === 0xd8
      && buffer[2] === 0xff;
  }
  if (mimetype === 'image/png') {
    return buffer.length >= PNG_SIGNATURE.length
      && buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
  }
  if (mimetype === 'application/pdf') {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}
