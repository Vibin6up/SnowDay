-- Snow Day: the first schema. server/SCHEMA.md explains every table, index and delete rule; read it before changing anything.
--
-- Rules this file keeps, so MySQL 8, MariaDB 10.6+ and the offline edition's local database (D61) can all hold it:
--   * One column, key or constraint per line. server/tests/migrations/ turns this file into SQLite by simple rules.
--   * Every table names its engine, character set and collation: the two servers have different defaults.
--   * The database never reads the clock. No DEFAULT CURRENT_TIMESTAMP, no ON UPDATE: the server code passes every time
--     (UTC), so tests can shift the date and a local database behaves the same.
--   * No query looks inside a JSON column, and nothing is indexed or generated from one.
--   * A CHECK only compares columns of its own row, and never sits on a column that a foreign key may change
--     (ON DELETE SET NULL). No functions in a CHECK except LIKE and DAYOFWEEK.
--   * Tables only. The ledger's triggers are not here: a host may refuse triggers, and no table may wait for one.
--     server/bin/guards.php adds them where the database allows it.
--   * "class_id ... DEFAULT 0" with no foreign key means "the class at that moment; 0 = none" (events and totals).
--     Every other class_id and user_id is a real foreign key.
-- Never edit this file after it is merged: add 0002_..., 0003_...

-- ---------------------------------------------------------------- identity

