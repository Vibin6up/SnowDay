#!/usr/bin/env python3
"""
Generate compact 48kbps MP3 neural voice clips for Snow Day using edge-tts.
Outputs clips under assets/audio/voices/{emotes,cocoa,snowball,narrator}/ and manifest.json.
"""
import asyncio
import json
import os
import re
import sys
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "audio" / "voices"

VOICES = {
    "girl": "en-US-AnaNeural",
    "boy": "en-US-AndrewNeural",
    "narrator": "en-US-AvaNeural",
}


def norm_phrase(text):
    """Normalize text for deterministic phrase-to-clip lookup (must match tts.js normPhrase)."""
    s = str(text or "")
    s = (
        s.replace("\u2019", "'")
        .replace("\u2018", "'")
        .replace("\u201c", '"')
        .replace("\u201d", '"')
        .replace("\u2026", "...")
        .replace("\u2014", " ")
        .replace("\u2013", " ")
    )
    # Strip emojis & non-ASCII symbols while keeping letters, digits, spaces, and basic punctuation
    s = re.sub(r"[^\x20-\x7e]", " ", s)
    s = re.sub(r"\s+", " ", s).lower().strip()
    s = re.sub(r"[.!?,:;\"']+$", "", s)
    return re.sub(r"\s+", " ", s).strip()

EMOTES = {
    "wave": "Hi there!",
    "cheer": "Woohoo! Yeah!",
    "clap": "Let's gooo!",
    "hop": "Boing!",
    "spin": "Wheee!",
    "dance": "Let's dance!",
    "thumbsup": "Alright!",
    "snowangel": "Snow angel time!",
    "backflip": "Ta-da!",
    "juggle": "Watch this!",
    "waddle": "Waddle, waddle!",
    "robot": "Beep boop!",
    "oops": "Whoa, whoops!",
    "sad": "Aw, man.",
    "throw": "Heads up!",
    "frostcomet": "To the snow-stars!",
}

COCOA_THANKS = [
    "Mmm, best cocoa ever! Thank you!",
    "Ooh, toasted marshmallows! You're awesome!",
    "Sip, sip, hooray! So cozy!",
    "Whoa, that hits the spot! Thanks a bunch!",
    "Delicious! Keep the change!",
    "So warm and chocolatey! Thank you!",
    "Yum! Just what I ordered!",
    "You make the best cocoa in town!",
    "Warmest mug on a snow day! Thanks!",
    "Sweet! Five stars from me!",
    "Oh wow, this is magical! Thank you!",
    "Cheers to you! See you soon!",
]

SNOWBALL_REACTIONS = {
    "hit_0": "Whoa, got me!",
    "hit_1": "Brrr, direct hit!",
    "dodge_0": "Missed me!",
    "dodge_1": "Too slow, ha ha!",
    "throw_0": "Incoming!",
    "throw_1": "Heads up, snow incoming!",
    "win_0": "Awesome snowball fight!",
    "win_1": "Snowball champs! Woo!",
}

NARRATOR_PROMPTS = {
    "remed_intro": "It looks like you might not be too sure about this kind of problem. Let's take a look real quick together.",
    "remed_praise": "Nice work! You've got it! Let's get back to the snow!",
    "remed_retry": "No worries at all! Let's try looking at how it works one more time together.",
    "boost_lock": "Almost! Pick another game — this time, complete the whole game to head back to the neighborhood!",
    "ach_unlock": "Awesome job! You unlocked a brand new goal reward!",
}

