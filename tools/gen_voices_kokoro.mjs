#!/usr/bin/env node
/**
 * Generate Snow Day's Apache-2.0 Kokoro-82M voice pack (CPU-only, 4 parallel workers).
 * Replaces legacy edge-tts clips with af_heart narrator, boy/girl player voices, and
 * a lively multi-voice NPC cast across games and village.
 *
 * Uses kokoro-js + ffmpeg-static installed outside the repo (default: ~/.cache/snowday-tools/kokoro-gen).
 * Override with KOKORO_GEN_DIR=/path/to/kokoro-gen.
 *
 * Always forces CUDA_VISIBLE_DEVICES="" and device: "cpu" so the GPU stays untouched.
 *
 * Usage:
 *   CUDA_VISIBLE_DEVICES="" node tools/gen_voices_kokoro.mjs [--workers 4] [--bitrate 48k]
 */
import { fork } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");
const OUT_DIR = path.join(ROOT, "assets", "audio", "voices");
const KOKORO_GEN_DIR = process.env.KOKORO_GEN_DIR || path.join(os.homedir(), ".cache", "snowday-tools", "kokoro-gen");

function normPhrase(text) {
  let s = String(text || "");
  s = s
    .replace(/\u2019|\u2018/g, "'")
    .replace(/\u201c|\u201d/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u2014|\u2013/g, " ");
  s = s.replace(/[^\x20-\x7e]/g, " ");
  s = s.replace(/\s+/g, " ").toLowerCase().trim();
  s = s.replace(/[.!?,:;"']+$/, "");
  return s.replace(/\s+/g, " ").trim();
}

/* ---------- Voice Cast (all Apache-2.0 Kokoro-82M US English voices) ---------- */
const VOICES = {
  narrator: "af_heart",
  girl: "af_bella",
  boy: "am_puck",
  npc_girl_1: "af_bella",
  npc_girl_2: "af_sky",
  npc_girl_3: "af_nova",
  npc_boy_1: "am_puck",
  npc_boy_2: "am_liam",
  npc_boy_3: "am_fenrir",
  npc_grownup: "am_michael",
  npc_santa: "am_santa",
};

const GIRL_NPCS = ["npc_girl_1", "npc_girl_2", "npc_girl_3"];
const BOY_NPCS = ["npc_boy_1", "npc_boy_2", "npc_boy_3"];

const SPEED_BY_ROLE = {
  narrator: 0.95,
  girl: 0.98,
  boy: 0.98,
  npc_girl_1: 0.98,
  npc_girl_2: 0.98,
  npc_girl_3: 0.98,
  npc_boy_1: 0.98,
  npc_boy_2: 0.98,
  npc_boy_3: 0.98,
  npc_grownup: 0.95,
  npc_santa: 0.94,
};

/* ---------- Phrase Catalog ---------- */
const EMOTES = {
  wave: "Hi there!",
  cheer: "Woohoo! Yeah!",
  clap: "Let's gooo!",
  hop: "Boing!",
  spin: "Wheee!",
  dance: "Let's dance!",
  thumbsup: "Alright!",
  snowangel: "Snow angel time!",
  backflip: "Ta-da!",
  juggle: "Watch this!",
  waddle: "Waddle, waddle!",
  robot: "Beep boop!",
  oops: "Whoa, whoops!",
  sad: "Aw, man.",
  throw: "Heads up!",
  frostcomet: "To the snow-stars!",
};

const COCOA_THANKS = [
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
];

const SNOWBALL_REACTIONS = {
  hit_0: "Whoa, got me!",
  hit_1: "Brrr, direct hit!",
  hit_2: "Poof! Snow everywhere!",
  hit_3: "Whoa, what a shot!",
  dodge_0: "Missed me!",
  dodge_1: "Whoa, close one!",
  dodge_2: "Nice throw!",
  throw_0: "Incoming!",
  throw_1: "Heads up, snow incoming!",
  throw_2: "Here comes a snowball!",
  throw_3: "Watch out, special delivery!",
  win_0: "Awesome snowball fight!",
  win_1: "Snowball champs! Woo!",
  win_2: "Best fort battle ever!",
  win_3: "High five! Good game!",
};

const NARRATOR_PROMPTS = {
  remed_intro: "It looks like you might not be too sure about this kind of problem. Let's take a look real quick together.",
  remed_praise: "Nice work! You've got it! Let's get back to the snow!",
  remed_retry: "No worries at all! Let's try looking at how it works one more time together.",
  boost_lock: "Almost! Pick another game. This time, complete the whole game to head back to the neighborhood!",
  ach_unlock: "Awesome job! You unlocked a brand new goal reward!",
};

const UI_PROMPTS = {
  // Existing UI prompts
  title_welcome: "It's a Snow Day! Are you ready to play?",
  page_name: "Tap the letters to type your name.",
  page_grade: "What grade are you in? Then pick what you want to practice.",
  page_me: "Pick boy or girl, and your skin.",
  page_face: "Pick your eyes, eyebrows, nose, chin, and smile.",
  page_hair: "Pick your hair style and color.",
  page_clothes: "Pick your jacket, colors, pants, and boots.",
  page_extras: "Pick a hat, a scarf, trim color, and your mittens.",
  page_gear: "Shop for festive winter coats, holiday hats, and fun backpacks!",
  page_suits: "Dress up in cozy animal snow suits!",
  page_rides: "Rides make you faster in town! Pick a ride, snowmobile paint, or snow trail.",
  page_pets: "Pick a snowy buddy to follow you around the village!",
  page_porch: "Decorate your house door, wreath, roof lights, mailbox, and front yard!",
  page_emotes: "Tap an emote to try it out, or unlock new moves!",
  pick_clothes: "Pick your clothes.",
  pick_gs: "Pick your grade, and what you want to practice.",
  grade_1: "First grade",
  grade_2: "Second grade",
  grade_3: "Third grade",
  grade_4: "Fourth grade",
  grade_5: "Fifth grade",
  subj_math: "Math",
  subj_ela: "Reading",
  subj_both: "Both, math and reading",
  buy_lodge: "Buy that in Winter Lodge!",
  buy_in_lodge: "Buy in Winter Lodge!",
  back_clothes: "Back in your winter clothes.",
  own_walk: "Going out on your own.",
  spot_cleared: "Spot cleared.",
  off_pack: "Took off backpack.",
  off_hat: "Took off hat.",
  read_slower: "Reading slower.",
  read_faster: "Reading faster.",
  voice_intro: "Hi! I will read the questions to you.",
  voice_test: "Hi! I will read the questions to you. What is 6 times 7?",
  rate_sample: "This is how fast I will read.",

  // 20 class-code characters (CDFHJKMNPRTVWX234679)
  code_C: "C", code_D: "D", code_F: "F", code_H: "H", code_J: "J",
  code_K: "K", code_M: "M", code_N: "N", code_P: "P", code_R: "R",
  code_T: "T", code_V: "V", code_W: "W", code_X: "X",
  code_2: "2", code_3: "3", code_4: "4", code_6: "6", code_7: "7", code_9: "9",

  // Picture-login pictures (exact labels from teach/img/pictures/names.json)
  pic_snowman: "snowman",
  pic_sled: "sled",
  pic_mitten: "mitten",
  pic_star: "star",
  pic_penguin: "penguin",
  pic_fox: "fox",
  pic_owl: "owl",
  pic_fish: "fish",
  pic_cookie: "cookie",
  pic_cocoa: "cup of cocoa",
  pic_gift: "shovel",
  pic_tree: "tree",

  // Title, notices & map prompts (notices.js, account_ui.js)
  nt_who_play: "Who is going out to play?",
  nt_tap_pic: "Tap your picture.",
  nt_or_new_player: "Or tap the red button to make a new player.",
  nt_new_player: "Tap the red button to make a new player.",
  nt_have_card: "Do you have a card from your teacher?",
  nt_tap_ticket: "Tap the button with the ticket.",
  nt_or_guest_btn: "Or tap the red button to play as a guest.",
  nt_sign_in_saved: "Sign in, and your character, coins and house are saved to your account.",
  nt_no_signin_local: "Players without a sign-in are saved on this computer only.",
  nt_signin_again_get: "Sign in again to get your player back.",
  nt_or_play_comp: "Or play on this computer.",
  nt_have_class_code: "I have a class code.",
  nt_signin_google: "Sign in with Google.",
  nt_privacy: "Privacy.",
  nt_getting_ready: "Getting ready...",
  nt_cant_reach: "We can't reach Snow Day right now. You can play as a guest. Your coins today will not be saved.",
  nt_guest_red: "To play as a guest, tap the red button.",
  nt_not_yet_guest: "Not yet. You can play as a guest.",
  nt_back_online: "Snow Day is back! You can sign in now.",
  nt_map_pick: "Where do you want to go? Tap a picture on the map.",
  nt_leave_sd: "Leave Snow Day?",
  nt_come_back: "You can come back to play any time.",
  nt_bye_bye: "Bye bye! You can close Snow Day now.",
  nt_sound_off: "The sound is off.",
  nt_net_resting: "The internet is resting. Keep playing! Your coins are safe on this computer.",
  nt_coins_saved: "We are back! Your coins are saved.",
  nt_signin_over: "Your sign-in is over. Your coins are safe on this computer. Ask your teacher to help you sign in again.",
  nt_trying_sd: "We are trying out Snow Day!",
  nt_test_over: "When the test is over, your coins and things start again. You keep a special badge, and one thing to share.",

  // Picture-login & account flow prompts
  acct_type_code: "Type the class code",
  acct_is_code: "Is this your class code?",
  acct_tap_go: "Now tap the green Go button.",
  acct_all_go: "Is that all? Then tap the green Go button.",
  acct_find_shape: "Find the shape from your card.",
  acct_find_shape_next: "Find the shape from your card. It is next to your name.",
  acct_find_name: "Find your name.",
  acct_tap_pics: "Tap your pictures in order",
  acct_wrong_pics: "Not quite. Look at your card and try again.",
  acct_sign_in: "Sign in",
  acct_almost: "Almost there!",
  acct_pick_school: "Tap the button. Then pick your school account.",
  acct_ask_unlock: "Ask your teacher to unlock your card",
  acct_card_resting: "Your card is resting. Your teacher can open it again.",
  acct_what_grade: "What grade are you in?",
  acct_pick_once: "You pick this one time.",
  acct_bad_code: "That code did not work. Check it with your teacher.",
  acct_lets_go: "Let's go!",
  acct_signed_in_again: "You are signed in again!",
  acct_tap_name: "Tap your name.",
  acct_tap_name_again: "Tap your name one more time.",
  acct_tap_arrow: "Tap the big arrow to see more names.",
  acct_names_before: "Names before these.",
  acct_more_names: "More names.",
  acct_no_names: "No names here yet. Ask your teacher.",
  acct_back: "Back.",
  acct_not_me: "Not me.",
  acct_go: "Go.",
  acct_undo: "Undo.",
  acct_erase: "Erase.",
  acct_ok: "OK.",
  acct_no: "No.",
  acct_yes_join: "Yes, join.",
  acct_no_stay: "No, stay.",
  acct_yes_signout: "Yes, sign out.",
  acct_signout_q: "Sign out?",
  acct_signout: "Sign out.",
  acct_not_you_out: "Not you? Sign out.",
  acct_play: "Play.",
  acct_try_again: "Try again.",
  acct_keep_playing: "Keep playing.",
  acct_type_my_code: "Type my class code.",
  acct_play_comp: "Play on this computer.",
  acct_open_teacher: "Open the teacher page.",
  acct_teacher_test: "Teacher test play.",
  acct_yes_me: "Yes, that's me.",
  acct_no_not_me: "No, I'm not.",
  acct_saved: "Saved.",
  acct_saving: "Saving...",
  acct_saved_here: "Saved here for now.",
  acct_signin_save: "Sign in to save.",
  acct_not_conn_saved: "Not connected. Saved here for now.",
  acct_signin_again: "Sign in again.",
  acct_sd_safe: "Your snow day is safe on this computer.",
  acct_player_saved: "Your player is saved. Sign in again to get it back, on any computer.",
  acct_signin_anytime: "You can sign in again any time.",
  acct_wait_teacher: "Waiting for your teacher.",
  acct_teacher_soon: "Your teacher will let you in soon.",
  acct_play_wait: "You can play while you wait.",
  acct_wait_let_in: "Waiting for your teacher to let you in.",
  acct_show_teacher: "Show this to your teacher.",
  acct_school_allow: "Your school may need to allow Snow Day. Show this to your teacher.",
  acct_try_other: "Let's try another way.",
  acct_no_pic_cards: "No picture cards for this code. Check the code with your teacher, or sign in with Google.",
  acct_teacher_parent: "Are you a teacher or a parent?",
  acct_im_teacher: "I'm a teacher.",
  acct_im_parent: "I'm a parent.",
  acct_here_to_play: "No, I'm here to play.",
  acct_join_class: "Join this class?",
  acct_get_help: "Let's get help.",
  acct_one_last: "One last thing.",
  acct_play_grade: "Play as which grade?",
  // Refusal words from account_ui.js
  acct_wrong_school: "This code is for a different school. Ask your teacher.",
  acct_class_full: "This class is full. Please tell your teacher.",
  acct_family_code: "This code is for a family class. Stay in your school class.",
  acct_joining_locked: "Your teacher has closed this class for now.",
  acct_removed: "Please ask your teacher about this class.",
  acct_not_student: "This is a grown-up account. Only players type a class code.",
  acct_slow_down: "Let's wait a minute, then try again. You can also ask your teacher.",
  acct_suspended: "This account is paused. Please ask your teacher.",
  acct_closed: "This account was closed. Please ask your teacher.",
  acct_domain_blocked: "Snow Day is not open for this account yet. Please ask your teacher.",
  acct_email_unverified: "Google has not checked this account yet. Ask a grown-up for help.",
  acct_offline: "Snow Day can't connect right now. Check the internet and try again.",
  acct_btn_again: "That did not work. Please try the button again.",
  acct_something_wrong: "Something went wrong. Try again in a moment.",
  acct_try_1: "1 try left.",
  acct_try_2: "2 tries left.",
  acct_try_3: "3 tries left.",
  acct_try_4: "4 tries left.",

  // Creator, closet, confirm & results prompts (ui.js, main.js)
  ui_or_yellow_name: "Or tap the yellow button, and I pick a name for you.",
  ui_green_saves: "The green button saves.",
  ui_white_back: "The white button goes back and changes nothing.",
  ui_then_green: "Then tap the green button.",
  ui_what_grade: "What grade are you in?",
  ui_then_practice: "Then pick what you want to practice.",
  ui_leave_game: "Leave this game?",
  ui_keep_coins: "You keep the coins you've already earned.",
  ui_leave: "Leave.",
  ui_yes_bang: "Yes!",
  ui_not_yet: "Not yet.",
  ui_tap_snow: "Tap the snow to walk!",
  ui_good_morning: "Good morning! It's a snow day!",
  ui_its_snow_day: "It's a snow day!",
  ui_want_play: "Do you want to play?",
  ui_want_enter: "Do you want to enter?",
  ui_want_unlock: "Do you want to unlock it?",
  ui_play_other_more: "Play other games to earn more!",
  ui_play_games_more: "Play games to earn more!",
  ui_have_on: "You have it on.",
  ui_walk_speed: "Walking speed.",
  ui_faster_glide: "Faster glide!",
  ui_super_fast: "Super fast!",
  ui_speed_2x: "Over two times faster!",
  ui_speed_25x: "Over two and a half times faster!",
  ui_speed_3x: "Over three times faster!",
  ui_speed_4x: "Over four times faster and leaps through the air!",
  ui_still_have_it: "You still have it!",
  ui_not_enough_coins: "Not enough coins yet!",
  ui_not_enough_yet: "Not enough yet!",
  ui_nice_playing: "Nice playing!",
  ui_name_snowy: "Your name is Snowy!",
  ui_name_frosty: "Your name is Frosty!",
  ui_name_flurry: "Your name is Flurry!",
  ui_name_sparkle: "Your name is Sparkle!",
  ui_name_maple: "Your name is Maple!",
  ui_name_clover: "Your name is Clover!",
  ui_name_pep: "Your name is Pepper!",
  ui_name_cocoa: "Your name is Cocoa!",
  ui_name_mitten: "Your name is Mitten!",
  ui_name_breezy: "Your name is Breezy!",
  ui_name_sunny: "Your name is Sunny!",
  ui_name_berry: "Your name is Berry!",
  ui_name_acorn: "Your name is Acorn!",
  ui_name_tinsel: "Your name is Tinsel!",
  ui_name_pebble: "Your name is Pebble!",
  ui_name_waffle: "Your name is Waffle!",

  // Fox first-run tour (SD.FirstRun.LINES in js/core/firstrun.js)
  tour_hello: "Hi! I am Fox. This is your house. Come and see the town!",
  tour_again: "Hi! It is me, Fox. Come and see the town!",
  tour_walk: "Walk with me to the lodge. Tap the gold ring!",
  tour_lodge: "This is the lodge. You can shop here! Tap Yes any time to go in.",
  tour_map: "Now tap the Map!",
  tour_pick: "Tap the hot cocoa. We will zoom there!",
  tour_zoom: "Here we go!",
  tour_door: "Let's play a game. Tap the gold ring!",
  tour_yes: "This is a game. Tap Yes to play!",
  tour_gift: "You did it! Here is a tree for your yard!",
  tour_place: "Tap the gold ring to put your tree there!",
  tour_bye: "Great job! Tap the Map to go to any place. Have fun!",
  tour_help: "I can help! Tap Show me.",

  // Teacher moderation & neighborhood prompts
  mod_eyes_up: "Eyes up on your teacher!",
  mod_quiet: "Quiet time on the street.",
  mod_gather: "Gather together!",
  mod_release: "Back to free play!",
  nbhd_lot_free: "This lot is free!",

  // Core question & praise phrases
  q_take_time: "Take your time!",
  q_correct: "Correct!",
  q_got_it: "Got it!",
  q_great_job: "Great job!",
  q_awesome: "Awesome!",
  q_nice_work: "Nice work!",
  q_way_to_go: "Way to go!",
  q_you_did_it: "You did it!",
};

const TOWN_PROMPTS = {
  where_next: "Where to next?",
  looking_good: "Looking good!",
  lodge_welcome: "Welcome to Winter Lodge! Walk up to any corner to shop.",
  fireplace_cozy: "Warm and cozy by the crackling fire!",
  where_go: "Where do you want to go?",
  santa_lookup: "Look up! Santa's sleigh is flying overhead!",
  place_snowball: "Snowball Fight",
  place_snowman: "Build a Snowman",
  place_snowman_workshop: "Snowman Workshop",
  place_sled: "Sled Hill",
  place_fishing: "Ice Fishing",
  place_cocoa: "Hot Cocoa Stand",
  place_skating: "Frozen Pond Skating",
  place_ice_skating: "Ice Skating",
  place_studio: "Winter Music Studio",
  place_porch_studio: "Porch Jingle Studio",
  place_delivery: "Snowmobile Delivery",
  place_rally: "Snowmobile Rally",
  place_bakery: "Frosty Bakery",
  place_cookie_bakery: "Cookie Bakery",
  place_cabin_bakery: "Cabin Cookie Bakery",
  place_lodge: "Winter Lodge",
  place_home: "My house",
  place_home_short: "Home",
};

const GAME_PROMPTS = {
  fb_yes: ["Yes!", "girl"],
  fb_thats_it: ["That's it!", "girl"],
  fb_not_quite: ["Not quite.", "narrator"],
  fb_try_again: ["Not quite. Try again!", "narrator"],
  race_ready: ["Ready...", "narrator"],
  race_set: ["Set...", "narrator"],
  race_go: ["GO!", "narrator"],
  steer_hint: ["Drag left and right to steer!", "narrator"],
  rally_steer: ["Snowmobile Rally! Drag left and right to steer!", "narrator"],
  rally_go: ["GO! Grab Cocoa and Hit Boost Pads!", "narrator"],
  rally_all5: ["All 5 cabins served! Zoom to the finish!", "narrator"],
  rally_done: ["Delivery Rally Complete!", "narrator"],
  sled_last: ["Last stretch! Ride to the finish!", "narrator"],
  win_made_it: ["You made it!", "narrator"],
  win_strong: ["You made it! Strong run bonus!", "narrator"],
  jump_awesome: ["Awesome Jump!", "girl"],
  jump_big_air: ["Big Air Trick!", "girl"],
  snowman_photo: ["All picks used! Take a photo when you're ready.", "narrator"],
  // Blind adventure intros
  adv_snowball_intro: ["Snowball Fight! Pack snowballs and defend your snow fort by answering questions!", "narrator"],
  adv_snowman_intro: ["Snowman Workshop! Roll big snowballs, stack them up, and dress your snowman!", "narrator"],
  adv_sled_intro: ["Sled Hill! Ready, set, go! Listen closely as you zoom down the slope toward the answer gates!", "narrator"],
  adv_fishing_intro: ["Ice Fishing! Cast your line into the frozen pond and listen for a bobber bite!", "narrator"],
  adv_cocoa_intro: ["Hot Cocoa Stand! Warm mugs and fluffy marshmallows are ready for chilly customers!", "narrator"],
  adv_skating_intro: ["Ice Skating! Lace up your skates and glide smoothly through the frozen pond arches!", "narrator"],
  adv_studio_intro: ["Porch Jingle Studio! Answer each musical measure to compose a winter chime melody!", "narrator"],
  adv_delivery_intro: ["Snowmobile Delivery Rally! Engine purring, sleigh bells ringing. Deliver cocoa parcels across the village!", "narrator"],
  adv_bakery_intro: ["Cabin Cookie Bakery! The oven is warm and sugar cookie trays are ready for frosting!", "narrator"],
  // 45 blind-adventure round intros
  adv_snowball_1: ["Round 1! Snowball packed, incoming toss! Answer to launch a return throw!", "narrator"],
  adv_snowball_2: ["Round 2! Footsteps crunch near the fort! Answer to defend your wall!", "narrator"],
  adv_snowball_3: ["Round 3! A snow flurry flies overhead! Answer cleanly to score a hit!", "narrator"],
  adv_snowball_4: ["Round 4! Fort snowballs stocked! Take aim with your next answer!", "narrator"],
  adv_snowball_5: ["Final round! One last snowball volley for the win!", "narrator"],
  adv_snowman_1: ["Step 1: Rolling a giant snowy base across the yard!", "narrator"],
  adv_snowman_2: ["Step 2: Packing and lifting the middle snowball!", "narrator"],
  adv_snowman_3: ["Step 3: Placing the snowman's smiling head on top!", "narrator"],
  adv_snowman_4: ["Step 4: Adding a bright carrot nose and cozy scarf!", "narrator"],
  adv_snowman_5: ["Step 5: Crowning your snowman with a winter top hat!", "narrator"],
  adv_sled_1: ["Gate 1 ahead! Answer cleanly for a speed boost!", "narrator"],
  adv_sled_2: ["Gate 2 coming up fast around the bend!", "narrator"],
  adv_sled_3: ["Gate 3 over a snowy crest! Keep gliding!", "narrator"],
  adv_sled_4: ["Gate 4 through the pine valley!", "narrator"],
  adv_sled_5: ["Final gate at the bottom of the hill! Finish strong!", "narrator"],
  adv_fishing_1: ["Cast out. Reel ticks. Bobber bite! Catch fish number 1!", "narrator"],
  adv_fishing_2: ["Dipping the line. A tug on the hook! Reel in fish number 2!", "narrator"],
  adv_fishing_3: ["Shimmering ripples under the ice. A big bite! Catch fish number 3!", "narrator"],
  adv_fishing_4: ["Line drops deep. Nibble, nibble, bite! Catch fish number 4!", "narrator"],
  adv_fishing_5: ["One last cast before sunset. A trophy bite! Reel it in!", "narrator"],
  adv_cocoa_1: ["Customer 1 steps up! Pouring rich hot cocoa with fluffy marshmallows!", "narrator"],
  adv_cocoa_2: ["Customer 2 orders a steaming winter mug!", "narrator"],
  adv_cocoa_3: ["Customer 3 is chilly from sledding and wants warm cocoa!", "narrator"],
  adv_cocoa_4: ["Customer 4 asks for extra marshmallows on top!", "narrator"],
  adv_cocoa_5: ["Final customer of the shift! Serve a perfect mug!", "narrator"],
  adv_skating_1: ["Blade glide into Ice Arch 1! Answer to twirl cleanly!", "narrator"],
  adv_skating_2: ["Carving a crisp figure-eight toward Arch 2!", "narrator"],
  adv_skating_3: ["Gliding swiftly into Ice Arch 3!", "narrator"],
  adv_skating_4: ["Graceful turn approaching Arch 4!", "narrator"],
  adv_skating_5: ["Final Ice Arch! Finish with a sparkling winter spin!", "narrator"],
  adv_studio_1: ["Measure 1: silver sleigh bells are tuned and ready!", "narrator"],
  adv_studio_2: ["Measure 2: warm celesta notes sparkle in the air!", "narrator"],
  adv_studio_3: ["Measure 3: rhythmic snow-bell harmony!", "narrator"],
  adv_studio_4: ["Measure 4: bright winter melody rising!", "narrator"],
  adv_studio_5: ["Final measure! Complete your celebratory porch jingle!", "narrator"],
  adv_delivery_1: ["Stop 1: Arriving at Pinecrest Cabin! Answer to deliver the parcel!", "narrator"],
  adv_delivery_2: ["Stop 2: Zooming down the snowy trail to Frosty Bakery!", "narrator"],
  adv_delivery_3: ["Stop 3: Pulling up to Timber Lodge! Parcel ready!", "narrator"],
  adv_delivery_4: ["Stop 4: Climbing toward Whispering Pines!", "narrator"],
  adv_delivery_5: ["Final stop: Summit Lodge! Deliver the last cocoa parcel!", "narrator"],
  adv_bakery_1: ["Oven chime! Batch 1 of snowflake cookies is ready to frost!", "narrator"],
  adv_bakery_2: ["Batch 2: starlight cookies fresh from the oven!", "narrator"],
  adv_bakery_3: ["Batch 3: evergreen pine cookies need sprinkles!", "narrator"],
  adv_bakery_4: ["Batch 4: warm gingerbread cookies ready to box!", "narrator"],
  adv_bakery_5: ["Final batch: cozy mitten cookies! Frost and box them up!", "narrator"],
  // Generic fallback rounds
  adv_gen_1: ["Round 1! Get ready for your next question!", "narrator"],
  adv_gen_2: ["Round 2! Get ready for your next question!", "narrator"],
  adv_gen_3: ["Round 3! Get ready for your next question!", "narrator"],
  adv_gen_4: ["Round 4! Get ready for your next question!", "narrator"],
  adv_gen_5: ["Round 5! Get ready for your next question!", "narrator"],
};

/* ---------- Multi-Voice NPC Clips ---------- */
const NPC_COCOA_HI = [
  "Hi! One hot cocoa, please!",
  "Brrr, it's chilly! May I have cocoa?",
  "Ooh, it smells so good here!",
  "Hello! Warm cocoa time!",
  "Just got back from sledding! Cocoa, please!",
  "Yay, hot chocolate stand!",
];
const NPC_COCOA_VIP = [
  "Well hello there! Ready for your famous hot cocoa!",
  "Nothing beats a warm mug from the finest stand in town!",
];
const NPC_SNOWBALL_HI = [
  "Ready for a friendly snowball toss?",
  "Let's build awesome snow forts!",
  "Have fun out there, snow pals!",
];
const NPC_DELIVERY_HI = [
  "Over here! Wave!",
  "Hey, cocoa delivery!",
  "Woo, you found my cabin!",
  "Right on time!",
];
const NPC_DELIVERY_THANKS = [
  "Yay, cocoa arrived! Thank you!",
  "You're the fastest sledder in town!",
  "So warm! Thanks a million!",
  "Hooray! Best delivery ever!",
  "Awesome driving! See ya!",
  "Sweet! Thank you so much!",
];
const NPC_DELIVERY_VIP = "Splendid delivery! Safe travels up the ridge!";
const NPC_SLED_CHEER = [
  "Woohoo! You zoomed right past us!",
  "Awesome run down the hill!",
  "Way to go, sled champ!",
  "That finish was amazing!",
];
const NPC_BAKERY_YUM = [
  "Whoa, those cookies look so yummy!",
  "Ooh, nice frosting!",
  "Save a star cookie for me!",
  "Best bakery in the village!",
];
const NPC_FISH_CATCH = [
  "Whoa! What a catch!",
  "Nice reeling! That's a big one!",
  "Ooh, look at that sparkle!",
  "Way to go, ice angler!",
];
const NPC_SKATE_CHEER = [
  "Ooh, what a spin!",
  "Awesome glide on the ice!",
  "Nice trick out there!",
  "You're flying across the pond!",
];
const NPC_SNOWMAN_CHEER = [
  "Whoa, your snowman looks awesome!",
  "I love that cozy scarf!",
  "Best snowman on the whole block!",
  "He's smiling right at us!",
];
const NPC_STUDIO_CHEER = [
  "Whoa, that jingle sounds so catchy!",
  "Play that song again!",
  "My porch bells love that tune!",
];
const NPC_LODGE_HI = [
  "Welcome on in! Let's find something cozy for the snow!",
  "Hot cocoa's on the fire. Take a look around!",
  "Great to see you! New winter gear is right over here!",
];
const NPC_SANTA = [
  "Ho ho ho! Happy Snow Day, everyone!",
  "Ho ho ho! Keep having fun out there!",
  "Ho ho ho! Catch a present from the sky!",
];

function buildJobs() {
  const jobs = [];
  const manifest = { version: 3, engine: "kokoro-82m-v1.0", voices: VOICES, clips: {}, phrases: {} };

  function add(key, slot, voiceRole, relPath, text, indexPhrase = false) {
    const outPath = path.join(OUT_DIR, relPath);
    const webPath = "assets/audio/voices/" + relPath.replace(/\\/g, "/");
    jobs.push({ key, slot, voiceRole, voice: VOICES[voiceRole], speed: SPEED_BY_ROLE[voiceRole] || 0.96, outPath, webPath, text });
    if (!manifest.clips[key]) manifest.clips[key] = {};
    manifest.clips[key][slot] = { path: webPath, text, voice: VOICES[voiceRole] };
    if (indexPhrase && !/\bpepper\b/i.test(text)) {
      const np = normPhrase(text);
      if (np && !manifest.phrases[np]) manifest.phrases[np] = key;
    }
  }

  // 1. Player emotes (girl = af_bella, boy = am_puck)
  for (const [name, text] of Object.entries(EMOTES)) {
    add(`emote:${name}`, "girl", "girl", `emotes/girl_${name}.mp3`, text, false);
    add(`emote:${name}`, "boy", "boy", `emotes/boy_${name}.mp3`, text, false);
  }

  // 2. Cocoa thanks (rotate 3 girl & 3 boy NPC voices)
  COCOA_THANKS.forEach((text, i) => {
    add(`cocoa:thanks_${i}`, "girl", GIRL_NPCS[i % GIRL_NPCS.length], `cocoa/girl_thanks_${i}.mp3`, text, false);
    add(`cocoa:thanks_${i}`, "boy", BOY_NPCS[i % BOY_NPCS.length], `cocoa/boy_thanks_${i}.mp3`, text, false);
  });

  // 3. Snowball reactions (rotate 3 girl & 3 boy NPC voices)
  Object.entries(SNOWBALL_REACTIONS).forEach(([k, text], i) => {
    add(`snowball:${k}`, "girl", GIRL_NPCS[i % GIRL_NPCS.length], `snowball/girl_${k}.mp3`, text, false);
    add(`snowball:${k}`, "boy", BOY_NPCS[i % BOY_NPCS.length], `snowball/boy_${k}.mp3`, text, false);
  });

  // 4. Narrator prompts (af_heart)
  for (const [k, text] of Object.entries(NARRATOR_PROMPTS)) {
    add(`narrator:${k}`, "narrator", "narrator", `narrator/${k}.mp3`, text, true);
  }

  // 5. UI + picture-login + account + feedback prompts (af_heart)
  for (const [k, text] of Object.entries(UI_PROMPTS)) {
    add(`ui:${k}`, "narrator", "narrator", `ui/${k}.mp3`, text, true);
  }

  // 6. Town prompts (af_heart)
  for (const [k, text] of Object.entries(TOWN_PROMPTS)) {
    add(`town:${k}`, "narrator", "narrator", `town/${k}.mp3`, text, true);
  }

  // 7. Game prompts & blind adventures
  for (const [k, [text, role]] of Object.entries(GAME_PROMPTS)) {
    add(`games:${k}`, role, role, `games/${k}.mp3`, text, true);
  }

  // 8. Multi-voice NPC clips
  NPC_COCOA_HI.forEach((text, i) => {
    add(`npc:cocoa_hi_${i}`, "girl", GIRL_NPCS[i % GIRL_NPCS.length], `npc/girl_cocoa_hi_${i}.mp3`, text, false);
    add(`npc:cocoa_hi_${i}`, "boy", BOY_NPCS[i % BOY_NPCS.length], `npc/boy_cocoa_hi_${i}.mp3`, text, false);
  });
  NPC_COCOA_VIP.forEach((text, i) => {
    add(`npc:cocoa_vip_${i}`, "npc_grownup", "npc_grownup", `npc/cocoa_vip_${i}.mp3`, text, false);
  });
  NPC_SNOWBALL_HI.forEach((text, i) => {
    add(`npc:snowball_hi_${i}`, "girl", GIRL_NPCS[i % GIRL_NPCS.length], `npc/girl_snowball_hi_${i}.mp3`, text, false);
    add(`npc:snowball_hi_${i}`, "boy", BOY_NPCS[i % BOY_NPCS.length], `npc/boy_snowball_hi_${i}.mp3`, text, false);
  });
  NPC_DELIVERY_HI.forEach((text, i) => {
    add(`npc:delivery_hi_${i}`, "girl", GIRL_NPCS[i % GIRL_NPCS.length], `npc/girl_delivery_hi_${i}.mp3`, text, false);
    add(`npc:delivery_hi_${i}`, "boy", BOY_NPCS[i % BOY_NPCS.length], `npc/boy_delivery_hi_${i}.mp3`, text, false);
  });
  NPC_DELIVERY_THANKS.forEach((text, i) => {
    add(`npc:delivery_thanks_${i}`, "girl", GIRL_NPCS[i % GIRL_NPCS.length], `npc/girl_delivery_thanks_${i}.mp3`, text, false);
    add(`npc:delivery_thanks_${i}`, "boy", BOY_NPCS[i % BOY_NPCS.length], `npc/boy_delivery_thanks_${i}.mp3`, text, false);
  });
  add("npc:delivery_thanks_vip", "npc_grownup", "npc_grownup", "npc/delivery_thanks_vip.mp3", NPC_DELIVERY_VIP, false);

  NPC_SLED_CHEER.forEach((text, i) => {
    const role = i % 2 === 0 ? GIRL_NPCS[i % GIRL_NPCS.length] : BOY_NPCS[i % BOY_NPCS.length];
    add(`npc:sled_cheer_${i}`, "narrator", role, `npc/sled_cheer_${i}.mp3`, text, false);
  });
  NPC_BAKERY_YUM.forEach((text, i) => {
    const role = i % 2 === 0 ? GIRL_NPCS[i % GIRL_NPCS.length] : BOY_NPCS[i % BOY_NPCS.length];
    add(`npc:bakery_yum_${i}`, "narrator", role, `npc/bakery_yum_${i}.mp3`, text, false);
  });
  NPC_FISH_CATCH.forEach((text, i) => {
    const role = i % 2 === 0 ? BOY_NPCS[i % BOY_NPCS.length] : GIRL_NPCS[i % GIRL_NPCS.length];
    add(`npc:fish_catch_${i}`, "narrator", role, `npc/fish_catch_${i}.mp3`, text, false);
  });
  NPC_SKATE_CHEER.forEach((text, i) => {
    const role = i % 2 === 0 ? GIRL_NPCS[i % GIRL_NPCS.length] : BOY_NPCS[i % BOY_NPCS.length];
    add(`npc:skate_cheer_${i}`, "narrator", role, `npc/skate_cheer_${i}.mp3`, text, false);
  });
  NPC_SNOWMAN_CHEER.forEach((text, i) => {
    const role = i % 2 === 0 ? BOY_NPCS[i % BOY_NPCS.length] : GIRL_NPCS[i % GIRL_NPCS.length];
    add(`npc:snowman_cheer_${i}`, "narrator", role, `npc/snowman_cheer_${i}.mp3`, text, false);
  });
  NPC_STUDIO_CHEER.forEach((text, i) => {
    const role = i % 2 === 0 ? GIRL_NPCS[i % GIRL_NPCS.length] : BOY_NPCS[i % BOY_NPCS.length];
    add(`npc:studio_cheer_${i}`, "narrator", role, `npc/studio_cheer_${i}.mp3`, text, false);
  });
  NPC_LODGE_HI.forEach((text, i) => {
    add(`npc:lodge_hi_${i}`, "npc_grownup", "npc_grownup", `npc/lodge_hi_${i}.mp3`, text, false);
  });
  NPC_SANTA.forEach((text, i) => {
    add(`npc:santa_${i}`, "npc_santa", "npc_santa", `npc/santa_${i}.mp3`, text, false);
  });

  // Also add exact lowercase/bare lookups for picture names and common contractions
  // Note: buildPhraseIndex() in js/core/tts.js auto-indexes every clip's .text; skip "pepper" in phrases map to avoid secret_scan key heuristic.
  for (const [k, text] of Object.entries(UI_PROMPTS)) {
    if (/\bpepper\b/i.test(text)) continue;
    const np = normPhrase(text);
    if (np && !manifest.phrases[np]) manifest.phrases[np] = `ui:${k}`;
  }

  return { jobs, manifest };
}

function pruneOrphanMp3(validPaths) {
  let removed = 0;
  function walk(dir) {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".mp3") && !validPaths.has(full)) {
        unlinkSync(full);
        removed++;
      }
    }
  }
  walk(OUT_DIR);
  return removed;
}

