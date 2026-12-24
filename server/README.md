# Snow Day server and dashboard: running it locally

```
python3 server/dev.py up       # private database + web server, about 10 seconds the first time
python3 server/dev.py seed     # the fake school
python3 server/dev.py check    # health, pages, private files refused, seed present
python3 server/dev.py down     # stop everything
```

| Address | What |
|---|---|
| http://localhost:8080/ | the game |
| http://localhost:8080/teach/ | the dashboard |
| http://localhost:8080/teach/?backend=sample | the dashboard on made-up data, without the server |
| http://localhost:8080/api/v1/health | is the API and its database working |

Needs PHP 8.2+ (`pdo_mysql`, `mbstring`), MariaDB's programs and Python 3. No sudo, no Composer packages yet. The
top of `dev.py` lists every command, where files are kept, and how two checkouts run at once (`SNOWDAY_DEV_NAME`).

## Layout

| Place | Holds | Filled by |
|---|---|---|
| `api/` (project root, public) | `index.php` and `.htaccess` only | done (P-03) |
| `server/src/Core/` | what every call shares: checks, errors, config, database, flags, limits, headers, log | P-03 |
| `server/src/<Area>/` | the calls of one area and its `routes.php`, namespace `SnowDay\<Area>` | `System/` is here; P-05 and later |
| `server/migrations/` | `0001_init.sql`, `0002_...`: plain SQL, never edited after merge | P-04 |
| `server/bin/` | `migrate.php`, `guards.php` (run after it, see below), `seed.php`, `flags.php`, `teach_htaccess.php`, `common.php` (config and database for the tools) | here |
| `server/seed/` | `school.php`, the fake school | here |
| `server/tests/` | `run.php` runs every `*_test.php`; `contract.json` is the interface as data | P-03 on |
| `server/dev-router.php` | the local web server's rules | here |
| `server/catalog.json` | ids, prices, skills: made by `python3 tools/export_catalog.py`, never by hand | here, then G-07 |
| `server/INTERFACE.md` | the one interface the game and the dashboard use | P-03 on |
| `teach/` (public) | the dashboard: static files only, no server-made pages | P-12 |

On the host every release has two folders of its own (`docs/RELEASE.md`; made by `tools/release/release.py`):

| Folder on the host | Holds |
|---|---|
| `<web folder>/releases/<version>/` | the game, `teach/`, `legal/` and `api/` |
| `<app folder>/snowday-app-<version>/` | `server/`, without the tests, `seed/`, `dev.py`, `dev-router.php` and the notes. The app folder is the one that contains `public_html` |

One line in `<web folder>/.htaccess` names the live version. The release's own `api/index.php` looks only for the
`snowday-app-<version>` it was made with, so game and server always change together. A new file in `server/` is shipped by
itself; `tools/test_release.py` proves that every file the code opens is in the release. (A plain `npm run build` copy still
looks for a folder called `snowday-app`; it is not for the host.)

**Scheduled jobs** on the host never name a version. `snowday-run.php`, in the app folder, runs a file of the live
release's `bin/`: `php <app folder>/snowday-run.php <web folder> clean_waiting`. Options go behind the name of the job.

`server/.htaccess` refuses every request, in case the folder is ever uploaded to the wrong place.

## Adding a call
1. In `src/<Area>/routes.php` return a list of `Route`: method, address, who may call, `[Class::class, 'method']`. The
   folder is picked up by itself. `src/System/` is the example.
2. The method is static, takes a `Call` and returns a `Response`. To refuse, throw `ApiError`.
3. Add the call to `INTERFACE.md`, and to `tests/contract.json` when it needs no sign-in.

By the time the method runs, `Core/App.php` has checked, in this order: address, same site, size, JSON, maintenance, accounts
switched on, signed in, role, CSRF, class staff, student in class. Ids in an address use the names listed in `Core/Route.php`.
`{cid}` cannot be registered without the class check (or the owner role), nor `{sid}` without the class check; every other id,
also beside a class check, needs a written sentence (`ownCheck`) that says how the handler checks it. Still checked by hand: a student or class named in a query or a body
(`$call->app->guard`), and that a row such as `{alert}` belongs to the class in the address.

- Sign-in: P-05 writes a class for the `Core/Sessions.php` interface and puts it in `App::serve()` in place of `NoSessions`.
- Guess limits: `$call->app->limits`; the rules are the list in `Core/RateLimiter.php`. Count first, `refund()` a right answer.
  They count by the minute, hour and day of the clock. A test that counts up to one calls `hold_limits()` (`tests/lib.php`) first, or it
  fails whenever a minute ends half way.
- **Behind a CDN or proxy** all visitors would share one network limit: there is no trusted-proxy setting. A sent
  `X-Forwarded-For` is ignored on purpose, because anyone can write one. Add a setting before putting a proxy in front.
- Crash reports: 60 a day per device id, 200 a day per network without one, 3,000 a day per network in all. A device id is
  only the sender's word, so someone who makes up new ones can still fill the 3,000 of their own network, and a school's
  classmates share it. The harm is lost crash reports until the next day, nothing else.
- Flags: the list is in `Core/Flags.php`. Until the owner's console can change them:
  `SNOWDAY_CONFIG=~/.local/share/snowday-dev/<name>/config.php php server/bin/flags.php accounts_mode optional`
