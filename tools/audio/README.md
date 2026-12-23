# Voice clip cutter

Turns the long recordings from `RnD/23-phoneme-recording-plan.md` into one clip per sound, and makes a page to listen
to them. Needs only Python 3.12 or newer. **Recordings and clips never go into this repository (it is public)**; the
tool refuses to write into a git folder.

Everything lives in the audio inbox, `/run/media/superinodez/SSD1/snow-day/audio-inbox/`. Clips land in its `cut/` folder.

## The four steps

```
python3 tools/audio/cut_clips.py --check /path/to/test.wav     # 1. before recording: is the set-up good?
python3 tools/audio/cut_clips.py                               # 2. cut everything in the inbox
xdg-open /run/media/superinodez/SSD1/snow-day/audio-inbox/cut/review.html   # 3. listen, mark, "Save my marks"
python3 tools/audio/cut_clips.py --marks ~/Downloads/marks.json             # 4. apply the marks
```

1. **Check.** Record about ten seconds: "mmmm", "ssss", "apple", a sharp "BAT!", then 5 seconds of silence. Export it as
   WAV. The tool says `good`, `hmm` or `FIX` for format, room noise, loudness, distortion, hum and echo (echo is a guess).
2. **Cut.** Reads `partA...wav`, `partB...wav`, `partC...wav`, `partD...wav` and `room-tone.wav`, also inside a subfolder.
   A file with a single item may be called `A13.wav`. Ten minutes of recording take a minute or so.
3. **Review page.** Works by double-click in Chrome. For another PC, copy the whole `cut` folder, not only the page.
4. **Marks.** Applies the chosen takes and prints a re-recording sheet for everything marked Redo. Give `--marks` every
   time you cut again; without it the tool goes back to its own choices.

Exit code: 0 good, 1 could not run (the message says why), 2 finished but a person must look.

## When the count does not fit

One cough, or one "again", and the number of sounds no longer matches the plan. The tool then marks those items
**NOT SURE**, writes no final clip for them, and shows its best guess. Two ways to settle it:

- **By ear (easiest).** On the review page, play the item. If it is right, press OK. Then step 4.
- **With a fix file.** The bottom of the review page and `cut/report.txt` list every utterance with its number.
  Write `fix.txt` in the audio inbox and cut again. `cut/fix-suggested.txt` is a ready-made start.

```
[partA]                        # which recording (the start of its name is enough)
drop 14                        # not an item: a cough, "again", a false start. Also: drop 14, 20-23
20-22 are A5                   # these utterances are the takes of A5
join 7-8                       # one sound that was split in two
keep 31                        # a very faint sound that was ignored
skip A7                        # A7 is not in this recording
accept                         # all guesses for this file are right
gap 0.3                        # split at shorter pauses (normal 0.45 s). This changes the numbers.

[redo-1]                       # any other recording: say what it holds, in the order spoken
contains A4 A9 B3              # ranges work too: contains A1-A13
```

A recording with `contains` (a redo) replaces the same items from the long files.

## What it does to the sound

- Finds sounds against the room's own noise, measured second by second, in the full band and in the hissy top. Reaches
  back and forward for as long as anything is above the room, then leaves 50 ms before and after with 8 ms fades.
- Suggests the best take: not clipped, complete, typical in length and loudness, quiet around it, no added voice.
- Removes DC and rumble (70 Hz high-pass). No noise gate, no compressor, no noise reduction.
- Levels every clip to -20 dBFS RMS over its sounding part, with no peak above -1 dBFS. Very short sounds may be raised
  at most 6 dB more than usual and long ones 18 dB, and room noise never above -40 dBFS. The report names every clip
  that met a limit.

**It cannot tell whether a sound is the right sound.** Hints such as "a vowel may have been added" come from length and
voice buzz only. Ears decide.

## Files in `cut/`

`A1.wav` ... the final clips (mono, 16-bit, 44.1 kHz: the masters) | `takes/` every take | `pieces/` every utterance of a
recording that did not fit | `report.txt`, `report.json` | `review.html` | `redo-sheet.txt` | `fix-suggested.txt`

## Next step: small files for the game

There is no encoder on the build PC. On a machine with ffmpeg, or in CI, for each approved clip:

```
ffmpeg -i A1.wav -c:a libopus -b:a 48k A1.webm
ffmpeg -i A1.wav -c:a libmp3lame -q:a 4 A1.mp3        # for browsers without Opus
```

Keep the WAV files as masters. Use only clips whose `status` in `report.json` is `approved`. A CI job would have to
fetch the masters from somewhere private: they must not be committed.

## Tests

`python3 tools/test_cut_clips.py` makes its own fake recordings. `--demo DIR` writes a small fake inbox to look at.
