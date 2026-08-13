-- Stable, non-sequential public identifiers for certificate verification.
ALTER TABLE `new_old_nyttc_certificates`
  ADD COLUMN `verification_token` char(64) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `serial_no`;

-- Backfill existing certificates once. SHA-256(UUID + record entropy) avoids sequential identifiers.
UPDATE `new_old_nyttc_certificates`
SET `verification_token` = LOWER(SHA2(CONCAT(UUID(), ':', id, ':', serial_no, ':', RAND()), 256))
WHERE `verification_token` IS NULL;

ALTER TABLE `new_old_nyttc_certificates`
  MODIFY `verification_token` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  ADD UNIQUE KEY `uq_new_old_certificate_verification_token` (`verification_token`);
