/* Plain words for the settings the server lists. The list itself always comes from the server: a setting that is not named
   here still gets its own row, with the server's label. */
export const GROUPS = {
  grades: ["Grades", ""],
  questions: ["Questions", "What comes up when a question break starts."],
  play: ["Games and play", "How much play there is, and how lively it feels."],
  reading: ["Reading aloud and sound", "What students hear."],
  support: ["Supports", "Extra help for students who need it."],
  tools: ["Math tools", "Helpers on the workspace. Students choose when to use them."],
  social: ["Playing with others", "What classmates can see and do together."],
  gifts: ["Gifts", "Coins that grown-ups can give."]
};
export const SUBJECTS = [["math", "Math"], ["ela", "ELA"]];
/** Its help stands in a small note instead of a line of text. */
export const hasTip = (item) => item.key === "appearance_grade";
const grade = { 1: "1", 2: "2", 3: "3", 4: "4", 5: "5" };
const level = { 0: "K", ...grade };
const min = (s) => (s ? `${s / 60} min` : "Off");
// key: [name, one line about it, words for its values]
const WORDS = {
  appearance_grade: ["Grade Level", "Affects player appearance", grade],
  q_grade_math: ["Question level", "Students never see it. K is spoken, with pictures: no reading.", level],
  q_grade_ela: ["Question level", "Students never see it. K is letters and sounds, spoken: no reading.", level],
  subject_mode: ["Subjects", "Which questions come up.", { both: "Both", math: "Math only", ela: "ELA only" }],
  standards_version: ["Standards", "The set of state standards behind the codes.", {}],
  qCount: ["Questions in a break", "How many questions come in a row in a snowball fight. Other games have a set number, never more than this in a break.", {}],
  secondTry: ["Second try", "On a question card, a wrong answer gets one more try, for fewer coins.", {}],
  saveWork: ["Keep workspace work", "You can look at a student's work for 30 days.", {}],
  roamLimit: ["Brain Boost", "After this long in town, the student picks a game with questions before going on.", min],
  unlockAllGames: ["Open every game", "Off: students unlock games as they play.", {}],
  calmMode: ["Calm games", "Nobody throws snowballs back, and flashes, shaking and snow flurries are gentler.", {}],
  cocoaBuild: ["Build the cocoa", "Students make each drink’s number with marshmallows. Off: they pick the mug with the answer.", {}],
  fightRound: ["First snowball round", "How long the first round lasts when playing alone.", (s) => `${s} s`],
  currencyMode: ["Coins shown as", "Automatic follows the Grade Level.", { auto: "Automatic", small: "Small numbers", big: "Big numbers", dollars: "Dollars" }],
  timeOfDay: ["Time of day", "One sky for the whole class.", { cycle: "Changes", morning: "Morning", midday: "Midday", afternoon: "Afternoon", twilight: "Twilight" }],
  santa: ["Santa visits", "Santa flies over now and then and drops presents.", {}],
  firstRunTutorial: ["First-time tour", "New students are shown around town once. Off: they start right away."],
  readAloud: ["Read questions aloud", "The game reads each question out loud. Picture questions are always read.", {}],
  readChoices: ["Read the choices too", "The answers are read out loud as well.", {}],
  speechRate: ["Reading speed", "A student can change it while playing.", { 0.8: "Slow", 0.93: "Normal", 1.05: "Fast" }],
  quietStart: ["Start quiet", "No sound until a student turns it on, and no voice until they tap a speaker.", {}],
  questionVoice: ["Spoken questions", "Pick “Wait for a tap” for a room without headphones.", { auto: "Play automatically", tap: "Wait for a tap" }],
  voiceAnswers: ["Answers by microphone", "Off: nobody in the class can use the microphone.", {}],
  untimed: ["More time", "Sledding, skating and delivery give more than twice the time to answer. Question cards never have a clock.", {}],
  captions: ["Sound cues in writing", "Sounds that matter also show as words.", {}],
  largePrint: ["Print size", "Bigger words and buttons.", { normal: "Normal", large: "Large", xlarge: "Extra large" }],
  sensoryCalm: ["Sensory calm", "Less motion, fewer flashes, softer sound.", {}],
  blind: ["Audio Village", "The game can be played by ear, without seeing the screen.", {}],
  voice: ["Answers by microphone", "The student can say the answer.", {}],
  dyslexia: ["Easier-to-read letters", "A clearer letter shape with more space.", {}],
  highContrast: ["High contrast", "Stronger colors and edges.", {}],
  colorblind: ["Symbols beside colors", "Nothing depends on color alone.", {}],
  switchScan: ["One-switch scanning", "Choices light up one by one. One button picks.", (ms) => (ms ? `${ms / 1000} s` : "Off")],
  toolCounters: ["Counters", "Dots to count and group."], toolTenFrame: ["Ten-frames", "Boxes of ten to fill."],
  toolBaseTen: ["Base-ten blocks", "Ones, tens and hundreds."], toolNumberLine: ["Number line", "Hops forward and back."],
  toolFractionStrips: ["Fraction strips", "Parts of a whole, side by side."], toolHundredsChart: ["Hundreds chart", "Numbers from 1 to 100, for math questions. Not on picture questions."],
  toolMultTable: ["Times table", "Facts to look up, for math questions. Not on picture questions."],
  social: ["Playing with others", "Quiet: seen, but no emotes. Alone: a street of their own.", { on: "Together", quiet: "Quiet", solo: "Alone" }],
  emotes: ["Emotes", "Waves, cheers and dances. There is no chat.", {}],
  porchJingles: ["Porch jingles", "Short tunes at a student's front door.", {}],
  snowballMeadow: ["Snowball meadow", "A place in town to toss snowballs for fun.", {}],
  studentGifts: ["Gifts between students", "Each week, from their own coins: share 5 coins once with each classmate, and buy up to 2 small shop items for friends.", {}],
  teacherGifts: ["Coin gifts from teachers", "You can give coins to your students.", {}]
};
export const labelOf = (item) => (WORDS[item.key] || [item.label])[0];
/** The same with its subject, for a screen reader: there are two question levels. */
export const spokenOf = (item) => { const s = SUBJECTS.find(([id]) => item.key === "q_grade_" + id); return s ? `${s[1]} question level` : labelOf(item); };
export const helpOf = (item) => (WORDS[item.key] || [])[1] || "";
export function valueWord(item, v) {
  if (v === true) return "On";
  if (v === false) return "Off";
  if (v === null || v === undefined) return "Not set";
  const w = (WORDS[item.key] || [])[2];
  return typeof w === "function" ? w(v) : (w && w[v]) || String(v);
}
export const groupOf = (g) => GROUPS[g] || [g.charAt(0).toUpperCase() + g.slice(1), ""];

/** The section a setting is shown in: everything about grades stands together. */
export const sectionOf = (item) => (/grade/.test(item.key) ? "grades" : item.group);
export const SELDOM = ["tools", "social", "gifts"];

/** Not for a projector: the grade of the questions, and every support (D60, D73). These open only in a private panel. */
export const isPrivate = (item) => item.support || /^q_grade/.test(item.key);
/** A setting with one possible value is nothing to choose. */
export const choosable = (item, scope) => item.scope.includes(scope) && item.allowed && item.allowed.length > 1;
