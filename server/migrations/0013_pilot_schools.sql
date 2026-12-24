-- Pilot fixes for the grown-ups' side (finding A3, B4, B5, B9 of the readiness audit).

-- A school as the owner means it: one name, and the endings of its staff and of its students, which need not look alike
-- (staff at school.example, students at students-school.example).
CREATE TABLE schools (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name       VARCHAR(80) NOT NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_schools_name (name),
  KEY ix_schools_created_by (created_by),
  CONSTRAINT fk_schools_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Which school an ending belongs to. An ending without a row counts as a school of its own (Classes\Schools).
CREATE TABLE school_endings (
  rule_id   INT UNSIGNED NOT NULL,
  school_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (rule_id),
  KEY ix_school_endings_school (school_id),
  CONSTRAINT fk_school_endings_rule FOREIGN KEY (rule_id) REFERENCES domain_rules (id) ON DELETE CASCADE,
  CONSTRAINT fk_school_endings_school FOREIGN KEY (school_id) REFERENCES schools (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- "In the pilot: <school>", set by the owner on a teacher's row; and the school of a child with a picture card, whose account has no
-- address that could say it.
CREATE TABLE school_people (
  user_id   INT UNSIGNED NOT NULL,
  school_id INT UNSIGNED NOT NULL,
  set_by    INT UNSIGNED NULL,
  set_at    DATETIME NOT NULL,
  PRIMARY KEY (user_id),
  KEY ix_school_people_school (school_id),
  KEY ix_school_people_set_by (set_by),
  CONSTRAINT fk_school_people_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_school_people_school FOREIGN KEY (school_id) REFERENCES schools (id) ON DELETE CASCADE,
  CONSTRAINT fk_school_people_set_by FOREIGN KEY (set_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What is there already: endings of one family of names (school.example, student.school.example) become one school, called after the
-- shortest of them. The owner gives it its real name, and puts endings together that only a person knows belong together.
INSERT INTO schools (name, created_at)
SELECT DISTINCT LEFT((SELECT d.domain FROM domain_rules d WHERE d.outcome IN ('student', 'staff') AND (r.domain = d.domain OR r.domain LIKE CONCAT('%.', d.domain))
    ORDER BY CHAR_LENGTH(d.domain), d.domain LIMIT 1), 80), UTC_TIMESTAMP()
FROM domain_rules r WHERE r.outcome IN ('student', 'staff');
INSERT INTO school_endings (rule_id, school_id)
SELECT r.id, s.id FROM domain_rules r JOIN schools s ON s.name = LEFT((SELECT d.domain FROM domain_rules d WHERE d.outcome IN ('student', 'staff')
    AND (r.domain = d.domain OR r.domain LIKE CONCAT('%.', d.domain)) ORDER BY CHAR_LENGTH(d.domain), d.domain LIMIT 1), 80)
WHERE r.outcome IN ('student', 'staff');

-- D108, D115: classes at home are closed for parents during the pilot. A row: the owner opened them for this one parent.
CREATE TABLE home_openings (
  user_id   INT UNSIGNED NOT NULL,
  opened_by INT UNSIGNED NULL,
  opened_at DATETIME NOT NULL,
  PRIMARY KEY (user_id),
  KEY ix_home_openings_opened_by (opened_by),
  CONSTRAINT fk_home_openings_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_home_openings_opened_by FOREIGN KEY (opened_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Whoever has a class at home already keeps what they have.
INSERT INTO home_openings (user_id, opened_at)
SELECT DISTINCT u.id, UTC_TIMESTAMP() FROM users u JOIN classes c ON c.owner_user_id = u.id WHERE u.role = 'parent' AND c.status <> 'deleted';

-- The shape and color beside a child's name on "Tap your name" and on the printed card (Auth\Badges). It is not a secret and has nothing to
-- do with the pictures: drawn by chance, or picked by the teacher.
CREATE TABLE roster_badges (
  user_id INT UNSIGNED NOT NULL,
  badge   TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_roster_badges_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Cards from before: children of one pasted list have numbers in a row, so this gives them different ones (7 and 72 have no common factor).
INSERT INTO roster_badges (user_id, badge) SELECT user_id, MOD(user_id * 7, 72) FROM roster_credentials;

-- "This is the same child": two accounts became one. The other account is closed (users.status = deleted, removed after 30 days like
-- every closed account, and this row with it). Until then the owner can take the two apart again.
CREATE TABLE student_merges (
  gone_user_id  INT UNSIGNED NOT NULL,
  user_id       INT UNSIGNED NOT NULL,
  class_id      INT UNSIGNED NULL,
  moved         ENUM('google','pictures') NOT NULL,
  -- The kept account's name before it took the name on the printed card.
  old_name      VARCHAR(24) NOT NULL,
  merged_by     INT UNSIGNED NULL,
  merged_at     DATETIME NOT NULL,
  PRIMARY KEY (gone_user_id),
  KEY ix_student_merges_user (user_id),
  KEY ix_student_merges_class (class_id),
  KEY ix_student_merges_by (merged_by),
  CONSTRAINT fk_student_merges_gone FOREIGN KEY (gone_user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_student_merges_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_student_merges_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE SET NULL,
  CONSTRAINT fk_student_merges_by FOREIGN KEY (merged_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
