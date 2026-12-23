-- Snow Day: what the sync (P-09) needs beside the first schema. server/SCHEMA.md explains each table; the rules at the
-- top of 0001_init.sql hold here too: tables only, one column, key or constraint per line, no clock, no JSON queries.
-- Never edit this file after it is merged: add 0003_...

-- ---------------------------------------------------------------- every event a browser has sent, once

-- The exactly-once key of the sync: one row per event id per account, written in the same transaction as everything the
-- event changed. A second arrival finds its row and changes nothing. Kept 90 days; an event older than 60 days is
-- refused whatever it is, so a row is never missed after it has gone (server/INTERFACE.md, "The same batch ten times").
CREATE TABLE sync_events (
  user_id     INT UNSIGNED NOT NULL,
  eid         BINARY(16) NOT NULL,
  result      ENUM('ok','refused') NOT NULL,
  reason      VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NULL,
  received_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, eid),
  KEY ix_sync_events_received (received_at),
  CONSTRAINT fk_sync_events_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- An event the coin rules found unlikely, or one the server could not place (a skill it does not know). With the flag
-- ledger_enforce off it counted all the same (enforced = 0); with it on it was refused (enforced = 1). For the owner:
-- cheating or a bug. payload is the event as it was sent, 1 KB at most, and may hold a question's words: 90 days.
CREATE TABLE sync_flags (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  eid         BINARY(16) NOT NULL,
  kind        VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reasons     VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  enforced    TINYINT(1) NOT NULL DEFAULT 0,
  amount      INT NULL,
  payload     JSON NULL,
  occurred_at DATETIME NOT NULL,
  received_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY ix_sync_flags_user (user_id, received_at),
  KEY ix_sync_flags_received (received_at),
  CONSTRAINT fk_sync_flags_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Things that happen once for a child on every device together: a find of the day ("c:2027-01-04:flake2"), a find for
-- ever ("c:*:ach:first_coin"), one present of one Santa fly-by ("s:<fly-by>", its bonus question "s:<fly-by>:q"), a
-- gift that was shown ("g:<gift number>"). forever = 1 rows stay; the others go 90 days after local_day.
CREATE TABLE once_claims (
  user_id    INT UNSIGNED NOT NULL,
  claim_key  VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  local_day  DATE NOT NULL,
  forever    TINYINT(1) NOT NULL DEFAULT 0,
  eid        BINARY(16) NOT NULL,
  claimed_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, claim_key),
  KEY ix_once_claims_day (local_day),
  CONSTRAINT fk_once_claims_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
