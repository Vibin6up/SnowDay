-- D89: a child who signs in with pictures asks to add a Google account, and the teacher says yes or no.
-- One row per child: a request that waits, or a link that was approved (so that the teacher can undo it). A refused, withdrawn
-- or expired request leaves no row. What is kept of the Google account while it waits is what "users" keeps of one: never the
-- address (D32). With the yes it moves to the child's own row in "users" and is emptied here.
-- google_sub is unique, so no two children can wait for the same Google account; users.uq_users_sub does the same for accounts.
CREATE TABLE google_links (
  user_id        INT UNSIGNED NOT NULL,
  public_id      CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  state          ENUM('pending','linked') NOT NULL,
  started        ENUM('child','teacher') NOT NULL,
  google_sub     VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL,
  email_hmac     BINARY(32) NULL,
  email_domain   VARCHAR(190) NULL,
  hd             VARCHAR(190) NULL,
  -- For the teacher's eyes: the profile name as the game would show it ("Maya R."), null when it cannot be used.
  google_name    VARCHAR(24) NULL,
  google_account ENUM('student','school','personal') NOT NULL,
  asked_at       DATETIME NOT NULL,
  expires_at     DATETIME NOT NULL,
  approved_by    INT UNSIGNED NULL,
  approved_at    DATETIME NULL,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_google_links_public (public_id),
  UNIQUE KEY uq_google_links_sub (google_sub),
  KEY ix_google_links_expiry (state, expires_at),
  KEY ix_google_links_approved_by (approved_by),
  CONSTRAINT fk_google_links_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_google_links_approved_by FOREIGN KEY (approved_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT ck_google_links_state CHECK ((state = 'pending' AND google_sub IS NOT NULL AND email_hmac IS NOT NULL) OR (state = 'linked' AND google_sub IS NULL AND email_hmac IS NULL AND email_domain IS NULL AND hd IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
