-- P-07. How many pictures a new card of the class has. A table of its own, so that the offline edition can make it the same
-- way as all the others (tests/migrations: no migration alters a table yet). No row means 3.
CREATE TABLE class_pictures (
  class_id   INT UNSIGNED NOT NULL,
  pin_length TINYINT UNSIGNED NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (class_id),
  CONSTRAINT fk_class_pictures_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT ck_class_pictures_length CHECK (pin_length IN (3, 4))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
