ALTER TABLE care_entries
  ADD COLUMN no_bpjs VARCHAR(30) NULL AFTER tindakan,
  ADD COLUMN keterangan_bpjs ENUM('Aktif', 'Meninggal') NULL AFTER no_bpjs,
  ADD COLUMN faskes_kelas_1 VARCHAR(200) NULL AFTER keterangan_bpjs,
  ADD COLUMN faskes_kelas_2 VARCHAR(200) NULL AFTER faskes_kelas_1,
  ADD COLUMN alamat_faskes VARCHAR(500) NULL AFTER faskes_kelas_2,
  ADD COLUMN jenis_kepesertaan VARCHAR(200) NULL AFTER alamat_faskes;
