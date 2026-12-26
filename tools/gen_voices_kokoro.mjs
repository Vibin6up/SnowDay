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
    .replace(/\u2014|\u2013/g, " ")
    .replace(/\s*&\s*/g, " and ")
    .replace(/\s*\+\s*/g, " plus ");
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

  // 26 letters (A-Z) + 10 digits (0-9) for class codes & letter prompts (natural phonetic prompts for crisp af_heart audio)
  code_A: "A", code_B: "B", code_C: "C", code_D: "D", code_E: "E",
  code_F: "F", code_G: "G", code_H: "H", code_I: "I", code_J: "J",
  code_K: "K", code_L: "L", code_M: "M", code_N: "N", code_O: "O",
  code_P: "P", code_Q: "Q", code_R: "R", code_S: "S", code_T: "T",
  code_U: "U", code_V: "V", code_W: "W", code_X: "X", code_Y: "Y",
  code_Z: "Z",
  code_0: "0", code_1: "1", code_2: "2", code_3: "3", code_4: "4",
  code_5: "5", code_6: "6", code_7: "7", code_8: "8", code_9: "9",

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
  // Account greetings, starter player names & class names (prevents robotic fallback on title/mine screen)
  acct_hi_frost: "Hi, Frost!",
  acct_hi_im_frost: "Hi, I'm Frost!",
  acct_family_snow_street: "Family Snow Street",
  acct_hi_friend: "Hi, friend!",
  acct_welcome_back: "Welcome back!",
  acct_class_never_a: "Class codes never have a",
  acct_class_never_an: "Class codes never have an",
  acct_look_again: "Look again.",
  acct_ready_play: "Ready to play?",
  // Missing static math & ELA question stems (af_heart)
  q_clock_time: "What time does the clock show?",
  q_count_coins: "How much money is this? Count the coins.",
  q_coin_name: "What is the name of this coin?",
  q_shape_sides: "How many sides does this shape have?",
  q_what_shape: "What shape is this?",
  q_frac_dot: "What fraction is at the red dot?",
  q_frac_shaded: "What fraction of the shape is shaded?",
  q_area_squares: "Count the squares. What is the area in square units?",
  q_perim_rect: "What is the perimeter of the rectangle?",
  q_perim_sq: "What is the perimeter of the square?",
  q_which_prime: "Which number is prime?",
  q_dec_shaded: "What decimal shows the shaded part?",
  q_dec_greatest: "Which decimal is the greatest?",
  q_angle_kind: "What kind of angle is this?",
  q_vol_cubes: "How many unit cubes make this box? What is its volume?",
  q_worth_penny: "How much is a penny worth?",
  q_worth_nickel: "How much is a nickel worth?",
  q_worth_dime: "How much is a dime worth?",
  q_worth_quarter: "How much is a quarter worth?",
  q_ela_fig_kind: "What kind of figurative language is this?",
  q_ela_sim_met_idiom: "Is this a simile, a metaphor, or an idiom?",
  q_ela_mostly_about: "What is this mostly about?",
  q_ela_main_idea: "What is the main idea?",
  q_ela_lesson: "What is the lesson of this story?",
  q_ela_mood: "What is the mood, or feeling, of this passage?",
  q_ela_tone: "What is the narrator's tone, or attitude?",
  q_ela_idiom_mean: "What does this idiom mean?",
  q_ela_same_tense: "Which sentence keeps the verbs in the same tense?",
  q_ela_quotes: "Which sentence uses commas and quotation marks correctly? Read each one carefully.",
  q_ela_noun: "Which word is a noun?",
  q_ela_verb: "Which word is a verb?",
  q_ela_adj: "Which word is an adjective? An adjective describes a noun.",
  q_ela_not_happy: "Which word means not happy?",
  q_ela_without_fear: "Which word means without fear?",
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

  // M8/M9/M10 UI titles & labels (single narrator voice af_heart)
  m10_todays_snow_day: "Today's Snow Day",
  m10_proud_wrap_up: "Proud Wrap-Up",
  m10_winter_fish_book: "Winter Fish Book",
  m10_my_creations: "My Creations",
  m10_how_to_play: "How to Play",
  m10_snow_post_office: "Snow Post Office",
  m10_alpine_weather_station: "Alpine Weather Station",
  m10_comfort_settings: "Comfort Settings",
  m10_saving_for: "Saving For",
  m10_founding_snow_friend: "Founding Snow Friend",
  m10_skate_together: "Skate Together",
  m10_coop_cocoa: "Co-op Cocoa",
  m10_jam_session: "Jam Session",
  m10_class_blizzard: "Class Blizzard",
  m10_winter_postcards: "Winter Postcards",
  m10_keepsake_stamp_album: "Keepsake Stamp Album",
  m10_reading_highlighter: "Reading Highlighter",
  m10_number_line: "Number Line",
  m10_fraction_bars: "Fraction Bars",
  m10_ten_frame: "Ten Frame",
  m10_today_goals: "Today and Goals",
  m10_mailbox: "Mailbox",
  m10_weather: "Weather",
  m10_comfort: "Comfort",

  // M11/M12 UI titles & labels (single narrator voice af_heart)
  m12_village_events_finds: "Village Events and Little Finds",
  m12_events_finds: "Events and Finds",
  m12_snow_festival: "Snow Festival",
  m12_heart_lights: "Heart Lights",
  m12_kindness_week: "Kindness Week",
  m12_hundredth_day: "Hundredth Day",
  m12_winter_lights: "Winter Lights",
  m12_snowball_meadow: "Snowball Meadow",
  m12_gingerbread_house: "Gingerbread House",
  m12_alpine_log_lodge: "Alpine Log Lodge",
  m12_starry_observatory: "Starry Observatory",
  m12_pine_treehouse: "Pine Treehouse",
  m12_geared_clock: "Geared Clock",
  m12_coins_bills: "Coins and Bills",
  m12_array_grid: "Array Grid",
  m12_fraction_circles: "Fraction Circles",
  m12_badges_projects: "Badges and Projects",
  m12_skill_badges: "Skill Badges",
  m12_street_projects: "Street Projects",
  m12_travel_stunts: "Travel Stunts",
  m12_founder_crown: "Founder Crown",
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

