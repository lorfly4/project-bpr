# AGENTS.md

# Sistem Pengelolaan Data Deswa Colaboration System

## Tambahan Fitur yang Disetujui

Fitur Skrining Wajah (form dan PDF) telah disetujui sebagai perluasan aplikasi.
Fitur ini hanya menggunakan data case internal dan tidak melakukan integrasi
ke sistem eksternal. Mitra tidak memiliki akses; Admin Deswa dapat mengisi,
mengubah, dan mengunduh skrining; Petugas BPJS hanya dapat melihat dan
mengunduh skrining pada case yang bukan draft.

## 1. Tujuan Proyek

Bangun aplikasi web untuk mengelola data case pasien BPJS antara Admin
Deswa dan Petugas BPJS. Aplikasi menggantikan pendataan manual
menggunakan Excel dan hanya mencakup dua tahap proses:

1.  Admin Deswa menginput data awal pasien dan mengirimkannya kepada
    Petugas BPJS.
2.  Petugas BPJS melengkapi informasi perawatan pasien.

**Batasan utama:** Jangan mengembangkan tahap integrasi API One Clinic,
staging database, sinkronisasi sistem eksternal, atau proses lanjutan
lainnya.

## 2. Aktor dan Hak Akses

### Admin Deswa (`admin_deswa`)

Admin Deswa dapat: - Login ke sistem. - Melihat seluruh case yang
dibuat. - Menambahkan satu atau beberapa data pasien sekaligus. -
Menambah dan menghapus baris input sebelum disimpan. - Mengedit data
pasien sesuai aturan status. - Menghapus data yang masih berupa draft. -
Mengirim case kepada Petugas BPJS. - Melihat status setiap case.

### Petugas BPJS (`petugas_bpjs`)

Petugas BPJS dapat: - Login ke sistem. - Melihat case yang telah dikirim
oleh Admin Deswa. - Membuka detail case. - Melengkapi tanggal perawatan,
rumah sakit, diagnosa, dan tindakan. - Menyimpan informasi yang telah
dilengkapi. - Melihat status case.

Terapkan otorisasi di sisi backend untuk setiap aksi. Jangan hanya
menyembunyikan tombol berdasarkan role di frontend.

## 3. Tahap 1 --- Input Data oleh Admin Deswa

### Form Data Pasien

Sediakan tabel input dinamis dengan kolom:

  Field            Tipe   Ketentuan
  ---------------- ------ -----------------------
  Nama Pasien      Text   Wajib diisi
  No KTP           Text   Wajib, tepat 16 digit
  Tanggal Lahir    Date   Wajib diisi
  No Rekam Medis   Text   Wajib diisi

### Input Multiple Rows

Fitur multiple rows merupakan kebutuhan utama: - Admin dapat menambahkan
banyak baris pasien dalam satu sesi input. - Sediakan tombol **Tambah
Baris**. - Setiap baris memiliki kontrol untuk menghapus baris tersebut
sebelum penyimpanan. - Validasi dilakukan untuk setiap baris. - Satu
baris merepresentasikan satu case dan satu record database. - Jika salah
satu baris tidak valid, tampilkan kesalahan pada baris dan field terkait
dengan jelas. - Jangan menggabungkan banyak pasien ke dalam satu kolom
atau satu record. - Setelah penyimpanan berhasil, setiap pasien harus
dapat dilihat dan dikelola secara individual. - Sediakan tombol **Simpan
Draft** dan/atau **Kirim ke Petugas BPJS** sesuai rancangan antarmuka.
Case yang dikirim harus memiliki data wajib yang valid.

### Aturan Pengiriman

Ketika Admin mengirim case: - Simpan data pasien ke database. - Ubah
status case menjadi `menunggu_bpjs`. - Case tampil pada dashboard
Petugas BPJS. - Catat user yang melakukan pembuatan/pembaruan data. -
Berikan notifikasi keberhasilan atau kegagalan yang jelas.