UI_PROMPTS = {
    "title_welcome": "It's a Snow Day! Are you ready to play?",
    "page_name": "Tap the letters to type your name.",
    "page_grade": "What grade are you in? Then pick what you want to practice.",
    "page_me": "Pick boy or girl, and your skin.",
    "page_face": "Pick your eyes, eyebrows, nose, chin, and smile.",
    "page_hair": "Pick your hair style and color.",
    "page_clothes": "Pick your jacket, colors, pants, and boots.",
    "page_extras": "Pick a hat, a scarf, trim color, and your mittens.",
    "page_gear": "Shop for festive winter coats, holiday hats, and fun backpacks!",
    "page_suits": "Dress up in cozy animal snow suits!",
    "page_rides": "Rides make you faster in town! Pick a ride, snowmobile paint, or snow trail.",
    "page_pets": "Pick a snowy buddy to follow you around the village!",
    "page_porch": "Decorate your house door, wreath, roof lights, mailbox, and front yard!",
    "page_emotes": "Tap an emote to try it out, or unlock new moves!",
    "pick_clothes": "Pick your clothes.",
    "pick_gs": "Pick your grade, and what you want to practice.",
    "grade_1": "First grade",
    "grade_2": "Second grade",
    "grade_3": "Third grade",
    "grade_4": "Fourth grade",
    "grade_5": "Fifth grade",
    "subj_math": "Math",
    "subj_ela": "Reading",
    "subj_both": "Both, math and reading",
    "buy_lodge": "Buy that in Timber Lodge!",
    "back_clothes": "Back in your winter clothes.",
    "own_walk": "Going out on your own.",
    "spot_cleared": "Spot cleared.",
    "off_pack": "Took off backpack.",
    "off_hat": "Took off hat.",
    "read_slower": "Reading slower.",
    "read_faster": "Reading faster.",
    "voice_intro": "Hi! I will read the questions to you.",
    "voice_test": "Hi! I will read the questions to you. What is 6 times 7?",
    "rate_sample": "This is how fast I will read.",
}

TOWN_PROMPTS = {
    "where_next": "Where to next?",
    "looking_good": "Looking good!",
    "lodge_welcome": "Welcome to Timber Lodge! Walk up to any corner to shop.",
    "fireplace_cozy": "Warm and cozy by the crackling fire!",
    "where_go": "Where do you want to go?",
    "santa_lookup": "Look up! Santa's sleigh is flying overhead!",
    "place_snowball": "Snowball Fight",
    "place_snowman": "Build a Snowman",
    "place_sled": "Sled Hill",
    "place_fishing": "Ice Fishing",
    "place_cocoa": "Hot Cocoa Stand",
    "place_skating": "Frozen Pond Skating",
    "place_studio": "Winter Music Studio",
    "place_delivery": "Snowmobile Delivery",
    "place_bakery": "Frosty Bakery",
    "place_lodge": "Timber Lodge",
    "place_home": "Home",
}

