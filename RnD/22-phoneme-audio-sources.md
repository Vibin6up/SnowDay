# 22. Phoneme audio sources (researched 2026-12-23)

**Bottom line: no set found that passes all four requirements.** One set passes the licence test and covers part of the list: Curious Learning's *Feed the Monster* English audio. **Nobody has listened to any clip** (this research was done without audio playback), so purity and accent are unconfirmed for every candidate. This is not legal advice.

**Recommendation:** record our own full set in one voice (guide below). Use Feed the Monster only as a stopgap or reference, after listening to it.

## Summary

| Candidate | Licence | Coverage | Verdict |
|---|---|---|---|
| Curious Learning, Feed the Monster (US English) | CC BY stated (see caveats); repo licences BSD-2 / MIT | about two thirds of the consonants, short vowels, long e/u | **Usable with gaps**, listen first |
| nemophones | CC0 | 26 letter sounds | Not usable: synthetic voice |
| Wikimedia Commons IPA audio | per file; the one checked is CC BY-SA 3.0 | IPA symbols | Not recommended: share-alike, mixed speakers, syllable context |
| UCLA Phonetics Lab Archive | CC BY-NC 2.0 | word lists | Not usable: NC |
| Seeing Speech (Glasgow) | CC BY-NC-ND 4.0 | IPA | Not usable: NC and ND |
| IPA Handbook / chart audio | recordings' licence not found | IPA | Not usable without written permission |
| U. Iowa Sounds of Speech | no terms found | American phonemes | Not usable without written permission |
| Freesound packs found | none confirmed suitable | letters / NATO words | Not usable as found |
| OpenGameArt | no phonics pack found | A-Z names at most | Not usable as found |
| LibriSpeech | CC BY 4.0 | continuous speech | Legal with credit, poor method |
| TIMIT | LDC licence (not verified) | continuous speech | Not usable without checking the licence |
| Starfall, Khan Academy Kids, PBS | closed or NC (partly verified) | n/a | Not usable without written permission |

## 1. Curious Learning, Feed the Monster (best candidate)

- **Where:**
  - US English WAVs: https://github.com/curiouslearning/ftm-languagepacks/tree/master/USENGLISH/sounds/letters
  - Web version MP3s: https://github.com/curiouslearning/FeedTheMonsterJS/tree/main/lang/english/audios (a `englishwestafrican` folder also exists; do not use it for General American)
- **Who recorded it:** not stated. Published by Curious Learning (US non-profit); game originally by Apps Factory and partners.
- **Licence, read on the source pages myself:**
  - https://github.com/curiouslearning/FeedTheMonster/blob/master/LICENSE : BSD 2-Clause, plus "All digital content included in this repository is released under a Creative Commons Attribution License" (links to CC BY 4.0).
  - https://github.com/curiouslearning/FeedTheMonsterJS (README): "the audio and graphical content which is licensed under CC-BY"; also that the language-specific images and audio "can be downloaded and used as Creative Commons" (links to ftm-languagepacks). The repo's LICENSE file is MIT.
  - https://github.com/curiouslearning/ftm-languagepacks/blob/master/LICENSE : BSD 2-Clause, (c) 2020 Curious Learning. No separate audio licence there.
- **Caveats:** the explicit CC BY sentence in the Unity repo covers content "in this repository", and the US English WAVs sit in the language-pack repo. All three statements permit use in a closed product with credit, so satisfy both CC BY and BSD. A short confirmation email to the contact address on their website would settle it.
- **Attribution text to ship (credits screen and a notices file):**
  > Letter sounds from Feed the Monster, (c) 2016 Apps Factory and (c) 2017-2022 Curious Learning, licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Clips trimmed and volume-adjusted.

  Also include the full BSD 2-Clause text from the language-pack LICENSE.
