-- D115, PLAT-80: which classes are family classes, run by a parent at home. Every other class is a school class.
-- A class is one or the other from the moment it is made and for good: what its owner's account is called later changes nothing about
-- the children in it. So it is written down here, and never asked from the owner's role.
CREATE TABLE family_classes (
  class_id   INT UNSIGNED NOT NULL,
  made_at    DATETIME NOT NULL,
  PRIMARY KEY (class_id),
  CONSTRAINT fk_family_classes_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Classes from before this file. A wrong "family" would lock children out, so in doubt a class is a school class. It is a family class only when
-- its owner is a parent whose role nobody ever changed, and no child of it has anything of a school: a Google account, a school's domain, or a
-- place in a class of somebody who is no parent. Everything else is listed, not guessed, by  php server/bin/class_kinds.php  (it reads this very
-- statement, so run it before this file); the same command changes a kind by hand.
INSERT INTO family_classes (class_id, made_at)
SELECT c.id, c.created_at FROM classes c JOIN users u ON u.id = c.owner_user_id
WHERE u.role = 'parent' AND c.status <> 'deleted'
  AND NOT EXISTS (SELECT 1 FROM audit_log l WHERE l.target_type = 'user' AND l.target_id = u.id
    AND (l.action = 'user.role_changed' OR (l.action = 'owner.account_changed' AND l.details LIKE '%"role"%')))
  AND NOT EXISTS (SELECT 1 FROM enrollments e JOIN users k ON k.id = e.user_id WHERE e.class_id = c.id
    AND (k.auth_type = 'google' OR k.hd IS NOT NULL OR k.email_domain IS NOT NULL
      OR EXISTS (SELECT 1 FROM enrollments o JOIN classes oc ON oc.id = o.class_id JOIN users ou ON ou.id = oc.owner_user_id WHERE o.user_id = k.id AND ou.role <> 'parent')));
