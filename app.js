require('dotenv').config();

const express = require('express');
const session = require('express-session');
const { Store } = session;
const bcrypt = require('bcrypt');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const multer = require('multer');
const PDFDocument = require('pdfkit');
const pool = require('./db');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET;
const ROLES = {
  ADMIN: 'admin_deswa',
  OFFICER: 'petugas_bpjs',
  MITRA: 'mitra',
};
const CASE_STATUSES = ['draft', 'menunggu_bpjs', 'sudah_dilengkapi'];
const PATIENT_FIELDS = ['nama_pasien', 'no_ktp', 'tanggal_lahir', 'no_rekam_medis'];
const CARE_FIELDS = [
  'tanggal_masuk',
  'tanggal_keluar',
  'rumah_sakit',
  'diagnosa',
  'tindakan',
  'no_bpjs',
  'keterangan_bpjs',
  'faskes_kelas_1',
  'faskes_kelas_2',
  'alamat_faskes',
  'jenis_kepesertaan',
];
const MITRA_ACTIVITY_STATUSES = [
  'kirim_brosur',
  'minta_demo',
  'menunggu_persetujuan_owner',
  'closing',
  'hubungi_kembali',
];
const MITRA_UPLOAD_DIR = path.join(__dirname, 'private_uploads', 'mitra-ktp');
const FACE_ASPECTS = [
  ['kesimetrisan_senyum', 'Kesimetrisan wajah dan senyum'],
  ['warna_kulit', 'Warna kulit (pucat, kuning, kebiruan)'],
  ['mata', 'Mata (sklera, konjungtiva, kelopak)'],
  ['bibir_kelembapan', 'Bibir dan kelembapan'],
  ['bengkak', 'Bengkak (kelopak, pipi, rahang)'],
  ['kulit', 'Kulit (ruam, lesi, jerawat, tahi lalat)'],
];
const mitraUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

if (!SESSION_SECRET || SESSION_SECRET.length < 32) {
  throw new Error('SESSION_SECRET wajib diatur dan memiliki minimal 32 karakter.');
}

class MySqlSessionStore extends Store {
  async get(sid, callback) {
    try {
      const [rows] = await pool.execute(
        'SELECT data FROM sessions WHERE session_id = ? AND expires_at > ?',
        [sid, Date.now()],
      );
      callback(null, rows.length ? JSON.parse(rows[0].data) : null);
    } catch (error) {
      callback(error);
    }
  }

  async set(sid, sess, callback) {
    try {
      const expiresAt = sess.cookie && sess.cookie.expires
        ? new Date(sess.cookie.expires).getTime()
        : Date.now() + 86400000;
      await pool.execute(
        `INSERT INTO sessions (session_id, expires_at, data)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE expires_at = VALUES(expires_at), data = VALUES(data)`,
        [sid, expiresAt, JSON.stringify(sess)],
      );
      if (callback) callback(null);
    } catch (error) {
      if (callback) callback(error);
    }
  }

  async destroy(sid, callback) {
    try {
      await pool.execute('DELETE FROM sessions WHERE session_id = ?', [sid]);
      if (callback) callback(null);
    } catch (error) {
      if (callback) callback(error);
    }
  }

  async touch(sid, sess, callback) {
    try {
      const expiresAt = sess.cookie && sess.cookie.expires
        ? new Date(sess.cookie.expires).getTime()
        : Date.now() + 86400000;
      await pool.execute('UPDATE sessions SET expires_at = ? WHERE session_id = ?', [expiresAt, sid]);
      if (callback) callback(null);
    } catch (error) {
      if (callback) callback(error);
    }
  }
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1d' }));
app.use(session({
  name: 'bpr.sid',
  secret: SESSION_SECRET,
  store: new MySqlSessionStore(),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000,
  },
}));

app.use((req, res, next) => {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  res.locals.csrfToken = req.session.csrfToken;
  res.locals.user = req.session.user || null;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  res.locals.statusLabel = (status) => ({
    draft: 'Draft',
    menunggu_bpjs: 'Menunggu BPJS',
    sudah_dilengkapi: 'Sudah Dilengkapi',
  }[status] || status);
  res.locals.mitraActivityStatusLabel = (status) => ({
    kirim_brosur: 'Kirim brosur',
    minta_demo: 'Minta di-demokan',
    menunggu_persetujuan_owner: 'Menunggu persetujuan Owner',
    closing: 'Closing',
    hubungi_kembali: 'Minta dihubungi kembali',
  }[status] || status);
  next();
});

function csrfProtection(req, res, next) {
  const provided = req.body && req.body._csrf;
  const expected = req.session.csrfToken;
  if (typeof provided !== 'string' || typeof expected !== 'string') {
    return res.status(403).render('error', { title: 'Permintaan ditolak', message: 'Token keamanan tidak valid. Muat ulang halaman lalu coba kembali.' });
  }
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).render('error', { title: 'Permintaan ditolak', message: 'Token keamanan tidak valid. Muat ulang halaman lalu coba kembali.' });
  }
  next();
}

app.use((req, res, next) => {
  if (req.method !== 'POST') return next();
  if (['/mitra/pendaftaran', '/mitra/registrasi'].includes(req.path) && req.is('multipart/form-data')) {
    return mitraUpload.single('ktp')(req, res, (error) => {
      if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
        flash(req, 'error', 'Ukuran file KTP maksimal 5 MB.');
        return res.redirect(req.path === '/mitra/registrasi' ? '/mitra/registrasi' : '/mitra/pendaftaran');
      }
      if (error instanceof multer.MulterError) {
        flash(req, 'error', 'Unggahan KTP tidak valid. Unggah satu file dengan ukuran maksimal 5 MB.');
        return res.redirect(req.path === '/mitra/registrasi' ? '/mitra/registrasi' : '/mitra/pendaftaran');
      }
      if (error) return next(error);
      return csrfProtection(req, res, next);
    });
  }
  return csrfProtection(req, res, next);
});

function requireAuth(req, res, next) {
  if (!req.session.user) {
    req.session.flash = { type: 'error', message: 'Silakan masuk untuk melanjutkan.' };
    return res.redirect('/login');
  }
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user) return requireAuth(req, res, next);
    if (!roles.includes(req.session.user.role)) {
      return res.status(403).render('error', { title: 'Akses ditolak', message: 'Anda tidak memiliki izin untuk melakukan tindakan ini.' });
    }
    next();
  };
}

function flash(req, type, message) {
  req.session.flash = { type, message };
}

function value(input) {
  return typeof input === 'string' ? input.trim() : '';
}

