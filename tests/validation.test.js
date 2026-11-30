process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-with-more-than-thirty-two-characters';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validatePatient, validateCompletion, validDate } = require('../app');

test('tanggal hanya valid dalam format kalender ISO', () => {
  assert.equal(validDate('2000-02-29'), true);
  assert.equal(validDate('2001-02-29'), false);
  assert.equal(validDate('29-02-2000'), false);
});

test('data pasien yang dikirim wajib lengkap dan KTP 16 digit', () => {
  const invalid = validatePatient({
    nama_pasien: 'Pasien',
    no_ktp: '12345',
    tanggal_lahir: '2000-01-01',
    no_rekam_medis: 'RM-1',
  }, true);
  assert.match(invalid.no_ktp, /16 digit/);
  assert.deepEqual(validatePatient({
    nama_pasien: 'Pasien',
    no_ktp: '1234567890123456',
    tanggal_lahir: '2000-01-01',
    no_rekam_medis: 'RM-1',
  }, true), {});
});

test('draft boleh belum lengkap tetapi menolak nilai KTP atau tanggal yang tidak valid', () => {
  assert.deepEqual(validatePatient({
    nama_pasien: '',
    no_ktp: '',
    tanggal_lahir: '',
    no_rekam_medis: '',
  }, false), {});
  assert.ok(validatePatient({
    nama_pasien: '',
    no_ktp: '123',
    tanggal_lahir: '2024-02-30',
    no_rekam_medis: '',
  }, false).no_ktp);
});

test('field pelengkapan menolak tanggal rusak dan batas panjang yang terlampaui', () => {
  const errors = validateCompletion({
    tanggal_perawatan: '2025-13-01',
    rumah_sakit: 'A'.repeat(201),
    diagnosa: '',
    tindakan: '',
  });
  assert.ok(errors.tanggal_perawatan);
  assert.ok(errors.rumah_sakit);
});
