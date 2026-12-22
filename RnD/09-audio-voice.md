# Audio and read-aloud voice: audit and improvement plan

## Summary
- The game has a real audio engine (35 shared effects, 6 generative music moods, ambience, rides, jingles, ducking) with nothing to download. The structure is worth keeping; the sound itself is thin, uneven in level, and partly broken.
- **On the live site no question is ever read by a recorded voice**: 0 of 116 sampled question stems match a clip. Every question falls to whatever voice the Chromebook has.
- **The neural voice would not have worked on Chromebooks anyway.** It runs on the page's main thread: one sentence froze the page 1.8 s on this desktop and 7.0 s with a 4x slow-down.
- **It also reads big numbers wrong**: "17,336" becomes "seventeen,three hundred thirty six".
- **Voice recommendation:** render question speech ahead of time on our own PC (Kokoro `af_heart`, Apache-2.0), store it as small Opus files on the existing host, and let each device download only the clips it plays: roughly 20-35 KB per question, about 1 MB for a 40-question day (estimates).
- **The 206 recorded clips were made with `edge-tts`**, an unofficial route to Microsoft's voices with no clear right to redistribute, and they sit in a public repo. Re-record them.
- **Real bugs:** loud clicks up to about 18 dB above the sound they belong to (AUD-01); muting music and effects also stops questions being read (AUD-02).
- **Balance:** voice -13.6 LUFS, music -35 to -40 LUFS, footsteps -52. Music is mostly below 300 Hz, which small speakers barely play.
- **Jingles:** 10 porches at once measured 8 dB louder than one. Neighborhoods need a one-at-a-time rule before launch.

## How it was measured
- Headless Chrome 159 through `tools/shot.py`. Effects were rendered with the game's own `SD.A.renderSfx` / `renderMood` at the default volumes, then analysed.
- LUFS uses the BS.1770 weighting. "Max-M" is the loudest 0.4 s window, so it **under-reads very short sounds** (taps, steps); compare those by peak.
- "Small speaker" means the same render through a 400 Hz high-pass. It is a stand-in, not a measured Chromebook speaker.
- The machine was busy (load average about 46 on 32 threads), so **CPU and synthesis times are pessimistic for this PC**. No Chromebook was tested and nobody listened to anything.

## How it works today
| Piece | Where | Notes |
|---|---|---|
| Mixer | `audio.js` 54-71 | effects, music, voice → master (0.45) → compressor (-16 dB, 3:1) → limiter (-2 dB, 20:1). Effects and music feed one 1.8 s stereo convolution reverb |
| Effects | `audio.js` 190-543 | 35 functions building oscillators and noise per play |
| Music | `audio.js` 569-760 | 6 moods, notes chosen at random over a fixed chord loop; scheduled by a 100 ms timer with 0.35 s look-ahead |
| Continuous sounds | `audio.js` 855-1160 | snowmobile, skates, skis, snowboard, reindeer, wind, fireplace, inflatable fan |
| Jingle player | `audio.js` 1163-1242 | one jingle at a time, on the **effects** bus |
| Read-aloud router | `audio.js` `A.say` | exact-text clip → neural (if installed) → browser `speechSynthesis` |
| Clips and neural | `tts.js`, `g2p.js`, `lib/espeak`, `lib/ort*` | Piper `en_US-kristin-medium`, eSpeak phonemes |
| Voice **input** | `voice.js` | Web Speech recognition for choosing answers; not a speech output file |
| Sound popover | `index.html` 78-111, `ui.js` 185-405 | Music, Effects, Voice picker. No voice volume |

**Assets**
| Item | Size |
|---|---|
| Recorded clips: 206 MP3, 48 kbps mono, 617 s, 6,865 characters, 170 distinct phrases | about 3.6 MB |
| Clip groups: games 77, ui 35, emotes 32, cocoa 24, town 17, snowball 16, narrator 5 | |
| Piper model | 63.5 MB |
| ONNX Runtime: `ort.min.js` 0.54 MB, SIMD wasm 10.6 MB, plain wasm 9.8 MB (a browser loads one of the two) | 20.9 MB |
| eSpeak NG (data 0.88 MB, wasm 0.31 MB) | about 1.3 MB |
| Live build folder `dist/snowday` / its zip | 11 MB / 5.3 MB |

### Effects: measured
Peak dBFS / max-M LUFS / active seconds / spectral centroid Hz / sources started.