GAME_PROMPTS = {
    "fb_yes": ("Yes!", "girl", "+6%", "+4Hz"),
    "fb_thats_it": ("That's it!", "girl", "+6%", "+4Hz"),
    "fb_not_quite": ("Not quite.", "narrator", "-2%", "+0Hz"),
    "fb_try_again": ("Not quite. Try again!", "narrator", "-2%", "+0Hz"),
    "race_ready": ("Ready…", "narrator", "+2%", "+2Hz"),
    "race_set": ("Set…", "narrator", "+4%", "+4Hz"),
    "race_go": ("GO!", "narrator", "+8%", "+6Hz"),
    "steer_hint": ("Drag left and right to steer!", "narrator", "+2%", "+2Hz"),
    "rally_steer": ("Snowmobile Rally! Drag left and right to steer!", "narrator", "+2%", "+2Hz"),
    "rally_go": ("GO! Grab Cocoa & Hit Boost Pads!", "narrator", "+6%", "+4Hz"),
    "rally_all5": ("All 5 cabins served! Zoom to the finish!", "narrator", "+4%", "+4Hz"),
    "rally_done": ("Delivery Rally Complete!", "narrator", "+2%", "+4Hz"),
    "sled_last": ("Last stretch! Ride to the finish!", "narrator", "+4%", "+4Hz"),
    "win_made_it": ("You made it!", "narrator", "+4%", "+4Hz"),
    "win_strong": ("You made it! Strong run bonus!", "narrator", "+4%", "+4Hz"),
    "jump_awesome": ("Awesome Jump!", "girl", "+6%", "+4Hz"),
    "jump_big_air": ("Big Air Trick!", "girl", "+6%", "+4Hz"),
    "snowman_photo": ("All picks used! Take a photo when you're ready.", "narrator", "+0%", "+2Hz"),
    # Blind adventure intros
    "adv_snowball_intro": ("Snowball Fight! Pack snowballs and defend your snow fort by answering questions!", "narrator", "+0%", "+0Hz"),
    "adv_snowman_intro": ("Snowman Workshop! Roll big snowballs, stack them up, and dress your snowman!", "narrator", "+0%", "+0Hz"),
    "adv_sled_intro": ("Sled Hill! Ready, set, go! Listen closely as you zoom down the slope toward the answer gates!", "narrator", "+0%", "+0Hz"),
    "adv_fishing_intro": ("Ice Fishing! Cast your line into the frozen pond and listen for a bobber bite!", "narrator", "+0%", "+0Hz"),
    "adv_cocoa_intro": ("Hot Cocoa Stand! Warm mugs and fluffy marshmallows are ready for chilly customers!", "narrator", "+0%", "+0Hz"),
    "adv_skating_intro": ("Ice Skating! Lace up your skates and glide smoothly through the frozen pond arches!", "narrator", "+0%", "+0Hz"),
    "adv_studio_intro": ("Porch Jingle Studio! Answer each musical measure to compose a winter chime melody!", "narrator", "+0%", "+0Hz"),
    "adv_delivery_intro": ("Snowmobile Delivery Rally! Engine purring, sleigh bells ringing — deliver cocoa parcels across the village!", "narrator", "+0%", "+0Hz"),
    "adv_bakery_intro": ("Cabin Cookie Bakery! The oven is warm and sugar cookie trays are ready for frosting!", "narrator", "+0%", "+0Hz"),
    # 45 blind-adventure round intros
    "adv_snowball_1": ("Round 1! Snowball packed, incoming toss! Answer to launch a return throw!", "narrator", "+2%", "+2Hz"),
    "adv_snowball_2": ("Round 2! Footsteps crunch near the fort! Answer to defend your wall!", "narrator", "+2%", "+2Hz"),
    "adv_snowball_3": ("Round 3! A snow flurry flies overhead! Answer cleanly to score a hit!", "narrator", "+2%", "+2Hz"),
    "adv_snowball_4": ("Round 4! Fort snowballs stocked! Take aim with your next answer!", "narrator", "+2%", "+2Hz"),
    "adv_snowball_5": ("Final round! One last snowball volley for the win!", "narrator", "+4%", "+4Hz"),
    "adv_snowman_1": ("Step 1: Rolling a giant snowy base across the yard!", "narrator", "+0%", "+2Hz"),
    "adv_snowman_2": ("Step 2: Packing and lifting the middle snowball!", "narrator", "+0%", "+2Hz"),
    "adv_snowman_3": ("Step 3: Placing the snowman's smiling head on top!", "narrator", "+0%", "+2Hz"),
    "adv_snowman_4": ("Step 4: Adding a bright carrot nose and cozy scarf!", "narrator", "+0%", "+2Hz"),
    "adv_snowman_5": ("Step 5: Crowning your snowman with a winter top hat!", "narrator", "+2%", "+4Hz"),
    "adv_sled_1": ("Gate 1 ahead! Answer cleanly for a speed boost!", "narrator", "+2%", "+2Hz"),
    "adv_sled_2": ("Gate 2 coming up fast around the bend!", "narrator", "+2%", "+2Hz"),
    "adv_sled_3": ("Gate 3 over a snowy crest! Keep gliding!", "narrator", "+2%", "+2Hz"),
    "adv_sled_4": ("Gate 4 through the pine valley!", "narrator", "+2%", "+2Hz"),
    "adv_sled_5": ("Final gate at the bottom of the hill! Finish strong!", "narrator", "+4%", "+4Hz"),
    "adv_fishing_1": ("Cast out... reel ticks... bobber bite! Catch fish number 1!", "narrator", "+0%", "+2Hz"),
    "adv_fishing_2": ("Dipping the line... a tug on the hook! Reel in fish number 2!", "narrator", "+0%", "+2Hz"),
    "adv_fishing_3": ("Shimmering ripples under the ice... a big bite! Catch fish number 3!", "narrator", "+0%", "+2Hz"),
    "adv_fishing_4": ("Line drops deep... nibble, nibble, bite! Catch fish number 4!", "narrator", "+0%", "+2Hz"),
    "adv_fishing_5": ("One last cast before sunset... a trophy bite! Reel it in!", "narrator", "+2%", "+4Hz"),
    "adv_cocoa_1": ("Customer 1 steps up! Pouring rich hot cocoa with fluffy marshmallows!", "narrator", "+0%", "+2Hz"),
    "adv_cocoa_2": ("Customer 2 orders a steaming winter mug!", "narrator", "+0%", "+2Hz"),
    "adv_cocoa_3": ("Customer 3 is chilly from sledding and wants warm cocoa!", "narrator", "+0%", "+2Hz"),
    "adv_cocoa_4": ("Customer 4 asks for extra marshmallows on top!", "narrator", "+0%", "+2Hz"),
    "adv_cocoa_5": ("Final customer of the shift! Serve a perfect mug!", "narrator", "+2%", "+4Hz"),
    "adv_skating_1": ("Blade glide into Ice Arch 1! Answer to twirl cleanly!", "narrator", "+0%", "+2Hz"),
    "adv_skating_2": ("Carving a crisp figure-eight toward Arch 2!", "narrator", "+0%", "+2Hz"),
    "adv_skating_3": ("Gliding swiftly into Ice Arch 3!", "narrator", "+0%", "+2Hz"),
    "adv_skating_4": ("Graceful turn approaching Arch 4!", "narrator", "+0%", "+2Hz"),
    "adv_skating_5": ("Final Ice Arch! Finish with a sparkling winter spin!", "narrator", "+2%", "+4Hz"),
    "adv_studio_1": ("Measure 1: silver sleigh bells are tuned and ready!", "narrator", "+0%", "+2Hz"),
    "adv_studio_2": ("Measure 2: warm celesta notes sparkle in the air!", "narrator", "+0%", "+2Hz"),
    "adv_studio_3": ("Measure 3: rhythmic snow-bell harmony!", "narrator", "+0%", "+2Hz"),
    "adv_studio_4": ("Measure 4: bright winter melody rising!", "narrator", "+0%", "+2Hz"),
    "adv_studio_5": ("Final measure! Complete your celebratory porch jingle!", "narrator", "+2%", "+4Hz"),
    "adv_delivery_1": ("Stop 1: Arriving at Pinecrest Cabin! Answer to deliver the parcel!", "narrator", "+2%", "+2Hz"),
    "adv_delivery_2": ("Stop 2: Zooming down the snowy trail to Frosty Bakery!", "narrator", "+2%", "+2Hz"),
    "adv_delivery_3": ("Stop 3: Pulling up to Timber Lodge! Parcel ready!", "narrator", "+2%", "+2Hz"),
    "adv_delivery_4": ("Stop 4: Climbing toward Whispering Pines!", "narrator", "+2%", "+2Hz"),
    "adv_delivery_5": ("Final stop: Summit Lodge! Deliver the last cocoa parcel!", "narrator", "+4%", "+4Hz"),
    "adv_bakery_1": ("Oven chime! Batch 1 of snowflake cookies is ready to frost!", "narrator", "+0%", "+2Hz"),
    "adv_bakery_2": ("Batch 2: starlight cookies fresh from the oven!", "narrator", "+0%", "+2Hz"),
    "adv_bakery_3": ("Batch 3: evergreen pine cookies need sprinkles!", "narrator", "+0%", "+2Hz"),
    "adv_bakery_4": ("Batch 4: warm gingerbread cookies ready to box!", "narrator", "+0%", "+2Hz"),
    "adv_bakery_5": ("Final batch: cozy mitten cookies! Frost and box them up!", "narrator", "+2%", "+4Hz"),
    # Generic fallback rounds
    "adv_gen_1": ("Round 1! Get ready for your next question!", "narrator", "+2%", "+2Hz"),
    "adv_gen_2": ("Round 2! Get ready for your next question!", "narrator", "+2%", "+2Hz"),
    "adv_gen_3": ("Round 3! Get ready for your next question!", "narrator", "+2%", "+2Hz"),
    "adv_gen_4": ("Round 4! Get ready for your next question!", "narrator", "+2%", "+2Hz"),
    "adv_gen_5": ("Round 5! Get ready for your next question!", "narrator", "+2%", "+2Hz"),
}


