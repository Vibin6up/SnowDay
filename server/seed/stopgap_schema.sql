-- LOCAL ONLY, TEMPORARY. Just enough tables for the seed data to load before the real schema exists.
-- P-04 owns the schema: server/dev.py ignores this file as soon as server/migrations/ holds a .sql file. Delete it then.
-- Names and types follow PLAT-52, 53, 55 and 58 of the platform audit; keys and columns the seed does not use are left out.

CREATE TABLE dev_stopgap_schema (note VARCHAR(80) NOT NULL) ENGINE=InnoDB;

CREATE TABLE users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  auth_type ENUM('google','roster') NOT NULL,
  google_sub VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL UNIQUE,
  email VARCHAR(254) NULL,
  role ENUM('student','teacher','parent','owner') NOT NULL,
  role_source ENUM('domain','rule','question','code','owner','preassigned','roster') NOT NULL,
  approval ENUM('none','pending','approved','revoked') NOT NULL,
  approved_via ENUM('code','owner') NULL,
  approved_at DATETIME NULL,
  display_name VARCHAR(24) NOT NULL,
  created_at DATETIME NOT NULL,
  last_active_day DATE NULL,
  CONSTRAINT ck_no_student_email CHECK (role <> 'student' OR email IS NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE classes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  owner_user_id INT UNSIGNED NOT NULL,
  name VARCHAR(40) NOT NULL,
  grade TINYINT UNSIGNED NOT NULL,
  join_code CHAR(6) CHARACTER SET ascii NULL UNIQUE,
  tz VARCHAR(40) NOT NULL,
  school_year SMALLINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE class_staff (
  class_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  staff_role ENUM('owner','coteacher','viewer') NOT NULL,
  added_by INT UNSIGNED NOT NULL,
  added_at DATETIME NOT NULL,
  PRIMARY KEY (class_id, user_id)
) ENGINE=InnoDB;

CREATE TABLE enrollments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  class_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  status ENUM('pending','active','left','removed') NOT NULL,
  joined_at DATETIME NOT NULL,
  UNIQUE KEY uq_enr_class_user (class_id, user_id)
) ENGINE=InnoDB;

CREATE TABLE class_settings (
  class_id INT UNSIGNED NOT NULL PRIMARY KEY,
  appearance_grade TINYINT UNSIGNED NOT NULL,
  q_grade_math TINYINT UNSIGNED NOT NULL,
  q_grade_ela TINYINT UNSIGNED NOT NULL,
  game_json JSON NOT NULL,
  updated_by INT UNSIGNED NOT NULL,
  updated_at DATETIME NOT NULL
) ENGINE=InnoDB;

CREATE TABLE student_settings (
  class_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  appearance_grade TINYINT UNSIGNED NULL,
  q_grade_math TINYINT UNSIGNED NULL,
  q_grade_ela TINYINT UNSIGNED NULL,
  updated_by INT UNSIGNED NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (class_id, user_id)
) ENGINE=InnoDB;

CREATE TABLE skills (
  skill_key SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  skill_id VARCHAR(32) CHARACTER SET ascii NOT NULL UNIQUE,
  subject ENUM('math','ela') NOT NULL,
  name VARCHAR(96) NOT NULL,
  standards_version VARCHAR(16) CHARACTER SET ascii NOT NULL,
  standard_code VARCHAR(24) CHARACTER SET ascii NOT NULL,
  grade_lo TINYINT UNSIGNED NOT NULL,
  grade_hi TINYINT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE game_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  class_id INT UNSIGNED NOT NULL,
  client_sid BINARY(16) NOT NULL,
  game_id VARCHAR(16) CHARACTER SET ascii NOT NULL,
  started_at DATETIME NOT NULL,
  local_day DATE NOT NULL,
  duration_s SMALLINT UNSIGNED NOT NULL,
  right_first SMALLINT UNSIGNED NOT NULL,
  total_q SMALLINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_gs_client (user_id, client_sid)
) ENGINE=InnoDB;

CREATE TABLE answer_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  eid BINARY(16) NOT NULL,
  class_id INT UNSIGNED NOT NULL,
  occurred_at DATETIME NOT NULL,
  local_day DATE NOT NULL,
  skill_key SMALLINT UNSIGNED NOT NULL,
  standard_code VARCHAR(24) CHARACTER SET ascii NOT NULL,
  subject ENUM('math','ela') NOT NULL,
  question_grade TINYINT UNSIGNED NOT NULL,
  correct_first TINYINT(1) NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL,
  response_ms MEDIUMINT UNSIGNED NULL,
  game_id VARCHAR(16) CHARACTER SET ascii NOT NULL,
  client_sid BINARY(16) NULL,
  received_at DATETIME NOT NULL,
  UNIQUE KEY uq_ans_eid (user_id, eid),
  KEY ix_ans_class_day (class_id, local_day, skill_key)
) ENGINE=InnoDB;
