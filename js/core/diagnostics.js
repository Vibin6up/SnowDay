/* Snow Day core: what went wrong, kept on this device only. Nothing here sends anything anywhere.
     SD.Diag.caught(where, e)   an error the game caught and got over (also printed as an error, so the tests see it)
     SD.Diag.soft(where, e)     something small that failed and may fail: no sound, no microphone. For what was an empty catch
     SD.Diag.note(where)        no error, but worth knowing: a lost picture, a pause nobody ended
     SD.Diag.read()             the last 50 entries, oldest first: { id, t, kind, where, msg, at, scene, game, build, n }
     SD.Diag.clear()            forget them
   Page errors and rejected promises come in by themselves. "where" is always a fixed text from the code.
   An entry never holds a name, anything typed, a question or its level: see words() and place(). */
(function (SD) {
  "use strict";
  const KEY = "snowDay.diag", MAX = 50, ROOM = 16000;   // ROOM: characters in the browser's store, so the save keeps its space
  const D = {}, list = [];                              // list: this visit's entries
  const meta = document.querySelector('meta[name="snowday-build"]'), build = (meta && meta.content) || "dev";
  let timer = 0;

  /** The message without anything personal. Some browsers quote the text they stumbled over, so quoted parts go, except the
      name of a property. Numbers go too (one could be a grade), and paths (some files belong to one level). */
  function words(e) {
    if (!e || typeof e !== "object" || typeof e.message !== "string") return "(" + typeof e + ")";   // a bare text could be anything
    const name = /^[A-Za-z]{1,30}$/.test(e.name) ? e.name : "Error";
    let m = e.message.slice(0, 400);
    if (/^(Type|Reference|Range)Error$/.test(name)) m = m.replace(/(\b(?:reading|setting|property|execute) )?(["'`])(.*?)(\2|$)/g, (all, before, q, x) => (before && /^[\w$]{1,40}$/.test(x) ? before + "<" + x + ">" : (before || "") + "…"));
    else m = m.replace(/["'`“‘][\s\S]*$/, "…");
    ((SD.save && SD.save.players) || []).forEach((p) => { if (p && p.name) m = m.split(new RegExp(String(p.name).replace(/[\\^$.*+?()[\]{}|\/]/g, "\\$&"), "iu")).join("…"); });
    return (name + ": " + m.replace(/\S*\/\S*/g, "(file)").replace(/\bgrade\s+\S+/gi, "grade #").replace(/\d+/g, "#")).slice(0, 160);
  }
  /** "js/core/town.js:123": the first of our own files in the stack. */
  function place(stack) {
    const m = /((?:js|lib)\/[\w./-]+\.js)(?:\?[^:\s]*)?:(\d+)/.exec(stack);
    return !m ? "" : m[1].startsWith("js/skills/") ? "js/skills" : m[1] + ":" + m[2];
  }

  function add(kind, where, e, stack) {
    stack = String(stack || (e && e.stack) || "");
    const x = { kind, where, msg: e === undefined ? "" : words(e), at: place(stack), scene: (SD.App && SD.App.mode) || "start", game: (SD.Games && SD.Games.current()) || "", build };
    const same = list.find((o) => o.kind === kind && o.where === where && o.msg === x.msg && o.at === x.at && o.scene === x.scene && o.game === x.game);
    if (same) same.n++;                                 // an updater that throws in every frame is one entry
    else { list.push(Object.assign({ id: SD.U.uid(), t: Date.now(), n: 1 }, x)); if (list.length > MAX) list.shift(); }
    if (!timer && (!same || /^10+$/.test(same.n))) timer = setTimeout(flush, 1000);
    return !same;
  }
  /* A game's own code threw where nobody caught it (a tap, a timer, a promise): the round may never go on, so games.js ends it. */
  function tellGame(e) {
    const m = e instanceof Error && !(window.DOMException && e instanceof DOMException) && /js\/games\/(\w+)\.js/.exec(e.stack || "");
    if (m && D.onGameError) D.onGameError(m[1]);
  }

  D.caught = function (where, e) { if (add("caught", where, e === undefined ? null : e)) console.error(where, e); tellGame(e); };
  D.soft = function (where, e) { if (add("soft", where, e === undefined ? null : e)) console.warn(where, e); };
  D.note = function (where) { if (add("note", where)) console.warn("Snow Day: " + where); };

  function stored() { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a.filter((x) => x && x.id) : []; } catch (e) { return []; } }
  D.read = function () {
    const all = new Map(); stored().concat(list).forEach((x) => all.set(x.id, x));   // other tabs and earlier visits too
    return Array.from(all.values()).sort((a, b) => a.t - b.t).slice(-MAX).map((x) => Object.assign({}, x));
  };
  D.clear = function () { list.length = 0; try { localStorage.removeItem(KEY); } catch (e) { /* no store: nothing to forget */ } };
  function flush() {
    clearTimeout(timer); timer = 0;
    try {
      if (SD.save && SD.save.canSave === false) { localStorage.removeItem(KEY); return; }   // the save has no room: it comes first
      let a = D.read(), s;
      while ((s = JSON.stringify(a)).length > ROOM) a = a.slice(Math.ceil(a.length / 5));
      localStorage.setItem(KEY, s);
    } catch (e) { /* no room or no store: the list in memory stays */ }
  }

  window.addEventListener("error", (e) => {
    if (!e.message) return;                             // a file that did not load
    add("error", "page", e.error || { name: "Error", message: String(e.message) }, (e.error && e.error.stack) || e.filename + ":" + e.lineno); tellGame(e.error);
  });
  window.addEventListener("unhandledrejection", (e) => { add("promise", "page", e.reason === undefined ? null : e.reason); tellGame(e.reason); });
  window.addEventListener("pagehide", () => { if (timer) flush(); });
  SD.Diag = D;
})(window.SD);
