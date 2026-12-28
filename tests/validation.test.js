process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-with-more-than-thirty-two-characters';
process.env.DB_HOST = process.env.DB_HOST || '127.0.0.1';
process.env.DB_USER = process.env.DB_USER || 'test';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'test';
process.env.DB_NAME = process.env.DB_NAME || 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validatePatient,
  validateCareEntry,
  validateFaceScreening,
  normalizeFaceScreening,
  calculateAge,
  validateMitraRegistration,
  validateMitraAccount,
  validateMitraActivity,
  identifyKtpFile,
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

test('pendaftaran mitra mewajibkan field inti dan KTP 16 digit, tetapi organisasi OJOL opsional', () => {
  const validMitra = {
    nama_mitra: 'Mitra Deswa',
    tanggal_lahir: '1990-04-15',
    no_ktp: '1234567890123456',
    alamat_ktp: 'Jl. KTP',
    alamat_domisili: 'Jl. Domisili',
    no_rekening: '1234567890',
    nama_pemilik_rekening: 'Mitra Deswa',
    nama_bank: 'Bank Contoh',
    nama_keluarga: 'Keluarga',
    no_hp_keluarga: '+628123456789',
    nama_organisasi_ojol: '',
  };
  assert.deepEqual(validateMitraRegistration(validMitra, true), {});
  assert.match(validateMitraRegistration({ ...validMitra, no_ktp: '1234' }, true).no_ktp, /16 digit/);
  assert.ok(validateMitraRegistration(validMitra, false).ktp);
  assert.ok(validateMitraRegistration({ ...validMitra, no_hp_keluarga: 'abc' }, true).no_hp_keluarga);
});

test('activity mitra membatasi status dan nominal penawaran ke nilai yang valid', () => {
  assert.deepEqual(validateMitraActivity({
    nama_calon_client: 'Client Contoh',
    produk: 'Paket Basic',
    status: 'closing',
    nominal_penawaran: '1500000.50',
  }), {});
  assert.ok(validateMitraActivity({
    nama_calon_client: '',
    produk: '',
    status: 'status_lain',
    nominal_penawaran: '-1',
  }).nama_calon_client);
  assert.ok(validateMitraActivity({
    nama_calon_client: 'Client Contoh',
    produk: '',
    status: 'closing',
    nominal_penawaran: '1500000',
  }).produk);
  assert.ok(validateMitraActivity({
    nama_calon_client: 'Client Contoh',
    produk: 'P'.repeat(201),
    status: 'closing',
    nominal_penawaran: '1500000',
  }).produk);
  assert.ok(validateMitraActivity({
    nama_calon_client: 'Client Contoh',
    produk: 'Paket Basic',
    status: 'status_lain',
    nominal_penawaran: '-1',
  }).status);
  assert.ok(validateMitraActivity({
    nama_calon_client: 'Client Contoh',
    produk: 'Paket Basic',
    status: 'closing',
    nominal_penawaran: '1.999',
  }).nominal_penawaran);
});

test('akun mitra memerlukan email valid dan kata sandi minimal 10 karakter', () => {
  assert.deepEqual(validateMitraAccount({
    email: 'mitra@example.com',
    password: 'password-aman',
  }), {});
  assert.ok(validateMitraAccount({
    email: 'bukan-email',
    password: 'short',
  }).email);
  assert.ok(validateMitraAccount({
    email: 'mitra@example.com',
    password: 'short',
  }).password);
  assert.ok(validateMitraAccount({
    email: 'mitra@example.com',
    password: 'é'.repeat(37),
  }).password);
});

test('unggahan KTP hanya menerima signature file JPG, PNG, atau PDF', () => {
  assert.equal(identifyKtpFile(Buffer.from([0xff, 0xd8, 0xff, 0x00])), 'jpg');
  assert.equal(identifyKtpFile(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'png');
  assert.equal(identifyKtpFile(Buffer.from('%PDF-1.7')), 'pdf');
  assert.equal(identifyKtpFile(Buffer.from('not a document')), '');
});

test('skrining wajah mewajibkan identitas pemeriksaan inti', () => {
  const screening = normalizeFaceScreening({
    nama_pemeriksa: 'Dr. Contoh',
    tanggal_pemeriksaan: '2026-12-28',
    jenis_kelamin: 'Perempuan',
    persetujuan_foto: 'Ya',
    rekomendasi_pemeriksaan: 'Dokter',
  });
  assert.deepEqual(validateFaceScreening(screening), {});
  assert.ok(validateFaceScreening(normalizeFaceScreening({})).nama_pemeriksa);
  assert.ok(validateFaceScreening(normalizeFaceScreening({
    nama_pemeriksa: 'Pemeriksa',
    tanggal_pemeriksaan: '2026-02-30',
    jenis_kelamin: 'Lain',
    persetujuan_foto: 'Mungkin',
    rekomendasi_pemeriksaan: 'Tidak ada',
  })).tanggal_pemeriksaan);
});

test('normalisasi skrining menyimpan semua aspek wajah secara terpisah', () => {
  const screening = normalizeFaceScreening({
    nama_pemeriksa: 'Pemeriksa',
    tanggal_pemeriksaan: '2026-12-28',
    jenis_kelamin: 'Laki-laki',
    persetujuan_foto: 'Tidak',
    rekomendasi_pemeriksaan: 'Tidak perlu',
    aspek_mata_temuan: 'Sklera normal',
    aspek_mata_status: 'Normal',
    aspek_bibir_kelembapan_status: 'Perlu dicek',
  });
  assert.equal(screening.aspects.mata.temuan, 'Sklera normal');
  assert.equal(screening.aspects.mata.status, 'Normal');
  assert.equal(screening.aspects.bibir_kelembapan.status, 'Perlu dicek');
  assert.match(calculateAge('2000-12-28'), /^\d+$/);
});
