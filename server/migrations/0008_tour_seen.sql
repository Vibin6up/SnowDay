-- P-50. The guided tour of the dashboard: which chapters an adult has finished, so that it follows them to another computer.
-- The row "offered" says that the tour was offered once. Nothing about a child, and nothing anybody typed.
CREATE TABLE staff_tour (
  user_id INT UNSIGNED NOT NULL,
  chapter VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seen_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, chapter),
  CONSTRAINT fk_staff_tour_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