## 4. Tahap 2 --- Pelengkapan Data oleh Petugas BPJS

Petugas BPJS melihat data awal yang dikirim Admin Deswa:

-   Nama Pasien
-   No KTP
-   Tanggal Lahir
-   No Rekam Medis

Petugas BPJS melengkapi field berikut:

  Field               Tipe                 Ketentuan
  ------------------- -------------------- ----------------------------
  Tanggal Perawatan   Date Picker          Wajib sebelum penyelesaian
  Rumah Sakit         Text atau Dropdown   Wajib sebelum penyelesaian
  Diagnosa            Textarea             Wajib sebelum penyelesaian
  Tindakan            Textarea             Wajib sebelum penyelesaian

Setelah seluruh informasi dilengkapi dan disimpan: - Simpan informasi
pelengkap pada record case yang sama. - Ubah status menjadi
`sudah_dilengkapi`. - Catat user yang terakhir memperbarui data. -
Tampilkan perubahan status pada dashboard Admin Deswa.

Petugas BPJS hanya boleh melengkapi case yang telah dikirim Admin Deswa.
Data awal pasien sebaiknya ditampilkan sebagai informasi referensi dan
tidak boleh diubah oleh Petugas BPJS, kecuali aturan bisnis secara
eksplisit mengizinkannya.

## 5. Status Case

Gunakan status berikut secara konsisten:

  -----------------------------------------------------------------------
  Status                              Makna
  ----------------------------------- -----------------------------------
  `draft`                             Data masih dalam proses input Admin
                                      Deswa

  `menunggu_bpjs`                     Data telah dikirim dan menunggu
                                      dilengkapi Petugas BPJS

  `sudah_dilengkapi`                  Petugas BPJS telah melengkapi
                                      informasi
  -----------------------------------------------------------------------

Perubahan status: - Draft → Menunggu BPJS: dilakukan saat Admin mengirim
case. - Menunggu BPJS → Sudah Dilengkapi: dilakukan setelah Petugas BPJS
menyimpan seluruh field pelengkap yang diwajibkan.

Jangan menambahkan status atau tahapan lain tanpa kebutuhan yang telah
disetujui.

## 6. Struktur Database

### Tabel `users`

Minimal memiliki: - `id` - `name` - `email` atau username - `password` -
`role` (`admin_deswa` atau `petugas_bpjs`) - `created_at` - `updated_at`

### Tabel `cases`

Minimal memiliki: - `id` - `nama_pasien` - `no_ktp` - `tanggal_lahir` -
`no_rekam_medis` - `tanggal_perawatan` (nullable sebelum dilengkapi) -
`rumah_sakit` (nullable sebelum dilengkapi) - `diagnosa` (nullable
sebelum dilengkapi) - `tindakan` (nullable sebelum dilengkapi) -
`status` - `created_by` (relasi ke `users.id`) - `updated_by` (relasi ke
`users.id`, nullable jika belum diperbarui) - `created_at` -
`updated_at`

Gunakan satu record `cases` untuk setiap pasien. Pastikan foreign key,
tipe data, nullable, dan indeks dibuat sesuai kebutuhan. Jangan
mengasumsikan No KTP atau No Rekam Medis selalu unik secara global tanpa
aturan bisnis yang telah dipastikan.

## 7. Desain Antarmuka

Buat tampilan dashboard profesional, modern, minimalis, dan mudah
digunakan.

Elemen antarmuka: - Sidebar navigasi di sebelah kiri. - Header berisi
nama sistem dan profil pengguna. - Dashboard ringkasan jumlah case
berdasarkan status. - Tabel data pasien yang rapi. - Tombol Tambah Data
dan Tambah Baris. - Badge status dengan warna yang konsisten. - Halaman
atau modal detail case. - Form yang mudah digunakan untuk input banyak
baris. - Tampilan responsif untuk desktop, tablet, dan mobile. -
Pencarian dan pagination pada tabel jika jumlah data besar.

