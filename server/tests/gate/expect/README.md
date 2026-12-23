# Who may do what: one row for every call

**How to add your rows** (a new call, a new name in a reply, a new table):
1. Run `SNOWDAY_DEV_NAME=<name> php server/tests/run.php`. Every `NO ROW` line prints a row to start from, every "names that no row lists" the names.
2. New calls: put the rows into a file of your own here, `<area>.php`, which returns the list. `google_link.php` is an example with everything in it.
3. A new table: one line in `server/bin/data/map.php`: `$mine(...)` when it has rows about a child (`$secret(...)` for keys), `$none('what it holds')` when not.
   Something that must be removed after some time: a step in `server/bin/data/Nightly.php`, and its name in the list of `nightly_test.php`.
4. A call every playing browser makes: add it to `STUDENT` or `TEACHER` in `server/tests/gate/load_test.py`.
5. Run it again until it is clean. Change the row only if the server is right: ask of each name whether a child, or a projector, may show it.

`refusal_test.php` reads every file here. A call of the server without a row fails the test, and so does a row whose call is
gone. A package adds a file of its own (`<area>.php`), so two packages never change the same one. The failure prints a row to
start from; think about it, do not just paste it: the row is the review.

    'GET /teacher/classes/{cid}/thing' => ['for' => 'class', 'keys' => 'things things.[] things.[].id'],

| Part | Meaning |
|---|---|
| `for` | the audience, one of the names in `Audience.php`. It says for every kind of caller which status they get |
| `keys` | every name the good reply may have, with dots; `[]` is any entry of a list, `x.*` anything under x. A name that is not here fails: so nothing new reaches a browser unseen |
| `ok` | status of the good reply, 200 when left out |
| `body` | what a good call sends. `{a}` `{a2}` `{b}` are class ids, `{student}` a person's id. A function gets the world and the caller, and may give `['body' => ..., 'cookie' => ...]` |
| `query` | what a good call has after the `?` in its address, such as `kind=students`, when it needs one |
| `but` | caller => status, for a caller whose good call is answered differently (a child already in another class: 409) |
| `before` | function(World): prepares the state, such as archiving the class |
| `ids` | other ids for the address, such as `['uid' => '{teacher}']`. Usual: cid = class A, sid = its student, uid = the waiting adult, every other = the prepared row |
| `swap` | list of `[body, status]`: ids in the body that are not the caller's to use |
| `also` | people and classes the reply names although the caller did not know them |
| `gone` | `['request' => 409]`: a call that answers 409 for every id of the right shape that is not (any more) there. `theirs`: real ids of another class to try as well |
| `pictures` | true: the reply shows login pictures. Everywhere else a row of pictures fails, and those of another class always do |
| `has` | people who must be in the good reply, so that "nobody else is in it" means something |
| `own` | with a function for `body`: the call's own fields, so that they are not tried as somebody else's |
| `projector` | true: the reply may stand on a wall, so no question grade, level or skill in it (D60). Replies to children are always checked |
| `picks_grade` | true: the child's own "which grade are you in" call may use the word grade |
| `coming` | the package that will bring this call. The row waits without failing until the call is there; take the word out then |
