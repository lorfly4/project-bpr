process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-with-more-than-thirty-two-characters';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validatePatient,
  validateCareEntry,
  isCareEntryEmpty,
  isCareEntryComplete,
  validDate,
} = require('../app');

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

test('data perawatan menolak tanggal rusak, tanggal keluar sebelum masuk, dan nilai terlalu panjang', () => {
  const errors = validateCareEntry({
    tanggal_masuk: '2025-01-10',
    tanggal_keluar: '2025-01-09',
    rumah_sakit: 'A'.repeat(201),
    diagnosa: '',
    tindakan: '',
  });
  assert.ok(errors.tanggal_keluar);
  assert.ok(errors.rumah_sakit);
  assert.ok(validateCareEntry({
    tanggal_masuk: '2025-13-01',
    tanggal_keluar: '',
    rumah_sakit: '',
    diagnosa: '',
    tindakan: '',
  }).tanggal_masuk);
});

test('case selesai hanya jika setiap data perawatan lengkap', () => {
  const entry = {
    tanggal_masuk: '2025-01-01',
    tanggal_keluar: '2025-01-02',
    rumah_sakit: 'RS Sehat',
    diagnosa: 'Diagnosa',
    tindakan: 'Tindakan',
    no_bpjs: '0001234567890',
    keterangan_bpjs: 'Aktif',
    faskes_kelas_1: 'Puskesmas Sehat',
    faskes_kelas_2: 'RS Kelas Dua',
    alamat_faskes: 'Jl. Sehat',
    jenis_kepesertaan: 'PBI',
  };
  assert.equal(isCareEntryEmpty({
    tanggal_masuk: '',
    tanggal_keluar: '',
    rumah_sakit: '',
    diagnosa: '',
    tindakan: '',
    no_bpjs: '',
    keterangan_bpjs: '',
    faskes_kelas_1: '',
    faskes_kelas_2: '',
    alamat_faskes: '',
    jenis_kepesertaan: '',
  }), true);
  assert.equal(isCareEntryComplete(entry), true);
  assert.equal(isCareEntryComplete({ ...entry, tindakan: '' }), false);
});
