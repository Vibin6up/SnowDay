-- The coin ledger is append-only: a row, once written, is never changed. This is the one database object here that is
-- written in a server-only dialect, so it has a file to itself. The local database's wording is in server/SCHEMA.md.
--
-- It refuses UPDATE only. Rows still leave in two ways, both on purpose: with their account (the foreign key's
-- cascade, which does not fire triggers) and when the nightly job folds old "earn" rows into one summary row.
-- One statement and no BEGIN ... END, so the file needs no DELIMITER line.

CREATE TRIGGER wallet_ledger_no_update BEFORE UPDATE ON wallet_ledger
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'wallet_ledger is append-only: add a new row instead';
