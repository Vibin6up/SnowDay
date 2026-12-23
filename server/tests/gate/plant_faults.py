#!/usr/bin/env python3
"""Does the gate see a hole? Copies the server to a scratch folder, breaks one thing at a time and expects the gate to be red
for the right call. Run it after changing the gate itself.

  SNOWDAY_DEV_NAME=<name> python3 server/tests/gate/plant_faults.py        needs "dev.py up" and "seed" for <name>; about 5 minutes
  ... plant_faults.py pictures                                             only those with this word in their name
"""
import os, re, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("SNOWDAY_DEV_NAME=<name> is needed")

# what, file, text there now, text instead, calls to try, words that must be in a FAIL line
FAULTS = [
    ("an access check gone from a teacher's call (a co-teacher may archive)", "src/Classes/routes.php", "\"$class/archive\", 'class:owner'", "\"$class/archive\", 'class:edit'",
     "/archive", ["POST /teacher/classes/{cid}/archive: as coteacher"]),
    ("a waiting adult sees the owner's list", "src/Owner/routes.php", "'/owner/pending', 'owner'", "'/owner/pending', 'staff'", "/owner/pending", ["GET /owner/pending: as waiting: 200, must be 403"]),
    ("a child reads another child's settings", "src/Settings/ConfigCall.php", "Resolver::forStudent($call->app, $call->caller->userId)",
     "Resolver::forStudent($call->app, (int) ($call->app->db->one('SELECT id FROM users WHERE public_id = ?', [$call->request->query['peek'] ?? ''])['id'] ?? $call->caller->userId))",
     "/me/config", ["GET /me/config: as student with", "peek", "another answer than without it"]),
    ("no anti-forgery check on one call", "src/Core/App.php", "if ($route->changesThings() && !$this->sessions", "if ($route->changesThings() && !str_ends_with($route->pattern, '/remove') && !$this->sessions",
     "/remove", ["without X-SD-CSRF: 200", "changed all the same"]),
    ("the roster tells a question grade", "src/Classes/RosterCalls.php", "'own_settings' => $in ?", "'q_grade' => 4, 'own_settings' => $in ?", "{cid}/students",
     ["GET /teacher/classes/{cid}/students: as teacher: the reply tells the level", "names that no row lists: students.[].q_grade"]),
    ("a new call nobody has looked at", "src/System/routes.php", "return [", "return [\n    new Route('GET', '/me/friends', 'student', [Health::class, 'get']),", "/me/friends", ["GET /me/friends: NO ROW"]),
    ("an address in a child's own /me", "src/Auth/Me.php", "($user['role'] === 'student' ? []", "($user['role'] === 'student' ? ['email' => 'zibbet@home.example']", "GET /me",
     ["GET /me: as student: the reply (200) has the address zibbet@home.example"]),
    ("a call that is gone but still has a row", "src/Owner/routes.php", "new Route('GET', '/owner/flags', 'owner', [Switches::class, 'get']),", "", "/owner/flags", ["GET /owner/flags: has a row"]),
    ("a child of any class is found under one's own", "src/Core/Guard.php", "e.user_id = u.id AND e.class_id = ?", "e.user_id = u.id AND e.class_id <> ? - 1", "/students/{sid}/settings",
     ["{sid} = {student_other}: 409 not_in_class, must be 404"]),
    ("a wrong class id says that the class exists", "src/Core/Guard.php", "if ($class === null) {\n            throw ApiError::of('not_found');", "if ($class === null) {\n            throw ApiError::of($this->db->one('SELECT id FROM classes WHERE public_id = ?', [$cid]) ? 'forbidden' : 'not_found');",
     "/regenerate-code", ["{cid} = {b}: 403 forbidden, must be 404"]),
    # The three the review found missing.
    ("a class code from a child also takes another class's id", "src/Classes/JoinCalls.php", "$class = $db->one(\"SELECT * FROM classes WHERE join_code = ? AND status = 'active' FOR UPDATE\", [$code])",
     "$class = $db->one(\"SELECT * FROM classes WHERE public_id = ?\", [$call->body['class_id'] ?? '']) ?? $db->one(\"SELECT * FROM classes WHERE join_code = ? AND status = 'active' FOR UPDATE\", [$code])",
     "/me/class/join", ["POST /me/class/join: as student with", "class_id"]),
    ("the account's number in X-Request-Id", "src/Core/App.php", "$response->headers + ['X-Request-Id' => $id]", "$response->headers + ['X-Request-Id' => $id . '-' . ($line['user'] ?? 0)]",
     "GET /me/config", ["GET /me/config: as teacher: X-Request-Id is not 12 random signs", "the internal number 77"]),
    ("the account's number in a header of its own", "src/Settings/ConfigCall.php", "$tag = ['ETag' =>", "$tag = ['X-Player' => 'p' . $call->caller->userId, 'ETag' =>", "GET /me/config",
     ["a header nobody has looked at: x-player", "the internal number 7700021"]),
    ("a 500 that says what broke", "src/Core/App.php", "ApiError::of('server_error'))->response();\n            $line",
     "new ApiError(500, 'server_error', $e->getMessage() . ' in ' . $e->getFile()))->response();\n            $line", "/teacher/classes/{cid}/archive",
     ["POST /teacher/classes/{cid}/archive: when the database breaks", "is not the plain sentence"]),
    ("a 500 with a stack trace from one call only", "src/Classes/ClassCalls.php", "        $in = self::read($call, true);\n", "        try { $call->app->db->one('SELEC x'); } catch (\\Throwable $e) { return new Response(500, (string) $e); }\n        $in = self::read($call, true);\n",
     "POST /teacher/classes", ["the server broke", "something of the server's inside"]),
    # What the second review asked for: the whole gate, not only the calls. The fifth value names the test when it is not the calls' own.
    ("the card sheet shows the pictures of other classes' children", "src/Auth/RosterTeacher.php", "WHERE e.class_id = ? AND e.status = 'active' AND u.status = 'active' AND u.role = 'student'\" . ($userId", "WHERE (e.class_id = ? OR 1 = 1) AND e.status = 'active' AND u.status = 'active' AND u.role = 'student'\" . ($userId", "/roster/cards", ["the pictures of pictures_b", "\"Bumble Oak\" (pictures_a2)"]),
    ("login pictures in the class's export under another name", "bin/data/ClassData.php", "            // A child who is in the class: everything.",
     "            $w = $db->one('SELECT pin_pictures FROM roster_credentials WHERE user_id = ?', [$child['id']])['pin_pictures'] ?? null;\n"
     "            $out['sheet'][] = ['card' => \\SnowDay\\Auth\\Pictures::open($w, (int) $child['id'], \\SnowDay\\Core\\PrivateConfig::load(dirname(__DIR__, 2), ''))];\n            // A child who is in the class: everything.",
     "=delete_test.php", ["nor in the export of the class"]),
    ("the delete skips a table", "bin/data/ChildData.php", "            $db->run('DELETE FROM rate_limits WHERE bucket LIKE ?', [\"%:u$id\"]);\n", "", "=delete_test.php", ["searched every column of every table"]),
    ("a nightly step is left out in silence", "bin/data/Nightly.php", "'crash reports' => 'errors', ", "", "=nightly_test.php", ["every step ran", "crash reports after 30 days"]),
    ("a nightly step says ok and does nothing", "bin/data/Nightly.php", "['reports' => $this->drop('client_errors', 'last_at < ?', [$this->ago(self::ERROR_DAYS * 86400)])]", "['reports' => 0]", "=nightly_test.php", ["crash reports after 30 days"]),
    ("a restore opens the site too early", "bin/restore.sh", "{ print \"REPLACE INTO `app_kv` (k, v, updated_at) VALUES (\\047flag.maintenance\\047, \\047on\\047, UTC_TIMESTAMP());\"; flags = 0 }", "{ flags = 0 }",
     "=restore_check.py promise", ["the backup is put back"]),
    ("a restore opens the site before the deleting again", "bin/restore.sh", "again=(\"$php\"", "sql \"$name\" -e \"UPDATE app_kv SET v = 'off' WHERE k = 'flag.maintenance'\"; again=(\"$php\"",
     "=restore_check.py promise", ["the site never opened again"]),
    ("/health always says ok", "src/System/Health.php", "$ok = !array_diff($jobs, $fine);", "$ok = true;", "=health_test.php", ["neither job ever ran", "the backup 27 hours ago"]),
    ("exports are kept twice as long", "bin/data/Exports.php", "KEEP_DAYS = 30;", "KEEP_DAYS = 60;", "=nightly_test.php", ["exports after 30 days"]),
    ("the nightly job notes the time of a clock it did not believe", "bin/nightly.php", "$put('nightly.stopped', $why);", "$put('nightly.good', json_encode(Nightly::note($clock, $clock['db'])));", "=nightly_test.php", ["wrong run 2 in a row"]),
]

