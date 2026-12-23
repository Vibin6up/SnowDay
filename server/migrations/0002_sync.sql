-- Snow Day: what the sync (P-09) needs beside the first schema. server/SCHEMA.md explains each table; the rules at the
-- top of 0001_init.sql hold here too: tables only, one column, key or constraint per line, no clock, no JSON queries.
-- Never edit this file after it is merged: add 0003_...

-- ---------------------------------------------------------------- every event a browser has sent, once

-- The exactly-once key of the sync: one row per event id per account, written in the same transaction as everything the
-- event changed. A second arrival finds its row and changes nothing. A row is small and is kept 400 days, far longer
-- than the answers and the flagged events (90): nothing about a device's clock or the time inside an id is trusted, so
-- the row itself is what keeps an old event from counting again (server/INTERFACE.md, "The promise").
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
-- cheating or a bug. payload holds numbers, switches and words of the server's own lists (a game, a place, an item):
-- never a question, an answer or any other text from a device (D60, D73). 90 days. 200 rows for one account in one
-- day at most.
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
-- ever ("c:*:ach:first_coin"), one present of one Santa fly-by ("s:d20270104-2", its bonus question "s:d20270104-2:q";
-- a fly-by that is not named by day and number is kept as a digest, "s:x9f2c41d07ab3", never as the device's word), a
-- gift that was shown ("g:<gift number>"). forever = 1 rows stay; the others go 90 days after local_day. coins is what
-- the claim paid: Santa pays on four visits a day at most (D78). Only keys of server/once.json and twelve fly-bys a day
-- can be taken, so a child's rows are few.
CREATE TABLE once_claims (
  user_id    INT UNSIGNED NOT NULL,
  claim_key  VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  local_day  DATE NOT NULL,
  forever    TINYINT(1) NOT NULL DEFAULT 0,
  coins      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  eid        BINARY(16) NOT NULL,
  claimed_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, claim_key),
  KEY ix_once_claims_day (local_day),
  CONSTRAINT fk_once_claims_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What arrived from one account on one school day (the day the SERVER received it, whatever the device says about
-- when it happened): the daily limits of the sync count here. events and bytes stop a flood (the rest waits on the
-- device), coins and santa are the ceilings that a made-up date cannot get around, flags caps the rows of sync_flags.
-- dropped counts the events that were refused at reading (a broken text, a made-up item): they leave no other trace.
-- Kept 90 days.
CREATE TABLE sync_days (
  user_id INT UNSIGNED NOT NULL,
  day     DATE NOT NULL,
  events  SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  bytes   INT UNSIGNED NOT NULL DEFAULT 0,
  coins   INT UNSIGNED NOT NULL DEFAULT 0,
  santa   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  flags   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  dropped SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day),
  KEY ix_sync_days_day (day),
  CONSTRAINT fk_sync_days_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
