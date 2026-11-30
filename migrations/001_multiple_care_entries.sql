CREATE TABLE IF NOT EXISTS care_entries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  case_id BIGINT UNSIGNED NOT NULL,
  tanggal_masuk DATE NULL,
  tanggal_keluar DATE NULL,
  rumah_sakit VARCHAR(200) NULL,
  diagnosa TEXT NULL,
  tindakan TEXT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_care_entries_case_id (case_id),
  CONSTRAINT fk_care_entries_case FOREIGN KEY (case_id) REFERENCES cases (id) ON DELETE CASCADE,
  CONSTRAINT fk_care_entries_created_by FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB;

INSERT INTO care_entries
  (case_id, tanggal_masuk, rumah_sakit, diagnosa, tindakan, created_by)
SELECT id, tanggal_perawatan, rumah_sakit, diagnosa, tindakan, COALESCE(updated_by, created_by)
FROM cases
WHERE tanggal_perawatan IS NOT NULL
   OR rumah_sakit IS NOT NULL
   OR diagnosa IS NOT NULL
   OR tindakan IS NOT NULL;

UPDATE cases
SET status = 'menunggu_bpjs'
WHERE status = 'sudah_dilengkapi';

ALTER TABLE cases
  DROP COLUMN tanggal_perawatan,
  DROP COLUMN rumah_sakit,
  DROP COLUMN diagnosa,
  DROP COLUMN tindakan;
