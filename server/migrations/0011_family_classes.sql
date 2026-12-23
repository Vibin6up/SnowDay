-- D115, PLAT-80: which classes are family classes, run by a parent at home. Every other class is a school class.
-- A class is one or the other from the moment it is made and for good: what its owner's account is called later changes nothing about
-- the children in it. So it is written down here, and never asked from the owner's role.
CREATE TABLE family_classes (
  class_id   INT UNSIGNED NOT NULL,
  made_at    DATETIME NOT NULL,
  PRIMARY KEY (class_id),
  CONSTRAINT fk_family_classes_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO family_classes (class_id, made_at) SELECT c.id, c.created_at FROM classes c JOIN users u ON u.id = c.owner_user_id WHERE u.role = 'parent';