function slugify(text) {
  return normPhrase(text)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "clip";
}

function loadQPhraseSet() {
  const qPath = path.join(ROOT, "assets", "audio", "q", "index.json");
  if (!existsSync(qPath)) return new Set();
  try {
    const q = JSON.parse(readFileSync(qPath, "utf8"));
    return new Set(Object.keys((q && q.phrases) || {}));
  } catch {
    return new Set();
  }
}

const SECRET_KEY_RE = /(?:secret|token|pepper|api[_-]?key|csrf[_-]?key|private[_-]?key|client[_-]?secret|access[_-]?key)/i;

function isSafePhraseKey(np) {
  if (!np) return false;
  const lastWord = np.split(" ").pop() || "";
  if (SECRET_KEY_RE.test(lastWord)) return false;
  return true;
}

/* ---------- Numbers (0..100) + Glue + Items + Extra Static Phrases (af_heart) ---------- */
const GLUE_WORDS = {
  hundred: "hundred",
  thousand: "thousand",
  minus: "minus",
  and: "and",
  of: "of",
  more: "more",
  left: "left",
  for: "for",
  grade: "grade",
  goals: "goals",
  secret_rewards: "secret rewards",
  coin: "coin",
  coins: "coins",
  star: "star",
  stars: "stars",
  dollar: "dollar",
  dollars: "dollars",
  cent: "cent",
  cents: "cents",
  // Numbers/time/place-value/fractions/units for question stitching
  point: "point",
  oh: "oh",
  oclock: "o'clock",
  or: "or",
  one: "one",
  ones: "ones",
  ten: "ten",
  tens: "tens",
  hundreds: "hundreds",
  half: "half",
  halves: "halves",
  third: "third",
  thirds: "thirds",
  fourth: "fourth",
  fourths: "fourths",
  fifth: "fifth",
  fifths: "fifths",
  sixth: "sixth",
  sixths: "sixths",
  eighth: "eighth",
  eighths: "eighths",
  tenth: "tenth",
  tenths: "tenths",
  twelfth: "twelfth",
  twelfths: "twelfths",
  hundredth: "hundredth",
  hundredths: "hundredths",
  thousandth: "thousandth",
  thousandths: "thousandths",
  ninth: "ninth",
  ninths: "ninths",
  twos: "2s",
  fives: "5s",
  tens_pl: "10s",
  hundreds_pl: "100s",
  inch: "inch",
  inches: "inches",
  foot: "foot",
  feet: "feet",
  yard: "yard",
  yards: "yards",
  mile: "mile",
  miles: "miles",
  centimeter: "centimeter",
  centimeters: "centimeters",
  meter: "meter",
  meters: "meters",
  millimeter: "millimeter",
  millimeters: "millimeters",
  kilometer: "kilometer",
  kilometers: "kilometers",
  gram: "gram",
  grams: "grams",
  kilogram: "kilogram",
  kilograms: "kilograms",
  liter: "liter",
  liters: "liters",
  milliliter: "milliliter",
  milliliters: "milliliters",
  pound: "pound",
  pounds: "pounds",
  ounce: "ounce",
  ounces: "ounces",
  cup: "cup",
  cups: "cups",
  pint: "pint",
  pints: "pints",
  quart: "quart",
  quarts: "quarts",
  gallon: "gallon",
  gallons: "gallons",
  hour: "hour",
  hours: "hours",
  minute: "minute",
  minutes: "minutes",
  second: "second",
  seconds: "seconds",
  day: "day",
  days: "days",
  week: "week",
  weeks: "weeks",
  month: "month",
  months: "months",
  year: "year",
  years: "years",
  unit: "unit",
  units: "units",
  group: "group",
  groups: "groups",
  kid: "kid",
  kids: "kids",
  cookie: "cookie",
  cookies: "cookies",
  mitten: "mitten",
  mittens: "mittens",
  snowball: "snowball",
  snowballs: "snowballs",
  snowflake: "snowflake",
  snowflakes: "snowflakes",
  sticker: "sticker",
  stickers: "stickers",
  marble: "marble",
  marbles: "marbles",
  book: "book",
  books: "books",
  pencil: "pencil",
  pencils: "pencils",
  apple: "apple",
  apples: "apples",
  flower: "flower",
  flowers: "flowers",
  button: "button",
  buttons: "buttons",
  card: "card",
  cards: "cards",
  octagon: "octagon",
  heptagon: "heptagon",
  decagon: "decagon",
  parallelogram: "parallelogram",
  cylinder: "cylinder",
  cone: "cone",
  sphere: "sphere",
  cube: "cube",
  pyramid: "pyramid",
  prism: "prism",
  yes: "yes",
  no: "no",
  acute: "acute",
  obtuse: "obtuse",
  straight: "straight",
  penny: "penny",
  nickel: "nickel",
  dime: "dime",
  quarter: "quarter",
  prime: "prime",
  composite: "composite",
  circle: "circle",
  square: "square",
  triangle: "triangle",
  rectangle: "rectangle",
  hexagon: "hexagon",
  pentagon: "pentagon",
  oval: "oval",
  diamond: "diamond",
  trapezoid: "trapezoid",
  rhombus: "rhombus",
  simile: "simile",
  metaphor: "metaphor",
  idiom: "idiom",
  personification: "personification",
  hyperbole: "hyperbole",
  alliteration: "alliteration",
  noun: "noun",
  verb: "verb",
  adjective: "adjective",
  adverb: "adverb",
  pronoun: "pronoun",
};

