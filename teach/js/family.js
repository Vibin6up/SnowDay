/* A parent of the pilot looks and tries (D114, D115): their child plays in a teacher's class at school, so there is nothing to set up, and no class to
   make unless the owner opened classes at home for this very parent (D108). The words are those of legal/privacy.html#home, "Parent accounts during
   the pilot": change both together. */
import { S } from "./state.js";
import { Icon, html } from "./ui.js";

/** A parent for whom classes at home are closed: no "New class", no tour of a teacher's page. */
export const looksOnly = () => !!S.me && S.me.user.role === "parent" && !!S.classes && !S.classes.may_create;
const PROGRESS = "Your child's progress is with their class teacher: ask the teacher, and they can show it to you.";
const Try = () => html`<a class="btn main tall" href="/" target="_blank" rel="noopener"><${Icon} n="play" />Try the game</a>`;

export const FamilyStart = () => html`<div class="head"><h1>Welcome, ${S.me.user.display_name}</h1></div>
  <section class="card empty"><img src="img/village.svg" alt="" width="280" height="150" /><h2>Have a look around</h2>
    <p>Your child plays in their class at school, and <b>you have nothing to set up</b>.</p><p>${PROGRESS}</p>
    <div class="row center"><${Try} /><a class="btn tall" href="#/tour"><${Icon} n="info" />${looksOnly() ? "See what your child does" : "Take the tour"}</a></div></section>
  ${looksOnly() ? html`<section class="card"><h2>Classes at home open later</h2><p>A child in a school class stays there. We will tell you when families can have a class of their own. <a href="/legal/privacy.html#home" target="_blank" rel="noopener">More about parent accounts</a></p></section>`
    : html`<section class="card"><h2>A class at home</h2><p>The owner of Snow Day opened this for you. During the pilot, please do not add a child to a class of your own or give a child a class code of your own. A child in a school class stays there: your code would not work for them. <a href="/legal/privacy.html#home" target="_blank" rel="noopener">More about parent accounts</a></p></section>`}`;

// [picture, title, text]
const DAY = [
  ["owl", "Signing in", "At school your child types the class code from a small card, taps their name, and taps three secret pictures in order. No email address and no password to spell."],
  ["mitten", "Getting dressed", "They pick a coat, a hat and boots. Everybody meets in a snowy town with a lodge, a pond and hills."],
  ["sled", "Playing", "Sledding, skating, making cocoa, building a snowman and more. Games are short, and there is no chat: nobody can write to your child."],
  ["fox", "Learning in between", "Every few minutes a short break asks math and reading questions at the level the teacher set. The game can read them aloud. A wrong answer gets a hint and another try."],
  ["cocoa", "Coins and clothes", "Right answers and games earn coins for hats, pets and decorations. Nothing costs real money."],
  ["snowman", "What the teacher sees", "Which skills go well and where your child needs help. " + PROGRESS]
];
export const ChildDay = ({ inside }) => html`<div class="head"><div><h1 tabindex="-1">What your child does</h1><p>A snow day in six pictures.</p></div></div>
  <ol class="child-day">${DAY.map(([art, title, text], i) => html`<li key=${art} class="card"><img src=${`img/pictures/${art}.svg`} alt="" width="84" height="84" /><div><h2>${i + 1}. ${title}</h2><p>${text}</p></div></li>`)}</ol>
  <div class="row center"><${Try} />${!inside && html`<a class="btn tall" href="#/">Back</a>`}</div>`;
