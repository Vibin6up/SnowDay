# Snow Day

A winter town with browser mini-games for grades 1 to 5: math and reading questions inside snowball fights, sledding,
fishing, cocoa stands and more. Plain HTML, CSS and JavaScript with three.js r128. No build step, no ES modules.
Players are saved in the browser.

All rights reserved: see [LICENSE](LICENSE). Libraries and fonts: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
Where the project stands: [docs/STATUS.md](docs/STATUS.md).

## Run
```
python3 tools/serve.py          # then open http://127.0.0.1:8123/
```

## Test
```
python3 tools/shot.py steps.json                                  # drive the game in headless Chrome or Firefox
```
`shot.py` needs Python with `requests` and a browser driver; the step format is in its docstring. It can exit 0 even
when the page logs `console.error`, so read its output.

`tools/check_skills.mjs` (question generator self-check) is currently broken: it stops with
`window.addEventListener is not a function`. The test harness (package F-02) will replace it.

## Build and release
```
python3 tools/make_web.py       # -> dist/snowday/ and dist/snowday-web.zip
```
The build turns the testing cheat off, loads three.js from the site itself, adds `.htaccess` and the licence files,
and asks search engines not to index the game (`--index` allows it, `--cheats` keeps the cheat).
To release, unzip `snowday-web.zip` into the web host's folder so that `index.html` sits where the game should open.

## Folders
| Folder | What is in it |
|---|---|
| `index.html`, `css/`, `js/` | The game: `js/core` (engine, UI, town, saves, audio), `js/games` (one file per game), `js/skills` (questions) |
| `lib/` | three.js and GLTFLoader |
| `assets/` | Fonts, 3D models, textures and recorded voice clips |
| `tools/` | Local server, browser driver, site builder and asset generators |
| `shots/` | Screenshots (`shots/review/` is not committed) |
| `RnD/` | Audits and the development plan |
| `docs/` | Current status; `docs/history/` holds old design notes and reviews |

## Large files
Files over 1 MB in the repository:
- `RnD/prototypes/15-art-pipeline/style-options.png`
- `docs/history/DESIGN_v2.md.docx`

Git history also still holds the removed on-device voice model and its engines; the history has not been rewritten.