const GLUE_PHRASES = {
  you_got: "You got",
  got: "Got",
  equipped: "equipped",
  placed_in_yard: "placed in your yard",
  placed_on_porch: "placed on your porch",
  placed: "placed",
  put_away: "put away",
  is_following_you: "is following you",
  you_adopted: "You adopted",
  you_unlocked: "You unlocked",
  your_name_is: "Your name is",
  you_joined: "You joined",
  pick_name_for_your: "Pick a name for your",
  pick_spot_swap_for: "Pick a spot to swap for",
  snowmobile_color: "snowmobile color",
  you_need: "You need",
  you_will_have: "You will have",
  buy: "Buy",
  adopt: "Adopt",
  plus: "Plus",
  warmup_bonus_plus: "Warm-up bonus, plus",
  it_costs: "It costs",
  you_keep_your: "You keep your",
  get_it_right_for: "Get it right for",
  unlock_it_for: "Unlock it for",
  get: "Get",
  first: "first",
  is_locked: "is locked",
  ready_for_yard: "is ready for your yard",
  needs: "needs",
  the_answer_is: "The answer is",
  welcome: "Welcome",
  meet: "Meet",
  nice: "Nice",
  cocoa_parcels: "cocoa parcels",
  order: "Order",
  right: "right",
  look_at_your: "Look at your",
  cookies: "cookies",
  // Greeting glue
  hi: "Hi",
  hi_im: "Hi, I'm",
  are_you: "Are you",
  yes_im: "Yes, I'm",
  // Math & ELA question stitch glue
  what_is: "What is",
  times: "times",
  divided_by: "divided by",
  minus: "minus",
  is_it: "Is it",
  is: "Is",
  less_than_eq_greater: "less than, equal to, or greater than",
  less_than: "less than",
  equal_to: "equal to",
  greater_than: "greater than",
  round: "Round",
  to_the_nearest: "to the nearest",
  how_many_tens_in: "How many tens are in",
  how_many_ones_in: "How many ones are in",
  how_many_hundreds_in: "How many hundreds are in",
  how_many: "How many",
  are_in: "are in",
  are_shared_equally_by: "are shared equally by",
  kids_each_get: "kids. How many does each kid get?",
  what_number_is_that: "What number is that?",
  make_what_number: "make what number?",
  count_by: "Count by",
  what_comes_next: "What comes next?",
  in_the_number: "In the number",
  what_value_of_digit: "what is the value of the digit",
  rows_of: "rows of",
  columns_of: "columns of",
  how_many_in_all: "How many in all?",
  which_one_is: "Which one is",
  which_picture_shows: "Which picture shows",
  which_fraction_equal_to: "Which fraction is equal to",
  is_equal_to_how_many: "is equal to how many",
  which_num_factor_of: "Which number is a factor of",
  which_num_multiple_of: "Which number is a multiple of",
  in_simplest_form: "in simplest form",
  as_a_decimal: "as a decimal",
  open_paren: "open parenthesis",
  close_paren: "close parenthesis",
  area_rect_sq: "What is the area of the rectangle in square",
  vol_box_cu: "What is the volume of the box in cubic",
  a_circle: "a circle",
  a_square: "a square",
  a_triangle: "a triangle",
  a_rectangle: "a rectangle",
  a_hexagon: "a hexagon",
  a_pentagon: "a pentagon",
  a_diamond: "a diamond",
  an_oval: "an oval",
  a_trapezoid: "a trapezoid",
  a_rhombus: "a rhombus",
  // ELA stitch glue
  which_word_starts_with: "Which word starts with the same sound as",
  which_word_ends_with: "Which word ends with the same sound as",
  which_word_rhymes_with: "Which word rhymes with",
  which_word_means: "Which word means",
  which_word_fits: "Which word fits?",
  which_verb_fits: "Which verb fits?",
  which_word_almost_same: "Which word means almost the same as",
  which_word_opposite: "Which word means the opposite of",
  which_mark_end: "Which mark goes at the end?",
  listen: "Listen:",
  blank: "blank",
  what_does_word: "What does the word",
  what_does: "What does",
  mean: "mean?",
  what_part_of_speech: "What part of speech is the word",
  which_short_way_write: "Which is the short way to write",
  which_root_means: "Which root means",
  which_prefix_means: "Which prefix means",
  which_suffix_means: "Which suffix means",
  use_the_word: "Use the word",
  which_two_letters_start: "Which two letters make the sound at the start of",
  which_vowel_team_finishes: "Which vowel team finishes the word",
  which_letters_finish: "Which letters finish the word",
  in_the_word: "In the word",
  what_does_the_root: "what does the root",
  think_about_parts: "Think about its parts:",
  plus_what_word_makes: "plus what word makes",
  your_code: "Your code:",
  // Math & mini-game dynamic stitch glue
  groups_of: "groups of",
  snowballs_keep_going: "snowballs! Keep going, or decorate.",
  right_so_you_get: "right, so you get",
  you_get: "You get",
  decoration_picks: "decoration picks",
  optional_goal: "Optional goal:",
  picks: "picks",
  picks_lets_decorate: "picks. Let's decorate!",
  streak_boxed: "streak! Boxed!",
  bonus_round: "Bonus round:",
  bonus_seconds: "bonus seconds!",
  of_3_right_voices: "of 3 right! New voices unlocked!",
  hmm_i_ordered: "Hmm, I ordered",
};

