/* A parent without a class (D115): their child plays in a teacher's class at school, so this page is for looking around, not for making
   a class. The words are those of legal/privacy.html#home, "Parent accounts during the pilot": change both together. */
import { S } from "./state.js";
import { Icon, html } from "./ui.js";

export const FamilyStart = () => html`<div class="head"><h1>Welcome, ${S.me.user.display_name}</h1></div>
  <section class="card empty"><img src="img/village.svg" alt="" width="280" height="150" /><h2>Have a look around</h2>
    <p>Your child plays in their class at school, and <b>you have nothing to set up</b>. Their teacher sees how they are doing, and you can ask the teacher to share it.</p>
    <p>You can play the game yourself, and see how this page works with a made-up class.</p>
    <div class="row center"><a class="btn main tall" href="/" target="_blank" rel="noopener"><${Icon} n="play" />Try the game</a><a class="btn tall" href="#/tour"><${Icon} n="info" />Take the tour</a></div></section>
  <section class="card"><h2>Classes at home open later</h2><p>During the pilot, please do not add a child to a class of your own or give a child a class code of your own. A child in a school class stays there: your code would not work for them. <a href="/legal/privacy.html#home" target="_blank" rel="noopener">More about parent accounts</a></p></section>`;