def build_jobs():
    jobs = []
    manifest = {"version": 2, "voices": VOICES, "clips": {}, "phrases": {}}

    def add(key, gender, rel_path, text, rate="+0%", pitch="+0Hz", index_phrase=True):
        out_path = OUT_DIR / rel_path
        web_path = "assets/audio/voices/" + rel_path.replace("\\", "/")
        jobs.append((key, gender, out_path, web_path, text, VOICES[gender], rate, pitch))
        manifest["clips"].setdefault(key, {})[gender] = {
            "path": web_path,
            "text": text,
        }
        if index_phrase:
            np = norm_phrase(text)
            if np and np not in manifest["phrases"]:
                manifest["phrases"][np] = key

    for emote, text in EMOTES.items():
        for gender in ("girl", "boy"):
            pitch = "+6Hz" if gender == "boy" else "+4Hz"
            rate = "+6%"
            add(f"emote:{emote}", gender, f"emotes/{gender}_{emote}.mp3", text, rate=rate, pitch=pitch)

    for idx, text in enumerate(COCOA_THANKS):
        for gender in ("girl", "boy"):
            pitch = "+4Hz" if gender == "boy" else "+2Hz"
            add(f"cocoa:thanks_{idx}", gender, f"cocoa/{gender}_thanks_{idx}.mp3", text, rate="+4%", pitch=pitch)

    for rkey, text in SNOWBALL_REACTIONS.items():
        for gender in ("girl", "boy"):
            pitch = "+5Hz" if gender == "boy" else "+3Hz"
            add(f"snowball:{rkey}", gender, f"snowball/{gender}_{rkey}.mp3", text, rate="+6%", pitch=pitch)

    for nkey, text in NARRATOR_PROMPTS.items():
        add(f"narrator:{nkey}", "narrator", f"narrator/{nkey}.mp3", text, rate="-2%", pitch="+0Hz")

    for ukey, text in UI_PROMPTS.items():
        if ukey == "title_welcome":
            add(f"ui:{ukey}", "narrator", f"ui/{ukey}.mp3", text, rate="+1%", pitch="+2Hz")
        else:
            add(f"ui:{ukey}", "narrator", f"ui/{ukey}.mp3", text, rate="+0%", pitch="+1Hz")

    for tkey, text in TOWN_PROMPTS.items():
        add(f"town:{tkey}", "narrator", f"town/{tkey}.mp3", text, rate="+1%", pitch="+2Hz")

    for gkey, (text, gender, rate, pitch) in GAME_PROMPTS.items():
        add(f"games:{gkey}", gender, f"games/{gkey}.mp3", text, rate=rate, pitch=pitch)

    return jobs, manifest


async def synth_one(sem, job):
    key, gender, out_path, _web_path, text, voice, rate, pitch = job
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if out_path.exists() and out_path.stat().st_size > 256:
        return key, gender, out_path.stat().st_size, True
    async with sem:
        for attempt in range(3):
            try:
                comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
                await comm.save(str(out_path))
                size = out_path.stat().st_size
                if size > 100:
                    return key, gender, size, False
            except Exception as exc:
                if attempt == 2:
                    raise RuntimeError(f"Failed {key} ({gender}): {exc}") from exc
                await asyncio.sleep(0.7 * (attempt + 1))
    raise RuntimeError(f"Failed {key} ({gender}) after retries")


async def main():
    jobs, manifest = build_jobs()
    sem = asyncio.Semaphore(6)
    results = await asyncio.gather(*(synth_one(sem, j) for j in jobs))
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest_path = OUT_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    total_bytes = sum(r[2] for r in results)
    cached = sum(1 for r in results if r[3])
    print(f"Generated/verified {len(results)} clips ({cached} cached), total {total_bytes / 1024:.1f} KB")
    print(f"Wrote {manifest_path}")


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    asyncio.run(main())