// Natural phonetic prompts so Kokoro af_heart pronounces bare single letters crisply (no "Teuh"!).
const TTS_PROMPTS = {
  "ui:code_A": "ay",
  "ui:code_B": "bee",
  "ui:code_C": "see",
  "ui:code_D": "dee",
  "ui:code_E": "ee",
  "ui:code_F": "eff",
  "ui:code_G": "gee",
  "ui:code_H": "aych",
  "ui:code_I": "eye",
  "ui:code_J": "jay",
  "ui:code_K": "kay",
  "ui:code_L": "ell",
  "ui:code_M": "em",
  "ui:code_N": "en",
  "ui:code_O": "oh",
  "ui:code_P": "pee",
  "ui:code_Q": "cue",
  "ui:code_R": "are",
  "ui:code_S": "ess",
  "ui:code_T": "tee",
  "ui:code_U": "you",
  "ui:code_V": "vee",
  "ui:code_W": "double you",
  "ui:code_X": "ex",
  "ui:code_Y": "why",
  "ui:code_Z": "zee",
  "word:twos": "twos",
  "word:fives": "fives",
  "word:tens_pl": "tens",
  "word:hundreds_pl": "hundreds",
  "word:oh": "oh",
};

const EXTRA_STATIC_PHRASES = {
  // UI / phone / shop / celebrate
  ui_phone_sideways: "Turn your phone sideways!",
  ui_ride_tap_ride: "Tap Ride to use it.",
  ui_ride_tap_equip: "Tap Equip to use it.",
  ui_its_yours: "It's yours!",
  ui_deco_waiting_one: "You have a decoration waiting!",
  ui_deco_waiting_many: "You have decorations waiting!",
  ui_yard_full: "Your yard is full.",
  ui_pick_new_name_done: "Pick a new name, or tap Done.",
  ui_tap_go_short: "Tap Go!",
  cel_goal: "Goal Unlocked!",
  cel_badge: "Badge Earned!",
  cel_reward: "Secret Reward!",
  cel_streak: "Hot Streak!",
  cel_milestone: "Snow Star Moment!",

  // Town / squall / Santa / Mail Plane
  town_found_flake: "You found a Golden Snowflake!",
  town_found_all_flakes: "You found every golden snowflake today!",
  town_nice_cozy: "Nice and cozy!",
  town_great_thinking: "Great thinking!",
  town_snow_flurry: "Big snow flurry! Head to the Lodge or Home for a warm-up bonus, or find a Golden Snowflake!",
  town_lodge_blurb: "Winter Lodge! Warm up and shop for pets, clothes, rides and porch flair.",
  town_santa_pick: "Santa dropped three presents. Pick one!",
  town_santa_waits: "A present is waiting by your door!",
  town_santa_got: "A present from Santa!",
  town_santa_extra: "A shiny ornament from Santa!",
  town_santa_ask: "Santa has a question for you!",
  town_santa_menu: "A present is waiting for you! Say Open your present.",
  town_plane_look: "Look up! The mail plane is flying overhead!",
  town_plane_pick: "The mail plane dropped three supply packages. Pick one!",
  town_plane_waits: "A supply package is waiting by your door!",
  town_plane_got: "A supply package from the mail plane!",
  town_plane_extra: "A letter with a pretty stamp from the mail plane!",
  town_plane_ask: "The mail plane has a question for you!",
  town_plane_menu: "A supply package is waiting for you! Say Open your package.",

  // Game banners & prompts
  games_sled_keep_riding: "Not quite. Keep riding!",
  games_sled_tap_go: "Tap Go! Steer with left and right!",
  games_sled_tap_go_long: "Tap Go when you are ready! Steer left and right, or tap a gate.",
  games_sled_drag_steer: "Drag or use left and right to steer!",
  games_rally_drag_steer: "Snowmobile Rally! Drag or use left and right to steer!",
  games_rally_next_cabin: "Not quite. On to the next cabin!",
  games_rally_delivered: "Warm cocoa delivered!",
  games_bakery_showcase: "Bakery Box Showcase! Look at your 5 cookies!",
  games_bakery_welcome: "Welcome to the Cookie Bakery! Bake 5 cozy orders!",
  games_bakery_frost: "Fresh out of the oven! Frost and decorate your cookie!",
  games_bakery_nice_try: "Nice try! You can still frost it and add sprinkles!",
  games_fishing_boot: "Not quite. Haha, an old boot!",
  games_fishing_intro_short: "Ice fishing! Right answers catch fish.",
  games_skating_keep: "Not quite. Keep skating!",
  games_snowman_too_big: "Now it's too big. Tap Squish!",
  games_snowman_bigger: "Roll it a little bigger first!",
  games_snowman_bottom: "Make a big one for the bottom! Packing on more snow.",
  games_snowman_five: "Five snowballs! What a tall snowman!",
  games_snowman_top_big: "Too big for on top! Tap Squish.",
  games_snowman_fits: "Now it fits! Tap the stand to stack it.",
  games_snowman_took_off: "Took one off! Roll it, or tap the stand to put it back.",
  games_snowman_roll: "Tap the snow or drag the ball to roll it. It gets bigger!",
  games_snowman_cheese: "Say cheese!",
  games_snowman_as_big: "That's as big as it gets!",
  games_snowman_just_right: "Just right! Tap the stand to stack it.",
  games_snowman_big_bottom: "Big enough for the bottom! Tap the stand.",
  games_snowman_big_bottom_top: "A big bottom! Now roll a smaller one for on top.",
  games_snowman_roll_smaller: "Now roll a smaller one for on top!",
  games_snowman_add_more: "A snowman! Add more, or tap Ready to decorate.",
  games_snowman_unlock: "Answer questions to unlock decorations!",
  games_snowman_unlock_more: "Answer questions to unlock more decorations! You already have 2 free picks.",
  games_snowman_no_picks: "No picks left! Tap one you used to take it off.",
  games_snowman_pick_first: "Pick a decoration first!",
  games_snowman_matched: "You matched the request!",
  games_snowman_matched_ws: "You matched the workshop request!",
  games_studio_unlock: "Answer 3 questions to unlock new instruments!",
  games_studio_compose: "Time to compose your Porch Jingle!",
  games_studio_all5: "Awesome! You unlocked all 5 instruments!",
  games_studio_3_of_3: "3 of 3! All 5 voices!",
  games_studio_tap_squares: "Tap the colorful squares to compose your Porch Jingle!",
  games_bakery_boxed: "Cookie boxed!",
  games_bakery_packed: "Cookie packed! Ready for the next order!",
  games_bakery_solve: "Solve to bake!",
  games_cocoa_wrong: "Not quite, but it still smells good!",
  games_cocoa_add_marsh: "Add some marshmallows first!",
  games_cocoa_tray_full: "The tray is full!",
  games_cocoa_is_most: "is the most.",
  games_cocoa_tap_bowl: "Tap the bowl, then Serve!",
  games_cocoa_open: "Open for business! Serve each order.",
  games_cocoa_perfect: "Perfect shift! Every order right!",
  games_cocoa_cozy_done: "Cozy shift done! Great job!",
  games_fishing_treasure_find: "Sunken Treasure! What a find!",
  games_fishing_trout_catch: "Golden Trout! What a catch!",
  games_fishing_slipped: "It slipped away. Maybe next time!",
  games_fishing_treasure_quick: "Sunken Treasure! Tap it quick!",
  games_fishing_trout_quick: "A Golden Trout! Tap it quick!",
  games_fishing_what_catch: "What a catch!",
  games_fishing_nice: "Nice fishing!",
  games_fishing_haha_boot: "Haha, an old boot!",
  games_skating_3_stars: "3 Ice Stars!",
  games_skating_tap_drag: "Tap, drag, or use arrow keys to skate!",
  games_skating_intro: "Skate around, catch stars, and find the right answers!",
  games_snowball_tap_plus: "Tap the green plus to build!",
  games_snowball_build_fort: "Build your snow fort! Tap a green plus to pack a block.",
  games_snowball_great_fort: "Great fort!",
  games_snowball_packed_last: "We packed your last blocks for you. Great fort!",
  games_snowball_tap_kid: "Tap a kid to throw!",
  games_snowball_tap_throw_duck: "Tap to throw! Duck to hide.",
  games_snowball_calm_hint: "Tap a kid to throw! The other kids won't throw back.",
  games_snowball_mega_hint: "Tap to throw! Hold Duck to hide and make snowballs. Block 5 snowballs for a Mega Snowball!",
  games_snowball_times_up: "Time's up! Question break!",
  games_snowball_times_up_long: "Time's up! Question break! The more you get right, the longer the bonus round.",
  games_snowball_fort_fixed: "Fort fortified! Get ready!",
  games_snowball_get_ready: "Get ready!",
  games_snowball_ice_calm: "Your fort is fixed with ice blocks! Get ready!",
  games_snowball_ice_fast: "Your fort is fixed with ice blocks! They throw faster now!",
  games_snowball_faster_now: "They throw faster now!",
  games_snowball_champ: "What a snowball champ!",
  games_snowball_great_fight: "Great snowball fight!",
  games_snowball_all_packed: "All packed! Tap Ready!",
  games_snowball_all_14: "All 14 blocks packed! Tap Ready!",
  // Core UI spoken cues (keepsake_books How-to-Play, town, save)
  ui_cue_snowball: "Tap to toss snowballs, slide side to side, and hold to duck behind your fort!",
  ui_cue_snowman: "Drag to roll snowballs big, stack smaller ones on top, then tap to dress your snowman!",
  ui_cue_sled: "Steer left or right on the hill, pick the right answer gate and press Go, and scoop snowflakes!",
  ui_cue_fishing: "Drop your line into the ice hole, tap the fish with the right answer, and tap Reel when you see the red bite mark!",
  ui_cue_cocoa: "Look at the order bubble, tap the matching mug or add marshmallows, then serve with whipped cream!",
  ui_cue_skating: "Glide around the ice rink with arrows or drag, skate through the right ice arch, and collect glowing stars!",
  ui_cue_studio: "Tap colorful note squares to build a melody, switch cozy instruments, and press Play to hear your jingle!",
  ui_cue_delivery: "Steer your snowmobile left and right, scoop up cocoa parcels, and ride into the right answer porch!",
  ui_cue_bakery: "Pick a frosting color, tap the cookie to add fun sprinkles, then pack it into your ribbon gift box!",
  ui_say_yes_no: "Say yes, or no thanks.",
  ui_save_players_back: "Players are back:",
  ui_save_already_here: "All the players in the copy are already here.",
  ui_coming_soon: "is coming soon!",
};