bad = 0
for what, file, old, new, only, words in [f for f in FAULTS if len(sys.argv) < 2 or sys.argv[1] in f[0]]:
    top = tempfile.mkdtemp(prefix="snowday-fault-")
    try:
        shutil.copytree(f"{ROOT}/server", f"{top}/server", ignore=shutil.ignore_patterns("__pycache__"))
        shutil.copytree(f"{ROOT}/api", f"{top}/api")
        path = f"{top}/server/{file}"
        text = open(path, encoding="utf-8").read()
        if text.count(old) != 1: sys.exit(f"{file}: the text to break is there {text.count(old)} times. Bring FAULTS up to date: {what}")
        with open(path, "w", encoding="utf-8") as fh: fh.write(text.replace(old, new))
        gate = f"{top}/server/tests/gate"
        if only.startswith("="):
            test, *more = only[1:].split()
            os.makedirs(f"{top}/legal"); shutil.copy(f"{ROOT}/legal/retention.html", f"{top}/legal/"); shutil.copytree(f"{ROOT}/teach", f"{top}/teach")
            run = [sys.executable if test.endswith(".py") else "php", f"{gate}/{test}", *more]
        else: run = ["php", f"{gate}/refusal_test.php", f"--only={only}"]
        r = subprocess.run(run, capture_output=True, text=True)
        fails = "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL"))
        seen = r.returncode == 1 and all(w in fails for w in words)
        bad += not seen
        print(("caught  " if seen else "MISSED  ") + what, flush=True)
        for w in words:
            line = next((l for l in fails.splitlines() if w in l), None)
            print("        " + (line[:230] if line else f"nothing says: {w}\n{fails[:1500]}{r.stderr[:500]}"))
    finally:
        shutil.rmtree(top, ignore_errors=True)
print(f"\n{bad} of {len(FAULTS)} faults were MISSED" if bad else f"\nall {len(FAULTS)} planted faults were caught")
sys.exit(1 if bad else 0)
