const mysql = require('mysql2/promise');

const requiredDbVariables = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'];
const missingDbVariables = requiredDbVariables.filter((name) => !process.env[name]);
if (missingDbVariables.length) {
  throw new Error(`Konfigurasi database wajib tersedia: ${missingDbVariables.join(', ')}`);
}

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: true,
});

module.exports = pool;