const ITEM_NAMES = [
  // Rides, snowmobile paints, snow trails
  "Boots", "Ice Skates", "Skis", "a Snowboard", "Snowboard", "Snowmobile", "Holiday Reindeer",
  "Candy-Apple Red", "Midnight Navy", "Glacier Teal", "Cosmic Violet", "Frost Mint", "Sunbeam Gold", "Evergreen Pine",
  "Classic Tracks", "Frost Sparkle", "Starlight Dust", "Aurora Glow", "Rainbow Ribbon",
  // Hats
  "None", "Beanie", "Earmuffs", "Beanie + Muffs", "Bear ears", "Cat ears", "Trapper hat", "Antlers",
  "Santa hat", "Elf hat", "Snowman top hat", "Crown", "Wizard hat", "Starlight halo", "Ice crown", "Aurora Crown",
  // Jackets
  "Puffer", "Parka", "Vest", "Hoodie", "Color block", "Sporty", "Knit sweater", "Winter cape",
  "Holiday sweater", "Gingerbread coat", "Candy stripe coat", "Elf tunic", "Santa coat", "Starlight cape", "Northern Lights Cape",
  // Backpacks
  "Backpack", "Penguin pack", "Kitty pack", "Cocoa pack", "Rocket pack", "Giant present",
  "Giant candy cane", "Jingle bells", "Giant lollipop", "Gingerbread pack", "Mini Xmas tree",
  "Snowglobe pack", "Frost wings", "Galaxy Jetpack",
  // Suits
  "Normal Clothes", "Snow Kitty", "Cozy Puppy", "Penguin", "Arctic Fox", "Snowy Owl",
  "Sled Husky", "Snowman", "Cardinal", "Cozy Yeti", "Snow Bunny", "Polar Cub", "Reindeer",
  // Porch & yard
  "Forest Pine", "Holly Red", "Sunburst Gold", "Midnight Star", "Peppermint",
  "Classic Pine", "Winter Berry", "Golden Bell", "Frosted Ice", "Twinkle Wreath",
  "Party Bulbs", "Warm Amber", "Icicle Blue", "Aurora String", "Candy Glow",
  "No Icicles", "Crystal Ice Icicles", "Rainbow Dripping Icicles",
  "Cabin Brass", "Frost Lantern", "Crimson Glow",
  "Cozy Woven", "Holly Welcome", "Starry Mat",
  "Classic Box", "Snowman Post", "Cocoa Mug", "Star Rocket",
  "Cozy Mini Pine", "Glowing Snow Lantern", "Snow Puppy", "Friendly Snow Puppy", "Holiday Gift Stack",
  "Giant Inflatable Snowman", "Giant Inflatable Penguin", "Giant Inflatable Santa", "Giant Inflatable Reindeer",
  "Giant Inflatable Kitty", "Giant Inflatable Gingerbread", "Giant Inflatable Polar Bear",
  "Giant Inflatable Rudolph", "Giant Inflatable Winter Friend", "Golden Snowglobe", "Empty Spot", "Clear Spot",
  "Red pom-pom hat", "Red winter coat",
  // Emotes
  "Wave", "Cheer", "Clap", "Dance", "Thumbs up", "Hop", "Snow angel", "Frost Comet",
  "Backflip", "Juggle", "Waddle", "Robot", "Super Spin",
  // Sled tiers & achievement reward titles
  "Bunny Slope", "Pine Run", "Avalanche Peak",
  "Snow Many Firsts!", "Ice to Meet You!", "Frost Comet Emote", "Sleigh My Name!",
  "Freeze the Day!", "You're Snow Smart!", "Special Delivery!",
  // Pet species & variant names
  "No pet", "Baby Penguin", "Husky Pup", "Mini Snowman", "Winter Bird", "Baby Yeti", "Mini Rudolph",
  "Grey Tabby", "Orange Tabby", "Snow White", "Midnight Black", "Calico",
  "Red Cardinal", "Tropical Parrot", "Blue Jay", "Gold Canary",
  "Glacier Blue", "Berry Purple", "Golden", "Chocolate", "Spotted",
  "Black & Tan", "Grey & White", "Copper Red", "Pure White", "Black & Silver",
  "Arctic White", "Red Fox", "Silver Fox", "Frost Blue", "Tawny Barn", "Great Horned",
  "Dutch Spotted", "Cinnamon", "Lop Grey", "Polar White", "Grizzly Brown", "Giant Panda",
  "Emperor", "Royal Blue", "Frost Pink", "Crimson Scarf", "Glacier Scarf", "Golden Scarf",
  // Snowman Workshop themes, decorations, names & bakery/delivery names
  "Royal Frosty", "Cozy Snowman", "Classic Frosty", "Silly Buddy", "Starry Frosty",
  "Any Scarf", "Beanie and Scarf", "Top Hat and Carrot", "Rainbow Buttons and Earmuffs", "Star Buttons and Scarf",
  "Coal eyes", "Carrot nose", "Coal smile", "Coal buttons", "Rainbow buttons", "Gold star buttons",
  "Stick arms", "Top hat", "Red scarf", "Blue scarf", "Green scarf",
  "King Frosty", "Queen Flurry", "Princess Sparkle", "Prince Snowflake",
  "Mr. Frosty", "Sir Snowball", "Professor Chill", "Lord Flurry",
  "Frosty Jr.", "Captain Chill", "Snowy McFlake", "Little Flurry",
  "Chilly Willy", "Flurry the Snowman",
  "Snowflake Crunch", "Starlight Sugar", "Evergreen Pine", "Gingerbread Joy", "Cozy Mittens",
  "Pinecrest Cabin", "Maple Hollow", "Cocoa Ridge", "Starlight Chalet", "Summit Lodge",
  // Easy player names (bare word)
  "Frost", "Pip", "Milo",
  "Snowy", "Frosty", "Flurry", "Sparkle", "Maple", "Clover", "Cocoa",
  "Mitten", "Breezy", "Sunny", "Berry", "Acorn", "Tinsel", "Pebble", "Waffle",
];

