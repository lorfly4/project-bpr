# Sistem Pengelolaan Data Deswa Colaboration System

Aplikasi web Express.js + EJS + MySQL untuk alur Admin Deswa dan Petugas BPJS. Ruang lingkupnya hanya input/pengiriman case dan pelengkapan informasi perawatan.

## Persyaratan

- Node.js 20+
- MySQL 8+

## Menjalankan aplikasi

1. Buat database dan tabel dengan menjalankan `schema.sql` pada MySQL. Jika memperbarui database dari versi aplikasi sebelumnya, backup database terlebih dahulu, lalu jalankan `migrations/001_multiple_care_entries.sql` satu kali sebelum menjalankan versi baru.
2. Salin `.env.example` menjadi `.env`, lalu isi koneksi MySQL. Atur `SESSION_SECRET` menjadi nilai acak minimal 32 karakter.
3. Pasang dependensi dengan `npm install`.
4. Buat akun untuk kedua role:

   ```sh
   $env:USER_PASSWORD = "kata-sandi-minimal-10"
   npm run create-user -- "Admin Deswa" admin@example.com admin_deswa
   Remove-Item Env:USER_PASSWORD
   $env:USER_PASSWORD = "kata-sandi-minimal-10"
   npm run create-user -- "Petugas BPJS" petugas@example.com petugas_bpjs
   Remove-Item Env:USER_PASSWORD
   ```

5. Jalankan `npm start`, lalu buka `http://localhost:3000`.

Untuk pengembangan, gunakan `npm run dev`. Password disimpan sebagai bcrypt hash. Sesi login dan token CSRF disimpan di MySQL. Atur ulang `USER_PASSWORD` sebelum membuat setiap akun.

## Alur aplikasi

- Admin Deswa dapat menyimpan beberapa pasien sebagai draft atau langsung mengirimkannya; setiap baris dibuat menjadi satu record.
- Draft dapat diedit, dihapus, lalu dikirim setelah data wajib valid.
- Petugas BPJS hanya dapat melihat case yang telah dikirim dan menambahkan satu atau beberapa entri perawatan pada satu case. Tiap entri menyimpan tanggal masuk, tanggal keluar, rumah sakit, diagnosa, dan tindakan.
- Status berubah menjadi `sudah_dilengkapi` setelah setiap entri perawatan terisi lengkap. Entri yang belum lengkap dapat disimpan dan dilanjutkan selama case masih menunggu BPJS.

Migrasi versi lama memindahkan tanggal perawatan yang sudah ada menjadi tanggal masuk. Tanggal keluar tidak dapat disimpulkan dari data lama; case selesai yang belum memiliki tanggal keluar akan dikembalikan ke status `menunggu_bpjs` agar dapat dilengkapi Petugas BPJS.

Kasus multi-baris menggunakan transaksi: bila ada kesalahan validasi, tidak ada baris yang disimpan. Pencarian dan filter status tersedia pada dashboard.

## Pemeriksaan

Jalankan `npm test` untuk pengujian validasi. Untuk login serta alur database end-to-end, MySQL harus aktif dan sudah diinisialisasi.