| Sound | Peak | Max-M | s | Hz | Src | Sound | Peak | Max-M | s | Hz | Src |
|---|---|---|---|---|---|---|---|---|---|---|---|
| tap | -27.7 | -47.1 | .04 | 953 | 2 | right | -14.2 | -24.5 | .68 | 1027 | 12 |
| wrong | -21.3 | -33.7 | .48 | 348 | 2 | coin | -26.7 | -34.7 | .45 | 1928 | 10 |
| buy | -13.7 | -22.4 | .89 | 2838 | 21 | cheer | -15.6 | -23.9 | 1.29 | 1367 | 31 |
| win | -16.6 | -24.3 | 1.02 | 1297 | 12 | goldenFlake | -19.9 | -26.3 | .80 | 2007 | 19 |
| giftOpen | -19.4 | -28.3 | .63 | 1237 | 17 | santaFlyover | -19.4* | -28.3 | .76 | 1786 | 32 |
| sparkle | -23.2 | -29.6 | .56 | 3498 | 10 | jingle (sleigh) | -24.4 | -31.5 | .54 | 5118 | 21 |
| ding | -22.2 | -27.7 | .74 | 1443 | 3 | chime | -21.6 | -29.4 | .72 | 1490 | 4 |
| lodgeDoor | -21.4 | -30.3 | .53 | 2980 | 18 | squallStart | -22.1 | -29.7 | .93 | 4100 | 14 |
| boost | -25.8 | -33.7 | .60 | 1618 | 4 | buzzer | -20.0 | -33.5 | .61 | 342 | 4 |
| splash | -19.4 | -32.4 | .31 | 3719 | 7 | bump | -18.4 | -33.2 | .36 | 130 | 2 |
| splat | -20.0 | -36.2 | .14 | 459 | 5 | whoosh | -22.8 | -38.0 | .21 | 7826 | 2 |
| crunch | -24.6 | -41.8 | .19 | 2770 | 5 | snowPack | -29.5 | -48.9 | .12 | 4842 | 5 |
| pour | -28.3 | -40.2 | .45 | 456 | 6 | marshmallow | -23.9 | -41.8 | .27 | 355 | 2 |
| pop | -22.2 | -39.9 | .07 | 512 | 2 | clap | -22.2 | -42.7 | .44 | 677 | 8 |
| reelTick | -28.0 | -51.4 | .02 | 1830 | 2 | tick | -29.9 | -49.6 | .04 | 1518 | 2 |
| step snow | -34.4 | -52.2 | .06 | 7764 | 4 | step ice | -30.8 | -49.4 | .04 | 5462 | 3 |
| step wood | -27.8 | -47.3 | .09 | 163 | 3 | step road | -28.8 | -49.5 | .06 | 422 | 3 |
| jump | -21.4 | -39.7 | .12 | 333 | 4 | jump reindeer | -3.0* | -33.5 | .14 | 5082 | 11 |
| land snow | -21.3 | -37.5 | .10 | 188 | 4 | land ice | -5.4* | -38.1 | .04 | 6943 | 4 |
| land wood | -23.8 | -41.4 | .24 | 144 | 3 | combo 1 / 5 / 12 | -22.7 | -34 / -32 / -30 | .4 | 638-3183 | 4-6 |
| listenStart | -23.2 | -34.6 | .37 | 860 | 4 | listenHeard | -28.1 | -37.7 | .47 | 1158 | 2 |
| scanTick | -36.7 | -57.7 | .03 | 440 | 1 | emote dance | -1.4* | -30.8 | .50 | 2971 | 12 |

- \* = click bug, AUD-01. santaFlyover was clean at 44.1 kHz but clicked in 5 of 5 plays at 48 kHz.
- Other emotes: max-M -28 to -39. Twelve pets: -31 to -40, except the reindeer, which clicks at a peak of -5.7.
- **No sustained clipping and no meaningful DC offset** in any effect. Six big effects at once: peak -7.7, max-M -15.5.

### Music: measured
| Mood | Used for | Key, tempo | Chord loop | LUFS | Small speaker | Energy below 300 Hz |
|---|---|---|---|---|---|---|
| cozy | title, town, lodge, closet, **skating, delivery, bakery** | F, 80 | 8 bars, 24 s | -36.6 | -39.4 | 71% |
| sled | sled | D, 138 | 4 bars, 7 s | -35.6 | -39.3 | 79% |
| cocoa | cocoa | B flat, 96 | 4 bars, 10 s | -35.7 | -42.4 | 86% |
| fishing | fishing | C, 64 | 8 bars, 30 s | -37.5 | -42.5 | 84% |
| snowball | snowball | G, 120 | 4 bars, 8 s | -39.3 | -43.0 | 67% |
| snowman | snowman | E flat, 104 | 4 bars, 9 s | -40.1 | -43.5 | 71% |

The melody comes from two random one-bar motifs, each redrawn with 60% chance every 8 bars. Layers: pad, bass, shaker, brush, ornaments, melody. The Studio silences music. No track reacts to play, time of day or place.

### Other levels
| Source | Level |
|---|---|
| Recorded clips as files | about -17 LUFS median, range -20 to -14.9; well matched |
| A clip through the voice bus | -13.6 LUFS, peak -3.1 |
| Wind at 0.9 / fireplace at 0.65 (effects bus, before master) | -41.3 / -47.2 LUFS |
| Porch jingle at full level (effects bus, before master) | -21.9 to -24.4 LUFS |

### Per-game sound map
| Place | Has | Missing |
|---|---|---|
| **Town** | steps by surface (snow, road, wood, ice), jump, land, rides, fireplace near the fire pit and lodge, wind **only in a squall**, Santa, gifts, bell, pets, emotes, own jingle, inflatable fan | calm-day air, birds, distant voices, sound from game entrances, evening change, creek and pond, other kids' steps, house doors |
| **Lodge** | door chime, fireplace, wood steps | room tone, shop music, per-item try-on sounds |
| **Shop and closet** | tap, buy, sparkle, "wrong" when short of coins | cloth, hat, boot and pet-specific sounds; a soft "not enough yet" |
| **Bakery** | pour, pop, right, combo, whoosh, jingle, cheer, win, quiet fire | own music, oven door and ding, piping, sprinkles, box and ribbon |
| **Cocoa** | pour, marshmallow, coin, tick, combo, cheer, thank-you voices | shop bell, mug set-down, sips, counting pitch, queue murmur |
| **Delivery** | engine, wind, boost, jingle, ding, combo, packing | own music, doorbell or mailbox, crates, drift, checkpoint |
| **Fishing** | splash, reel ticks, bump, boost, golden fish, combo | line tension, ice creaks, under-ice bubbles, fish size |
| **Skating** | blade glide, jingle, combo, crunch, win | own music, spin whirl, blade stop, gate chime |
| **Sled** | glide, wind, jump, land, flakes, crunch, boost, countdown | speed layer, near-miss, small-jump variety, finish crowd |
| **Snowball** | packing, throw, splat, wall, combos, tick, buzzer, voices | distance on throws and hits, incoming warning from a side, bonus-round music |
| **Snowman** | packing, crunch by distance rolled, stack combo, camera | pitch by ball size, part-specific sounds, hat "ta-da" |
| **Studio** | five instruments, percussion, preview | drums, metronome, count-in |
| **Question card** | right, wrong, tap | card open, hint, retry encouragement, lesson steps |

