Tugas: tambahkan fitur Skrining Wajah (form + PDF) di project-bpr

Stack: Express 5, EJS, MySQL 8 (mysql2), CommonJS. Baca AGENTS.md, app.js, db.js, schema.sql, dan views/ dulu. Ikuti pola yang ada, jangan refactor besar. Fitur ini sudah saya setujui walau di luar batasan scope AGENTS.md; catat di AGENTS.md.

Aturan keselamatan (wajib, lakukan pertama)
db.js punya nilai default yang mengarah ke server database asli. Hapus semua default host, user, dan password; aplikasi harus gagal jalan bila variabel DB kosong.
Uji HANYA di database lokal. Periksa .env menunjuk ke localhost sebelum menjalankan apa pun. Jangan tampilkan isi rahasia.
Keluarkan .env dan node_modules dari Git (git rm --cached) dan tambahkan .env ke .gitignore.
Fitur

Di halaman detail case, tombol "Skrining Wajah (PDF)" menuju /cases/:id/skrining.

Satu skrining per case. Tabel baru face_screenings (migrations/006_face_screenings.sql dan schema.sql): case_id PK + FK cascade, data JSON, updated_by, updated_at.
Route: GET dan POST /cases/:id/skrining, GET /cases/:id/skrining.pdf (pakai pdfkit).
admin_deswa: isi, ubah, unduh. petugas_bpjs: lihat dan unduh, hanya case non-draft. mitra: tidak boleh.
Pakai CSRF yang sudah ada, validasi di backend, query berparameter, PDF dengan Cache-Control: private, no-store.
Otomatis: nama pasien, usia (dari tanggal_lahir), no. pemeriksaan SKR-00001 (dari id case).
Isi form dan PDF

Judul: Laporan Pemeriksaan Kesehatan – Skrining Wajah

Wajib: nama pemeriksa, tanggal pemeriksaan, jenis kelamin, persetujuan pengambilan foto (Ya/Tidak).
Identitas lain: metode/alat skrining, kondisi foto (cahaya, riasan, kacamata).
Keluhan utama, riwayat penyakit, obat dan alergi.
Tabel Aspek / Temuan / Status (Normal, Perlu dicek): kesimetrisan wajah dan senyum; warna kulit (pucat, kuning, kebiruan); mata (sklera, konjungtiva, kelopak); bibir dan kelembapan; bengkak (kelopak, pipi, rahang); kulit (ruam, lesi, jerawat, tahi lalat).
Kesimpulan. Rekomendasi: pemeriksaan lanjutan (Dokter/Laboratorium/Tidak perlu), jadwal kontrol, saran.
Teks tetap: "Segera ke IGD bila wajah mendadak mencong, bicara pelo, lengan atau kaki lemah, bibir kebiruan, atau wajah dan bibir bengkak disertai sesak."
Catatan tetap: "Skrining wajah hanya pemeriksaan awal dan bukan diagnosis. Temuan harus dikonfirmasi oleh tenaga medis melalui pemeriksaan langsung."
Baris tanda tangan "Pemeriksa".
Selain itu

Periksa kolom keterangan_bpjs: aplikasi menerima "Non Aktif Di Akhir Bulan" tetapi ENUM di skema tidak. Jika benar, buat migration 007 dan perbarui schema.sql.

Selesai bila
npm test lulus, ada test validasi skrining.
Diuji lokal: simpan, ubah, unduh PDF; petugas tidak bisa POST atau membuka draft; mitra ditolak.
Laporkan file yang berubah dan apa yang belum diuji.