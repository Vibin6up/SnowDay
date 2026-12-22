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
| `api/` (project root, public) | `index.php` and `.htaccess` only | P-03 |
| `server/src/` | API classes, namespace `SnowDay\` | P-03, P-05 and later |
| `server/migrations/` | `0001_init.sql`, `0002_...`: plain SQL, never edited after merge | P-04 |
| `server/bin/` | `migrate.php`, `seed.php`, `common.php` (config and database for the tools) | here |
| `server/seed/` | `school.php`, the fake school; `stopgap_schema.sql`, temporary tables until P-04 | here |
| `server/tests/` | PHP tests | P-03 on |
| `server/dev-router.php`, `server/dev/` | the local web server's rules; a stand-in health endpoint until P-03 | here |
| `server/catalog.json` | ids, prices, skills: made by `python3 tools/export_catalog.py`, never by hand | here, then G-07 |
| `server/INTERFACE.md` | the one interface the game and the dashboard use | P-03 on |
| `teach/` (public) | the dashboard: static files only, no server-made pages | P-12 |

On the host, `api/`, `teach/` and the game go in the web root. The contents of `server/` go above it, in `~/snowday-app/`.
`server/.htaccess` refuses every request, in case the folder is ever uploaded to the wrong place.

## Rules
- **Private config.** `config.example.php` shows the shape with fake values. The real file is
  `~/snowday-private/config.php` on the host: in the account's home folder, beside `~/snowday-app/` (where the contents
  of `server/` go) and never inside `public_html`. `SNOWDAY_CONFIG` names another place when `HOME` is not set.
  Locally `dev.py` writes one with random passwords outside the project. The tools refuse a config inside `server/`
  itself or anywhere in a git checkout, because this repository is public. Test: `php server/tests/config_guard_test.php`.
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

Daily totals are not seeded: they must come from the same code that will make the real ones (P-04, P-10).

## When P-04 adds the schema
Put the `.sql` file in `server/migrations/` and run `python3 server/dev.py migrate`. It drops the temporary tables and
applies yours. `seed` then lists every column that `seed/school.php` fills and your schema lacks. Fix those, then delete
`seed/stopgap_schema.sql`, the branch in `bin/seed.php` that loads it, and the `dev_stopgap_schema` check in `dev.py`.