const PET_BLURBS = [
  "Out on your own.",
  "Waddles beside you and slides on snow!",
  "Fluffy white tail and playful snow hops.",
  "Flutters softly beside your shoulder.",
  "Happy tail wags in the deep snow.",
  "A tiny bouncy buddy with a carrot nose!",
  "Cheerful feathered friend, pick cardinal red, tropical parrot, blue jay and more!",
  "Cozy blue fur and big friendly grins.",
  "Soft cream fur, tabby stripes, and happy purrs.",
  "Warm caramel coat, floppy ears, and happy tail wags.",
  "Fluffy ivory fur, tall snow-tipped ears, and bouncy hops.",
  "Chunky snowy fur, round ears, and a cozy red scarf.",
  "Santa's favorite scout with a bright glowing ruby nose and jingle bell!",
  "Soft silver-grey coat, charcoal tabby stripes, and happy purrs.",
  "Warm marmalade fur, ginger tabby stripes, and happy purrs.",
  "Snowy white plush fur, rosy ears, and happy purrs.",
  "Sleek midnight-black fur, bright emerald eyes, and cozy purrs.",
  "Playful patched orange, cream, and charcoal calico fur.",
  "Bright crimson crest and cheerful winter songbird chirps.",
  "Vibrant emerald, ruby, and gold tropical plumage!",
  "Crisp sky-blue feathers, snowy chest, and jaunty crest.",
  "Sunny golden-yellow feathers and bright happy tweets!",
  "Cozy glacier-blue fur and big friendly grins.",
  "Fluffy snow-white fur, icy-blue nose, and big friendly grins.",
  "Playful berry-purple fur and big cozy grins.",
  "Cool frost-mint fur and cheerful snow-day grins.",
  "Rich chocolate-brown coat, floppy ears, and cozy cuddles.",
  "Crisp snowy coat with playful black spots and a red collar.",
  "Sleek black-and-tan coat with perky brows and happy wags.",
  "Silver-grey and white sled coat with happy tail wags.",
  "Warm copper-red and cream coat built for snowy trails.",
  "Pure snow-white husky fur and icy-blue sled-pup spirit.",
  "Bold black-and-silver sled coat with bright snowy markings.",
  "Fluffy snow-white tail and playful arctic hops.",
  "Classic russet-red coat, snowy chest, and black-tipped paws.",
  "Shimmering silver-slate coat with a snowy tail tip.",
  "Cool frost-blue coat and a fluffy snow-white tail.",
  "Snowy white plumage that flutters softly beside your shoulder.",
  "Warm tawny-brown barn feathers and soft golden eyes.",
  "Rich woodland-brown feathers and classic tufted ear horns.",
  "Fluffy snow-white fur, tall rosy ears, and bouncy hops.",
  "Classic Dutch-spotted slate and white fur with bouncy hops.",
  "Warm cinnamon-brown fur, creamy tummy, and happy hops.",
  "Soft misty-grey fur, snowy ear tips, and cozy hops.",
  "Chunky snowy-white fur, round ears, and a cozy red scarf.",
  "Warm grizzly-brown fur, round cub ears, and a cozy scarf.",
  "Playful black-and-white panda markings and a cozy red scarf.",
  "Classic tuxedo coat, rosy cheeks, and a cozy red scarf!",
  "Bright royal-blue plumage and playful snow slides!",
  "Sweet frost-pink coat and happy waddles beside you!",
  "A tiny bouncy snow buddy wrapped in a crimson scarf!",
  "A tiny bouncy snow buddy wearing a cool glacier-blue scarf!",
  "A tiny bouncy snow buddy bundled in a sunny golden scarf!",
];