function validDate(input) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) return false;
  const date = new Date(`${input}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === input;
}

function validateMitraRegistration(mitra, hasKtpFile) {
  const errors = {};
  const requiredFields = [
    'nama_mitra',
    'tanggal_lahir',
    'no_ktp',
    'alamat_ktp',
    'alamat_domisili',
    'no_rekening',
    'nama_pemilik_rekening',
    'nama_bank',
    'nama_keluarga',
    'no_hp_keluarga',
  ];
  const labels = {
    nama_mitra: 'Nama mitra',
    tanggal_lahir: 'Tanggal lahir',
    no_ktp: 'No. KTP',
    alamat_ktp: 'Alamat sesuai KTP',
    alamat_domisili: 'Alamat domisili',
    no_rekening: 'No. rekening bank',
    nama_pemilik_rekening: 'Nama pemilik rekening',
    nama_bank: 'Nama bank',
    nama_keluarga: 'Nama keluarga tidak serumah',
    no_hp_keluarga: 'No. HP keluarga tidak serumah',
  };
  for (const field of requiredFields) {
    if (!mitra[field]) errors[field] = `${labels[field]} wajib diisi.`;
  }
  if (mitra.no_ktp && !/^\d{16}$/.test(mitra.no_ktp)) {
    errors.no_ktp = 'No. KTP harus tepat 16 digit angka.';
  }
  if (mitra.tanggal_lahir && !validDate(mitra.tanggal_lahir)) {
    errors.tanggal_lahir = 'Tanggal lahir tidak valid.';
  } else if (mitra.tanggal_lahir && mitra.tanggal_lahir > new Date().toISOString().slice(0, 10)) {
    errors.tanggal_lahir = 'Tanggal lahir tidak boleh di masa depan.';
  }
  if (!hasKtpFile) errors.ktp = 'File KTP wajib diunggah.';
  const maxLengths = {
    nama_mitra: 150,
    alamat_ktp: 500,
    alamat_domisili: 500,
    no_rekening: 50,
    nama_pemilik_rekening: 150,
    nama_bank: 100,
    nama_keluarga: 150,
    no_hp_keluarga: 20,
    nama_organisasi_ojol: 150,
  };
  for (const [field, maxLength] of Object.entries(maxLengths)) {
    if (mitra[field].length > maxLength) {
      errors[field] = `Maksimal ${maxLength} karakter.`;
    }
  }
  if (mitra.no_hp_keluarga && !/^\+?\d{8,15}$/.test(mitra.no_hp_keluarga)) {
    errors.no_hp_keluarga = 'No. HP harus berisi 8–15 digit, boleh diawali tanda +.';
  }
  return errors;
}

function validateMitraAccount(account) {
  const errors = {};
  if (!account.email) {
    errors.email = 'Email wajib diisi.';
  } else if (account.email.length > 190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account.email)) {
    errors.email = 'Masukkan alamat email yang valid (maksimal 190 karakter).';
  }
  if (!account.password) {
    errors.password = 'Kata sandi wajib diisi.';
  } else if (account.password.length < 10) {
    errors.password = 'Kata sandi minimal 10 karakter.';
  } else if (Buffer.byteLength(account.password, 'utf8') > 72) {
    errors.password = 'Kata sandi maksimal 72 byte.';
  }
  return errors;
}

function validateMitraActivity(activity) {
  const errors = {};
  if (!activity.nama_calon_client) errors.nama_calon_client = 'Nama calon client wajib diisi.';
  if (activity.nama_calon_client.length > 150) errors.nama_calon_client = 'Nama calon client maksimal 150 karakter.';
  if (!activity.produk) errors.produk = 'Produk wajib diisi.';
  if (activity.produk.length > 200) errors.produk = 'Produk maksimal 200 karakter.';
  if (!MITRA_ACTIVITY_STATUSES.includes(activity.status)) errors.status = 'Pilih status calon client yang tersedia.';
  if (!/^\d{1,13}(\.\d{1,2})?$/.test(activity.nominal_penawaran)) {
    errors.nominal_penawaran = 'Nominal penawaran wajib berupa angka positif (maksimal 2 angka desimal).';
  }
  return errors;
}

function normalizeMitraRegistration(raw = {}) {
  const fields = [
    'nama_mitra',
    'tanggal_lahir',
    'no_ktp',
    'alamat_ktp',
    'alamat_domisili',
    'no_rekening',
    'nama_pemilik_rekening',
    'nama_bank',
    'nama_keluarga',
    'no_hp_keluarga',
    'nama_organisasi_ojol',
  ];
  return Object.fromEntries(fields.map((field) => [field, value(raw[field])]));
}

function identifyKtpFile(buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'pdf';
  return '';
}

function validatePatient(row, requireAll) {
  const errors = {};
  const names = {
    nama_pasien: 'Nama pasien',
    no_ktp: 'No. KTP',
    tanggal_lahir: 'Tanggal lahir',
    no_rekam_medis: 'No. rekam medis',
  };
  for (const field of PATIENT_FIELDS) {
    if (requireAll && !row[field]) errors[field] = `${names[field]} wajib diisi.`;
  }
  if (row.no_ktp && !/^\d{16}$/.test(row.no_ktp)) {
    errors.no_ktp = 'No. KTP harus tepat 16 digit angka.';
  }
  if (row.tanggal_lahir && !validDate(row.tanggal_lahir)) {
    errors.tanggal_lahir = 'Tanggal lahir tidak valid.';
  }
  if (row.nama_pasien.length > 150) errors.nama_pasien = 'Nama pasien maksimal 150 karakter.';
  if (row.no_rekam_medis.length > 100) errors.no_rekam_medis = 'No. rekam medis maksimal 100 karakter.';
  return errors;
}

function validateCareEntry(row) {
  const errors = {};
  for (const field of ['tanggal_masuk', 'tanggal_keluar']) {
    if (row[field] && !validDate(row[field])) {
      errors[field] = 'Tanggal perawatan tidak valid.';
    }
  }
  if (row.tanggal_masuk && row.tanggal_keluar
    && validDate(row.tanggal_masuk) && validDate(row.tanggal_keluar)
    && row.tanggal_keluar < row.tanggal_masuk) {
    errors.tanggal_keluar = 'Tanggal keluar tidak boleh sebelum tanggal masuk.';
  }
  if (row.rumah_sakit.length > 200) errors.rumah_sakit = 'Rumah sakit maksimal 200 karakter.';
  if (row.diagnosa.length > 5000) errors.diagnosa = 'Diagnosa maksimal 5.000 karakter.';
  if (row.tindakan.length > 5000) errors.tindakan = 'Tindakan maksimal 5.000 karakter.';
  if ((row.no_bpjs || '').length > 30) errors.no_bpjs = 'No. BPJS maksimal 30 karakter.';
  if (row.keterangan_bpjs && !['Aktif', 'Meninggal', 'Non Aktif Di Akhir Bulan'].includes(row.keterangan_bpjs)) {
    errors.keterangan_bpjs = 'Keterangan BPJS harus Aktif, Meninggal atau Non Aktif Di Akhir Bulan.';
  }
  if ((row.faskes_kelas_1 || '').length > 200) errors.faskes_kelas_1 = 'Nama Faskes Kelas 1 maksimal 200 karakter.';
  if ((row.faskes_kelas_2 || '').length > 200) errors.faskes_kelas_2 = 'Nama Faskes Kelas 2 maksimal 200 karakter.';
  if ((row.alamat_faskes || '').length > 500) errors.alamat_faskes = 'Alamat Faskes maksimal 500 karakter.';
  if ((row.jenis_kepesertaan || '').length > 200) errors.jenis_kepesertaan = 'Jenis kepesertaan maksimal 200 karakter.';
  return errors;
}

function normalizeCareEntry(raw = {}) {
  const row = raw && typeof raw === 'object' ? raw : {};
  return Object.fromEntries(CARE_FIELDS.map((field) => [field, value(row[field])]));
}

function isCareEntryEmpty(entry) {
  return CARE_FIELDS.every((field) => !entry[field]);
}

function isCareEntryComplete(entry) {
  return CARE_FIELDS.every((field) => Boolean(entry[field]));
}

function careRowsInput(raw) {
  const rows = raw.careEntries;
  if (Array.isArray(rows)) return rows.map(normalizeCareEntry);
  if (rows && typeof rows === 'object') return Object.values(rows).map(normalizeCareEntry);
  return [];
}

function careRowsWithErrors(rows, rowErrors) {
  return rows.map((row, index) => ({ ...row, errors: rowErrors[index] || {} }));
}

function normalizePatient(raw = {}) {
  const row = raw && typeof raw === 'object' ? raw : {};
  return Object.fromEntries(PATIENT_FIELDS.map((field) => [field, value(row[field])]));
}

function rowInput(req) {
  const rows = req.body.rows;
  if (Array.isArray(rows)) return rows.map(normalizePatient);
  if (rows && typeof rows === 'object') return Object.values(rows).map(normalizePatient);
  return [];
}

function rowsWithErrors(rows, rowErrors) {
  return rows.map((row, index) => ({ ...row, errors: rowErrors[index] || {} }));
}

function normalizeFaceScreening(raw = {}) {
  const fields = [
    'nama_pemeriksa',
    'tanggal_pemeriksaan',
    'jenis_kelamin',
    'persetujuan_foto',
    'metode_alat',
    'kondisi_cahaya',
    'kondisi_rias',
    'kondisi_kacamata',
    'keluhan_utama',
    'riwayat_penyakit',
    'obat',
    'alergi',
    'kesimpulan',
    'rekomendasi_pemeriksaan',
    'jadwal_kontrol',
    'saran',
  ];
  const data = Object.fromEntries(fields.map((field) => [field, value(raw[field])]));
  data.aspects = Object.fromEntries(FACE_ASPECTS.map(([key]) => [key, {
    temuan: value(raw[`aspek_${key}_temuan`]),
    status: ['Normal', 'Perlu dicek'].includes(value(raw[`aspek_${key}_status`]))
      ? value(raw[`aspek_${key}_status`])
      : '',
  }]));
  return data;
}

function validateFaceScreening(data) {
  const errors = {};
  if (!data.nama_pemeriksa) errors.nama_pemeriksa = 'Nama pemeriksa wajib diisi.';
  if (data.nama_pemeriksa.length > 150) errors.nama_pemeriksa = 'Nama pemeriksa maksimal 150 karakter.';
  if (!data.tanggal_pemeriksaan) {
    errors.tanggal_pemeriksaan = 'Tanggal pemeriksaan wajib diisi.';
  } else if (!validDate(data.tanggal_pemeriksaan)) {
    errors.tanggal_pemeriksaan = 'Tanggal pemeriksaan tidak valid.';
  }
  if (!['Laki-laki', 'Perempuan'].includes(data.jenis_kelamin)) {
    errors.jenis_kelamin = 'Jenis kelamin wajib dipilih.';
  }
  if (!['Ya', 'Tidak'].includes(data.persetujuan_foto)) {
    errors.persetujuan_foto = 'Persetujuan pengambilan foto wajib dipilih.';
  }
  const textLimits = {
    metode_alat: 200,
    kondisi_cahaya: 200,
    kondisi_rias: 200,
    kondisi_kacamata: 200,
    keluhan_utama: 5000,
    riwayat_penyakit: 5000,
    obat: 5000,
    alergi: 5000,
    kesimpulan: 5000,
    jadwal_kontrol: 500,
    saran: 5000,
  };
  for (const [field, limit] of Object.entries(textLimits)) {
    if (data[field].length > limit) errors[field] = `Maksimal ${limit.toLocaleString('id-ID')} karakter.`;
  }
  if (!['Dokter', 'Laboratorium', 'Tidak perlu'].includes(data.rekomendasi_pemeriksaan)) {
    errors.rekomendasi_pemeriksaan = 'Pilih rekomendasi pemeriksaan lanjutan.';
  }
  for (const [key] of FACE_ASPECTS) {
    if (data.aspects[key].temuan.length > 1000) {
      errors[`aspek_${key}_temuan`] = 'Temuan maksimal 1.000 karakter.';
    }
  }
  return errors;
}

function calculateAge(tanggalLahir) {
  if (!validDate(tanggalLahir || '')) return '';
  const birth = new Date(`${tanggalLahir}T00:00:00.000Z`);
  const today = new Date();
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = today.getUTCMonth() - birth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age >= 0 ? String(age) : '';
}

async function findCase(id) {
  if (!/^\d+$/.test(String(id))) return null;
  const [rows] = await pool.execute('SELECT * FROM cases WHERE id = ?', [id]);
  return rows[0] || null;
}

function canViewCase(user, record) {
  return user.role === ROLES.ADMIN
    || (user.role === ROLES.OFFICER && record.status !== 'draft');
}

app.get('/', (req, res) => res.redirect(req.session.user ? '/dashboard' : '/login'));

app.get('/login', (req, res) => {
  if (req.session.user) return res.redirect(req.session.user.role === ROLES.MITRA ? '/mitra/activity' : '/dashboard');
  res.render('login', { title: 'Masuk' });
});

app.post('/login', async (req, res) => {
  const email = value(req.body.email).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const [users] = await pool.execute(
    'SELECT id, name, email, password, role FROM users WHERE email = ? LIMIT 1',
    [email],
  );
  const account = users[0];
  if (!account || ![ROLES.ADMIN, ROLES.OFFICER, ROLES.MITRA].includes(account.role) || !(await bcrypt.compare(password, account.password))) {
    flash(req, 'error', 'Email atau kata sandi tidak sesuai.');
    return res.redirect('/login');
  }
  let mitraRegistrationId = null;
  if (account.role === ROLES.MITRA) {
    const [registrations] = await pool.execute(
      'SELECT id FROM mitra_registrations WHERE user_id = ? LIMIT 1',
      [account.id],
    );
    if (!registrations.length) {
      flash(req, 'error', 'Email atau kata sandi tidak sesuai.');
      return res.redirect('/login');
    }
    mitraRegistrationId = registrations[0].id;
  }
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  req.session.user = {
    id: account.id,
    name: account.name,
    email: account.email,
    role: account.role,
    mitraRegistrationId,
  };
  req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  flash(req, 'success', `Selamat datang, ${account.name}.`);
  res.redirect(account.role === ROLES.MITRA ? '/mitra/activity' : '/dashboard');
});

app.post('/logout', requireAuth, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('bpr.sid');
    res.redirect('/login');
  });
});

app.get('/dashboard', requireAuth, async (req, res) => {
  const user = req.session.user;
  if (user.role === ROLES.MITRA) return res.redirect('/mitra/activity');
  if (![ROLES.ADMIN, ROLES.OFFICER].includes(user.role)) {
    return res.status(403).render('error', { title: 'Akses ditolak', message: 'Anda tidak memiliki izin untuk melihat dashboard ini.' });
  }
  const [counts] = await pool.execute(
    `SELECT status, COUNT(*) AS total FROM cases
     ${user.role === ROLES.OFFICER ? "WHERE status <> 'draft'" : ''}
     GROUP BY status`,
  );
  const summary = Object.fromEntries(CASE_STATUSES.map((status) => [status, 0]));
  for (const row of counts) summary[row.status] = Number(row.total);

  const search = value(req.query.q).slice(0, 100);
  const allowedStatuses = user.role === ROLES.OFFICER
    ? CASE_STATUSES.filter((item) => item !== 'draft')
    : CASE_STATUSES;
  const status = allowedStatuses.includes(req.query.status) ? req.query.status : '';
  const page = Math.max(1, Math.min(Number.parseInt(req.query.page, 10) || 1, 100000));
  const pageSize = 10;
  const conditions = [];
  const params = [];
  if (user.role === ROLES.OFFICER) conditions.push("status <> 'draft'");
  if (status) {
    conditions.push('status = ?');
    params.push(status);
  }
  if (search) {
    conditions.push('(nama_pasien LIKE ? OR no_ktp LIKE ? OR no_rekam_medis LIKE ?)');
    const term = `%${search}%`;
    params.push(term, term, term);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [[{ total }]] = await pool.execute(`SELECT COUNT(*) AS total FROM cases ${where}`, params);
  const totalPages = Math.max(1, Math.ceil(Number(total) / pageSize));
  const currentPage = Math.min(page, totalPages);
  const [cases] = await pool.execute(
    `SELECT id, nama_pasien, no_ktp, tanggal_lahir, no_rekam_medis, status, created_at
     FROM cases ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, (currentPage - 1) * pageSize],
  );
  res.render('dashboard', {
    title: 'Dashboard',
    summary,
    cases,
    search,
    statusFilter: status,
    page: currentPage,
    totalPages,
    total: Number(total),
  });
});

