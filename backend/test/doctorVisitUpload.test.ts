import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  DOCTOR_VISIT_UPLOAD_MIME_TYPES,
  MAX_DOCTOR_VISIT_UPLOAD_BYTES,
  getDoctorVisitUploadSource,
  hasValidDoctorVisitUploadSignature,
} from '../src/services/doctor-visit-upload';

const ROUTE_SOURCE = fs.readFileSync(
  path.resolve(__dirname, '../src/routes/dischargeRoutes.ts'),
  'utf8'
);
const DOCTOR_UI_SOURCE = fs.readFileSync(
  path.resolve(__dirname, '../../frontend/src/pages/DischargeTracker.tsx'),
  'utf8'
);

test('upload Dokter menerima signature JPEG, PNG, dan PDF yang sesuai MIME', () => {
  assert.deepEqual(DOCTOR_VISIT_UPLOAD_MIME_TYPES, ['image/jpeg', 'image/png', 'application/pdf']);
  assert.equal(MAX_DOCTOR_VISIT_UPLOAD_BYTES, 10 * 1024 * 1024);
  assert.equal(getDoctorVisitUploadSource('image/jpeg'), 'FOTO');
  assert.equal(getDoctorVisitUploadSource('image/png'), 'FOTO');
  assert.equal(getDoctorVisitUploadSource('application/pdf'), 'DOKUMEN');
  assert.equal(getDoctorVisitUploadSource('image/svg+xml'), null);
  assert.equal(hasValidDoctorVisitUploadSignature('image/jpeg', Buffer.from([0xff, 0xd8, 0xff])), true);
  assert.equal(
    hasValidDoctorVisitUploadSignature(
      'image/png',
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    ),
    true
  );
  assert.equal(hasValidDoctorVisitUploadSignature('application/pdf', Buffer.from('%PDF-1.7')), true);
});

test('upload Dokter menolak signature palsu, MIME tidak didukung, dan file kosong', () => {
  assert.equal(hasValidDoctorVisitUploadSignature('image/jpeg', Buffer.from('%PDF-1.7')), false);
  assert.equal(hasValidDoctorVisitUploadSignature('image/svg+xml', Buffer.from('<svg/>')), false);
  assert.equal(hasValidDoctorVisitUploadSignature('image/png', Buffer.alloc(0)), false);
});

test('upload lampiran hanya untuk Dokter, memakai memori, dan menghapus buffer setelah validasi', () => {
  const routeStart = ROUTE_SOURCE.indexOf("'/targets/:id/doctor-visit-attachment'");
  assert.notEqual(routeStart, -1);
  const routeEnd = ROUTE_SOURCE.indexOf('\n);', routeStart);
  const uploadRoute = ROUTE_SOURCE.slice(routeStart, routeEnd);

  assert.match(uploadRoute, /authorizeRoles\('dokter'\)/);
  assert.match(uploadRoute, /parseDoctorVisitUpload/);
  assert.match(uploadRoute, /file\.buffer\.fill\(0\)/);
  assert.match(ROUTE_SOURCE, /storage:\s*multer\.memoryStorage\(\)/);
  assert.match(ROUTE_SOURCE, /fileSize:\s*MAX_DOCTOR_VISIT_UPLOAD_BYTES/);
});

test('UI mengirim sumber eksplisit dan backend mencocokkan sumber file dengan MIME', () => {
  assert.match(DOCTOR_UI_SOURCE, /input_source: 'MANUAL'/);
  assert.match(
    DOCTOR_UI_SOURCE,
    /formData\.append\('input_source', doctorVisitModal\.tab === 'foto' \? 'FOTO' : 'DOKUMEN'\)/
  );
  assert.match(ROUTE_SOURCE, /req\.body\?\.input_source !== inputSource/);
});

test('Dokter wajib mencentang konfirmasi dan persetujuan direset saat waktu berubah', () => {
  assert.match(DOCTOR_UI_SOURCE, /type="checkbox"[\s\S]*?required/);
  assert.match(DOCTOR_UI_SOURCE, /checked=\{doctorVisitModal\.confirmed\}/);
  assert.match(
    DOCTOR_UI_SOURCE,
    /disabled=\{\s*saving\s*\|\|\s*!doctorVisitModal\.targetId\s*\|\|\s*\(!doctorVisitModal\.doctorVisitAt && !doctorVisitModal\.dischargeOrderAt\)\s*\|\|\s*!doctorVisitModal\.confirmed\s*\|\|\s*Boolean\(doctorVisitTimeError\)\s*\}/
  );
  assert.match(DOCTOR_UI_SOURCE, /if \(!doctorVisitModal\.confirmed\)/);
  assert.match(DOCTOR_UI_SOURCE, /doctorVisitAt: event\.target\.value,[\s\S]*?confirmed: false/);
  assert.match(DOCTOR_UI_SOURCE, /dischargeOrderAt: event\.target\.value,[\s\S]*?confirmed: false/);
});

test('tab Foto Lampiran menyediakan input kamera, galeri tanpa capture, dan pratinjau thumbnail', () => {
  assert.match(DOCTOR_UI_SOURCE, /Ambil Foto \(Kamera\)/);
  assert.match(DOCTOR_UI_SOURCE, /Pilih File \/ Galeri/);
  assert.match(
    DOCTOR_UI_SOURCE,
    /ref=\{doctorVisitCameraInputRef\}[\s\S]*?accept="image\/jpeg,image\/png"[\s\S]*?capture="environment"/
  );
  const galleryInputMatch = DOCTOR_UI_SOURCE.match(
    /Pilih File \/ Galeri[\s\S]*?(<input[\s\S]*?\/>)/
  );
  assert.ok(galleryInputMatch);
  assert.match(galleryInputMatch[1], /accept="image\/jpeg,image\/png"/);
  assert.doesNotMatch(galleryInputMatch[1], /capture=/);
  assert.match(DOCTOR_UI_SOURCE, /URL\.createObjectURL\(file\)/);
  assert.match(DOCTOR_UI_SOURCE, /URL\.revokeObjectURL\(objectUrl\)/);
  assert.match(DOCTOR_UI_SOURCE, /alt="Pratinjau foto lampiran visite"/);
});