## Findings: bugs

### AUD-01 Some sounds contain a loud click
- Type: bug - Priority: **P1**
- Evidence: single-sample spikes of up to 0.84 of full scale. Clicking plays out of 5 at 48 kHz: dance emote 5 (peak -1.6 dBFS), reindeer pet 5 (-1.3), Santa 5 (-2.0), splash 4 (-22). At 44.1 kHz also ice landing 4 (-4.4) and reindeer jump 4 (-5.7).
- Cause, confirmed by a controlled test: `nz()` (`audio.js` 142-148) creates a gain node, which starts at 1.0, and schedules the real level for time `t`. When `t` falls between samples, one sample of raw noise passes at full level. The same burst measured a median peak of -7.1 dBFS as written and -30.2 with the gain preset to 0.
- Proposal: `g.gain.value = 0` right after `createGain()` in `nz`, `env` users, `cheer`, the cat sound and `studio.js` `auditionNote`. Add a test that renders every sound at 44.1 and 48 kHz and fails on an isolated spike.
- Effort: S

### AUD-02 Muting music and effects also stops questions being read
- Type: bug / accessibility - Priority: **P1**
- Evidence: reproduced. With both muted and `readAloud` still true, `A.on` became false and `A.say("...")` returned 0. `syncOnState` ties `A.on` to the two buses, and `A.say` checks `A.on`. Blind and dyslexia modes force speech and are not affected.
- Problem: a teacher who wants a quiet room but read-aloud in headphones silently loses it.
- Proposal: `A.say` depends only on `readAloud` and a voice volume. "Mute everything" is a separate, clearly labelled button.
- Effort: S

### AUD-03 The neural voice misreads numbers with commas
- Type: bug - Priority: **P1** wherever `g2p.js` text is used, including any new render pipeline
- Evidence: `SD.G2P.normalize`: "1,234" → "one,two hundred thirty four"; "12,000 + 5" → "twelve,zero plus five". Of 29,000 sampled questions, 1,382 (4.8%) contain such a number in the stem, choices or explanation; these are the grade 4-5 large-number skills.
- Also wrong: "1000000" → "one zero zero zero..."; "3 1/2" → "three one half"; "2:05" → "two:five"; "3:00 PM" → "three:zero PM"; "6 cm", "3 in.", "12 ft²", "90°", "½" and the true minus sign "−" pass through unconverted. Most question text avoids these because the skills supply their own spoken form.
- Proposal: one shared `speakable(text)` with a table of at least 60 test cases, used by every voice route.
- Effort: S

### AUD-04 The neural voice freezes the game
- Type: perf - Priority: **P0 if that build is ever shipped**; not live today
- Evidence: `wasm.proxy = false`, one thread (`tts.js` `configureOrt`). Longest main-thread block equals the synthesis time: about 1.8 s for 4 s of speech here, 7.0 s for 3.9 s of speech at 4x throttling. Music look-ahead is 0.35 s, so music stops as well.
- Also: the next sentence is only synthesized after the previous one finishes, so each full stop adds the same gap. The first lines use the browser voice while the model loads, so the reader changes voice mid-session.
- Proposal: drop it from the product (see the voice decision). If kept as an option, run it in a Worker with one sentence of look-ahead.
- Effort: S to remove, M to move to a Worker

### AUD-05 Speech has no priorities; the newest line always wins
- Type: bug / architecture - Priority: **P1**
- Evidence: `A.say` and `A.playVoiceClip` both cancel whatever is playing. An achievement line fires from `Q.record` (`achievements.js` 324) and is cut at once by the answer feedback, or cuts another line. Emotes, thank-yous and banners can cut a question. The snowball opponent is the only caller that checks `isSpeaking` first.
- Proposal: a queue with four levels: question and its answer > lesson and feedback > banner > character chatter. Lower levels wait up to 1.5 s, then drop. A question can only be stopped by the kid answering, replaying or leaving.
- Effort: M

### AUD-06 Sled and Delivery only wait for the browser voice
- Type: bug - Priority: P1
- Evidence: `sled.js` 1496 and `delivery.js` 1603 read the choices when `!speechSynthesis.speaking`. Clips and neural speech never set that flag, so choices would start immediately and cut the stem. Confirmed in code; my live test ran too slowly in software rendering to show it.
- Proposal: use `A.isSpeaking()` / the AUD-05 queue. **This must be fixed before pre-rendered voice ships.** - Effort: S

