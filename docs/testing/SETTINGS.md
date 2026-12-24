# Every teacher setting changes the game

A teacher must never press a control that does nothing. Three things keep it so:

- **The list:** `server/config/settings.php` names every setting. The teacher pages draw their controls from it.
- **The table:** `C.TABLE` in `js/core/sync.js` says, for each setting, where the game keeps it and who reads it there. The game fills
  that in when a child signs in, and again when the teacher changes something: it looks once a minute (and at each sync), and takes the
  change in when the child is in town with no question, lesson or Map open. A round or a question that has begun goes on as it was.
- **The test:** `python3 tools/test_settings_reach.py` (every night in `.github/workflows/nightly.yml`; it needs the local server, see its first
  lines). It reads the controls from the real teacher page, changes each one with the page's own call, and watches a signed-in child's game.
  It fails when a control is on the page that is neither checked there nor hidden. `tests/teacher_settings.test.mjs` compares the list with the
  table in `npm test`.

A setting that the game cannot obey yet has `hidden` and the reason in `server/config/settings.php`. No teacher page and no step of the guided
tour shows it. Whoever builds the feature takes `hidden` away, adds the line to the table and a check to the test.

The child's own setting beats the class's, and the class's beats the usual one; the server works that out. On a signed-in child's computer the
game's old settings panel does not open. Guests play as before, with the panel.