function buildJobs() {
  const jobs = [];
  const manifest = { version: 4, engine: "kokoro-82m-v1.0", voices: VOICES, clips: {}, phrases: {} };
  const qPhrases = loadQPhraseSet();
  const seenClipKeys = new Set();

  function add(key, slot, voiceRole, relPath, text, indexPhrase = false) {
    const outPath = path.join(OUT_DIR, relPath);
    const webPath = "assets/audio/voices/" + relPath.replace(/\\/g, "/");
    const ttsText = TTS_PROMPTS[key] || text;
    jobs.push({ key, slot, voiceRole, voice: VOICES[voiceRole], speed: SPEED_BY_ROLE[voiceRole] || 0.96, outPath, webPath, text, ttsText });
    if (!manifest.clips[key]) manifest.clips[key] = {};
    manifest.clips[key][slot] = { path: webPath, text, voice: VOICES[voiceRole] };
    if (ttsText !== text) manifest.clips[key][slot].tts = ttsText;
    seenClipKeys.add(key);
    if (indexPhrase && isSafePhraseKey(normPhrase(text))) {
      const np = normPhrase(text);
      if (np && !manifest.phrases[np] && !qPhrases.has(np)) manifest.phrases[np] = key;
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

  // 9. Numbers 0..100 (af_heart)
  for (let n = 0; n <= 100; n++) {
    add(`num:${n}`, "narrator", "narrator", `num/${n}.mp3`, String(n), true);
  }

  // 10. Glue words (af_heart)
  for (const [k, text] of Object.entries(GLUE_WORDS)) {
    add(`word:${k}`, "narrator", "narrator", `word/${k}.mp3`, text, true);
  }

  // 11. Template glue phrases (af_heart)
  for (const [k, text] of Object.entries(GLUE_PHRASES)) {
    add(`glue:${k}`, "narrator", "narrator", `glue/${k}.mp3`, text, true);
  }

  // 12. Extra static UI/town/game/celebrate/Santa/Mail Plane phrases (af_heart)
  for (const [k, text] of Object.entries(EXTRA_STATIC_PHRASES)) {
    add(`ui:${k}`, "narrator", "narrator", `ui/${k}.mp3`, text, true);
  }

  // 13. Closet/shop item names, rides, paints, trails, pets, emotes, rewards (af_heart, deduped)
  const seenItemNorm = new Set();
  for (const text of ITEM_NAMES) {
    const np = normPhrase(text);
    if (!np || seenItemNorm.has(np) || manifest.phrases[np] || qPhrases.has(np)) continue;
    seenItemNorm.add(np);
    let slug = slugify(text);
    if (seenClipKeys.has(`item:${slug}`)) {
      let idx = 2;
      while (seenClipKeys.has(`item:${slug}_${idx}`)) idx++;
      slug = `${slug}_${idx}`;
    }
    add(`item:${slug}`, "narrator", "narrator", `item/${slug}.mp3`, text, true);
  }

  // 14. Short pet blurbs (af_heart, deduped)
  const seenBlurbNorm = new Set();
  PET_BLURBS.forEach((text, i) => {
    const np = normPhrase(text);
    if (!np || seenBlurbNorm.has(np) || manifest.phrases[np] || qPhrases.has(np)) return;
    seenBlurbNorm.add(np);
    add(`item:pet_blurb_${i}`, "narrator", "narrator", `item/pet_blurb_${i}.mp3`, text, true);
  });

  // 15. Optional vocab pack (assets/audio/voices/vocab_list.json, if present) for K-5 Math, Word Problems & ELA stitching (af_heart)
  const vocabPath = path.join(OUT_DIR, "vocab_list.json");
  if (existsSync(vocabPath)) {
    try {
      const vocabWords = JSON.parse(readFileSync(vocabPath, "utf8"));
      if (Array.isArray(vocabWords)) {
        const seenVocab = new Set();
        for (const raw of vocabWords) {
          const w = String(raw || "").toLowerCase().trim();
          if (!w || !/^[a-z]+(?:'[a-z]+)?(?:-[a-z]+)?$/.test(w)) continue;
          const np = normPhrase(w);
          if (!np || seenVocab.has(np) || manifest.phrases[np] || qPhrases.has(np) || !isSafePhraseKey(np)) continue;
          seenVocab.add(np);
          const slug = np.replace(/[^a-z0-9_'-]/g, "_");
          if (seenClipKeys.has(`vocab:${slug}`)) continue;
          add(`vocab:${slug}`, "narrator", "narrator", `vocab/${slug}.mp3`, w, true);
        }
      }
    } catch {}
  }

  // Also add exact lowercase/bare lookups for picture names and common contractions
  // Note: buildPhraseIndex() in js/core/tts.js auto-indexes every clip's .text; skip secret-scan words and q/index.json phrases.
  for (const [k, text] of Object.entries(UI_PROMPTS)) {
    const np = normPhrase(text);
    if (!isSafePhraseKey(np) || qPhrases.has(np)) continue;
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
      const audio = await tts.generate(job.ttsText || job.text, { voice: job.voice, speed: job.speed });
      await audio.save(tmpWav);
      const ff = spawnSync(
        ffmpegPath,
        [
          "-y", "-hide_banner", "-loglevel", "error",
          "-i", tmpWav,
          "-af", "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse,loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.01",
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
  let bitrate = "32k";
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
    const prevTts = (prevEntry && prevEntry.tts) || (prevEntry && prevEntry.text);
    const sameMeta = !!(prevEntry && prevEntry.text === job.text && prevTts === (job.ttsText || job.text) && prevEntry.voice === job.voice && prevEntry.path === job.webPath);
    if (!forceRegen && (sameMeta || (!prevEntry && job.key.startsWith("vocab:"))) && existsSync(job.outPath)) {
      const sz = statSync(job.outPath).size;
      if (sz > 500) {
        skippedBytes += sz;
        skippedCount++;
        continue;
      }
    }
    if (!forceRegen && !prevEntry && existsSync(job.outPath)) {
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
      OMP_NUM_THREADS: "1",
      ORT_INTRA_OP_NUM_THREADS: "1",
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