### AUD-07 Sled and Delivery speak raw answer text
- Type: bug - Priority: P1
- Evidence: `sled.js` 1195 and `delivery.js` build "red: 3/4" from `gates[i].text`, skipping `Q.choiceSay`. Fractions, money and times are left to the browser's guess.
- Proposal: build all speech from one `Q.speechFor(q)`. This also fixes Cocoa reading answers it must keep silent (`05` GC-02). - Effort: S

### AUD-08 The Speed setting does not affect recorded clips
- Type: bug - Priority: P2
- Evidence: `clipRate = opts.rate ? ... : 1`; the saved `speechRate` is never passed. Where a rate is passed, `playbackRate` also shifts the pitch.
- Proposal: pitch-preserving playback through an `<audio>` element (`preservesPitch`), or render a slow version of question clips. - Effort: S-M

### AUD-09 Emote sounds are doubled or generic
- Type: bug / audio - Priority: P2
- Evidence: the clap emote plays `sfx.clap` in `kid.emote` and again through `sfx.emote("clap")` (`town.js` 4531). Nine of 16 emotes (spin, backflip, juggle, waddle, robot, oops, sad, throw, frostcomet) fall through to the "wave" chime.
- Proposal: play once; give each its own sound; with several kids present, others' emotes play quietly and without the voice line. - Effort: S

### AUD-10 Jingle notes can vanish
- Type: bug - Priority: P2
- Evidence: `pjPlayStep` returns when `busy(t) >= CAP + 4` (11), counted together with music notes. A five-note chord with a bell uses six.
- Proposal: a separate voice budget for jingles. - Effort: S

### AUD-11 Muting Effects silences the Beat Studio
- Type: bug / UX - Priority: P1
- Evidence: jingles and `auditionNote` need `A.live()`, which is false when Effects are off. Nothing on screen explains it.
- Proposal: give jingles their own bus; in the Studio, show a "Sound is off - turn on" button. - Effort: S

### AUD-12 Browser recovery gaps
- Type: bug - Priority: P2
- Evidence: the visibility handler resumes only a `suspended` context, not iOS's `interrupted` state (behaviour on a real iPad unverified). If a clip falls back to an `<audio>` element it bypasses the mixer.
- Proposal: resume on any non-running state at the next tap; route all playback through the mixer. - Effort: S

### AUD-13 Clip memory and caching
- Type: perf - Priority: P2
- Evidence: up to 160 decoded clips are kept; a 1.9 s clip takes 0.36 MB and a 6.6 s one 1.27 MB, so about 90 MB in the worst case. MP3s are cached for 30 days under fixed names, so a re-recorded line can stay stale for a month.
- Proposal: limit by memory (12 MB), and name files by content hash. - Effort: S

## Findings: quality and mix

### AUD-14 The mix is far out of balance
- Type: audio - Priority: **P1**
- Evidence: voice -13.6 LUFS against music at -35.6 to -40.1, a gap of 22-26 LU. Ducking then takes music down another 14 dB, so it effectively disappears and returns. Effects span more than 25 LU between purchase and footstep. The browser voice bypasses the mixer entirely.
- Proposal, integrated loudness for beds and max-M for effects:

| Bus | Target |
|---|---|
| Question voice | -18 LUFS |
| Character voices | -21 |
| Reward effects | -22 to -24 max-M |
| Common effects (coin, tap, pop) | -28 to -32 max-M |
| Footsteps | peak -26 to -28 dBFS |
| Music / ducked | -27 / -35 |
| Ambience | -36 |
| Master ceiling | -2 dBFS |

- Effort: M - Depends on: AUD-29

### AUD-15 Much of the sound sits where small speakers cannot play it
- Type: audio - Priority: **P1**
- Evidence: 67-86% of music energy is below 300 Hz. Through the 400 Hz high-pass, `bump` falls from -33 to -55, landing on snow from -38 to -49, the bear from -35 to -47.
- Proposal: put melody and rhythm between 500 Hz and 4 kHz, add upper harmonics to thuds, high-pass music at 120 Hz. Check on one of Michael's three Chromebooks. - Effort: M

### AUD-16 It reads as pleasant beeps, not a place
- Type: audio - Priority: P1
- Evidence: nearly every reward is a sine-based bell with small pitch variation of 1-6%. Coin, combo, chime, ding, sparkle, gift and win share one timbre, so they do not tell a kid *what* happened.
- Proposal: a small set of real materials: felt, wood, snow, glass, brass bell, mug. See the audio direction below. - Effort: L

### AUD-17 Repetition fatigue
- Type: audio - Priority: P1
- Evidence: a coin varies by 1.5% in pitch only; footsteps repeat about every third of a second; `sparkle` and `jingle` are each used as the generic reward in most games.
- Proposal: 4-6 variants per common sound with no immediate repeat, coins rising in pitch within a 1.5 s run then resting, and a per-sound cooldown. - Effort: M

### AUD-18 Three of nine games have no music of their own; none adapts
- Type: audio - Priority: P1
- Evidence: skating, delivery and bakery measured on "cozy". Random melodies never form a tune a kid could hum.
- Proposal: a composed main theme and per-game variations with 2-3 intensity layers. - Effort: L

### AUD-19 The town is silent on a calm day
- Type: audio - Priority: P1
- Evidence: 4 s of idle town on the effects bus captured digital silence. Wind is used only in a squall; no panning by world position anywhere.
- Proposal: a quiet air bed, occasional birds and distant sleigh bells, a sparser, warmer mix in the evening, and soft positioned loops at each game entrance. Use simple left-right pan and distance volume, not HRTF. - Effort: M