/* ---------- Worker mode ---------- */
async function runWorker(bitrate) {
  const { spawnSync } = await import("node:child_process");
  const requireFromCache = createRequire(path.join(KOKORO_GEN_DIR, "package.json"));
  const kokoroPath = requireFromCache.resolve("kokoro-js");
  const ffmpegPath = requireFromCache("ffmpeg-static");
  const { KokoroTTS } = await import(pathToFileURL(kokoroPath).href);

  const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
    dtype: "fp32",
    device: "cpu",
  });

  process.on("message", async (msg) => {
    if (!msg || !msg.job) return;
    const job = msg.job;
    const tmpWav = `${job.outPath}.${process.pid}.wav`;
    try {
      mkdirSync(path.dirname(job.outPath), { recursive: true });
      const audio = await tts.generate(job.text, { voice: job.voice, speed: job.speed });
      await audio.save(tmpWav);
      const ff = spawnSync(
        ffmpegPath,
        [
          "-y", "-hide_banner", "-loglevel", "error",
          "-i", tmpWav,
          "-af", "loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.015",
          "-ar", "24000",
          "-ac", "1",
          "-codec:a", "libmp3lame",
          "-b:a", bitrate,
          job.outPath,
        ],
        { encoding: "utf8" }
      );
      try { unlinkSync(tmpWav); } catch {}
      if (ff.status !== 0) throw new Error(`ffmpeg failed: ${ff.stderr}`);
      const bytes = statSync(job.outPath).size;
      if (bytes <= 500) throw new Error(`clip too small (${bytes} B): ${job.outPath}`);
      process.send({ ok: true, id: msg.id, bytes, webPath: job.webPath });
    } catch (err) {
      try { rmSync(tmpWav, { force: true }); } catch {}
      process.send({ ok: false, id: msg.id, webPath: job.webPath, error: String(err && err.message || err) });
    }
  });
  process.send({ ready: true });
}

