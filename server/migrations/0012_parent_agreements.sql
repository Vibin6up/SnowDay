-- PLAT-80, D79, D108: in a class that a parent runs at home, that parent agrees for each child before the child is let in.
-- One row for each agreement: which parent account, which child's account, the version of the privacy policy, when, and whether
-- the player was made by it. Nothing else about the child. An agreement that was taken back stays as a row with withdrawn_at; agreeing again makes a new row.
-- No foreign keys on purpose, as in audit_log: the row is the proof, and has to outlive the child's account
-- (docs/legal-home-class.html). When the child's account goes, keep_until is set, two years ahead, and the nightly job removes the
-- row after that day. A row with keep_until counts for nobody any more, whoever gets the number later.
CREATE TABLE parent_agreements (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  parent_no      INT UNSIGNED NOT NULL,
  child_no       INT UNSIGNED NOT NULL,
  policy_version SMALLINT UNSIGNED NOT NULL,
  -- 1: the player was made with this agreement and has been in no other class, so it goes when the agreement is taken back.
  made_player    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  agreed_at      DATETIME NOT NULL,
  withdrawn_at   DATETIME NULL,
  keep_until     DATE NULL,
  PRIMARY KEY (id),
  KEY ix_agreements_child (child_no, parent_no),
  KEY ix_agreements_parent (parent_no),
  KEY ix_agreements_keep (keep_until)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
