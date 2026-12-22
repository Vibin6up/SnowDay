# The Snow Day interface

The game and the dashboard reach accounts, saves and reports **only** through these calls (decision D61). The server
answers them today. A local database can answer the same calls in the offline edition, so nothing above this line may
know which one it is talking to. P-03 owns this file from now on: add each call here when it is built.

## Shape of a back end
One function: `send({ method, path, body })` resolves to `{ status, body }`. It rejects only when no answer came at all.

| Caller | Its one adapter file | Back ends |
|---|---|---|
| Dashboard | `teach/js/backend.js` | `teach/js/backends/http.js` (server), `sample.js` (made-up data) |
| Game | `js/core/net.js` (`SD.Net`), built by P-09 | the server; later a local one |

Screens call named functions of the adapter, such as `api.health()`. They never call `fetch` and never build a path.

## Rules for every call
- Paths start at `/api/v1`. JSON in and out, UTF-8. Times are unix milliseconds. Ids are the public ids.
- Every reply is `Cache-Control: no-store`. The dashboard has no server-made pages: static files plus these calls.
- One error shape: `{"error": {"code": "class_full", "message": "This class is full.", "retry_after": 30, "fields": {}}}`.
  `message` is plain English that a child may read. `retry_after` and `fields` are optional.
- The full list of error codes is in audit 11, PLAT-60.

## Calls
| Call | Sign-in | Reply |
|---|---|---|
| `GET /health` | none | `200 {ok, db, migration, cron_age_s}`; the same shape with `ok: false` and `503` when the database is down |