- **Present (US folder):** a b c d e f g h i j k l m n o p qu r s t u v w x y z, sh, ch, wh, ee, ue, plus blends and rimes (ade, ake, ...), words and praise phrases.
- **Missing:** th (both), ng, zh, long a / i / o as single sounds, both oo sounds (check whether `ue` serves for long oo), aw, ow, oi, ar, or, er, air, ear, schwa, letter names A-Z (none seen).
- **Sound quality, measured not heard** (32 clips requested; sh, ch, wh, ee are 24-bit or 48 kHz and were not measured; `ue.wav` is really an MP3):
  - Most are 44.1 kHz 16-bit mono WAV, no clipping.
  - Levels are very uneven: f peaks at -35 dBFS, s at -29, u at -2. Needs level matching, and boosting f will raise its noise.
  - Most are short: m and n about 0.57 s, f 0.32 s, so continuous sounds are shorter than the 1 s target.
  - Mixed sample rates suggest more than one recording session. Whether it is one voice is unknown.
  - MP3 web copies are 56-64 kbps mono. Prefer the WAVs.
- **To check by ear:** added "uh" on b d g p t k; that r, l, w, y are clean; accent; single voice; which of `f`/`f2`, `p`/`p3`, `t`/`t2` is best.

## 2. Others

- **nemophones** https://github.com/tavinathanson/nemophones : sounds CC0 1.0, code MIT (README). Clips are generated by an OpenAI voice model ("The voice is synthetic"). This conflicts with the no-computer-voice requirement. It covers one sound per letter only. It also uses Feed the Monster (CC BY) as its human reference.
- **Wikimedia Commons** https://commons.wikimedia.org/wiki/General_phonetics : "Files are available under licenses specified on their description page." Sample checked: https://commons.wikimedia.org/wiki/File:Voiceless_alveolar_sibilant.ogg is CC BY-SA 3.0 (also GFDL), by Peter Isotalo, a speaker raised in Stockholm and Moscow, spoken as [sa asa]. Other files were not checked.
  - **Why share-alike needs care:** edited clips (cut, normalised) are adaptations and must be released under the same licence, so those clips could not be "all rights reserved". Whether merely bundling unmodified clips affects the rest of the game is debated (the usual reading is that a collection does not). Do not treat it as fine.
  - **Lingua Libre** is stated as CC BY-SA 4.0 by a search summary (not verified on the site), with the same problem.
- **UCLA Phonetics Lab Archive** https://archive.phonetics.ucla.edu/archive_instructions.htm : "copy, distribute, or adapt these materials for noncommercial purposes", linked licence CC BY-NC 2.0, derivatives under the identical licence.
- **Seeing Speech** https://www.seeingspeech.ac.uk/ : CC BY-NC-ND 4.0.
- **IPA** : the chart is reported as CC BY-SA 3.0, but the recordings are a separate matter and their terms were not found (UVic download page tried returned 404). See https://web.uvic.ca/ling/resources/ipa/handbook.htm
- **UCLA "Vowels and Consonants" (Ladefoged)** https://phonetics.ucla.edu/course/chapter1/chapter1.html : a search summary says the audio belongs to many people and permission cannot be given (statement text not verified).
- **Sounds of Speech** https://soundsofspeech.uiowa.edu/ : the page text could not be read (script-built site), and no licence was found. Also sold as an app. Treat as all rights reserved.
- **Freesound:**
  - https://freesound.org/people/dersuperanton/packs/24677/ : alphabet letter names in novelty voices, no licence shown on the pack page.
  - https://freesound.org/people/DaveSeidel/packs/43523/ : IPA phoneme reels, no licence shown, speaker unidentified.
  - https://freesound.org/people/tim.kahn/packs/14153/ : NATO words, not phonemes.
  - https://freesound.org/people/ChotoTheBright/sounds/700028/ : one A-Z recording, reported CC0 (not verified), accent unknown.
  - https://freesound.org/forum/freesound-project/40128 : mention of an IPA recording project, no pack found.
  - Licences are set per sound. The site's own filtered search was not walked through, so a pack could exist that web search missed.