CREATE TABLE users (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id       CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  auth_type       ENUM('google','roster') NOT NULL DEFAULT 'google',
  google_sub      VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL,
  email           VARCHAR(254) NULL,
  email_hmac      BINARY(32) NULL,
  email_domain    VARCHAR(190) NULL,
  hd              VARCHAR(190) NULL,
  role            ENUM('student','teacher','parent','owner') NOT NULL,
  role_source     ENUM('domain','rule','question','code','owner','preassigned','roster') NOT NULL,
  approval        ENUM('none','pending','approved','revoked') NOT NULL DEFAULT 'none',
  approved_via    ENUM('code','owner') NULL,
  approved_at     DATETIME NULL,
  approved_by     INT UNSIGNED NULL,
  class_limit     TINYINT UNSIGNED NOT NULL DEFAULT 10,
  status          ENUM('active','suspended','deleted') NOT NULL DEFAULT 'active',
  display_name    VARCHAR(24) NOT NULL,
  name_source     ENUM('google','teacher','auto') NOT NULL DEFAULT 'google',
  needs_code      TINYINT(1) NOT NULL DEFAULT 0,
  self_grade      TINYINT UNSIGNED NULL,
  frozen_q_math   TINYINT UNSIGNED NULL,
  frozen_q_ela    TINYINT UNSIGNED NULL,
  grade_locked_at DATETIME NULL,
  consent_version SMALLINT UNSIGNED NULL,
  consent_at      DATETIME NULL,
  created_at      DATETIME NOT NULL,
  last_login_at   DATETIME NULL,
  last_active_day DATE NULL,
  deleted_at      DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_public (public_id),
  UNIQUE KEY uq_users_sub (google_sub),
  KEY ix_users_hmac (email_hmac),
  KEY ix_users_role (role, approval, status),
  KEY ix_users_domain (email_domain),
  KEY ix_users_idle (status, last_active_day),
  KEY ix_users_approved_by (approved_by),
  CONSTRAINT fk_users_approved_by FOREIGN KEY (approved_by) REFERENCES users (id) ON DELETE SET NULL,
  -- D32: a student's email address is never stored. Only its keyed fingerprint and the domain are.
  CONSTRAINT ck_users_no_student_email CHECK (role <> 'student' OR email IS NULL),
  -- A picture-password account is a student and holds nothing from Google.
  CONSTRAINT ck_users_roster CHECK (auth_type <> 'roster' OR (role = 'student' AND google_sub IS NULL AND email_hmac IS NULL)),
  CONSTRAINT ck_users_grades CHECK ((self_grade IS NULL OR self_grade BETWEEN 1 AND 5) AND (frozen_q_math IS NULL OR frozen_q_math BETWEEN 1 AND 5) AND (frozen_q_ela IS NULL OR frozen_q_ela BETWEEN 1 AND 5))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE sessions (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token_hash      BINARY(32) NOT NULL,
  user_id         INT UNSIGNED NULL,
  kind            ENUM('pre','student','staff','owner') NOT NULL,
  csrf_secret     BINARY(16) NOT NULL,
  pre_claims      JSON NULL,
  device_id       CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ip_hmac         BINARY(8) NULL,
  created_at      DATETIME NOT NULL,
  last_seen_at    DATETIME NOT NULL,
  idle_expires_at DATETIME NOT NULL,
  abs_expires_at  DATETIME NOT NULL,
  elevated_until  DATETIME NULL,
  revoked_at      DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sessions_token (token_hash),
  KEY ix_sessions_user (user_id, revoked_at),
  KEY ix_sessions_expiry (abs_expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  -- Only the 15-minute pre-signup session has nobody behind it.
  CONSTRAINT ck_sessions_user CHECK ((kind = 'pre' AND user_id IS NULL) OR (kind <> 'pre' AND user_id IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE role_preassignments (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email_hmac  BINARY(32) NOT NULL,
  email_hint  VARCHAR(40) NOT NULL,
  role        ENUM('student','teacher','parent') NOT NULL,
  approval    ENUM('none','pending','approved') NOT NULL DEFAULT 'none',
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL,
  expires_at  DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_preassign_email (email_hmac),
  KEY ix_preassign_created_by (created_by),
  CONSTRAINT fk_preassign_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  -- D32: for a student the hint is the bare domain ("@school.example"): one @, at the start, a dot after it, and
  -- none of the marks a masked name is written with. Nothing of the name before the @ can be kept.
  CONSTRAINT ck_preassign_student_hint CHECK (role <> 'student' OR (email_hint LIKE '@_%._%' AND email_hint NOT LIKE '@%@%' AND email_hint NOT LIKE '%*%' AND email_hint NOT LIKE '%…%' AND email_hint NOT LIKE '% %'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE domain_rules (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  domain        VARCHAR(190) NOT NULL,
  local_pattern VARCHAR(80) NULL,
  outcome       ENUM('student','staff','blocked') NOT NULL,
  priority      SMALLINT NOT NULL DEFAULT 0,
  note          VARCHAR(120) NULL,
  created_by    INT UNSIGNED NULL,
  created_at    DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY ix_domain_rules (domain, priority),
  KEY ix_domain_rules_created_by (created_by),
  CONSTRAINT fk_domain_rules_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE teacher_codes (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code_hash        BINARY(32) NOT NULL,
  code_hint        CHAR(4) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  label            VARCHAR(80) NULL,
  grants_kind      ENUM('teacher','parent','any') NOT NULL DEFAULT 'any',
  class_limit      TINYINT UNSIGNED NOT NULL DEFAULT 10,
  max_uses         SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  uses             SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  bound_email_hmac BINARY(32) NULL,
  bound_domain     VARCHAR(190) NULL,
  expires_at       DATETIME NULL,
  revoked_at       DATETIME NULL,
  created_by       INT UNSIGNED NULL,
  created_at       DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_teacher_codes_hash (code_hash),
  KEY ix_teacher_codes_created_by (created_by),
  CONSTRAINT fk_teacher_codes_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT ck_teacher_codes_uses CHECK (uses <= max_uses)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE teacher_code_redemptions (
  code_id     INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  redeemed_at DATETIME NOT NULL,
  PRIMARY KEY (code_id, user_id),
  KEY ix_tcr_user (user_id),
  CONSTRAINT fk_tcr_code FOREIGN KEY (code_id) REFERENCES teacher_codes (id) ON DELETE CASCADE,
  CONSTRAINT fk_tcr_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- classes

CREATE TABLE classes (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id             CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  owner_user_id         INT UNSIGNED NOT NULL,
  name                  VARCHAR(40) NOT NULL,
  grade                 TINYINT UNSIGNED NOT NULL,
  room_number           VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NULL,
  join_code             CHAR(6) CHARACTER SET ascii COLLATE ascii_bin NULL,
  join_mode             ENUM('open','approve','locked') NOT NULL DEFAULT 'open',
  domain_lock           ENUM('org','any') NOT NULL DEFAULT 'org',
  org_hd                VARCHAR(190) NULL,
  login_mode            ENUM('google','roster','both') NOT NULL DEFAULT 'google',
  allow_guest           TINYINT(1) NOT NULL DEFAULT 1,
  max_students          TINYINT UNSIGNED NOT NULL DEFAULT 40,
  student_session_days  TINYINT UNSIGNED NOT NULL DEFAULT 0,
  lots_per_neighborhood TINYINT UNSIGNED NOT NULL DEFAULT 10,
  presence_cap          TINYINT UNSIGNED NOT NULL DEFAULT 10,
  move_cooldown_min     SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  -- No default here on purpose: the server fills it from the config value default_tz when the class is made.
  tz                    VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  school_year           SMALLINT UNSIGNED NOT NULL,
  keep_next_year        TINYINT(1) NOT NULL DEFAULT 0,
  flags_json            JSON NULL,
  status                ENUM('active','archived','deleted') NOT NULL DEFAULT 'active',
  code_rotated_at       DATETIME NULL,
  archived_at           DATETIME NULL,
  purge_after           DATE NULL,
  created_at            DATETIME NOT NULL,
  updated_at            DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_classes_public (public_id),
  UNIQUE KEY uq_classes_code (join_code),
  KEY ix_classes_owner (owner_user_id, status),
  KEY ix_classes_purge (status, purge_after),
  -- A teacher who still owns a class cannot be deleted: hand the class over or purge it first.
  CONSTRAINT fk_classes_owner FOREIGN KEY (owner_user_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT ck_classes_grade CHECK (grade BETWEEN 1 AND 5),
  -- The school day and the gift week are worked out from this, so it may not be empty.
  CONSTRAINT ck_classes_tz CHECK (tz <> '')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE class_staff (
  class_id   INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  staff_role ENUM('owner','coteacher','viewer') NOT NULL,
  -- One owner per class: this holds the class id only on the owner's row, and it is unique.
  owner_class INT UNSIGNED GENERATED ALWAYS AS (CASE WHEN staff_role = 'owner' THEN class_id END) STORED,
  added_by   INT UNSIGNED NULL,
  added_at   DATETIME NOT NULL,
  PRIMARY KEY (class_id, user_id),
  UNIQUE KEY uq_class_staff_one_owner (owner_class),
  KEY ix_class_staff_user (user_id),
  KEY ix_class_staff_added_by (added_by),
  CONSTRAINT fk_class_staff_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_class_staff_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_class_staff_added_by FOREIGN KEY (added_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE class_invites (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id    INT UNSIGNED NOT NULL,
  email_hmac  BINARY(32) NOT NULL,
  staff_role  ENUM('coteacher','viewer') NOT NULL,
  token_hash  BINARY(32) NOT NULL,
  invited_by  INT UNSIGNED NOT NULL,
  created_at  DATETIME NOT NULL,
  expires_at  DATETIME NOT NULL,
  accepted_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invite_token (token_hash),
  KEY ix_invite_email (email_hmac),
  KEY ix_invite_class (class_id),
  KEY ix_invite_invited_by (invited_by),
  CONSTRAINT fk_invite_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_invite_invited_by FOREIGN KEY (invited_by) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE enrollments (
  class_id    INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  status      ENUM('pending','active','left','removed') NOT NULL,
  -- D11, one class at a time: this holds the student's id only on the active row, and it is unique.
  -- A pending row (waiting for the new teacher) does not count: the child stays in the old class until let in.
  live_user   INT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status = 'active' THEN user_id END) STORED,
  joined_at   DATETIME NOT NULL,
  ended_at    DATETIME NULL,
  ended_by    INT UNSIGNED NULL,
  end_reason  ENUM('teacher_removed','moved','class_archived','account_deleted','owner') NULL,
  PRIMARY KEY (class_id, user_id),
  UNIQUE KEY uq_enr_one_live (live_user),
  KEY ix_enr_user (user_id),
  KEY ix_enr_ended_by (ended_by),
  CONSTRAINT fk_enr_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_enr_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_enr_ended_by FOREIGN KEY (ended_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE roster_credentials (
  user_id      INT UNSIGNED NOT NULL,
  badge_hash   BINARY(32) NULL,
  -- D50: kept readable on purpose, so the teacher can show a child their three pictures and print login cards.
  pin_pictures VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL,
  failed_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  rotated_at   DATETIME NOT NULL,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_roster_badge (badge_hash),
  CONSTRAINT fk_roster_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- skills (filled from the game's catalogue on deploy)

CREATE TABLE skills (
  skill_key         SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  skill_id          VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  subject           ENUM('math','ela') NOT NULL,
  name              VARCHAR(96) NOT NULL,
  strand            VARCHAR(48) NULL,
  grade_lo          TINYINT UNSIGNED NOT NULL,
  grade_hi          TINYINT UNSIGNED NOT NULL,
  retired           TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (skill_key),
  UNIQUE KEY uq_skills_id (skill_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The standard a skill practises at each question grade, in each set of standards. The only home of the codes.
-- NULL = that set has no code for this skill at this grade.
CREATE TABLE skill_standards (
  skill_key         SMALLINT UNSIGNED NOT NULL,
  question_grade    TINYINT UNSIGNED NOT NULL,
  standards_version VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  standard_code     VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NULL,
  PRIMARY KEY (skill_key, question_grade, standards_version),
  KEY ix_skill_standards_code (standards_version, standard_code),
  CONSTRAINT fk_skill_standards_skill FOREIGN KEY (skill_key) REFERENCES skills (skill_key) ON DELETE CASCADE,
  CONSTRAINT ck_skill_standards_grade CHECK (question_grade BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- settings

CREATE TABLE class_settings (
  class_id          INT UNSIGNED NOT NULL,
  appearance_grade  TINYINT UNSIGNED NOT NULL,
  q_grade_math      TINYINT UNSIGNED NOT NULL,
  q_grade_ela       TINYINT UNSIGNED NOT NULL,
  subject_mode      ENUM('both','math','ela') NOT NULL DEFAULT 'both',
  standards_version VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'IN-2023',
  game_json         JSON NOT NULL,
  rev               INT UNSIGNED NOT NULL DEFAULT 1,
  updated_by        INT UNSIGNED NULL,
  updated_at        DATETIME NOT NULL,
  PRIMARY KEY (class_id),
  KEY ix_class_settings_updated_by (updated_by),
  CONSTRAINT fk_class_settings_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_class_settings_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT ck_class_settings_grades CHECK (appearance_grade BETWEEN 1 AND 5 AND q_grade_math BETWEEN 1 AND 5 AND q_grade_ela BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE class_skill_rules (
  class_id   INT UNSIGNED NOT NULL,
  skill_key  SMALLINT UNSIGNED NOT NULL,
  rule       ENUM('auto','focus','review','off') NOT NULL,
  until_day  DATE NULL,
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (class_id, skill_key),
  KEY ix_class_skill_rules_skill (skill_key),
  KEY ix_class_skill_rules_updated_by (updated_by),
  CONSTRAINT fk_class_skill_rules_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_class_skill_rules_skill FOREIGN KEY (skill_key) REFERENCES skills (skill_key) ON DELETE RESTRICT,
  CONSTRAINT fk_class_skill_rules_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE student_settings (
  class_id         INT UNSIGNED NOT NULL,
  user_id          INT UNSIGNED NOT NULL,
  -- D60: the looks-like grade is set by the teacher here, never by the child. NULL = the class value.
  appearance_grade TINYINT UNSIGNED NULL,
  q_grade_math     TINYINT UNSIGNED NULL,
  q_grade_ela      TINYINT UNSIGNED NULL,
  subject_mode     ENUM('both','math','ela') NULL,
  game_json        JSON NULL,
  access_json      JSON NULL,
  rev              INT UNSIGNED NOT NULL DEFAULT 1,
  updated_by       INT UNSIGNED NULL,
  updated_at       DATETIME NOT NULL,
  PRIMARY KEY (class_id, user_id),
  KEY ix_student_settings_user (user_id),
  KEY ix_student_settings_updated_by (updated_by),
  CONSTRAINT fk_student_settings_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_student_settings_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_student_settings_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT ck_student_settings_grades CHECK ((appearance_grade IS NULL OR appearance_grade BETWEEN 1 AND 5) AND (q_grade_math IS NULL OR q_grade_math BETWEEN 1 AND 5) AND (q_grade_ela IS NULL OR q_grade_ela BETWEEN 1 AND 5))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE student_skill_rules (
  class_id    INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  skill_key   SMALLINT UNSIGNED NOT NULL,
  rule        ENUM('auto','focus','review','off') NOT NULL,
  level_floor TINYINT UNSIGNED NULL,
  level_cap   TINYINT UNSIGNED NULL,
  until_day   DATE NULL,
  updated_by  INT UNSIGNED NULL,
  updated_at  DATETIME NOT NULL,
  PRIMARY KEY (class_id, user_id, skill_key),
  KEY ix_student_skill_rules_user (user_id),
  KEY ix_student_skill_rules_skill (skill_key),
  KEY ix_student_skill_rules_updated_by (updated_by),
  CONSTRAINT fk_student_skill_rules_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_student_skill_rules_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_student_skill_rules_skill FOREIGN KEY (skill_key) REFERENCES skills (skill_key) ON DELETE RESTRICT,
  CONSTRAINT fk_student_skill_rules_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- the player's save (follows the child from class to class)

CREATE TABLE player_profiles (
  user_id            INT UNSIGNED NOT NULL,
  save_schema        SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  rev                INT UNSIGNED NOT NULL DEFAULT 0,
  look_json          JSON NOT NULL,
  look_rev           INT UNSIGNED NOT NULL DEFAULT 0,
  equip_json         JSON NOT NULL,
  equip_rev          INT UNSIGNED NOT NULL DEFAULT 0,
  porch_json         JSON NOT NULL,
  porch_rev          INT UNSIGNED NOT NULL DEFAULT 0,
  prefs_json         JSON NOT NULL,
  prefs_rev          INT UNSIGNED NOT NULL DEFAULT 0,
  progress_json      JSON NOT NULL,
  progress_rev       INT UNSIGNED NOT NULL DEFAULT 0,
  -- D38: 1 = this child played before accounts. Set once by the old-player claim and never by anything else.
  founder            TINYINT(1) NOT NULL DEFAULT 0,
  imported_at        DATETIME NULL,
  import_fingerprint BINARY(32) NULL,
  created_at         DATETIME NOT NULL,
  updated_at         DATETIME NOT NULL,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_profile_import (import_fingerprint),
  CONSTRAINT fk_profile_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE inventory (
  user_id     INT UNSIGNED NOT NULL,
  -- The catalogue's ids: "ride:skis", "pet:fox", "hat:founder", and the house ladder steps "house:porch_lights".
  item_id     VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  source      ENUM('purchase','achievement','gift','founder','share','grant') NOT NULL,
  ledger_id   BIGINT UNSIGNED NULL,
  acquired_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, item_id),
  CONSTRAINT fk_inventory_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE achievements_unlocked (
  user_id     INT UNSIGNED NOT NULL,
  ach_id      VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  unlocked_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, ach_id),
  CONSTRAINT fk_achievements_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE game_stats (
  user_id        INT UNSIGNED NOT NULL,
  game_id        VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  plays          INT UNSIGNED NOT NULL DEFAULT 0,
  best_score     INT NOT NULL DEFAULT 0,
  total_secs     INT UNSIGNED NOT NULL DEFAULT 0,
  last_played_at DATETIME NULL,
  PRIMARY KEY (user_id, game_id),
  CONSTRAINT fk_game_stats_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE skill_state (
  user_id        INT UNSIGNED NOT NULL,
  skill_key      SMALLINT UNSIGNED NOT NULL,
  question_grade TINYINT UNSIGNED NOT NULL,
  level          TINYINT UNSIGNED NOT NULL DEFAULT 1,
  state          ENUM('new','learning','practising','mastered','review') NOT NULL DEFAULT 'new',
  theta_milli    SMALLINT NOT NULL DEFAULT 0,
  right_at_level SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  total_at_level SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  recent_bits    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  miss_streak    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  right_total    INT UNSIGNED NOT NULL DEFAULT 0,
  total_total    INT UNSIGNED NOT NULL DEFAULT 0,
  -- Mastery, version 1 (DASH-31): S and N of the 0.93 rule, times 1000; answers counted; the band last shown.
  ew_right       INT UNSIGNED NOT NULL DEFAULT 0,
  ew_total       INT UNSIGNED NOT NULL DEFAULT 0,
  counted_total  INT UNSIGNED NOT NULL DEFAULT 0,
  band           ENUM('none','started','help','getting','ontrack','mastered') NOT NULL DEFAULT 'none',
  mastery_v      TINYINT UNSIGNED NOT NULL DEFAULT 1,
  interval_days  SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  due_on         DATE NULL,
  last_seen_day  DATE NULL,
  days_seen      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at     DATETIME NOT NULL,
  PRIMARY KEY (user_id, skill_key, question_grade),
  CONSTRAINT fk_skill_state_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT ck_skill_state_grade CHECK (question_grade BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- coins

CREATE TABLE wallets (
  user_id         INT UNSIGNED NOT NULL,
  balance         INT UNSIGNED NOT NULL DEFAULT 0,
  lifetime_earned INT UNSIGNED NOT NULL DEFAULT 0,
  lifetime_spent  INT UNSIGNED NOT NULL DEFAULT 0,
  sandbox         TINYINT(1) NOT NULL DEFAULT 0,
  rev             INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at      DATETIME NOT NULL,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_wallets_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Rows are only ever added. uq_ledger_grant is what stops a retry from paying twice. Where the database allows
-- triggers, server/bin/guards.php makes it refuse UPDATE, REPLACE and DELETE of a row as well.
CREATE TABLE wallet_ledger (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       INT UNSIGNED NOT NULL,
  grant_id      VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind          ENUM('earn','spend','gift','adjust','refund') NOT NULL,
  source        VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount        INT NOT NULL,
  requested     INT NULL,
  balance_after INT UNSIGNED NOT NULL,
  flags         TINYINT UNSIGNED NOT NULL DEFAULT 0,
  ref_id        VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL,
  occurred_at   DATETIME NOT NULL,
  created_at    DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ledger_grant (user_id, grant_id),
  KEY ix_ledger_user_source (user_id, source, occurred_at),
  CONSTRAINT fk_ledger_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE gifts (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id     INT UNSIGNED NOT NULL,
  from_user_id INT UNSIGNED NULL,
  target       ENUM('class','group','student') NOT NULL,
  amount       SMALLINT UNSIGNED NOT NULL,
  reason_code  VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  recipients   SMALLINT UNSIGNED NOT NULL,
  created_at   DATETIME NOT NULL,
  undone_at    DATETIME NULL,
  undone_by    INT UNSIGNED NULL,
  taken_back   INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY ix_gifts_class (class_id, created_at),
  KEY ix_gifts_from (from_user_id),
  KEY ix_gifts_undone_by (undone_by),
  CONSTRAINT fk_gifts_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_gifts_from FOREIGN KEY (from_user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_gifts_undone_by FOREIGN KEY (undone_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per child per gift: what that child got, and the week it counts in (needed to undo it).
CREATE TABLE gift_recipients (
  gift_id    INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  week_start DATE NOT NULL,
  amount     SMALLINT UNSIGNED NOT NULL,
  taken_back SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (gift_id, user_id),
  KEY ix_gift_recipients_week (user_id, week_start),
  CONSTRAINT fk_gift_recipients_gift FOREIGN KEY (gift_id) REFERENCES gifts (id) ON DELETE CASCADE,
  CONSTRAINT fk_gift_recipients_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT ck_gift_recipients_amount CHECK (amount BETWEEN 1 AND 200 AND taken_back <= amount),
  CONSTRAINT ck_gift_recipients_week CHECK (DAYOFWEEK(week_start) = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- D43: coins all staff together have given one child in one week. The CHECK is the limit: the gift adds to "given"
-- in one statement, and the database refuses the statement that would pass 200, whoever else gives at that moment.
-- week_start is the Sunday of the week in the class's time zone, so the count starts again on Saturday night.
-- The server gets it from the query week_start_of_day and nowhere else; any other weekday is refused here.
CREATE TABLE gift_week_totals (
  user_id    INT UNSIGNED NOT NULL,
  week_start DATE NOT NULL,
  given      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, week_start),
  CONSTRAINT fk_gift_week_totals_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT ck_gift_week_totals_cap CHECK (given <= 200),
  CONSTRAINT ck_gift_week_totals_week CHECK (DAYOFWEEK(week_start) = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- D44: gifts one child has SENT to classmates in one week, at most 3. The same way as the table above: the gift adds
-- 1 in one statement and the database refuses the fourth, also when two arrive at once. A founder-hat share (D38) is
-- not counted. Whether a class allows gifts at all is a setting; the gifts themselves are a later table (P-47).
CREATE TABLE student_gift_week_totals (
  user_id    INT UNSIGNED NOT NULL,
  week_start DATE NOT NULL,
  given      TINYINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, week_start),
  CONSTRAINT fk_student_gift_week_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT ck_student_gift_week_cap CHECK (given <= 3),
  CONSTRAINT ck_student_gift_week_week CHECK (DAYOFWEEK(week_start) = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- what happened: games and answers

CREATE TABLE game_sessions (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  class_id    INT UNSIGNED NOT NULL DEFAULT 0,
  client_sid  BINARY(16) NOT NULL,
  game_id     VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  match_id    BIGINT UNSIGNED NULL,
  started_at  DATETIME NOT NULL,
  local_day   DATE NOT NULL,
  duration_s  SMALLINT UNSIGNED NOT NULL,
  quit        TINYINT(1) NOT NULL DEFAULT 0,
  score       INT NULL,
  right_first SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  total_q     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  coins       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_gs_client (user_id, client_sid),
  KEY ix_gs_class_day (class_id, local_day),
  KEY ix_gs_day (local_day),
  CONSTRAINT fk_gs_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per question answered. Rows are added and, after 90 days, deleted; they are not rewritten.
CREATE TABLE answer_events (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id        INT UNSIGNED NOT NULL,
  eid            BINARY(16) NOT NULL,
  class_id       INT UNSIGNED NOT NULL DEFAULT 0,
  occurred_at    DATETIME NOT NULL,
  local_day      DATE NOT NULL,
  skill_key      SMALLINT UNSIGNED NOT NULL,
  -- Copied from skill_standards for this skill and QUESTION grade when the answer arrives. NULL = it has no code.
  standard_code  VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NULL,
  subject        ENUM('math','ela') NOT NULL,
  question_grade TINYINT UNSIGNED NOT NULL,
  level          TINYINT UNSIGNED NOT NULL DEFAULT 0,
  item_id        VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL,
  correct_first  TINYINT(1) NOT NULL,
  -- NULL = the game did not say (an older copy): count it as correct_first.
  final_correct  TINYINT(1) NULL,
  attempts       TINYINT UNSIGNED NOT NULL DEFAULT 1,
  timed_out      TINYINT(1) NOT NULL DEFAULT 0,
  rushed         TINYINT(1) NOT NULL DEFAULT 0,
  no_answer      TINYINT(1) NOT NULL DEFAULT 0,
  response_ms    MEDIUMINT UNSIGNED NULL,
  workspace_ms   MEDIUMINT UNSIGNED NULL,
  hints_used     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  whiteboard     TINYINT(1) NOT NULL DEFAULT 0,
  read_aloud     TINYINT(1) NOT NULL DEFAULT 0,
  tools          SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  response_type  ENUM('choice','typed','order','build','numline','tiles','inworld','voice') NOT NULL DEFAULT 'choice',
  picked         VARCHAR(40) NULL,
  second_picked  VARCHAR(40) NULL,
  error_tag      VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NULL,
  error_tag2     VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NULL,
  game_id        VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  ctx            ENUM('break','inworld','lesson','placement','review','mp','santa','event') NOT NULL DEFAULT 'break',
  client_sid     BINARY(16) NULL,
  p_pred         TINYINT UNSIGNED NULL,
  flags          TINYINT UNSIGNED NOT NULL DEFAULT 0,
  received_at    DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ans_eid (user_id, eid),
  KEY ix_ans_class_day (class_id, local_day, skill_key),
  KEY ix_ans_day (local_day),
  CONSTRAINT fk_ans_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT ck_ans_grade CHECK (question_grade BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What was asked, for the "recent questions" list. Goes when its answer row goes.
CREATE TABLE answer_details (
  answer_id     BIGINT UNSIGNED NOT NULL,
  question_text VARCHAR(200) NOT NULL,
  choices       JSON NULL,
  right_answer  VARCHAR(40) NULL,
  PRIMARY KEY (answer_id),
  CONSTRAINT fk_answer_details_answer FOREIGN KEY (answer_id) REFERENCES answer_events (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- daily totals (written in the same transaction as the event)

CREATE TABLE daily_skill_stats (
  user_id        INT UNSIGNED NOT NULL,
  local_day      DATE NOT NULL,
  class_id       INT UNSIGNED NOT NULL DEFAULT 0,
  skill_key      SMALLINT UNSIGNED NOT NULL,
  question_grade TINYINT UNSIGNED NOT NULL,
  level          TINYINT UNSIGNED NOT NULL DEFAULT 0,
  total          SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  right_first    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  got_there      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  rapid_count    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  attempts_sum   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  ms_sum         INT UNSIGNED NOT NULL DEFAULT 0,
  ms_count       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  hints_sum      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  help_count     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  wb_count       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, local_day, class_id, skill_key, question_grade, level),
  KEY ix_dss_class (class_id, local_day, skill_key),
  CONSTRAINT fk_dss_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT ck_dss_grade CHECK (question_grade BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE daily_student_stats (
  user_id       INT UNSIGNED NOT NULL,
  local_day     DATE NOT NULL,
  class_id      INT UNSIGNED NOT NULL DEFAULT 0,
  answers       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  right_first   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  math_total    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  math_right    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  ela_total     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  ela_right     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  rapid_count   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  lessons_done  SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  games         SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  play_secs     MEDIUMINT UNSIGNED NOT NULL DEFAULT 0,
  active_secs   MEDIUMINT UNSIGNED NOT NULL DEFAULT 0,
  question_secs MEDIUMINT UNSIGNED NOT NULL DEFAULT 0,
  coins_earned  SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  coins_spent   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  coins_gifted  SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  first_seen_at DATETIME NULL,
  last_seen_at  DATETIME NULL,
  PRIMARY KEY (user_id, local_day, class_id),
  KEY ix_dst_class (class_id, local_day),
  CONSTRAINT fk_dst_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE daily_game_stats (
  user_id     INT UNSIGNED NOT NULL,
  local_day   DATE NOT NULL,
  class_id    INT UNSIGNED NOT NULL DEFAULT 0,
  game_id     VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  plays       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  quits       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  secs        MEDIUMINT UNSIGNED NOT NULL DEFAULT 0,
  answers     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  right_first SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  coins       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, local_day, class_id, game_id),
  KEY ix_dgs_class (class_id, local_day),
  CONSTRAINT fk_dgs_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per student, overwritten by each sync: the dashboard's "here now". Not live tracking.
CREATE TABLE student_live (
  user_id         INT UNSIGNED NOT NULL,
  seen_at         DATETIME NOT NULL,
  place           VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL,
  game_id         VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL,
  neighborhood_id INT UNSIGNED NULL,
  device_tier     VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NULL,
  fps_band        TINYINT UNSIGNED NULL,
  build           VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_student_live_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- for the teacher

CREATE TABLE teacher_alerts (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id    INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NULL,
  type        VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  skill_key   SMALLINT UNSIGNED NULL,
  payload     JSON NULL,
  created_at  DATETIME NOT NULL,
  read_at     DATETIME NULL,
  resolved_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY ix_alerts_class (class_id, resolved_at, created_at),
  KEY ix_alerts_user (user_id),
  CONSTRAINT fk_alerts_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_alerts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE level_suggestions (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id    INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  subject     ENUM('math','ela') NOT NULL,
  direction   ENUM('up','down') NOT NULL,
  from_grade  TINYINT UNSIGNED NOT NULL,
  to_grade    TINYINT UNSIGNED NOT NULL,
  evidence    JSON NOT NULL,
  status      ENUM('open','accepted','dismissed','expired') NOT NULL DEFAULT 'open',
  created_at  DATETIME NOT NULL,
  decided_by  INT UNSIGNED NULL,
  decided_at  DATETIME NULL,
  PRIMARY KEY (id),
  KEY ix_sugg_class (class_id, status, created_at),
  KEY ix_sugg_user (user_id, subject, status),
  KEY ix_sugg_decided_by (decided_by),
  CONSTRAINT fk_sugg_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_sugg_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_sugg_decided_by FOREIGN KEY (decided_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT ck_sugg_grades CHECK (from_grade BETWEEN 1 AND 5 AND to_grade BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- records and housekeeping

-- Who changed what. Numbers only, on purpose with no foreign keys: an entry outlives the account or class it names.
CREATE TABLE audit_log (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_id    INT UNSIGNED NULL,
  actor_role  ENUM('student','teacher','parent','owner','system') NOT NULL,
  action      VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  class_id    INT UNSIGNED NULL,
  target_type VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL,
  target_id   INT UNSIGNED NULL,
  details     JSON NULL,
  ip_hmac     BINARY(8) NULL,
  created_at  DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY ix_audit_class (class_id, created_at),
  KEY ix_audit_actor (actor_id, created_at),
  KEY ix_audit_target (target_type, target_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE data_requests (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  kind         ENUM('export','delete_student','delete_class','delete_account','delete_school') NOT NULL,
  requested_by INT UNSIGNED NULL,
  target_type  VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  target_id    INT UNSIGNED NULL,
  target_note  VARCHAR(190) NULL,
  status       ENUM('open','running','done','refused') NOT NULL DEFAULT 'open',
  created_at   DATETIME NOT NULL,
  done_at      DATETIME NULL,
  PRIMARY KEY (id),
  KEY ix_requests_status (status, created_at),
  KEY ix_requests_requested_by (requested_by),
  CONSTRAINT fk_requests_requested_by FOREIGN KEY (requested_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The next three are read by server/src/Core (P-03) exactly as audit 11, PLAT-58 wrote them. Do not rename anything.
CREATE TABLE rate_limits (
  bucket       VARBINARY(40) NOT NULL,
  window_start INT UNSIGNED NOT NULL,
  hits         SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (bucket, window_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE app_kv (
  k          VARCHAR(48) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  v          MEDIUMTEXT NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (k)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE client_errors (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  build      VARCHAR(16) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  sig        BINARY(8) NOT NULL,
  message    VARCHAR(300) NOT NULL,
  stack      VARCHAR(1500) NULL,
  ua_family  VARCHAR(40) NULL,
  seen       INT UNSIGNED NOT NULL DEFAULT 1,
  first_at   DATETIME NOT NULL,
  last_at    DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_client_errors (build, sig)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