Utamakan keterbacaan tabel, kemudahan input, dan kejelasan status
proses.

## 8. Validasi dan Keamanan

-   Validasi seluruh input di frontend dan backend.
-   No KTP harus berupa 16 digit angka.
-   Field wajib tidak boleh kosong.
-   Validasi setiap baris pada input multiple rows secara terpisah.
-   Gunakan autentikasi dan otorisasi berbasis role.
-   Lindungi endpoint agar Admin Deswa dan Petugas BPJS hanya dapat
    melakukan aksi sesuai kewenangannya.
-   Gunakan proteksi CSRF dan praktik keamanan sesuai framework.
-   Jangan menyimpan password dalam bentuk teks biasa.
-   Gunakan transaksi database ketika menyimpan banyak baris agar hasil
    penyimpanan konsisten.
-   Berikan pesan kesalahan yang informatif tanpa membocorkan informasi
    sensitif.

## 9. Batasan Scope --- Wajib Dipatuhi

Pengembangan hanya sampai Tahap 1 dan Tahap 2.

**Jangan membuat atau mengimplementasikan:** - Integrasi API One
Clinic. - Pengiriman data ke staging database. - Sinkronisasi dengan
sistem eksternal. - Pengiriman otomatis ke rumah sakit. - Proses
lanjutan setelah Petugas BPJS melengkapi data. - Fitur tambahan di luar
alur yang dijelaskan dalam dokumen ini.

Tidak perlu membuat endpoint, service, job, scheduler, atau konfigurasi
untuk integrasi eksternal.

## 10. Kriteria Penerimaan

Aplikasi dianggap memenuhi kebutuhan apabila:

1.  Pengguna dapat login sesuai role.
2.  Admin Deswa dapat membuat data pasien.
3.  Admin Deswa dapat menambahkan beberapa baris pasien dalam satu form.
4.  Setiap baris tersimpan sebagai record case tersendiri.
5.  Admin dapat mengirim case kepada Petugas BPJS.
6.  Case yang dikirim tampil pada dashboard Petugas BPJS.
7.  Petugas BPJS dapat melihat data awal pasien.
8.  Petugas BPJS dapat mengisi tanggal perawatan, rumah sakit, diagnosa,
    dan tindakan.
9.  Setelah disimpan, status berubah menjadi `sudah_dilengkapi`.
10. Admin Deswa dapat melihat status terbaru.
11. Validasi, otorisasi, dan penyimpanan data berjalan dengan benar.
12. Tidak ada implementasi integrasi API One Clinic atau proses setelah
    Tahap 2.

## 11. Instruksi untuk AI Coding Agent

Sebelum melakukan perubahan kode: 1. Periksa struktur repository dan
framework yang sudah digunakan. 2. Baca file konfigurasi, model,
controller, route, migration, dan komponen UI yang relevan. 3. Ikuti
pola arsitektur dan standar kode proyek yang sudah ada. 4. Jangan
mengganti framework atau melakukan refactor besar tanpa alasan dan
persetujuan. 5. Jika ada detail teknis yang belum ditentukan, pilih
solusi paling sederhana yang konsisten dengan proyek dan jelaskan asumsi
tersebut. 6. Implementasikan fitur secara bertahap dan pastikan alur
Tahap 1 serta Tahap 2 dapat diuji. 7. Buat atau perbarui migration,
validasi, otorisasi, dan pengujian yang diperlukan. 8. Jalankan
pengujian yang tersedia dan perbaiki error yang muncul. 9. Jangan
mengklaim fitur berhasil jika belum diuji. 10. Jaga scope tetap terbatas
pada dua tahap yang ditentukan.

**Prioritas tertinggi:** input multiple rows oleh Admin Deswa harus
berfungsi dengan baik, setiap pasien tersimpan sebagai case terpisah,
dan Petugas BPJS dapat melengkapi data case tersebut.
