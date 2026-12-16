ALTER TABLE users
  MODIFY role ENUM('admin_deswa', 'petugas_bpjs', 'mitra') NOT NULL;

ALTER TABLE mitra_registrations
  MODIFY created_by BIGINT UNSIGNED NULL,
  ADD COLUMN user_id BIGINT UNSIGNED NULL AFTER nama_organisasi_ojol,
  ADD UNIQUE KEY uq_mitra_registrations_user_id (user_id),
  ADD CONSTRAINT fk_mitra_registrations_user
    FOREIGN KEY (user_id) REFERENCES users (id);

ALTER TABLE mitra_activities
  ADD COLUMN mitra_registration_id BIGINT UNSIGNED NULL AFTER nominal_penawaran,
  ADD KEY idx_mitra_activities_registration (mitra_registration_id),
  ADD CONSTRAINT fk_mitra_activities_registration
    FOREIGN KEY (mitra_registration_id) REFERENCES mitra_registrations (id);