app.get('/mitra/pendaftaran', requireRole(ROLES.ADMIN), async (req, res) => {
  const [registrations] = await pool.execute(
    `SELECT mr.id, mr.user_id, mr.nama_mitra, mr.nama_bank, mr.created_at, u.email AS user_email
     FROM mitra_registrations mr
     LEFT JOIN users u ON u.id = mr.user_id
     ORDER BY mr.created_at DESC, mr.id DESC`,
  );
  res.render('mitra-registration', {
    title: 'Pendaftaran Mitra',
    mitra: normalizeMitraRegistration(),
    account: { email: '' },
    errors: {},
    registrations,
    isPublic: false,
  });
});

app.get('/mitra/registrasi', (req, res) => {
  if (req.session.user) {
    return res.redirect(req.session.user.role === ROLES.MITRA ? '/mitra/activity' : '/dashboard');
  }
  res.render('mitra-registration', {
    title: 'Registrasi Mitra',
    mitra: normalizeMitraRegistration(),
    account: { email: '' },
    errors: {},
    registrations: [],
    isPublic: true,
  });
});

async function submitMitraRegistration(req, res, isPublic) {
  const mitra = normalizeMitraRegistration(req.body);
  const account = {
    email: value(req.body.email).toLowerCase(),
    password: typeof req.body.password === 'string' ? req.body.password : '',
  };
  const fileExtension = req.file ? identifyKtpFile(req.file.buffer) : '';
  const errors = {
    ...validateMitraRegistration(mitra, Boolean(fileExtension)),
    ...validateMitraAccount(account),
  };
  if (req.file && !fileExtension) {
    errors.ktp = 'File KTP harus berupa gambar JPG/PNG atau dokumen PDF yang valid.';
  }
  let registrations = [];
  if (!isPublic) {
    [registrations] = await pool.execute(
      `SELECT mr.id, mr.user_id, mr.nama_mitra, mr.nama_bank, mr.created_at, u.email AS user_email
       FROM mitra_registrations mr
       LEFT JOIN users u ON u.id = mr.user_id
       ORDER BY mr.created_at DESC, mr.id DESC`,
    );
  }
  if (Object.keys(errors).length) {
    return res.status(422).render('mitra-registration', {
      title: isPublic ? 'Registrasi Mitra' : 'Pendaftaran Mitra',
      mitra,
      account: { email: account.email },
      errors,
      registrations,
      isPublic,
    });
  }

  const [existingUsers] = await pool.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [account.email]);
  if (existingUsers.length) {
    errors.email = 'Email sudah terdaftar. Gunakan email lain atau masuk ke akun Anda.';
    return res.status(422).render('mitra-registration', {
      title: isPublic ? 'Registrasi Mitra' : 'Pendaftaran Mitra',
      mitra,
      account: { email: account.email },
      errors,
      registrations,
      isPublic,
    });
  }

  const ktpFileName = `${crypto.randomBytes(32).toString('hex')}.${fileExtension}`;
  const ktpFilePath = path.join(MITRA_UPLOAD_DIR, ktpFileName);
  const passwordHash = await bcrypt.hash(account.password, 12);
  await fs.mkdir(MITRA_UPLOAD_DIR, { recursive: true });
  await fs.writeFile(ktpFilePath, req.file.buffer, { flag: 'wx' });
  let connection;
  let transactionStarted = false;
  let newUserId;
  let newRegistrationId;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const [userResult] = await connection.execute(
      'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
      [mitra.nama_mitra, account.email, passwordHash, ROLES.MITRA],
    );
    newUserId = userResult.insertId;
    const [registrationResult] = await connection.execute(
      `INSERT INTO mitra_registrations
       (nama_mitra, tanggal_lahir, no_ktp, alamat_ktp, alamat_domisili, ktp_file_name,
        no_rekening, nama_pemilik_rekening, nama_bank, nama_keluarga, no_hp_keluarga,
        nama_organisasi_ojol, created_by, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        mitra.nama_mitra,
        mitra.tanggal_lahir,
        mitra.no_ktp,
        mitra.alamat_ktp,
        mitra.alamat_domisili,
        ktpFileName,
        mitra.no_rekening,
        mitra.nama_pemilik_rekening,
        mitra.nama_bank,
        mitra.nama_keluarga,
        mitra.no_hp_keluarga,
        mitra.nama_organisasi_ojol || null,
        isPublic ? null : req.session.user.id,
        newUserId,
      ],
    );
    newRegistrationId = registrationResult.insertId;
    await connection.commit();
    transactionStarted = false;
  } catch (error) {
    if (connection && transactionStarted) await connection.rollback();
    try {
      await fs.unlink(ktpFilePath);
    } catch (cleanupError) {
      console.error('Gagal menghapus file KTP setelah penyimpanan pendaftaran gagal:', cleanupError);
    }
    if (error.code === 'ER_DUP_ENTRY') {
      errors.email = 'Email sudah terdaftar. Gunakan email lain atau masuk ke akun Anda.';
      return res.status(422).render('mitra-registration', {
        title: isPublic ? 'Registrasi Mitra' : 'Pendaftaran Mitra',
        mitra,
        account: { email: account.email },
        errors,
        registrations,
        isPublic,
      });
    }
    throw error;
  } finally {
    if (connection) connection.release();
  }
  if (isPublic) {
    await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
    req.session.user = {
      id: newUserId,
      name: mitra.nama_mitra,
      email: account.email,
      role: ROLES.MITRA,
      mitraRegistrationId: newRegistrationId,
    };
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    flash(req, 'success', 'Registrasi berhasil. Akun Anda sudah aktif.');
    return res.redirect('/mitra/activity');
  }
  flash(req, 'success', 'Pendaftaran mitra berhasil disimpan.');
  res.redirect('/mitra/pendaftaran');
}

app.post('/mitra/registrasi', (req, res) => {
  if (req.session.user) {
    return res.redirect(req.session.user.role === ROLES.MITRA ? '/mitra/activity' : '/dashboard');
  }
  return submitMitraRegistration(req, res, true);
});

app.post('/mitra/pendaftaran', requireRole(ROLES.ADMIN), (req, res) => (
  submitMitraRegistration(req, res, false)
));

app.get('/mitra/pendaftaran/:id', requireRole(ROLES.ADMIN), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(404).render('error', { title: 'Data tidak ditemukan', message: 'Data pendaftaran mitra tidak ditemukan.' });
  }
  const [rows] = await pool.execute(
    `SELECT mr.*, u.email AS user_email
     FROM mitra_registrations mr
     LEFT JOIN users u ON u.id = mr.user_id
     WHERE mr.id = ?`,
    [req.params.id],
  );
  if (!rows.length) {
    return res.status(404).render('error', { title: 'Data tidak ditemukan', message: 'Data pendaftaran mitra tidak ditemukan.' });
  }
  res.render('mitra-detail', { title: 'Detail Mitra', record: rows[0] });
});

app.get('/mitra/pendaftaran/:id/ktp', requireRole(ROLES.ADMIN), async (req, res, next) => {
  const [rows] = await pool.execute(
    'SELECT ktp_file_name FROM mitra_registrations WHERE id = ?',
    [req.params.id],
  );
  if (!rows.length) {
    return res.status(404).render('error', { title: 'File tidak ditemukan', message: 'File KTP tidak ditemukan.' });
  }
  const fileName = rows[0].ktp_file_name;
  if (!/^[a-f0-9]{64}\.(jpg|png|pdf)$/.test(fileName)) {
    return res.status(500).render('error', { title: 'File tidak tersedia', message: 'File KTP tidak dapat ditampilkan.' });
  }
  res.setHeader('Content-Disposition', `inline; filename="KTP-Mitra-${req.params.id}.${path.extname(fileName).slice(1)}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', {
    jpg: 'image/jpeg',
    png: 'image/png',
    pdf: 'application/pdf',
  }[path.extname(fileName).slice(1)]);
  res.sendFile(path.join(MITRA_UPLOAD_DIR, fileName), (error) => {
    if (error && !res.headersSent) next(error);
  });
});

