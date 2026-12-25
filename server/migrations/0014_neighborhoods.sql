-- Multiplayer neighborhoods, houses, and positive porch stickers (Step 3 / P-41 / P-45).
-- Keeps every server/SCHEMA.md rule: explicit InnoDB/utf8mb4, ascii_bin codes, no DB clock reads,
-- one column/key/constraint per line, unique index/constraint names, SQLite-converter compatible.
-- Optional production MariaDB/MySQL hardening (kept out here for SQLite converter compatibility):
--   ALTER TABLE student_live ADD CONSTRAINT fk_student_live_nbhd FOREIGN KEY (neighborhood_id) REFERENCES neighborhoods (id) ON DELETE SET NULL;

CREATE TABLE neighborhoods (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id    INT UNSIGNED NOT NULL,
  seq         SMALLINT UNSIGNED NOT NULL,
  layout_idx  TINYINT UNSIGNED NOT NULL DEFAULT 0,
  name_key    VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tree_lights INT UNSIGNED NOT NULL DEFAULT 0,
  tree_goal   INT UNSIGNED NOT NULL DEFAULT 20,
  created_at  DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_nbhd_class_seq (class_id, seq),
  CONSTRAINT fk_nbhd_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT ck_nbhd_seq CHECK (seq >= 1),
  CONSTRAINT ck_nbhd_layout CHECK (layout_idx BETWEEN 0 AND 2)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- House ladder ownership remains in inventory (house:<step>, SCHEMA.md X12); tier caches the street silhouette.
CREATE TABLE houses (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  neighborhood_id INT UNSIGNED NOT NULL,
  lot_no          TINYINT UNSIGNED NOT NULL,
  user_id         INT UNSIGNED NOT NULL,
  tier            TINYINT UNSIGNED NOT NULL DEFAULT 0,
  colour          VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NULL,
  roof            VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NULL,
  theme           VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NULL,
  porch_json      JSON NULL,
  jingle_json     JSON NULL,
  moved_at        DATETIME NULL,
  updated_at      DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_house_lot (neighborhood_id, lot_no),
  UNIQUE KEY uq_house_user (user_id),
  CONSTRAINT fk_house_nbhd FOREIGN KEY (neighborhood_id) REFERENCES neighborhoods (id) ON DELETE CASCADE,
  CONSTRAINT fk_house_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT ck_house_lot CHECK (lot_no BETWEEN 1 AND 30)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- D42: positive stickers only; one per giver, house, and school day. Private to the house owner.
CREATE TABLE house_stickers (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  house_id      INT UNSIGNED NOT NULL,
  giver_user_id INT UNSIGNED NOT NULL,
  sticker       ENUM('snowflake','heart','star','cocoa','snowman','mitten','bell','sparkle') NOT NULL,
  local_day     DATE NOT NULL,
  created_at    DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sticker_once (house_id, giver_user_id, local_day),
  KEY ix_sticker_house_day (house_id, local_day),
  KEY ix_sticker_giver (giver_user_id),
  CONSTRAINT fk_sticker_house FOREIGN KEY (house_id) REFERENCES houses (id) ON DELETE CASCADE,
  CONSTRAINT fk_sticker_giver FOREIGN KEY (giver_user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE student_live ADD KEY ix_student_live_nbhd (neighborhood_id);
