CREATE TABLE IF NOT EXISTS mitra_registrations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nama_mitra VARCHAR(150) NOT NULL,
  tanggal_lahir DATE NOT NULL,
  no_ktp CHAR(16) NOT NULL,
  alamat_ktp VARCHAR(500) NOT NULL,
  alamat_domisili VARCHAR(500) NOT NULL,
  ktp_file_name VARCHAR(80) NOT NULL,
  no_rekening VARCHAR(50) NOT NULL,
  nama_pemilik_rekening VARCHAR(150) NOT NULL,
  nama_bank VARCHAR(100) NOT NULL,
  nama_keluarga VARCHAR(150) NOT NULL,
  no_hp_keluarga VARCHAR(20) NOT NULL,
  nama_organisasi_ojol VARCHAR(150) NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_mitra_registrations_nama (nama_mitra),
  KEY idx_mitra_registrations_no_ktp (no_ktp),
  CONSTRAINT fk_mitra_registrations_created_by FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mitra_activities (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nama_calon_client VARCHAR(150) NOT NULL,
  status ENUM(
    'kirim_brosur',
    'minta_demo',
    'menunggu_persetujuan_owner',
    'closing',
    'hubungi_kembali'
  ) NOT NULL DEFAULT 'kirim_brosur',
  nominal_penawaran DECIMAL(15,2) NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  updated_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_mitra_activities_status_created (status, created_at),
  CONSTRAINT fk_mitra_activities_created_by FOREIGN KEY (created_by) REFERENCES users (id),
  CONSTRAINT fk_mitra_activities_updated_by FOREIGN KEY (updated_by) REFERENCES users (id)
) ENGINE=InnoDB;
