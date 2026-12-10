require('dotenv').config();

const express = require('express');
const session = require('express-session');
const { Store } = session;
const bcrypt = require('bcrypt');
const crypto = require('node:crypto');
const path = require('node:path');
const pool = require('./db');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET;
const ROLES = {
  ADMIN: 'admin_deswa',
  OFFICER: 'petugas_bpjs',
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
  if (req.method === 'POST') return csrfProtection(req, res, next);
  next();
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

async function findCase(id) {
  if (!/^\d+$/.test(String(id))) return null;
  const [rows] = await pool.execute('SELECT * FROM cases WHERE id = ?', [id]);
  return rows[0] || null;
}

function canViewCase(user, record) {
  return user.role === ROLES.ADMIN || record.status !== 'draft';
}

app.get('/', (req, res) => res.redirect(req.session.user ? '/dashboard' : '/login'));

app.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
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
  if (!account || ![ROLES.ADMIN, ROLES.OFFICER].includes(account.role) || !(await bcrypt.compare(password, account.password))) {
    flash(req, 'error', 'Email atau kata sandi tidak sesuai.');
    return res.redirect('/login');
  }
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  req.session.user = { id: account.id, name: account.name, email: account.email, role: account.role };
  req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  flash(req, 'success', `Selamat datang, ${account.name}.`);
  res.redirect('/dashboard');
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
  isCareEntryEmpty,
  isCareEntryComplete,
  validDate,
};
