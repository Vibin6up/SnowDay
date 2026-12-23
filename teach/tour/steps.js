/* The words of the guided tour, chapter by chapter. Each step points at one real control by its data-tour name.
   at      the address of the page (C is the sample class)      on      the data-tour name the light falls on
   window  the step is inside this window                       first   what to press when "on" is not there yet
   act     "Try it": the step waits for a real press on the control (Next presses it for whoever would rather watch)
   part    the control may be higher than a small window: then its upper part is lit
   only    "teacher" or "parent", "cards" (picture login is switched on), "waiting" (no approval yet); several must all be true
   title, text, act: one text for both, or [for a teacher, for a parent]
   The names of the chapters are also in server/src/Tour/TourCalls.php. tools/test_tour.py walks every step and fails when a
   control is gone, hidden or covered. No step may name a real student: the tour runs on made-up classes (backend.js). */
const C = "#/c/sample", SETTINGS = C + "/settings", SETUP = C + "/setup";

export const CHAPTERS = [
  { id: "start", title: "Welcome and getting around", about: "Where things are, and how to get back to this tour.", steps: [
    { only: "waiting", at: "#/tour", on: "tour-wait", title: "While you wait for a yes", text: ["Your account is waiting for approval. If you were given a teacher code, type it on the first page you see after you sign in. Without one there is nothing to do: that page opens by itself once you are approved.",
      "Your account is waiting for approval. There is nothing more you need to do: the first page you see after you sign in opens by itself once you are approved. Until then you can look at everything here."] },
    { at: "#/", on: "class-card", title: "Welcome to Snow Day", text: ["This is your start page, with a made-up class on it. Each class you teach gets a card like this one. You can try things safely: nothing here is saved, and no real student is shown.",
      "This is your start page, with a made-up class on it. For Snow Day, your children at home are a small class too. You can try things safely: nothing here is saved, and no real child is shown."] },
    { only: "teacher", at: "#/", on: "class-list", title: "Go to a class", text: "All your classes are in this list, on every page. When students are waiting for you to let them in, their number is on the card of the class under “My classes”." },
    { at: C, on: "class-tabs", title: "A class has four parts", text: ["Students is your list. Settings is how the game plays for the whole class. Code and class is about joining and signing in. Reports shows how it goes: by day, by skill and by student.",
      "Students is the list of your children. Settings is how the game plays for all of them. Code and class is about joining and signing in. Reports shows how it goes, by day and by skill."] },
    { at: C, on: "account", title: "Your own menu", text: "This menu lets you open the game, take this tour again, and sign out. On a shared computer, always sign out when you are done." }] },

  { id: "class", title: ["Make a class and share the code", "Set up your class at home"], about: ["Name, grade, class code and who can join.", "A name, a grade and the code your child types."], steps: [
    { at: "#/", on: "new-class", act: "press “New class”.", title: ["Start a class", "Start here"], text: ["A class takes about a minute to make.", "Your children need a class to belong to. It takes about a minute to make, and one is enough for the whole family."] },
    { at: "#/new", on: "new-name", title: "Give it a name", text: ["Students see this name when they join. “Period 2” or “Mitten Room” both work well.", "Your child sees this name when they join. “Our house” works well. Leave out your last name."] },
    { at: "#/new", on: "new-grade", title: "Pick the grade", text: ["Everyone in the class starts at this grade. You can change it for one student later, and nobody else will notice.", "Everyone starts at this grade. With children in different grades, pick one now and change it for each child later."] },
    { at: C, on: "class-code", title: "The class code", text: ["Every class has its own code. Students open the game and type it: once after signing in with Google, or each time with a picture card. “Copy link” gives you a link with the code already in it.",
      "Your child needs a Google account. They open the game, sign in with Google, and type this code once. “Copy link” gives you a link with the code already in it."] },
    { only: "teacher", at: C, on: "show-big", act: "press “Show big”.", title: "Put the code on the board", text: "This view is made for the projector." },
    { only: "teacher", at: C, on: "big-code", window: "big", first: "show-big", title: "Safe for the board", text: "Students see where to go, the code, and how many have joined. No names are ever shown here, so it can stay up while everyone gets in." },
    { at: SETUP, on: "join-mode", part: true, title: "Choose who can join", text: ["Let everyone with the code in, say yes to each student yourself, or lock the class once everyone is here. Locking does not affect the students you already have.",
      "Once your children are in, pick “Nobody new”. The code then lets nobody else in, and your children are not affected."] }] },

  { id: "students", title: ["Students, picture cards and names", "Your children"], about: ["Your list, signing in with Google or a picture card.", "The list, names, and when they last played."], steps: [
    { at: C, on: "find", only: "teacher", title: "Find a student", text: "Type part of a name to find somebody quickly. The buttons beside it can show only the students who have settings of their own." },
    { at: C, on: "last-played", title: ["Who has been playing?", "When did they last play?"], text: ["“Last played” shows the last day each student was in the game. What they practised, and how it went, is under Reports. The made-up class has none.",
      "This is the last day your child was in the game. What they practised, and how it went, is under Reports. The made-up class has none."] },
    { at: C, on: "student-menu", title: ["Change a name, move, take out", "Change a name"], text: ["The three dots beside a student hold the rest: change the name others see, move them to another class, or take them out. Their character and coins are kept.",
      "The three dots beside a child let you change the name that is shown, or take the child out of the class. Their character and coins are kept."] },
    { only: "teacher cards", at: SETUP, on: "sign-in-ways", part: true, title: "How students sign in", text: ["Students can use their school Google account, a printed picture card, or both. With both, a student whose Google does not work today can still get in with the card."] },
    { only: "teacher cards", at: C, on: "add-students", act: "press “Add students”.", title: "Make picture cards", text: "For picture cards you make the list of names yourself." },
    { only: "teacher cards", at: C, on: "paste-names", part: true, window: "add", first: "add-students", title: "Paste your class list", text: "One name on each line, straight from a spreadsheet. We keep the first name and the last initial. You see the finished list before anything is saved." },
    { only: "teacher cards", at: C, on: "print-cards", title: "Print the cards", text: "Each card has the class code, a name and that student's own pictures. A card is a password, so hand it to one student and keep it off the board." },
    { only: "teacher cards", at: C, on: "cards-bar", title: "What the student does", text: "They open the game, type the class code, tap their name, and tap their pictures in the order on the card. After five wrong tries the card waits for you: an “Unlock” button then shows up right here." }] },

  { id: "child", title: ["One student's settings", "One child's settings"], about: ["Grade Level, question levels, skills and supports, in private.", "Grade Level, question levels, skills and supports."], steps: [
    { at: C, on: "student", act: ["press the student's name.", "press the child's name."], title: ["Open one student", "Open one child"], text: ["What is right for one student is set in their private panel.", "What is right for one child is set in their own panel."] },
    { at: C, on: "private", window: "child", first: "student", title: "This part is private", text: ["Look for this dark line. It means: close this before you project. Classmates never see anything that is in here.", "Look for this dark line. What is in here is for you, not for brothers, sisters or friends looking over your shoulder."] },
    { at: C, on: "set-appearance_grade", window: "child", first: "student", title: "Grade Level", text: ["Grade Level affects the player's appearance, and how coins are written. It does not change the questions, so a student can look like the rest of the class and still get easier or harder ones.", "Grade Level affects the player's appearance, and how coins are written. It does not change the questions, so your child can look like their friends and still get easier or harder ones."] },
    { at: C, on: "set-q_grade_math", window: "child", first: "student", title: "Question level", text: ["This is how hard the questions are, for Math and for ELA. K, below grade 1, is spoken and answered with pictures, for students who do not read yet. The game never tells the student.", "This is how hard the questions are, for Math and for ELA. K, below grade 1, is spoken and answered with pictures, for children who do not read yet. The game never tells your child the level."] },
    { at: C, on: "skills-math", window: "child", first: "student", title: "Skills and standards", text: ["Open this to see every skill with its state standard. Set a skill to Focus to have it asked most, Review for now and then, or Off for never. Auto lets the game decide.", "Open this to see every skill. Set one to Focus to have it asked most, Review for now and then, or Off for never. Auto lets the game decide, and that is a fine choice."] },
    { at: C, on: "panel-tabs", window: "child", first: "student", title: "Settings and Supports", text: ["Settings holds breaks, reading aloud and more. Supports holds extra help, such as no timers, bigger print or calmer screens.", "Settings holds breaks, reading aloud and more. Supports holds extra help, such as no timers, bigger print or calmer screens. Try what makes playing easier for your child."] },
    { at: C, on: "same-again", window: "child", first: "student", title: "Back to how it was", text: ["Every change here is saved at once, and can be undone. This button takes away everything that was set for this student alone.", "Every change here is saved at once, and can be undone. This button takes away everything that was set for this child alone."] },
    { only: "teacher", at: C, on: "own-mark", title: "What the list shows", text: "A small mark with a number means that a student has settings of their own. It does not give away which ones." }] },

  { id: "settings", title: ["Settings for the whole class", "Settings for everyone at home"], about: "Grade Level, breaks, timers, coins, “Set all” and Undo.", steps: [
    { at: SETTINGS, on: "set-appearance_grade", only: "teacher", title: "Grade Level for everyone", text: "These settings are for the whole class. Grade Level affects the player's appearance, not the questions. Students with settings of their own keep them." },
    { at: SETTINGS, on: "class-private", only: "teacher", title: "Question levels for everyone", text: "Question levels from K to 5, skills and supports for the whole class are in here, by subject. Like everything about one student, they are in a private panel." },
    { at: SETTINGS, on: "set-roamLimit", title: "Brain Boost", text: ["This is the timer for playing between questions. When it runs out, a short question break starts. To take clocks and countdowns away, use “No timers” under Supports.", "This is the timer for playing between questions. When it runs out, a short question break starts. You decide how long that is."] },
    { at: SETTINGS, on: "set-currencyMode", title: "Coins", text: ["Students earn coins by playing, and spend them in the game. Here you choose how the numbers look: small, big, or as dollars. Automatic follows the Grade Level.", "Your child earns coins by playing, and spends them in the game. It is never real money. Here you choose how the numbers look."] },
    { at: SETTINGS, on: "set-qCount", act: "pick another number.", title: "Change something", text: "Here is how a change works. Choose how many questions come in a break." },
    { at: SETTINGS, on: "set-all", first: "set-qCount", act: "press “Set all”.", title: "Set all", text: ["Nothing changes for students until you press “Set all”. If some have settings of their own, you are asked whether to keep those.", "Nothing changes in the game until you press “Set all”. Then it counts for all your children."] },
    { at: C, on: "undo", title: "Changed your mind?", text: "“Undo” takes back the last thing you did. After most changes you also find it in the short message that shows up." }] },

  { id: "help", title: ["Privacy, and the end of the year", "Privacy, and seeing the game"], about: ["Hiding names, putting a class away, where to read about privacy.", "Hiding names, and where to read about privacy."], steps: [
    { at: C, on: "hide-names", title: "Hide names", text: ["One rule for the board: press this first. Every name turns into “Student 1”, “Student 2” and so on. Only “Show big” needs no such care. After 20 minutes without use the names cover themselves.", "Press this when somebody else is looking at your screen. Every name turns into “Student 1” and so on. After 20 minutes without use the names cover themselves."] },
    { only: "teacher", at: SETUP, on: "archive", title: "When the year is over", text: "Archiving puts a class away and stops its code. Students keep their characters and coins, and you can bring the class back for 30 days." },
    { at: "#/", on: "account", title: "The game, privacy, and this tour", text: ["In this menu, “Open the game” shows you what students see. “Privacy” says what is kept about them, and whom to write to. “Tour” brings you back here, for one chapter or for all.", "In this menu, “Open the game” shows you what your child sees. “Privacy” says what is kept about them, and whom to write to. “Tour” brings you back here, for one chapter or for all."] }] }
];

/** The chapters for this person, every text settled. who: { parent, cards, waiting } */
export function chaptersFor(who) {
  const say = (x) => (Array.isArray(x) ? x[who.parent ? 1 : 0] ?? x[0] : x);
  const is = { teacher: !who.parent, parent: !!who.parent, cards: !!who.cards, waiting: !!who.waiting };
  return CHAPTERS.map((c) => {
    const steps = c.steps.filter((s) => !s.only || s.only.split(" ").every((w) => is[w])).map((s) => ({ ...s, title: say(s.title), text: say(s.text), act: say(s.act) }));
    // A calm reader: 170 words in a minute, and 5 seconds to look at the page in each step.
    const words = steps.reduce((n, s) => n + `${s.title} ${s.text} ${s.act || ""}`.split(/\s+/).length, 0);
    return { id: c.id, title: say(c.title), about: say(c.about), steps, seconds: Math.round(words / 170 * 60 + steps.length * 5) };
  }).filter((c) => c.steps.length);
}
export const minutes = (seconds) => { const m = Math.max(1, Math.round(seconds / 60)); return m === 1 ? "about a minute" : `about ${m} minutes`; };
