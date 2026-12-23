-- P-16, D88. Tables of their own instead of new words in domain_rules.outcome and users.approved_via, so that the offline
-- edition can make them the same way as all the others (tests/migrations: no migration alters a table yet).

-- A "staff" rule with a row here approves its teachers at once. Without one they are asked and wait: losing a row is safe.
CREATE TABLE domain_rule_approves (
  rule_id    INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (rule_id),
  CONSTRAINT fk_rule_approves_rule FOREIGN KEY (rule_id) REFERENCES domain_rules (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Who was approved that way. The rule may be gone by now, so its number is only a number (the audit log has it too).
CREATE TABLE auto_approvals (
  user_id   INT UNSIGNED NOT NULL,
  rule_id   INT UNSIGNED NOT NULL,
  domain    VARCHAR(190) NOT NULL,
  joined_at DATETIME NOT NULL,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_auto_approvals_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