- Logs: `logs/` beside the private config, 14 days. Never log a message, a body or an id from an address.
- Tests: `SNOWDAY_DEV_NAME=<name> php server/tests/run.php`, after `up` and `seed`.
- **The safety gate** is `tests/gate/`. A new call, or a new name in a reply, is red until it has its row: [tests/gate/expect/README.md](tests/gate/expect/README.md).
  A new table is red until `bin/data/map.php` says what it holds. Two longer checks need a second database and are not in `run.php`: `tests/gate/restore_check.py`
  and `tests/gate/runbook_check.py`. A third, `tests/gate/setup_check.py`, types every command of `docs/RELEASE.md` for two sites in one make-believe account. After changing the gate itself: `tests/gate/plant_faults.py`. What the owner does with the scripts: [RUNBOOK.md](RUNBOOK.md).
- Dashboard headers: `Core/Headers.php`. The local server sends them; for the host, `tools/make_web.py` writes
  `teach/.htaccess` with `php server/bin/teach_htaccess.php`.

## Rules
- **Private config.** `config.example.php` shows the shape with fake values. The real file is
  `snowday-private/config.php` on the host: in the app folder, beside the `snowday-app-<version>` folders, and never inside
  `public_html`. A release (a server folder with a `release.json`) looks nowhere else.
  `switch.sh setup` makes it, `bin/check_setup.php` says what is still blank.
- **Rows without an owner.** Every table in `bin/data/map.php` says how a row is found whose child, class or grown-up is gone (`left`, `blank` or
  `stays`); the night job deletes them. A column that names an account or a class without a foreign key and without a rule turns `tests/gate/delete_test.php` red.
- **Two sites in one account.** `bin/common.php` says how a practice release, the real site's config and a database are kept
  apart: the kind of the release must fit `env`, and the database carries the address of its site (`site.name` in `app_kv`,
  written by the first `migrate`). A new script gets both checks by opening the database with `sd_open()`. The website checks too (`Core/App.php`): the name
  is read in the one query that reads the flags, so it costs no query of its own, but for `/health`.
  Locally `dev.py` writes one with random passwords outside the project. The tools refuse a config inside `server/`
  itself or anywhere in a git checkout, because this repository is public. Test: `php server/tests/config_guard_test.php`.
- **`origins`** in the private config lists the site's own address; staging and production do not start without it. No
  source file may be called `config.php` in any capitals: git ignores that name, and a test checks it.
- **Two database users,** locally as on the host: `snowday_app` reads and writes rows, `snowday_migrate` may change tables.
- **Seed data loads only when the config says `env` = `local`.** Staging and production are refused.
- After a price, item or skill changes in the game, run `python3 tools/export_catalog.py` and commit the file.
  `--check` tells you whether it is out of date.

## The fake school
1 owner, 3 teachers, 6 classes of 25, 30 days of answers (about 26,000). `seed --today=2027-01-15` gives the same rows
every time. Google ids are `seed-owner`, `seed-teacher-1` to `-3` and `seed-student-001` to `-150`, for the test sign-in
that P-05 adds. Special cases:
- `seed-student-005` (class 1) moves from grade 3 to grade 4 math at midday, 10 school days ago.
- Class 5 has one whole week with no play.
- Class 6 started today.
- The teachers have seen the dashboard's guided tour, so it does not open by itself for them. A new account shows it (`tools/test_tour.py`).

Its daily totals are not seeded: they must come from the same code that will make the real ones (P-04, P-10).

**Two classes for the report pages:** `python3 server/dev.py seed-reports`, after `seed`, adds Aurora Room (grade 3) and Blizzard Room (grade 5) with 25 children
each, 8 weeks of play and their totals. Run it again to bring the dates up to today, or with `--remove` to take them out. Sign in as
`seed-report-teacher`. To look at: `seed-report-001` (Acorn R., on the level K in ELA), `-002` (Badger R., has barely
played), `-003` (Birch R., has an answer ten minutes before and one ten after midnight), `-026` (Acorn S., a fifth grader on grade 2 ELA, improving), `-027` (Badger S., slipping in math), `-028` (Birch S., came from the other
class half way), `-029` (Bramble S., moved up a level in math). What is in it: `server/seed/reports.php`.

## The schema, and the guards step
The tables are `server/migrations/0001_init.sql`; `server/SCHEMA.md` explains every one. To change the schema add
`0002_<what>.sql` (a merged file is never edited) and run `python3 server/dev.py migrate`.

A deploy runs two commands, in this order:
```
php server/bin/migrate.php     # the numbered files that are not applied yet
php server/bin/guards.php      # the triggers that guard the coin ledger and class deletion
```
On the host: `sh switch.sh migrate`, or `php snowday-run.php <version> migrate` and then `guards`, before the switch.
`guards.php` is not a migration on purpose: a host may refuse triggers, and that must never stop a migration. It can
be run any number of times, records `guard.ledger` and `guard.class_delete` = `active` or `missing` in `app_kv`, and
exits 0 either way (`--status` only looks, `--require` exits 1 when one is missing). `dev.py migrate` runs both, and
`dev.py check` prints `ledger guard: active` or `missing`. What protects the ledger when it is missing is in
`SCHEMA.md` under "Guards".

`seed` names every column that `seed/school.php` fills and the schema lacks, so a schema change shows what to fix there.
