# Tugas: rapikan tampilan seluruh halaman project-bpr

Stack: Express 5 + EJS + satu CSS (public/styles.css). Baca semua file di views/ dan styles.css sebelum mengubah apa pun.

## Batasan
- Hanya ubah views/ dan public/ (CSS, JS kecil). Jangan ubah route, query, skema, atau validasi.
- Jangan ubah atribut name, action, method, input _csrf, pengecekan role, id yang dipakai JavaScript, atau teks peringatan medis.
- Tanpa framework CSS atau library baru. Uji hanya dengan database lokal dan data palsu.

## Arah desain: minimalis, bersih, mudah dibaca
- Design token di :root: satu warna utama (biru), abu netral, warna status; skala spasi 4/8/12/16/24/32; satu radius (8px); bayangan sangat tipis.
- Teks isi 14px, label dan teks kecil minimal 12px (sekarang banyak yang 8–10px). Satu font dengan fallback sistem.
- Ganti ikon karakter (▦ ＋ ♙ ↗) dengan SVG sederhana yang konsisten. Hapus hiasan yang tidak berfungsi (nomor section, kartu bantuan kosong, avatar/nama ganda).
- Komponen seragam: tombol (primary, secondary, danger), input, select, textarea, panel, tabel, badge, alert, empty state.
- Kontras cukup (WCAG AA), fokus keyboard terlihat, tombol minimal tinggi 40px.
- Rapikan styles.css menjadi bagian berurutan (token, dasar, layout, komponen, halaman, responsif) dan buang aturan tak terpakai.

## Per halaman
- Layout (header/footer): sidebar ringkas, menu aktif jelas, navigasi mobile rapi (juga aktif di halaman turunan).
- login: form di tengah, panel samping sederhana.
- dashboard: 4 kartu ringkasan, filter satu baris, tabel lega.
- case-new, case-edit: input banyak baris tetap mudah; di mobile tiap baris jadi kartu.
- case-detail: info pasien lalu data perawatan, dikelompokkan (Perawatan, BPJS, Faskes); tombol aksi termasuk Skrining Wajah jelas.
- face-screening: tiga bagian berurutan, enam aspek jadi daftar ringkas (Aspek, Temuan, Status), tombol Simpan dan Unduh di bawah.
- mitra-registration, mitra-detail: form dikelompokkan (Akun, Data diri, Rekening, Keluarga).
- mitra-activity: form ringkas di atas, tabel dengan ubah status yang rapi.
- error: pesan singkat dan tombol kembali.

## Sekalian periksa
- Di case-detail, baris perawatan yang ditambah lewat JavaScript harus sama dengan baris dari server (field, opsi select termasuk "Non Aktif Di Akhir Bulan", lebar).
- Samakan penulisan nama aplikasi ("Colaboration" vs "Collaboration"): tanyakan dulu ejaan yang dipakai.

## Cara kerja
1. Buat rencana singkat, lalu kerjakan layout dan CSS dasar dulu. Tunjukkan dashboard untuk disetujui.
2. Lanjutkan halaman lain satu per satu.
3. Cek lebar 375px, 768px, 1440px untuk semua role. Jalankan npm test.
4. Laporkan file yang berubah dan yang belum diuji.