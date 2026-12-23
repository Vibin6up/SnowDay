-- P-16, D88. Tables of their own instead of new words in domain_rules.outcome and users.approved_via: those two columns stay
-- as every merged migration and the offline edition know them.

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
  KEY ix_auto_approvals_joined (joined_at),
  CONSTRAINT fk_auto_approvals_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The owner's pages count accounts and refused codes. These hold all that is counted, so no count reads a whole table.
ALTER TABLE users ADD KEY ix_users_ending (email_domain, hd, role, approval, status);
ALTER TABLE users ADD KEY ix_users_workspace (hd, email_domain, role, approval, status);
ALTER TABLE users ADD KEY ix_users_here (status, last_active_day, role);
ALTER TABLE audit_log ADD KEY ix_audit_action (action, created_at);

-- D93, D95: one switch for gifts between students became two. "None" stays none for both; a lower number of gifts stays that
-- number of items. 3 was the old most, so nothing was chosen, and the new default holds.
INSERT IGNORE INTO app_kv (k, v, updated_at) SELECT 'flag.student_coin_gift', '0', updated_at FROM app_kv WHERE k = 'flag.student_gift_week' AND v = '0';
INSERT IGNORE INTO app_kv (k, v, updated_at) SELECT 'flag.student_item_gifts_week', v, updated_at FROM app_kv WHERE k = 'flag.student_gift_week' AND v IN ('0', '1', '2');
DELETE FROM app_kv WHERE k = 'flag.student_gift_week';