app.get('/mitra/activity', requireRole(ROLES.ADMIN, ROLES.MITRA), async (req, res) => {
  const isAdmin = req.session.user.role === ROLES.ADMIN;
  if (!isAdmin && !req.session.user.mitraRegistrationId) {
    return res.status(403).render('error', { title: 'Akses ditolak', message: 'Akun ini tidak terhubung dengan pendaftaran mitra.' });
  }
  const [activities] = await pool.execute(
    `SELECT a.id, a.nama_calon_client, a.produk, a.status, a.nominal_penawaran, a.created_at,
            mr.nama_mitra
     FROM mitra_activities a
     LEFT JOIN mitra_registrations mr ON mr.id = a.mitra_registration_id
     ${isAdmin ? '' : 'WHERE a.mitra_registration_id = ?'}
     ORDER BY a.created_at DESC, a.id DESC`,
    isAdmin ? [] : [req.session.user.mitraRegistrationId],
  );
  res.render('mitra-activity', {
    title: 'Activity Mitra',
    activities,
    activity: { nama_calon_client: '', produk: '', status: 'kirim_brosur', nominal_penawaran: '' },
    errors: {},
    isAdmin,
  });
});

app.post('/mitra/activity', requireRole(ROLES.ADMIN, ROLES.MITRA), async (req, res) => {
  const isAdmin = req.session.user.role === ROLES.ADMIN;
  if (!isAdmin && !req.session.user.mitraRegistrationId) {
    return res.status(403).render('error', { title: 'Akses ditolak', message: 'Akun ini tidak terhubung dengan pendaftaran mitra.' });
  }
  const activity = {
    nama_calon_client: value(req.body.nama_calon_client),
    produk: value(req.body.produk),
    status: value(req.body.status),
    nominal_penawaran: value(req.body.nominal_penawaran),
  };
  const errors = validateMitraActivity(activity);
  if (Object.keys(errors).length) {
    const [activities] = await pool.execute(
      `SELECT a.id, a.nama_calon_client, a.produk, a.status, a.nominal_penawaran, a.created_at,
              mr.nama_mitra
       FROM mitra_activities a
       LEFT JOIN mitra_registrations mr ON mr.id = a.mitra_registration_id
       ${isAdmin ? '' : 'WHERE a.mitra_registration_id = ?'}
       ORDER BY a.created_at DESC, a.id DESC`,
      isAdmin ? [] : [req.session.user.mitraRegistrationId],
    );
    return res.status(422).render('mitra-activity', {
      title: 'Activity Mitra',
      activities,
      activity,
      errors,
      isAdmin,
    });
  }
  await pool.execute(
    `INSERT INTO mitra_activities
     (nama_calon_client, produk, status, nominal_penawaran, created_by, updated_by, mitra_registration_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      activity.nama_calon_client,
      activity.produk,
      activity.status,
      activity.nominal_penawaran,
      req.session.user.id,
      req.session.user.id,
      isAdmin ? null : req.session.user.mitraRegistrationId,
    ],
  );
  flash(req, 'success', 'Activity calon client berhasil ditambahkan.');
  res.redirect('/mitra/activity');
});

app.post('/mitra/activity/:id/status', requireRole(ROLES.ADMIN, ROLES.MITRA), async (req, res) => {
  const status = value(req.body.status);
  if (!/^\d+$/.test(req.params.id) || !MITRA_ACTIVITY_STATUSES.includes(status)) {
    return res.status(422).render('error', {
      title: 'Data tidak valid',
      message: 'Pilih status calon client yang tersedia.',
    });
  }
  const isAdmin = req.session.user.role === ROLES.ADMIN;
  if (!isAdmin && !req.session.user.mitraRegistrationId) {
    return res.status(403).render('error', { title: 'Akses ditolak', message: 'Akun ini tidak terhubung dengan pendaftaran mitra.' });
  }
  const [result] = await pool.execute(
    `UPDATE mitra_activities SET status = ?, updated_by = ?
     WHERE id = ? ${isAdmin ? '' : 'AND mitra_registration_id = ?'}`,
    isAdmin
      ? [status, req.session.user.id, req.params.id]
      : [status, req.session.user.id, req.params.id, req.session.user.mitraRegistrationId],
  );
  if (!result.affectedRows) {
    return res.status(404).render('error', { title: 'Activity tidak ditemukan', message: 'Activity calon client tidak ditemukan.' });
  }
  flash(req, 'success', 'Status activity berhasil diperbarui.');
  res.redirect('/mitra/activity');
});

app.get('/cases/new', requireRole(ROLES.ADMIN), (req, res) => {
  res.render('case-new', {
    title: 'Tambah Data Pasien',
    rows: [{ nama_pasien: '', no_ktp: '', tanggal_lahir: '', no_rekam_medis: '', errors: {} }],
    rowErrors: [],
    batchError: '',
    intent: 'draft',
  });
});

app.post('/cases', requireRole(ROLES.ADMIN), async (req, res) => {
  const rows = rowInput(req);
  const intent = req.body.intent === 'send' ? 'send' : 'draft';
  const rowErrors = rows.map((row) => validatePatient(row, intent === 'send'));
  const batchError = rows.length < 1
    ? 'Tambahkan minimal satu baris pasien.'
    : rows.length > 100 ? 'Maksimal 100 pasien dapat disimpan sekaligus.' : '';
  if (batchError || rowErrors.some((errors) => Object.keys(errors).length)) {
    return res.status(422).render('case-new', {
      title: 'Tambah Data Pasien',
      rows: rowsWithErrors(rows, rowErrors),
      rowErrors,
      batchError,
      intent,
    });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const row of rows) {
      await connection.execute(
        `INSERT INTO cases
         (nama_pasien, no_ktp, tanggal_lahir, no_rekam_medis, status, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          row.nama_pasien || null,
          row.no_ktp || null,
          row.tanggal_lahir || null,
          row.no_rekam_medis || null,
          intent === 'send' ? 'menunggu_bpjs' : 'draft',
          req.session.user.id,
          req.session.user.id,
        ],
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  flash(req, 'success', `${rows.length} data pasien berhasil ${intent === 'send' ? 'dikirim ke Petugas BPJS' : 'disimpan sebagai draft'}.`);
  res.redirect('/dashboard');
});

app.get('/cases/:id/edit', requireRole(ROLES.ADMIN), async (req, res) => {
  const record = await findCase(req.params.id);
  if (!record) return res.status(404).render('error', { title: 'Data tidak ditemukan', message: 'Case yang diminta tidak ditemukan.' });
  if (record.status !== 'draft') {
    return res.status(403).render('error', { title: 'Case terkunci', message: 'Data pasien hanya dapat diubah saat status masih draft.' });
  }
  res.render('case-edit', { title: 'Edit Draft', record, errors: {} });
});

app.post('/cases/:id/edit', requireRole(ROLES.ADMIN), async (req, res) => {
  const record = await findCase(req.params.id);
  if (!record) return res.status(404).render('error', { title: 'Data tidak ditemukan', message: 'Case yang diminta tidak ditemukan.' });
  if (record.status !== 'draft') {
    return res.status(403).render('error', { title: 'Case terkunci', message: 'Data pasien hanya dapat diubah saat status masih draft.' });
  }
  const patient = normalizePatient(req.body);
  const errors = validatePatient(patient, false);
  if (Object.keys(errors).length) {
    return res.status(422).render('case-edit', { title: 'Edit Draft', record: { ...record, ...patient }, errors });
  }
  const [result] = await pool.execute(
    `UPDATE cases SET nama_pasien = ?, no_ktp = ?, tanggal_lahir = ?, no_rekam_medis = ?,
     updated_by = ? WHERE id = ? AND status = 'draft'`,
    [
      patient.nama_pasien || null,
      patient.no_ktp || null,
      patient.tanggal_lahir || null,
      patient.no_rekam_medis || null,
      req.session.user.id,
      req.params.id,
    ],
  );
  if (!result.affectedRows) {
    return res.status(409).render('error', { title: 'Status berubah', message: 'Case tidak lagi berstatus draft. Muat ulang halaman.' });
  }
  flash(req, 'success', 'Draft berhasil diperbarui.');
  res.redirect(`/cases/${req.params.id}`);
});

app.post('/cases/:id/send', requireRole(ROLES.ADMIN), async (req, res) => {
  const record = await findCase(req.params.id);
  if (!record) return res.status(404).render('error', { title: 'Data tidak ditemukan', message: 'Case yang diminta tidak ditemukan.' });
  if (record.status !== 'draft') {
    return res.status(409).render('error', { title: 'Status tidak sesuai', message: 'Hanya draft yang dapat dikirim ke Petugas BPJS.' });
  }
  const errors = validatePatient(normalizePatient(record), true);
  if (Object.keys(errors).length) {
    flash(req, 'error', 'Lengkapi data wajib dengan benar sebelum mengirim case.');
    return res.redirect(`/cases/${record.id}/edit`);
  }
  const [result] = await pool.execute(
    `UPDATE cases SET status = 'menunggu_bpjs', updated_by = ?
     WHERE id = ? AND status = 'draft'`,
    [req.session.user.id, record.id],
  );
  if (!result.affectedRows) return res.status(409).render('error', { title: 'Status berubah', message: 'Case tidak lagi berstatus draft. Muat ulang dashboard.' });
  flash(req, 'success', 'Case berhasil dikirim ke Petugas BPJS.');
  res.redirect(`/cases/${record.id}`);
});

app.post('/cases/:id/delete', requireRole(ROLES.ADMIN), async (req, res) => {
  const [result] = await pool.execute(
    "DELETE FROM cases WHERE id = ? AND status = 'draft'",
    [req.params.id],
  );
  if (!result.affectedRows) {
    return res.status(409).render('error', { title: 'Case tidak dapat dihapus', message: 'Case tidak ditemukan atau sudah dikirim ke Petugas BPJS.' });
  }
  flash(req, 'success', 'Draft berhasil dihapus.');
  res.redirect('/dashboard');
});

app.get('/cases/:id/skrining', requireAuth, async (req, res) => {
  const record = await findCase(req.params.id);
  if (!record || !canViewCase(req.session.user, record)) {
    return res.status(404).render('error', { title: 'Data tidak ditemukan', message: 'Case tidak ditemukan atau Anda tidak memiliki izin melihatnya.' });
  }
  if (req.session.user.role === ROLES.OFFICER && record.status === 'draft') {
    return res.status(404).render('error', { title: 'Data tidak ditemukan', message: 'Skrining wajah tidak tersedia untuk draft.' });
  }
  const [rows] = await pool.execute('SELECT data FROM face_screenings WHERE case_id = ?', [record.id]);
  let screening = normalizeFaceScreening();
  if (rows.length) {
    try {
      const stored = JSON.parse(rows[0].data);
      const flatAspects = {};
      for (const [key] of FACE_ASPECTS) {
        flatAspects[`aspek_${key}_temuan`] = stored.aspects?.[key]?.temuan || '';
        flatAspects[`aspek_${key}_status`] = stored.aspects?.[key]?.status || '';
      }
      screening = normalizeFaceScreening({ ...stored, ...flatAspects });
    } catch {
      screening = normalizeFaceScreening();
    }
  }
  res.render('face-screening', {
    title: 'Skrining Wajah',
    record,
    screening,
    age: calculateAge(record.tanggal_lahir),
    errors: {},
  });
});

app.post('/cases/:id/skrining', requireRole(ROLES.ADMIN), async (req, res) => {
  const record = await findCase(req.params.id);
  if (!record) {
    return res.status(404).render('error', { title: 'Data tidak ditemukan', message: 'Case tidak ditemukan.' });
  }
  const screening = normalizeFaceScreening(req.body);
  const errors = validateFaceScreening(screening);
  if (Object.keys(errors).length) {
    return res.status(422).render('face-screening', {
      title: 'Skrining Wajah',
      record,
      screening,
      age: calculateAge(record.tanggal_lahir),
      errors,
    });
  }
  await pool.execute(
    `INSERT INTO face_screenings (case_id, data, updated_by)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE data = VALUES(data), updated_by = VALUES(updated_by)`,
    [record.id, JSON.stringify(screening), req.session.user.id],
  );
  flash(req, 'success', 'Laporan skrining wajah berhasil disimpan.');
  res.redirect(`/cases/${record.id}/skrining`);
});

app.get('/cases/:id/skrining.pdf', requireRole(ROLES.ADMIN, ROLES.OFFICER), async (req, res) => {
  const record = await findCase(req.params.id);
  if (!record || (req.session.user.role === ROLES.OFFICER && record.status === 'draft')) {
    return res.status(404).render('error', { title: 'Data tidak ditemukan', message: 'Case atau skrining tidak tersedia.' });
  }
  const [rows] = await pool.execute('SELECT data FROM face_screenings WHERE case_id = ?', [record.id]);
  if (!rows.length) {
    flash(req, 'error', 'Skrining wajah belum disimpan.');
    return res.redirect(`/cases/${record.id}/skrining`);
  }
  let screening;
  try {
    screening = JSON.parse(rows[0].data);
  } catch {
    return res.status(500).render('error', { title: 'PDF tidak tersedia', message: 'Data skrining tidak dapat dibaca.' });
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="SKR-${String(record.id).padStart(5, '0')}.pdf"`);
  res.setHeader('Cache-Control', 'private, no-store');
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'Laporan Pemeriksaan Kesehatan - Skrining Wajah' } });
  doc.pipe(res);
  doc.font('Helvetica-Bold').fontSize(16).text('Laporan Pemeriksaan Kesehatan - Skrining Wajah', { align: 'center' });
  doc.moveDown();
  doc.font('Helvetica').fontSize(10);
  doc.text(`No. Pemeriksaan: SKR-${String(record.id).padStart(5, '0')}`);
  doc.text(`Nama Pasien: ${record.nama_pasien || '-'}`);
  doc.text(`Usia: ${calculateAge(record.tanggal_lahir) || '-'} tahun`);
  doc.text(`Nama Pemeriksa: ${screening.nama_pemeriksa || '-'}`);
  doc.text(`Tanggal Pemeriksaan: ${screening.tanggal_pemeriksaan || '-'}`);
  doc.text(`Jenis Kelamin: ${screening.jenis_kelamin || '-'}`);
  doc.text(`Persetujuan Pengambilan Foto: ${screening.persetujuan_foto || '-'}`);
  doc.moveDown();
  doc.font('Helvetica-Bold').text('Identitas Pemeriksaan');
  doc.font('Helvetica');
  doc.text(`Metode/alat: ${screening.metode_alat || '-'}`);
  doc.text(`Kondisi cahaya: ${screening.kondisi_cahaya || '-'}`);
  doc.text(`Kondisi riasan: ${screening.kondisi_rias || '-'}`);
  doc.text(`Kondisi kacamata: ${screening.kondisi_kacamata || '-'}`);
  doc.moveDown();
  doc.font('Helvetica-Bold').text('Keluhan dan Riwayat');
  doc.font('Helvetica');
  doc.text(`Keluhan utama: ${screening.keluhan_utama || '-'}`);
  doc.text(`Riwayat penyakit: ${screening.riwayat_penyakit || '-'}`);
  doc.text(`Obat: ${screening.obat || '-'}`);
  doc.text(`Alergi: ${screening.alergi || '-'}`);
  doc.moveDown();
  doc.font('Helvetica-Bold').text('Temuan');
  doc.font('Helvetica');
  for (const [key, label] of FACE_ASPECTS) {
    const aspect = screening.aspects?.[key] || {};
    doc.text(`${label}: ${aspect.temuan || '-'} [${aspect.status || '-'}]`);
  }
  doc.moveDown();
  doc.font('Helvetica-Bold').text('Kesimpulan');
  doc.font('Helvetica').text(screening.kesimpulan || '-');
  doc.moveDown();
  doc.font('Helvetica-Bold').text('Rekomendasi');
  doc.font('Helvetica');
  doc.text(`Pemeriksaan lanjutan: ${screening.rekomendasi_pemeriksaan || '-'}`);
  doc.text(`Jadwal kontrol: ${screening.jadwal_kontrol || '-'}`);
  doc.text(`Saran: ${screening.saran || '-'}`);
  doc.moveDown();
  doc.font('Helvetica-Bold').text('Peringatan');
  doc.font('Helvetica').text('Segera ke IGD bila wajah mendadak mencong, bicara pelo, lengan atau kaki lemah, bibir kebiruan, atau wajah dan bibir bengkak disertai sesak.');
  doc.moveDown();
  doc.text('Catatan: Skrining wajah hanya pemeriksaan awal dan bukan diagnosis. Temuan harus dikonfirmasi oleh tenaga medis melalui pemeriksaan langsung.');
  doc.moveDown(2);
  doc.text('Pemeriksa: __________________________');
  doc.end();
});

app.get('/cases/:id', requireAuth, async (req, res) => {
  const record = await findCase(req.params.id);
  if (!record || !canViewCase(req.session.user, record)) {
    return res.status(404).render('error', { title: 'Data tidak ditemukan', message: 'Case tidak ditemukan atau Anda tidak memiliki izin melihatnya.' });
  }
  const [careEntries] = await pool.execute(
    'SELECT * FROM care_entries WHERE case_id = ? ORDER BY id',
    [record.id],
  );
  res.render('case-detail', { title: `Case #${record.id}`, record, careEntries, errors: {}, careBatchError: '' });
});

app.post('/cases/:id/completion', requireRole(ROLES.OFFICER), async (req, res) => {
  const record = await findCase(req.params.id);
  if (!record || record.status === 'draft') {
    return res.status(404).render('error', { title: 'Data tidak ditemukan', message: 'Case tidak ditemukan atau belum dikirim oleh Admin Deswa.' });
  }
  if (record.status !== 'menunggu_bpjs') {
    return res.status(409).render('error', { title: 'Case sudah selesai', message: 'Case ini sudah dilengkapi dan tidak dapat diubah lagi.' });
  }
  const submittedRows = careRowsInput(req.body);
  const careEntries = submittedRows.filter((entry) => !isCareEntryEmpty(entry));
  const rowErrors = careEntries.map(validateCareEntry);
  const hasInvalidRows = rowErrors.some((errors) => Object.keys(errors).length > 0);
  const batchError = !careEntries.length
    ? 'Masukkan minimal satu data perawatan.'
    : careEntries.length > 50 ? 'Maksimal 50 data perawatan untuk satu case.' : '';
  if (batchError || hasInvalidRows) {
    const displayedRows = careEntries.length
      ? careRowsWithErrors(careEntries, rowErrors)
      : [{ ...normalizeCareEntry(), errors: {} }];
    return res.status(422).render('case-detail', {
      title: `Case #${record.id}`,
      record,
      careEntries: displayedRows,
      errors: {},
      careBatchError: batchError,
    });
  }
  const complete = careEntries.length > 0 && careEntries.every(isCareEntryComplete);
  const status = complete ? 'sudah_dilengkapi' : 'menunggu_bpjs';
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [lockedCases] = await connection.execute(
      'SELECT status FROM cases WHERE id = ? FOR UPDATE',
      [record.id],
    );
    if (!lockedCases.length || lockedCases[0].status !== 'menunggu_bpjs') {
      await connection.rollback();
      return res.status(409).render('error', { title: 'Status berubah', message: 'Case sudah berubah. Muat ulang halaman.' });
    }
    await connection.execute('DELETE FROM care_entries WHERE case_id = ?', [record.id]);
    for (const entry of careEntries) {
      await connection.execute(
        `INSERT INTO care_entries
         (case_id, tanggal_masuk, tanggal_keluar, rumah_sakit, diagnosa, tindakan,
          no_bpjs, keterangan_bpjs, faskes_kelas_1, faskes_kelas_2, alamat_faskes,
          jenis_kepesertaan, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          entry.tanggal_masuk || null,
          entry.tanggal_keluar || null,
          entry.rumah_sakit || null,
          entry.diagnosa || null,
          entry.tindakan || null,
          entry.no_bpjs || null,
          entry.keterangan_bpjs || null,
          entry.faskes_kelas_1 || null,
          entry.faskes_kelas_2 || null,
          entry.alamat_faskes || null,
          entry.jenis_kepesertaan || null,
          req.session.user.id,
        ],
      );
    }
    await connection.execute(
      'UPDATE cases SET status = ?, updated_by = ? WHERE id = ?',
      [status, req.session.user.id, record.id],
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  flash(req, 'success', complete
    ? `${careEntries.length} data perawatan berhasil disimpan dan case telah dilengkapi.`
    : `${careEntries.length} data perawatan berhasil disimpan. Lengkapi seluruh data untuk menyelesaikan case.`);
  res.redirect(`/cases/${record.id}`);
});

app.use((req, res) => {
  res.status(404).render('error', { title: 'Halaman tidak ditemukan', message: 'Halaman yang Anda cari tidak tersedia.' });
});

app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  res.status(500).render('error', {
    title: 'Terjadi kesalahan',
    message: 'Permintaan tidak dapat diproses. Silakan coba kembali.',
  });
});

async function start() {
  await pool.query('SELECT 1');
  app.listen(PORT, () => console.log(`Aplikasi BPJS berjalan di http://localhost:${PORT}`));
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Gagal menghubungkan aplikasi ke MySQL:', error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  app,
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
};