### AUD-20 The reverb is the most expensive part
- Type: perf - Priority: P2
- Evidence: rendering 6 s of the sled mood used about 12% of one core here; without the reverb 7%. Cozy: 11% → 4%. Contended machine, so treat as ratios.
- Proposal: a 0.7 s mono reverb, off on the low quality tier. - Effort: S

### AUD-21 No leak found
- Type: perf - Priority: none (positive result)
- Evidence: across town, sled, skating, delivery and bakery, 685 sources were started; live sources stayed at 11-19 and peaked at 47. - Proposal: keep a test for this; cap total voices at 32. - Effort: S

### AUD-22 Classroom controls
- Type: UX - Priority: P1
- Evidence: volume is a device setting shared by every child on that Chromebook; the teacher has no class-wide control.
- Proposal: save volumes per student; dashboard control "Class sound: all / voice only / silent", which kids cannot override while it is on; a default of about 60%. - Effort: M - Depends on: accounts and realtime (11, 12)

### AUD-23 Sound settings kids can find
- Type: UX - Priority: P2 (see `03` UI-42)
- Proposal: three big rows (Music, Sounds, Reader) with 5 steps and a picture each, a **Reader volume**, turtle/rabbit speed, and one "Quiet" button. Hide the technical voice list from kids. - Effort: S-M

### AUD-24 Captions cover few sounds
- Type: accessibility - Priority: P1
- Evidence: 10 shared effects have a caption cue, plus the question feedback, the squall and Santa; the caption pill is `aria-hidden` and shows one message at a time. Spoken lines, jingles, the bite in fishing, buzzers and incoming throws have none in `CUES`.
- Proposal: every audio event declares a caption and an on-screen equivalent, and the build fails if a gameplay-critical one lacks it. Speech captions show the spoken words. - Effort: M

### AUD-25 Sensory Calm is only quieter effects
- Type: accessibility - Priority: P2
- Evidence: it scales the effects bus by 0.6; music, voice and jingles are unchanged.
- Proposal: also remove sudden sounds (buzzer, crowd cheer), soften attacks, hold one calm music layer, and turn off other kids' jingles. - Effort: S

### AUD-26 Voice answers may send a child's speech to Google
- Type: privacy - Priority: P1 to decide
- Evidence: `voice.js` uses `webkitSpeechRecognition`. Chrome normally sends that audio to a Google service; I did not verify the behaviour on managed Chromebooks. It is off unless a teacher enables voice input for a student.
- Proposal: keep off by default, tell the teacher plainly when enabling it, and use on-device recognition where the browser offers it. - Effort: S

### AUD-27 Licences need cleaning up
- Type: content / legal - Priority: **P1**
- Evidence and proposal: see "Licence check" below. The repo has no LICENSE or NOTICE file. - Effort: S for the files, M with AUD-28

## Read-aloud: decision

### What kids hear today
| Case | Live site | Full 96 MB build |
|---|---|---|
| Fixed lines (170 phrases) | recorded clip | recorded clip |
| Any question, choices, explanation, item name | browser voice | browser voice until the model loads, then Piper |
| Clip missing or offline | browser voice | Piper or browser voice |

**The browser voice on a Chromebook.** ChromeOS has a built-in Google speech engine plus eSpeak. Google's help pages describe natural voices that work online and send the selected text to Google, and downloadable voice packs; an Oregon school guide says packs are reset by ChromeOS updates and must be reinstalled. So quality can differ from one Chromebook to the next. Those pages describe Select-to-speak: **which voices a web page gets, their names, their offline behaviour and how they sound are all unverified.** Michael can check in two minutes on a school Chromebook with the sound popover's voice arrows.

**Latency**
| Route | Question shown → speech |
|---|---|
| Browser voice | 40 ms fixed delay plus the engine (not measurable here: headless has 0 voices) |
| Clip | 10-31 ms fetch on localhost + 8-16 ms decode; network time on top |
| Neural | 1.8 s per sentence here, 7 s at 4x throttling, after a 3.4 s model load from local disk |

**Highlighting:** when choices are long, each is lit while it is read. There is no word highlighting. **Interruption:** answering stops speech immediately, which is right; everything else is AUD-05.

**Homographs.** In 18,118 sampled question-and-choice texts these words appear: use 430, read 166, close 155, wind 123, live 69, present 49, lead 15, minute 8, bow 7. Many uses are harmless. A pre-render pipeline can carry a pronunciation override per item; a browser voice cannot.

**Answer leaks.** Spelling and homophone items already stay silent on choices. Remaining gaps are Cocoa (`05` GC-02) and any text route that bypasses `Q.speechParts`.

### How much there is to say
500 draws for each of 116 skill-grade pairs:

| Text | Distinct | Characters | Notes |
|---|---|---|---|
| Stems | 16,876 | 924,192 | math averages 31 characters, ELA 79 |
| Choices | 12,771 | 90,358 | mostly numbers and single words |
| Explanations | 15,740 | 1,324,447 | math averages 75 |
| Lessons (`standards_lessons.js`) | about 755 strings | about 45,000 | counted by pattern, approximate |

