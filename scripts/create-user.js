require('dotenv').config();

const bcrypt = require('bcrypt');
const pool = require('../db');

async function main() {
  const [name, email, role] = process.argv.slice(2);
  const password = process.env.USER_PASSWORD;
  if (!name || !email || !password || !['admin_deswa', 'petugas_bpjs'].includes(role)) {
    throw new Error('Atur USER_PASSWORD, lalu gunakan: npm run create-user -- "Nama" email admin_deswa|petugas_bpjs');
  }
  if (password.length < 10) throw new Error('Kata sandi harus minimal 10 karakter.');
  const hash = await bcrypt.hash(password, 12);
  await pool.execute(
    'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
    [name.trim(), email.trim().toLowerCase(), hash, role],
  );
  console.log(`Akun ${role} untuk ${email.trim().toLowerCase()} berhasil dibuat.`);
}

main()
  .catch((error) => {
    console.error('Gagal membuat akun:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
