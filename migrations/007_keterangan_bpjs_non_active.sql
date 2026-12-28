ALTER TABLE care_entries
  MODIFY COLUMN keterangan_bpjs ENUM('Aktif', 'Meninggal', 'Non Aktif Di Akhir Bulan') NULL;
