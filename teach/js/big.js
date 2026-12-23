/* "Show big": the class code for the projector. A count, and never a name. */
import { useLayoutEffect, useRef, useState } from "./vendor/hooks.js";
import { S, api, set, useS } from "./state.js";
import { putClass } from "./class-api.js";
import { Icon, html } from "./ui.js";
import { joinLink } from "./windows.js";
import { qr } from "./qr.js";

export function ShowBig({ cid, onClose }) {
  const s = useS(), box = useRef(), c = s.classes.classes.find((x) => x.id === cid), start = useRef(Date.now());
  useLayoutEffect(() => {
    const d = box.current, from = document.activeElement, mark = {};
    d.showModal();
    set({ layers: [...S.layers, mark] });
    if (d.requestFullscreen) d.requestFullscreen().catch(() => { /* a window is fine too */ });
    // Leaving full screen with Escape closes the whole view: one key, one step.
    const left = () => { if (!document.fullscreenElement) onClose(); };
    document.addEventListener("fullscreenchange", left);
    // Its own clock: the code may stand on the board while nobody touches the computer, but not all day.
    const t = setInterval(() => { if (!document.hidden && !S.asking && Date.now() - start.current < 3600000) api.oneClass(cid).then(putClass, () => {}); }, 4000);
    return () => {
      clearInterval(t); document.removeEventListener("fullscreenchange", left);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      set({ layers: S.layers.filter((x) => x !== mark) });
      setTimeout(() => { const back = from && from.isConnected ? from : document.getElementById("main"); if (back) back.focus(); });
    };
  }, []);
  // Wide letters (W, M) need smaller type than narrow ones: as big as fits, never cut off.
  const word = useRef(), code = c && c.code;
  useLayoutEffect(() => {
    const fit = () => { const e = word.current; if (!e) return; e.style.fontSize = ""; const most = innerWidth * 0.94; if (e.offsetWidth > most) e.style.fontSize = parseFloat(getComputedStyle(e).fontSize) * most / e.offsetWidth + "px"; };
    fit(); document.fonts.ready.then(fit); addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, [code]);
  if (!c) return null;
  const m = c.code ? qr(joinLink(c.code)) : [], n = m.length + 8;
  const path = m.map((r, y) => r.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : "")).join("")).join("");
  return html`<dialog ref=${box} class="show-big" aria-label="Class code for the projector" onCancel=${(e) => { e.preventDefault(); onClose(); }}>
    <button type="button" class="btn big-close" onClick=${onClose}><${Icon} n="x" />Close</button>
    <div class="big-in"><p class="big-where">Go to <b>${location.host}</b> and type</p><p class="big-code" data-tour="big-code" ref=${word}>${c.code || "No code"}</p>
      <div class="big-row"><svg class="big-qr" viewBox=${`0 0 ${n} ${n}`} role="img" aria-label="Picture code of the join link" shape-rendering="crispEdges"><rect width=${n} height=${n} fill="#fff" /><path d=${path} fill="#1D2B4F" /></svg>
        <p class="big-count" role="status"><b>${c.students}</b><span>${c.students === 1 ? "student has joined" : "students have joined"}</span></p></div></div></dialog>`;
}