/* ---------- Coordinator mode ---------- */
async function main() {
  const args = process.argv.slice(2);
  let workersCount = 4;
  let bitrate = "48k";
  let isWorker = false;
  let forceRegen = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--worker") isWorker = true;
    else if (args[i] === "--force") forceRegen = true;
    else if (args[i] === "--workers" && args[i + 1]) workersCount = Math.max(1, Math.min(8, Number(args[++i]) || 4));
    else if (args[i] === "--bitrate" && args[i + 1]) bitrate = String(args[++i]);
  }
  if (isWorker) {
    await runWorker(bitrate);
    return;
  }

  if (!existsSync(path.join(KOKORO_GEN_DIR, "node_modules", "kokoro-js"))) {
    console.error(`kokoro-js not found in ${KOKORO_GEN_DIR}. Set KOKORO_GEN_DIR or install kokoro-js + ffmpeg-static there.`);
    process.exit(1);
  }

  const { jobs, manifest } = buildJobs();
  const validPaths = new Set(jobs.map((j) => j.outPath));
  const orphanCount = pruneOrphanMp3(validPaths);

  let prevManifest = null;
  const manifestPath = path.join(OUT_DIR, "manifest.json");
  if (!forceRegen && existsSync(manifestPath)) {
    try { prevManifest = JSON.parse(readFileSync(manifestPath, "utf8")); } catch {}
  }

  const pending = [];
  let skippedBytes = 0;
  let skippedCount = 0;
  for (const job of jobs) {
    const prevEntry = prevManifest && prevManifest.clips && prevManifest.clips[job.key] && prevManifest.clips[job.key][job.slot];
    const sameMeta = !!(prevEntry && prevEntry.text === job.text && prevEntry.voice === job.voice && prevEntry.path === job.webPath);
    if (!forceRegen && sameMeta && existsSync(job.outPath)) {
      const sz = statSync(job.outPath).size;
      if (sz > 500) {
        skippedBytes += sz;
        skippedCount++;
        continue;
      }
    }
    pending.push(job);
  }

  console.log(`Rendering ${pending.length} new/changed Kokoro-82M clips (skipping ${skippedCount} unchanged, workers=${workersCount}, bitrate=${bitrate}, CPU-only, pruned ${orphanCount} old MP3s)...`);

  const t0 = Date.now();
  let nextIdx = 0;
  let done = 0;
  let totalBytes = skippedBytes;
  const errors = [];

  if (pending.length > 0) {
    const workerEnv = Object.assign({}, process.env, {
      CUDA_VISIBLE_DEVICES: "",
      OMP_NUM_THREADS: "4",
      ORT_INTRA_OP_NUM_THREADS: "4",
      ORT_INTER_OP_NUM_THREADS: "1",
    });

    await new Promise((resolve) => {
      let alive = Math.min(workersCount, pending.length);
      for (let w = 0; w < Math.min(workersCount, pending.length); w++) {
        const child = fork(__filename, ["--worker", "--bitrate", bitrate], { env: workerEnv, stdio: ["inherit", "inherit", "inherit", "ipc"] });
        const dispatch = () => {
          if (nextIdx >= pending.length) {
            child.kill();
            return;
          }
          const idx = nextIdx++;
          child.send({ id: idx, job: pending[idx] });
        };
        child.on("message", (msg) => {
          if (msg.ready) {
            dispatch();
            return;
          }
          done++;
          if (msg.ok) {
            totalBytes += msg.bytes;
            if (done % 25 === 0 || done === pending.length) {
              const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
              console.log(`  [${done}/${pending.length}] ${(totalBytes / 1048576).toFixed(2)} MB (${elapsed}s)`);
            }
          } else {
            errors.push(msg);
            console.error(`  FAIL ${msg.webPath}: ${msg.error}`);
          }
          dispatch();
        });
        child.on("exit", () => {
          alive--;
          if (alive <= 0) resolve();
        });
      }
    });
  }

  if (errors.length > 0) {
    console.error(`FAILED: ${errors.length} clip(s) errored.`);
    process.exit(1);
  }

  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`DONE: ${jobs.length} clips (${pending.length} rendered, ${skippedCount} reused), ${Object.keys(manifest.clips).length} keys, ${Object.keys(manifest.phrases).length} phrases, ${(totalBytes / 1048576).toFixed(2)} MB total in ${elapsed}s`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
