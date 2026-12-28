CREATE DATABASE IF NOT EXISTS project_bpr
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE project_bpr;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(150) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password VARCHAR(255) NOT NULL,
  role ENUM('admin_deswa', 'petugas_bpjs', 'mitra') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cases (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nama_pasien VARCHAR(150) NULL,
  no_ktp CHAR(16) NULL,
  tanggal_lahir DATE NULL,
  no_rekam_medis VARCHAR(100) NULL,
  status ENUM('draft', 'menunggu_bpjs', 'sudah_dilengkapi') NOT NULL DEFAULT 'draft',
  created_by BIGINT UNSIGNED NOT NULL,
  updated_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_cases_status_created (status, created_at),
  KEY idx_cases_nama_pasien (nama_pasien),
  KEY idx_cases_no_ktp (no_ktp),
  KEY idx_cases_no_rekam_medis (no_rekam_medis),
  CONSTRAINT fk_cases_created_by FOREIGN KEY (created_by) REFERENCES users (id),
  CONSTRAINT fk_cases_updated_by FOREIGN KEY (updated_by) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS care_entries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  case_id BIGINT UNSIGNED NOT NULL,
  tanggal_masuk DATE NULL,
  tanggal_keluar DATE NULL,
  rumah_sakit VARCHAR(200) NULL,
  diagnosa TEXT NULL,
  tindakan TEXT NULL,
  no_bpjs VARCHAR(30) NULL,
  keterangan_bpjs ENUM('Aktif', 'Meninggal', 'Non Aktif Di Akhir Bulan') NULL,
  faskes_kelas_1 VARCHAR(200) NULL,
  faskes_kelas_2 VARCHAR(200) NULL,
  alamat_faskes VARCHAR(500) NULL,
  jenis_kepesertaan VARCHAR(200) NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_care_entries_case_id (case_id),
  CONSTRAINT fk_care_entries_case FOREIGN KEY (case_id) REFERENCES cases (id) ON DELETE CASCADE,
  CONSTRAINT fk_care_entries_created_by FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS face_screenings (
  case_id BIGINT UNSIGNED NOT NULL,
  data JSON NOT NULL,
  updated_by BIGINT UNSIGNED NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (case_id),
  CONSTRAINT fk_face_screenings_case FOREIGN KEY (case_id) REFERENCES cases (id) ON DELETE CASCADE,
  CONSTRAINT fk_face_screenings_updated_by FOREIGN KEY (updated_by) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sessions (
  session_id VARCHAR(128) NOT NULL,
  expires_at BIGINT UNSIGNED NOT NULL,
  data MEDIUMTEXT NOT NULL,
  PRIMARY KEY (session_id),
  KEY idx_sessions_expires_at (expires_at)
) ENGINE=InnoDB;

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
  user_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_mitra_registrations_nama (nama_mitra),
  KEY idx_mitra_registrations_no_ktp (no_ktp),
  UNIQUE KEY uq_mitra_registrations_user_id (user_id),
  CONSTRAINT fk_mitra_registrations_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_mitra_registrations_created_by FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mitra_activities (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nama_calon_client VARCHAR(150) NOT NULL,
  produk VARCHAR(200) NOT NULL,
  status ENUM(
    'kirim_brosur',
    'minta_demo',
    'menunggu_persetujuan_owner',
    'closing',
    'hubungi_kembali'
  ) NOT NULL DEFAULT 'kirim_brosur',
  nominal_penawaran DECIMAL(15,2) NOT NULL,
  mitra_registration_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  updated_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_mitra_activities_status_created (status, created_at),
  KEY idx_mitra_activities_registration (mitra_registration_id),
  CONSTRAINT fk_mitra_activities_registration FOREIGN KEY (mitra_registration_id) REFERENCES mitra_registrations (id),
  CONSTRAINT fk_mitra_activities_created_by FOREIGN KEY (created_by) REFERENCES users (id),
  CONSTRAINT fk_mitra_activities_updated_by FOREIGN KEY (updated_by) REFERENCES users (id)
) ENGINE=InnoDB;