- **OpenGameArt:** web search found no phonics pack. An "A-Z Male Voice" (https://lpc.opengameart.org/node/12840) has letter names; licence not verified.
- **Speech corpora:** LibriSpeech https://www.openslr.org/12 is CC BY 4.0, 16 kHz audiobook speech. Common Voice is described as CC0 (not verified here). TIMIT https://catalog.ldc.upenn.edu/LDC93S1 was down for maintenance. Cutting phonemes from running speech works poorly: neighbouring sounds bleed into each other (coarticulation), sounds last only tens of milliseconds and cannot be held, and the voices and rooms vary.
- **Closed sources:** Khan Academy's help page gives CC BY-NC-SA for its materials (from a search summary) https://support.khanacademy.org/hc/en-us/articles/202262954 ; Kids terms https://www.khanacademy.org/kids/terms-of-service not read. PBS affiliate terms seen in search limit use to non-commercial and restrict redistribution; PBS KIDS app audio clause not found. Starfall's terms URL tried returned "File Not Found": unverified.
- **Not found or not checked:** no US federal or state public-domain phoneme set turned up; FCRR and Reading Rockets audio terms not found (ask the contact address on their website); Internet Archive search showed nothing suitable; Hugging Face, Kaggle, Zenodo and OER Commons were only covered by general web search, not searched on site. TTS and app-store apps were skipped.

## Recording guide (make our own)

**Record (45 sounds, then 2 blends, then 26 names).** Order roughly follows common US phonics sequences (from general knowledge, not checked against a specific programme).
1. a (apple), m (moon), s (sun), t (top), p (pig), f (fish), i (itch), n (net)
2. o (octopus), d (dog), k (cat/kite), u (up), g (go), b (bat), e (egg)
3. h (hat), r (run), l (lip), w (wet), j (jam), y (yes), v (van), z (zip)
4. sh (ship), th quiet (thin), th voiced (this), ch (chip), wh (whip, optional if it differs for you), ng (ring)
5. Long vowels: a (cake), i (kite), o (boat), e (feet), u (cube, "yoo")
6. ar (car), or (fork), er (her/bird/fur), air (chair), ear (deer)
7. oo long (moon), oo short (book), ow (cow), oi (boy), aw (saw)
8. zh (treasure), schwa (the a in "about")
Extras: x /ks/ (box), qu /kw/ (queen). Letter names: A to Z (say "zee").

**Saying them**
- Say the example word silently or aloud first, then only the sound. Cut the word out later.
- Hold about 1 second, steady pitch: m n ng f s sh th v z zh l r, and all single vowels.
- Stops p t k: a short whispered puff, no voice. Not "puh", "tuh", "kuh".
- Stops b d g and ch, j: as short as possible, mouth closes off the vowel. Trim any "uh" tail in the editor.
- w, y, h: short, do not stretch into "wuh", "yuh", "huh".
- Diphthongs (ow, oi, long a/i/o): one smooth glide, not held at either end.
- Three takes each, a 2 second pause between, one session if possible. Say the take again if in doubt.

**Room and microphone**
- Small quiet room with soft things (closet of clothes, blankets). Turn off fans, heating and phone.
- 15-20 cm from the mic, slightly off to one side, with a pop filter. Keep the distance fixed.
- Turn off noise suppression, auto gain and "enhancements".
- Set gain so loud sounds peak near -12 to -6 dBFS. Never touch 0. Do not change gain mid-session.
- Record 10 seconds of silence as a noise sample.

**Target files**
- WAV, mono, 48 kHz, 24-bit master (16-bit for shipping; OGG or MP3 128 kbps for web).
- Peak no higher than -3 dBFS, 50 ms of silence each side, 5-10 ms fades.
- Names: `ph_01_a-short.wav`, `ph_02_m.wav`, `ph_th-quiet.wav`, `ph_th-voiced.wav`, `ph_a-long.wav`, `ph_oo-moon.wav`, `name_a.wav`. Keep raw takes in `raw/`.

**Cut and level (free tools)**
- Audacity: Noise Reduction (light, only if needed), then select each good take, label it (Ctrl+B), File > Export > Export Multiple using the labels.
- Trim by ear. Automatic silence trimming can cut off quiet f, th, h and p.
- Level by ear against one reference clip, with Effect > Amplify, peak ceiling -3 dB. Quiet sounds such as f and th should stay a little softer than vowels.
- ffmpeg `loudnorm` suits long audio and is unreliable on clips under about 3 s. If used, use one-off checks only: `ffmpeg -i in.wav -af loudnorm=I=-18:TP=-3:LRA=7 -ar 48000 out.wav`, then listen.
- Final check: play all clips in random order on a Chromebook speaker and ask another adult to name each sound.