- About half the skill-grades (56) are effectively complete at 500 draws. The rest keep producing new text; multi-digit arithmetic is practically unlimited.
- Opus at a 24 kbps setting measured 21.3 kbps on 60 of our clips: **2,663 bytes per second**. (16k: 1,828. 32k: 3,532. Today's MP3s: 6,000.)
- At 13 characters per second (Kristin measured 13.4-17.4 on plain sentences), stems are about 20 h and 190 MB, explanations 28 h and 270 MB, and choices about 30 MB at a guess of 0.9 s each. **All sampled text: roughly 50 hours and 0.5 GB on the server.** The host has 20 GB.

### Options
Quality order is my judgement from published grades and design, not from listening.

| Option | Quality | Kid downloads | Cost | Verdict |
|---|---|---|---|---|
| **A. Pre-rendered questions, fetched one at a time** | best, and identical on every device | about 20-35 KB per question | free to render locally, or see below | **Choose** |
| B. Template + number clips stitched | good, slightly choppy | small | free | Use for numbers outside the bank |
| C. Neural model on the device | good to very good | 25-90 MB | free, but heavy on CPU | Reject for Chromebooks |
| D. Server speech on demand | very good | small | per character; shared PHP hosting cannot run a model | Only as a render-time tool |
| E. Browser voice only | varies by device | 0 | free | Last fallback |

**Small models checked for C**
| Model | Size | Licence |
|---|---|---|
| Piper medium (ours) | 63.5 MB + about 12 MB of engine | voice data public domain |
| Piper low / x-low | 16 kHz; sizes not checked | per voice |
| Piper int8 | roughly a quarter, unverified; quality loss untested | same |
| Kokoro-82M int8 / mixed | 92.4 / 86 MB | Apache-2.0 |
| Kitten TTS nano int8 | 25 MB per its README; other sources disagree | sources conflict, unverified |

Kokoro is larger than Piper, so I expect it to be slower on a Celeron; I did not benchmark it. Its published grades put `af_heart` at A and `af_bella` at A-. The American male voices reach C+ at best.

**Paid render, one time, for all 2.34 M sampled characters** (Google's price page): WaveNet $4 per million with 4 million free a month, so about $0; Neural2 about $21; Chirp 3 HD about $40, each after its first free million. Only fixed game text would be sent, never anything about a child. Rights to redistribute the audio must be checked first. Azure's page did not show prices.

### Recommendation
1. **One narrator everywhere:** Kokoro `af_heart`, rendered on this PC (it has an RTX 3090). Use a second and third voice for characters. Before the full run, Michael picks from 10 sample lines in 3-4 voices.
2. **Make math finite.** Draw math items from a build-time bank of about 300 checked variants per skill, grade and level instead of unlimited random numbers. Kids will not notice, every item can be reviewed (D8), and every line can be recorded whole with natural rhythm.
3. **Stitch only what is left** (scores, coins, prices): numbers 0-999 plus "thousand", decimals and common fractions, in a mid-sentence and an end-of-sentence reading.
4. **Fetch lazily:** the current question plus the next one, then explanation audio only after a wrong answer.
5. **Fallback order:** clip → stitched → browser voice. If a stem has no clip, read stem and choices in the *same* browser voice rather than mixing readers.
6. **Remove** the Piper model, ONNX Runtime and eSpeak from the shipped game.

**Size budget**
| Item | Budget |
|---|---|
| First load (title, feedback, countdowns) | 150 KB |
| Per question: stem 6-16 KB, choices about 11 KB | about 20-30 KB, plus about 15 KB after a wrong answer |
| 40 questions a day | about 1 MB |
| Device cache | 40 MB, oldest dropped first |
| Server | 0.5-1.5 GB |

For comparison, 30 Chromebooks fetching the neural build is 2.9 GB; a day of clips for the same class is about 30-40 MB.

### Build pipeline
1. `tools/speech_export`: run the item bank in headless Chrome and list every spoken line with voice, speed and item id.
2. `speakable()` turns it into words (AUD-03), applying per-item pronunciation overrides.
3. Render locally, trim, set to -18 LUFS, encode Opus 24 kbps mono.
4. **Automatic check:** transcribe each clip with a local speech-recognition model and compare with the text. Flag mismatches, clipping, and unusual length. This replaces human listening under D8.
5. Name the file by a hash of voice + spoken text: `v/ab/abcdef12.ogg`. Re-running only renders what changed, and caching can be permanent.
6. Ship a small index per skill so the game never requests a missing file. Save word timings for highlighting; a timestamped Kokoro export exists, untested here.
7. Upload the audio to the host. **Do not commit it to GitHub.** Keep the script, text list and index there.
8. File count: roughly 45,000 at the sampled size. A third-party page gives Premium 400,000 files; unverified. If it is tight, pack about 50 clips per file and use range requests.

Opus in an Ogg file plays in Chrome. For older Safari, also export AAC or test CAF; I did not check current Safari support.

### AUD-28 Build the pre-rendered voice system
- Type: new feature - Priority: **P1**, the biggest audio win - Effort: L - Depends on: AUD-03, 05, 06, 07, the item bank (08)

### Licence check (not legal advice)
| Item | Status | Action |
|---|---|---|
| **206 clips from `edge-tts`** (Microsoft Ana, Andrew, Ava) | Unofficial access. Microsoft forum replies say no public terms grant commercial use and point to Azure; no binding statement found | Re-render all 206 in the new voices, delete the old ones. They remain in the public repo's git history |
| **eSpeak NG** (`lib/espeak`) | GPL-3.0. Shipping it can bring GPL duties for the combined work; how far that reaches a web game is a legal question | Remove from the shipped game |
| Piper engine | The active project is GPL-3.0; the older one was MIT. We ship only the model | Nothing to do once removed |
| Kristin voice | Model card: LibriVox recordings, public domain | Clean |
| ONNX Runtime | MIT by my knowledge; not re-checked | Remove, or add its notice |
| Kokoro-82M | Apache-2.0 per its model page | Keep the notice; confirm training-data terms |

Kokoro pipelines often use eSpeak as a helper. Running it on our PC and publishing only the audio is a different situation from shipping it, but confirm.

## Porch jingles and the Beat Studio

**Today.** Three warm-up questions unlock instruments; then an 8 or 16 step grid with five notes (C major pentatonic, C5-A5) and one bell row, at 88, 112 or 136 BPM. Saved as `{bpm, inst, root, steps[]}` in `porch.jingle`. In town it plays within 14 units of the player's own home, fading in fully by 4 units, and dims the music to 6%.

- **Size:** an 8-step pattern measured 100-103 bytes. A full 16-step one is under about 1 KB. Packed as bits (16 steps x 6 rows) it is 12 bytes plus a small header. It fits any database row or realtime message.
- **Musical safety:** scale lock, a fixed grid and one key mean nothing sounds wrong. Keep that.

### AUD-30 Jingles loop every two to four seconds, forever
- Type: audio - Priority: **P1**
- Evidence: steps are eighth notes, so 8 steps at 112 BPM last 2.1 s and 16 last 4.3 s. Standing at home means up to 28 repeats a minute.
- Proposal: play the jingle twice with an ending, then rest 20-30 s. Replay on the doorbell or on re-entering. - Effort: S

### AUD-31 Make every jingle sound arranged
- Type: new feature - Priority: P1
- Proposal: the kid writes the tune; the game adds a soft bass, light chords and an ending, all in the same key. Offer A and B parts (AABA, 8-16 s), a drum row, a second voice, swing, and an "echo my rhythm" helper. Cap a step at three melody notes. All instruments are leveled to match: today they span about 2.5 LU, which is already good. Unlocks become permanent (`05` GC-03, GC-33). - Effort: M-L

### AUD-32 Jingle rules for a 10-house neighborhood
- Type: new feature - Priority: **P1**, before multiplayer launch
- Evidence: the player supports one jingle and only the local kid's house. Simulated through the effects chain: 1 jingle -24.3 LUFS; 10 at full level -16.5, peak -2.0 dBFS; 10 at mixed tempos -17.2.
- Proposal:
  - **One jingle at a time.** The nearest house within 12 units wins; a new one takes over only when it is 3 units closer, with a 0.6 s crossfade at a bar line.
  - Level by distance: full within 4 units, silent at 12, with gentle left-right pan.
  - Music ducks to about 35%, not 6%, and only while a jingle plays.
  - After two plays a house rests for 30 s **for that listener**. The doorbell replays it.
  - Everyone near a porch hears it in time: send only `{house, startedAt}`; each device plays it locally.
  - A note floats from the porch, with the caption "Maya R.'s jingle", so it works muted. A "like" emote gives the maker a thank-you: the motivation loop with no text.
  - "Mute other jingles" for kids, class-wide mute for the teacher, off in Sensory Calm.
  - Load jingle data with the neighborhood snapshot; play from pre-built notes with a 12-voice cap.
- Effort: M - Depends on: AUD-10, AUD-11, realtime (12)

### AUD-33 Validate jingles on the server
- Type: security - Priority: P1
- Evidence: `normJingle` accepts any `inst` string up to 24 characters and up to 64 steps. In a shared world that is a small free-text channel.
- Proposal: store the packed form only: version, tempo index, instrument index, step bits. Reject everything else, 64 bytes maximum. No titles, no recorded audio. A teacher can clear a jingle. A tune can imitate a real song; accept that. - Effort: S

### AUD-34 Studio usability
- Type: UX - Priority: P2
- Proposal: a one-bar count-in; tempo with a pulsing light instead of BPM numbers for younger grades; undo; keyboard play; the audio version for blind students proposed in `05`. Whether the loop keeps sounding behind the Leave dialog is still unverified. - Effort: M

## Bigger proposals

### AUD-29 Hybrid sound engine (recommended)
| Option | Download | Quality | CPU |
|---|---|---|---|
| Keep pure synthesis | 0 | limited | highest |
| Full music stems | 6 themes x 3 stems x 64 s at 48 kbps = about 7 MB; a decoded stereo stem is about 25 MB of memory | best | low, but memory-heavy |
| **Hybrid** | about 1-1.5 MB (estimate) | high | low |

**Hybrid:** 60-80 short mono samples (celesta, felt piano, plucked strings, sleigh bells, wood, brushes, snow, cloth, mug, doors) played by a small sampler, with **composed** music stored as note data. Keep synthesis for engines, wind and glides, where it already works and must follow speed. Use only CC0 or self-made samples, and log each source. - Priority: P1 - Effort: L

**Mixer**
- Buses: `reader`, `character`, `reward`, `world`, `ui`, `music`, `ambience`, `jingle` → master → limiter.
- Reader ducks music by 8 dB and world by 4 dB, fast down and slow up. `reward` ducks music by 3 dB.
- 32 voices at most; lowest priority and quietest is dropped first.
- Loading: 150 KB core first, then each game's pack on entry.
- One audio clock schedules everything; look-ahead rises to 0.6 s on slow devices.
- Browser speech cannot enter the mixer, so ducking for it stays event-based.

**Event API**
```js
SD.Audio.play("coin", { at: worldPos, intensity: 0.4, streak: 3 });
SD.Audio.loop("ride.snowmobile", { speed });          // stops itself if not refreshed
SD.Audio.music.set("sled", { energy: 0.7 });          // 0..1 picks layers
SD.Audio.speak(lines, { priority: "question" });      // -> { onWord, onDone, stop }
```
Each event is data: samples, level, variation, cooldown, priority, bus, caption. Games stop calling synth functions directly. Unknown names throw in development; today most wrappers silently ignore them or play a tap.

### Audio direction
- **Feel:** a wooden music box in a snowy cabin. Close, soft, a little handmade.
- **Main theme:** eight bars, singable, F major, 80 BPM, on celesta. Its first four notes are the "level complete" sting and the title motif.

| Place | Lead sound | Character |
|---|---|---|
| Town, day / evening | celesta, plucked strings / felt piano, slower | theme in full / sparse |
| Lodge | upright bass, brushes | theme as cozy jazz |
| Sled, Delivery | fiddle-like pluck, sleigh bells | driving, layers follow speed |
| Skating | waltz, glass bells | theme in 3/4 |
| Snowball | pizzicato, woodblock | playful; bonus round adds drums |
| Fishing | soft pads, drips | mostly space; a bite adds a pulse |
| Bakery, Cocoa | clarinet-like lead, brushes | warm swing |
| Snowman | bassoon-like bounce | silly, grows with each ball |

- **Music under questions:** drop to one soft layer.
- **Rules:** nothing sharp above 6 kHz; no sound over 1.2 s for common actions; wrong answers stay gentle, as now.

### New sounds by game (build checklist)
- **All:** card open, hint, next, streak lost (neutral), coin run, not enough coins, new item reveal, results stars (exists), friend arrives, house move.
- **Bakery:** oven door, tray, ding, piping by pressure, sprinkles, ribbon.
- **Cocoa:** shop bell, marshmallow notes rising with the count, mug, sip, tip jar.
- **Delivery:** mailbox, doorbell per cabin, crate, drift, boost whoosh by speed.
- **Fishing:** cast, tension by strain, ice creak, small/medium/large splash.
- **Skating:** edge push, spin by speed, clean gate, stop spray.
- **Sled:** wind by speed, near miss, ramp, big landing, crowd by finish.
- **Snowball:** throw by power, hits by material (snow, ice, wood, kid), incoming from left or right, bonus-round start.
- **Snowman:** roll pitch falling as the ball grows, stack thump, each part type, hat finale.
- **Studio:** four drums, metronome.
- **Town:** 6 steps per surface, birds, creek, entrance loops, other kids at reduced level, doorbell.

### Suggested order
1. AUD-01, 02, 03, 06, 07, 11 (small fixes)
2. AUD-05, then AUD-28 with one skill per subject as a trial on Michael's Chromebooks
3. AUD-29 with the mix targets (AUD-14, 15)
4. AUD-10, 30, 32, 33 together with multiplayer
5. Music and per-game sounds (AUD-16 to 19, 31)
6. AUD-22, 24, 25 alongside the dashboard and accessibility work

## Things that are good and should be kept
- Generated engines, glides, wind and fireplace that follow speed and distance, and stop by themselves.
- Music that fades when the tab is hidden and does not burst on return.
- Gentle "wrong" sound; rising combo notes on a pentatonic scale.
- Consistent clip loudness; clean first-tap unlock; no source leaks found.
- Questions that supply their own spoken form (`speak`, `say`, `explainSay`) and silent choices for spelling.
- The five-note grid and tiny jingle data.
- The offline render functions, which make automatic audio tests possible.

## Open questions for Michael
1. Which narrator? Pick from about 10 sample lines in 3-4 voices before the full render.
2. May math questions come from a large fixed bank (about 300 per skill, grade and level) instead of unlimited random numbers? It is what makes a natural recorded voice possible for every question.
3. On a school Chromebook, which names appear under Sound → Voice, and do they still speak with Wi-Fi off?

## What I could not check
- How anything sounds: all quality comments come from code and measurements.
- Real Chromebook speakers, CPU, speech voices and network delay; iPad and Safari.
- Render speed and pronunciation of Kokoro, and every size marked estimate.
- Sled and Delivery choice timing in live play (AUD-06, 07 are from code).
- Speech behaviour inside lessons beyond reading the code.
- Legal conclusions.

## Sources
- Kristin model card: https://huggingface.co/rhasspy/piper-voices/raw/main/en/en_US/kristin/medium/MODEL_CARD
- Kokoro sizes and licence: https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX ; voice grades: https://huggingface.co/hexgrad/Kokoro-82M/raw/main/VOICES.md
- Kitten TTS: https://github.com/KittenML/KittenTTS (via search summary)
- edge-tts rights: https://learn.microsoft.com/en-us/answers/questions/2088770/are-opensource-edge-tts-free-for-commercial-use (via search summary)
- Piper licence history: https://www.promptquorum.com/power-local-llm/piper-tts-review (via search summary, secondary source)
- ChromeOS voices: https://support.google.com/chromebook/answer/11221616 ; https://www.oregon.gov/ode/educator-resources/assessment/Documents/TTSLanguageInstallationChromeOS.pdf (via search summary)
- Google speech prices: https://cloud.google.com/text-to-speech/pricing
- Hostinger file limits: https://www.hostinger.com/support/6976044-parameters-and-limits-for-hosting-plans (Premium figure came from a third-party page)
