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
- Codes any call may give, with their status: `bad_request` 400 (not JSON, or not a JSON object), `not_signed_in` 401,
  `forbidden` 403, `sign_in_again` 403 (the owner must sign in afresh first), `not_found` 404 (also a known address with the
  wrong method, and anything that is not yours to see), `too_large` 413, `invalid` 422 (`fields` says what is wrong with
  each), `slow_down` 429, `server_error` 500, `maintenance` 503 (also when the database is away), `accounts_off` 503.
  Codes of one call only are listed with that call.
- A call that changes something is POST, PUT, PATCH or DELETE with a JSON object as its body (`{}` when there is nothing to
  say) and `Content-Type: application/json`. Over the web it must come from the site's own pages, and after sign-in it
  carries `X-SD-CSRF` (P-05). A body is 256 KB at most, less where a call says so.
- Optional: `X-SD-Build`, the version of the game or dashboard, for the log. Every web reply has an `X-Request-Id` to find it
  there.
- Being signed out, switched off, broken or slow never stops the game: any answer but a good one means "play as today".

The calls that need no sign-in are also written as data in `server/tests/contract.json`. Every back end must pass it.

## Calls
| Call | Sign-in | Send | Reply |
|---|---|---|---|
| `GET /health` | none | | `200 {ok, db, migration, cron_age_s}`; the same shape with `ok: false` and `503` when the database is down or a nightly job is over 26 hours late. `cron_age_s` is null until a job has run |
| `GET /bootstrap` | none | | `{accounts_mode: "off"/"optional"/"required", google_client_id, guest_play, picture_login, min_build, server_time, flags: {allow_classless_students, answers_upload, wallet_authority: "device"/"shadow"/"server", neighborhoods: "off"/"saved"/"live", mp_snowball}}`. The rest are true/false; `google_client_id` and `min_build` may be null. No good answer within 4 seconds means `off` |
| `POST /client-errors` | none | `{build, message, stack?, device?}`, 16 KB at most | `204`. `device` is the random id the game made for this browser; 60 reports a day each. Without it, 200 a day for the whole network. Send no names |
