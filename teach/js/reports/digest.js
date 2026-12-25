/* Positive Family Progress Note & Weekly Class Pulse views.
   Print-ready cards matching teach/js/reports/ Preact/htm conventions with zero external deps. */
import { useEffect, useState } from "../vendor/hooks.js";
import { api } from "../state.js";
import { Button, Icon, html, plural } from "../ui.js";
import { query, range } from "./address.js";
import { Calm, Frame, SUBJECT, full, num, short, span, useReport } from "./data.js";

const PrintIcon = () => html`<svg class="i" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 8V3h10v5M7 17H3.5V8h17v9H17M7 14h10v7H7z" /></svg>`;
const CopyIcon = () => html`<svg class="i" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>`;

const subjectLabel = (s) => SUBJECT[s] || "Learning";

export const DIGEST_PRINT_CSS = `
@media print {
  @page { size: letter portrait; margin: 10mm 11mm; }
  body { background: #fff !important; }
  .rp-digest-note {
    border: 1.5px solid #c9ddf2 !important;
    border-radius: 10px !important;
    padding: 14px 16px !important;
    margin: 0 !important;
    box-shadow: none !important;
    max-width: 100% !important;
    font-size: 11px !important;
    line-height: 1.38 !important;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .rp-digest-note .rp-title {
    padding-bottom: 8px !important;
    margin-bottom: 10px !important;
    border-bottom: 1.5px solid #c9ddf2 !important;
  }
  .rp-digest-note h2 { font-size: 19px !important; line-height: 1.15 !important; }
  .rp-digest-note h3 { font-size: 12px !important; margin-bottom: 3px !important; break-after: avoid; }
  .rp-digest-note .rp-tiles {
    display: grid !important;
    grid-template-columns: repeat(3, 1fr) !important;
    gap: 8px !important;
    margin-bottom: 10px !important;
  }
  .rp-digest-note .rp-tile {
    padding: 6px 8px !important;
    border: 1px solid #c9ddf2 !important;
    box-shadow: none !important;
    break-inside: avoid;
  }
  .rp-digest-note .rp-tile-n { font-size: 18px !important; line-height: 1.15 !important; }
  .rp-digest-note .rp-two {
    display: grid !important;
    grid-template-columns: 1fr 1fr !important;
    gap: 12px !important;
    margin-bottom: 10px !important;
  }
  .rp-digest-note .rp-digest-section { break-inside: avoid; page-break-inside: avoid; margin-bottom: 8px !important; }
  .rp-digest-note .rp-digest-activity {
    padding: 9px 12px !important;
    margin-bottom: 10px !important;
    background: #eef5fc !important;
    border: 1px solid #c9ddf2 !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .rp-digest-note footer { padding-top: 8px !important; border-top: 1px solid #dde8f4 !important; break-inside: avoid; }
  .rp-notpaper { display: none !important; }
}
`;

export function ensureDigestPrintStyles() {
  if (typeof document === "undefined" || !document.createElement || !document.getElementById) return false;
  if (document.getElementById("sdDigestPrintStyle")) return true;
  const host = document.head || document.documentElement;
  if (!host || !host.appendChild) return false;
  const st = document.createElement("style");
  st.id = "sdDigestPrintStyle";
  st.textContent = DIGEST_PRINT_CSS;
  host.appendChild(st);
  return true;
}

/** Copies plain text via Clipboard API with a safe textarea fallback. */
async function copyPlainText(text) {
  if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  if (typeof document === "undefined") throw new Error("Clipboard unavailable");
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("Clipboard unavailable");
}

function useCopyStatus(onCopy) {
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!status) return undefined;
    const t = setTimeout(() => setStatus(""), 3000);
    return () => clearTimeout(t);
  }, [status]);
  const copy = async (text) => {
    try {
      await copyPlainText(text);
      setStatus("copied");
      if (onCopy) onCopy(text);
    } catch {
      setStatus("error");
    }
  };
  return [status, copy];
}

/** Builds a clean plain-text version of the Family Progress Note for email or messages. */
export function formatFamilyNoteText(note) {
  if (!note) return "";
  const lines = [];
  const studentName = note.student && note.student.name ? note.student.name : "Student";
  const className = note.class && note.class.name ? note.class.name : "Class";
  const rangeText = note.range ? span(note.range.from, note.range.to) : "";
  lines.push(`Family Progress Note — ${studentName}`);
  lines.push(`${className}${rangeText ? ` · ${rangeText}` : ""}`);
  lines.push("");
  if (note.greeting) lines.push(note.greeting);
  if (note.summary) lines.push(note.summary);
  if (note.effort && note.effort.effort_highlights && note.effort.effort_highlights.length) {
    lines.push("", "Effort & Momentum:");
    for (const h of note.effort.effort_highlights) lines.push(`- ${h}`);
  }
  if (note.strengths && note.strengths.length) {
    lines.push("", "Bright Moments:");
    for (const s of note.strengths) lines.push(`- ${s.name}: ${s.highlight}`);
  }
  if (note.skills_practiced && note.skills_practiced.length) {
    lines.push("", "Skills Practiced:");
    for (const s of note.skills_practiced) lines.push(`- ${s.name} (${subjectLabel(s.subject)}): ${s.note}`);
  }
  if (note.home_activity && note.home_activity.prompt) {
    lines.push("", `Try at Home (${note.home_activity.minutes || "5–10 minutes"}): ${note.home_activity.title}`);
    lines.push(note.home_activity.prompt);
  }
  if (note.closing) lines.push("", note.closing);
  return lines.join("\n");
}

/** Builds a clean plain-text Weekly Class Pulse, respecting projector-safe D116 mode. */
export function formatClassPulseText(pulse, safe = Boolean(pulse && pulse.safe)) {
  if (!pulse) return "";
  const className = pulse.class && pulse.class.name ? pulse.class.name : "Class";
  const rangeText = pulse.range ? span(pulse.range.from, pulse.range.to) : "";
  const lines = [`Weekly Class Pulse — ${className}`, rangeText].filter(Boolean);
  if (safe) lines.push("Projector-safe summary (no student names or question levels).");
  lines.push("");
  const clientTooFew = safe && (pulse.students_active > 0 && pulse.students_active < 5 || (pulse.few && !(pulse.top_celebrated_skills && pulse.top_celebrated_skills.length)));
  if (clientTooFew) {
    lines.push(pulse.safe_message || "Too few students to show on the board.");
    if (pulse.gentle_focus_note && pulse.safe !== false) lines.push(pulse.gentle_focus_note);
    return lines.join("\n");
  }
  if (safe && pulse.safe === false) {
    lines.push("Projector view is on. Reload with projector-safe privacy rules before sharing on the board.");
    return lines.join("\n");
  }
  if (pulse.is_empty) {
    if (pulse.gentle_focus_note) lines.push(pulse.gentle_focus_note);
    return lines.join("\n");
  }
  if (pulse.active_days !== null && pulse.active_days !== undefined) {
    lines.push(`Active days: ${pulse.active_days}`);
  }
  if (pulse.students_active !== null && pulse.students_active !== undefined) {
    lines.push(`Active students: ${num(pulse.students_active)}`);
  }
  if (pulse.questions_practiced !== null && pulse.questions_practiced !== undefined) {
    lines.push(`Questions practiced: ${num(pulse.questions_practiced)}`);
  }
  if (pulse.top_celebrated_skills && pulse.top_celebrated_skills.length) {
    lines.push("", "Top Celebrated Skills:");
    for (const s of pulse.top_celebrated_skills) {
      const levels = !safe && s.levels && s.levels.length ? ` · levels ${s.levels.join(", ")}` : "";
      lines.push(`- ${s.name} (${subjectLabel(s.subject)}${levels}): ${s.celebration_note}`);
    }
  }
  if (pulse.gentle_focus_note) {
    lines.push("", `Gentle Focus Note: ${pulse.gentle_focus_note}`);
  }
  return lines.join("\n");
}

function ActionBar({ copyStatus, onCopyClick, onPrintClick, copyLabel }) {
  return html`<div class="row rp-notpaper" style=${{ gap: "8px", flexWrap: "wrap" }}>
    <${Button} kind="quiet" onClick=${onCopyClick}><${CopyIcon} />${copyStatus === "copied" ? "Copied" : copyStatus === "error" ? "Copy failed" : copyLabel}</${Button}>
    <${Button} kind="quiet" onClick=${onPrintClick}><${PrintIcon} />Print</${Button}>
  </div>`;
}

/** Print-ready Family Progress Note for ONE student. */
export function FamilyDigestCard({ note, onCopy, onPrint }) {
  useEffect(() => { ensureDigestPrintStyles(); }, []);
  const [copyStatus, copy] = useCopyStatus(onCopy);
  if (!note) return html`<section class="card empty"><${Icon} n="flake" s="40" /><h2>No family note loaded yet</h2><p>Pick a student and date range to prepare a warm progress note.</p></section>`;

  const doPrint = () => (onPrint ? onPrint() : window.print());
  const rangeText = note.range ? span(note.range.from, note.range.to) : "";
  const effort = note.effort || {};
  const highlights = effort.effort_highlights || [];
  const strengths = note.strengths || [];
  const skills = note.skills_practiced || [];
  const activity = note.home_activity || null;

  return html`<article class="card rp-card rp-digest-note" aria-label=${`Family Progress Note for ${note.student ? note.student.name : "student"}`}>
    <header class="rp-title" style=${{ borderBottom: "1px solid #DDE8F4", paddingBottom: "12px", marginBottom: "16px" }}>
      <div>
        <p class="small" style=${{ fontWeight: 700, letterSpacing: "0.02em", textTransform: "uppercase", color: "var(--sky)" }}>Family Progress Note</p>
        <h2>${note.student ? note.student.name : "Student"}</h2>
        <p class="small">${note.class ? note.class.name : ""}${rangeText ? ` · ${rangeText}` : ""}</p>
      </div>
      <${ActionBar} copyStatus=${copyStatus} copyLabel="Copy note" onCopyClick=${() => copy(formatFamilyNoteText(note))} onPrintClick=${doPrint} />
    </header>

    <p style=${{ fontSize: "18px", marginBottom: "8px" }}><b>${note.greeting}</b></p>
    <p style=${{ marginBottom: "16px", lineHeight: 1.55 }}>${note.summary}</p>

    ${!note.is_empty && html`<div class="rp-tiles" style=${{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
      <div class="card rp-tile"><p class="rp-tile-l">Days practiced</p><p class="rp-tile-n">${num(effort.active_days || 0)}</p><p class="rp-tile-s">${effort.longest_streak_days >= 2 ? `Practiced ${plural(effort.longest_streak_days, "day")} in a row` : "Every day counts"}</p></div>
      <div class="card rp-tile"><p class="rp-tile-l">Questions explored</p><p class="rp-tile-n">${num(effort.questions_practiced || 0)}</p><p class="rp-tile-s">${effort.minutes_practicing ? `About ${num(effort.minutes_practicing)} min` : "Steady curiosity"}</p></div>
      ${(effort.games_played > 0 || effort.lessons_completed > 0) && html`<div class="card rp-tile"><p class="rp-tile-l">Activities</p><p class="rp-tile-n">${num((effort.games_played || 0) + (effort.lessons_completed || 0))}</p><p class="rp-tile-s">${[effort.lessons_completed > 0 && plural(effort.lessons_completed, "lesson"), effort.games_played > 0 && plural(effort.games_played, "game")].filter(Boolean).join(" · ")}</p></div>`}
    </div>`}

    <div class="rp-two" style=${{ gap: "16px", marginBottom: "16px" }}>
      <section class="rp-digest-section">
        <h3>Effort & momentum</h3>
        <ul style=${{ marginTop: "6px", paddingLeft: "18px", lineHeight: 1.55 }}>
          ${highlights.map((line) => html`<li key=${line}>${line}</li>`)}
        </ul>
      </section>

      ${strengths.length > 0 && html`<section class="rp-digest-section">
        <h3>Bright moments</h3>
        <ul style=${{ marginTop: "6px", display: "grid", gap: "8px" }}>
          ${strengths.map((s) => html`<li key=${s.skill}><b>${s.name}</b> <span class="small">(${subjectLabel(s.subject)})</span><br /><span class="small">${s.highlight}</span></li>`)}
        </ul>
      </section>`}
    </div>

    ${skills.length > 0 && html`<section class="rp-digest-section" style=${{ marginBottom: "16px" }}>
      <h3>Skills practiced</h3>
      <ul style=${{ marginTop: "6px", display: "grid", gap: "6px" }}>
        ${skills.map((s) => html`<li key=${s.skill} style=${{ paddingTop: "6px", borderTop: "1px solid #DDE8F4" }}><b>${s.name}</b> <span class="small">· ${subjectLabel(s.subject)}</span><p class="small">${s.note}</p></li>`)}
      </ul>
    </section>`}

    ${activity && html`<section class="rp-digest-activity" style=${{ padding: "14px 16px", borderRadius: "12px", background: "#EEF5FC", border: "1px solid #C9DDF2", marginBottom: "14px", breakInside: "avoid" }}>
      <p class="small" style=${{ fontWeight: 700, color: "var(--sky)" }}>Try together at home · ${activity.minutes || "5–10 minutes"}</p>
      <h3 style=${{ marginTop: "2px" }}>${activity.title}</h3>
      <p style=${{ marginTop: "4px", lineHeight: 1.5 }}>${activity.prompt}</p>
    </section>`}

    <footer style=${{ borderTop: "1px solid #DDE8F4", paddingTop: "10px" }}>
      <p>${note.closing}</p>
      <p class="small" style=${{ marginTop: "4px" }}>Snow Day${note.range && note.range.to ? ` · prepared for week ending ${full(note.range.to)}` : ""}</p>
    </footer>
  </article>`;
}

/** Weekly Class Pulse view with D116 projector-safe toggle support. */
export function ClassPulseView({ pulse, safe: safeProp, onToggleSafe, onCopy, onPrint }) {
  const [localSafe, setLocalSafe] = useState(Boolean(safeProp));
  const safe = safeProp !== undefined ? Boolean(safeProp) : localSafe;
  const [copyStatus, copy] = useCopyStatus(onCopy);
  const toggleSafe = () => {
    const next = !safe;
    if (onToggleSafe) onToggleSafe(next);
    else setLocalSafe(next);
  };
  const doPrint = () => (onPrint ? onPrint() : window.print());

  if (!pulse) return html`<section class="card empty"><${Icon} n="people" s="40" /><h2>No class pulse loaded yet</h2><p>Choose a week to see your class pulse summary.</p></section>`;

  const effectiveSafe = safe || Boolean(pulse.safe);
  const clientTooFew = effectiveSafe && (pulse.few || (pulse.students_active > 0 && pulse.students_active < 5));
  const needsSafeReload = effectiveSafe && pulse.safe === false;
  const rangeText = pulse.range ? span(pulse.range.from, pulse.range.to) : "";
  const days = pulse.active_day_list || [];
  const skills = pulse.top_celebrated_skills || [];

  return html`<section class="card rp-card rp-digest-pulse" aria-label="Weekly Class Pulse">
    <header class="rp-title" style=${{ borderBottom: "1px solid #DDE8F4", paddingBottom: "12px", marginBottom: "14px" }}>
      <div>
        <p class="small" style=${{ fontWeight: 700, letterSpacing: "0.02em", textTransform: "uppercase", color: "var(--sky)" }}>Weekly Class Pulse</p>
        <h2>${pulse.class ? pulse.class.name : "Class"}</h2>
        <p class="small">${rangeText}</p>
      </div>
      <div class="row rp-notpaper" style=${{ gap: "8px", flexWrap: "wrap" }}>
        <${Button} kind="quiet" icon=${effectiveSafe ? "eyeoff" : "eye"} aria-pressed=${String(effectiveSafe)} cls=${effectiveSafe ? "on" : ""} onClick=${toggleSafe}>${effectiveSafe ? "Projector view on" : "Projector view"}</${Button}>
        <${ActionBar} copyStatus=${copyStatus} copyLabel="Copy pulse" onCopyClick=${() => copy(formatClassPulseText(pulse, effectiveSafe))} onPrintClick=${doPrint} />
      </div>
    </header>

    ${effectiveSafe && html`<p class="rp-safe"><${Icon} n="eyeoff" s="18" />Safe to project: no student names, no question levels, and no line or total of fewer than 5 students.</p>`}

    ${clientTooFew && !skills.length || (effectiveSafe && pulse.students_active > 0 && pulse.students_active < 5)
      ? html`<section class="card empty rp-few-card"><${Icon} n="people" s="44" /><h3>${pulse.safe_message || "Too few students to show on the board"}</h3><p>${pulse.safe === false ? "Fewer than 5 students practiced in this range, so details stay hidden on the board." : pulse.gentle_focus_note}</p></section>`
      : needsSafeReload
        ? html`<section class="card empty rp-few-card"><${Icon} n="eyeoff" s="44" /><h3>Projector-safe summary required</h3><p>Reload this pulse with projector-safe privacy rules before showing it on the board.</p></section>`
      : pulse.is_empty
        ? html`<section class="card empty"><${Icon} n="flake" s="44" /><h3>A quiet week so far</h3><p>${pulse.gentle_focus_note}</p></section>`
        : html`
          <div class="rp-tiles" style=${{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
            <div class="card rp-tile"><p class="rp-tile-l">Active days</p><p class="rp-tile-n">${pulse.active_days === null ? "–" : num(pulse.active_days)}</p><p class="rp-tile-s">${effectiveSafe && pulse.withheld_days > 0 ? `${plural(pulse.withheld_days, "day")} left out for privacy` : "Days with class practice"}</p></div>
            ${pulse.students_active !== null && pulse.students_active !== undefined && html`<div class="card rp-tile"><p class="rp-tile-l">Active students</p><p class="rp-tile-n">${num(pulse.students_active)}${!effectiveSafe && pulse.total_students ? html`<small> of ${num(pulse.total_students)}</small>` : null}</p><p class="rp-tile-s">Practiced this week</p></div>`}
            ${pulse.questions_practiced !== null && pulse.questions_practiced !== undefined && html`<div class="card rp-tile"><p class="rp-tile-l">Questions explored</p><p class="rp-tile-n">${num(pulse.questions_practiced)}</p><p class="rp-tile-s">Across the class</p></div>`}
          </div>

          ${days.length > 0 && html`<div style=${{ marginBottom: "14px" }}>
            <p class="small" style=${{ fontWeight: 700, marginBottom: "6px" }}>Days active</p>
            <ul class="row" style=${{ gap: "6px", flexWrap: "wrap", listStyle: "none", padding: 0, margin: 0 }}>
              ${days.map((d) => html`<li key=${d} class="small" style=${{ padding: "4px 10px", borderRadius: "999px", background: "#EEF5FC", border: "1px solid #C9DDF2" }}>${short(d)}</li>`)}
            </ul>
          </div>`}

          <section style=${{ marginBottom: "14px" }}>
            <h3>Top celebrated skills</h3>
            ${skills.length > 0
              ? html`<ul style=${{ marginTop: "6px", display: "grid", gap: "8px" }}>
                  ${skills.map((s) => html`<li key=${s.skill} style=${{ padding: "8px 10px", borderRadius: "8px", border: "1px solid #DDE8F4", breakInside: "avoid" }}>
                    <div class="row" style=${{ justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                      <b>${s.name}</b>
                      <span class="small">${subjectLabel(s.subject)}${!effectiveSafe && s.levels && s.levels.length ? ` · Levels ${s.levels.join(", ")}` : ""}</span>
                    </div>
                    <p class="small" style=${{ marginTop: "2px" }}>${s.celebration_note}</p>
                  </li>`)}
                </ul>`
              : html`<p class="small" style=${{ marginTop: "6px" }}>No individual skill highlights are shown on the board for this range.</p>`}
            ${effectiveSafe && pulse.withheld_skills > 0 && html`<p class="small rp-withheld"><${Icon} n="info" s="16" />${plural(pulse.withheld_skills, "skill")} left out here to protect small groups of students.</p>`}
          </section>

          <section style=${{ padding: "12px 14px", borderRadius: "10px", background: "#F3F8FD", border: "1px solid #C9DDF2", breakInside: "avoid" }}>
            <p class="small" style=${{ fontWeight: 700, color: "var(--sky)" }}>Gentle focus note</p>
            <p style=${{ marginTop: "4px", lineHeight: 1.5 }}>${pulse.gentle_focus_note}</p>
          </section>`}
  </section>`;
}

/** Combined tabbed view for Family Progress Note & Weekly Class Pulse with projector-safe D116 guard. */
export function DigestView({ note, pulse, initialTab = "pulse", safe: safeProp, onToggleSafe, onCopy, onPrint }) {
  const [localSafe, setLocalSafe] = useState(Boolean(safeProp));
  const safe = safeProp !== undefined ? Boolean(safeProp) : localSafe;
  const [tab, setTab] = useState(safe ? "pulse" : initialTab);

  useEffect(() => {
    if (safe && tab === "family") setTab("pulse");
  }, [safe, tab]);

  const toggleSafe = (next) => {
    const val = typeof next === "boolean" ? next : !safe;
    if (onToggleSafe) onToggleSafe(val);
    else setLocalSafe(val);
  };

  return html`<section class=${"reports rp-digest" + (safe ? " safe" : "")} aria-label="Digest">
    <div class="rp-head rp-notpaper">
      <nav class="rp-views" aria-label="Digest views">
        <button type="button" class=${tab === "pulse" ? "btn main" : "btn quiet"} aria-current=${tab === "pulse" ? "page" : null} onClick=${() => setTab("pulse")}>Weekly class pulse</button>
        <button type="button" class=${tab === "family" ? "btn main" : "btn quiet"} aria-current=${tab === "family" ? "page" : null} onClick=${() => setTab("family")}>Family progress note</button>
      </nav>
      <span class="grow"></span>
    </div>
    ${tab === "family"
      ? (safe
          ? html`<section class="card empty"><${Icon} n="eyeoff" s="44" /><h2>For your own screen only</h2><p>A family progress note names one student, so it stays closed while the projector view is on. Switch off projector view on your own screen.</p></section>`
          : html`<${FamilyDigestCard} note=${note} onCopy=${onCopy} onPrint=${onPrint} />`)
      : html`<${ClassPulseView} pulse=${pulse} safe=${safe} onToggleSafe=${toggleSafe} onCopy=${onCopy} onPrint=${onPrint} />`}
  </section>`;
}

/** Route-wired wrapper for teach/js/reports/index.js ("Family notes" tab). */
export function DigestTab({ a, o, safe, clear }) {
  useEffect(() => { ensureDigestPrintStyles(); }, []);
  const pulseOf = useReport(a.cid, "digest" + query(a, o.today, { safe }));
  const students = (o && Array.isArray(o.students)) ? o.students : [];
  const [tab, setTab] = useState("pulse");
  const [sid, setSid] = useState(() => (students[0] ? students[0].id : ""));
  const [noteState, setNoteState] = useState({ path: "", data: null, error: null, busy: false });
  const [from, to] = range(a, o.today);
  const notePath = !safe && tab === "family" && sid
    ? `/teacher/classes/${encodeURIComponent(a.cid)}/students/${encodeURIComponent(sid)}/digest?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    : "";

  useEffect(() => {
    if (safe && tab === "family") setTab("pulse");
  }, [safe, tab]);

  useEffect(() => {
    if (!notePath) return undefined;
    let on = true;
    setNoteState((prev) => ({ ...prev, path: notePath, error: null, busy: true }));
    api.more((call) => call("GET", notePath)).then(
      (data) => { if (on) setNoteState({ path: notePath, data, error: null, busy: false }); },
      (error) => { if (on) setNoteState({ path: notePath, data: null, error, busy: false }); }
    );
    return () => { on = false; };
  }, [notePath]);

  const retryNote = () => setNoteState((prev) => ({ ...prev, path: "", error: null }));

  return html`<section class=${"rp-digest" + (safe ? " safe" : "")} aria-label="Family notes">
    <div class="rp-head rp-notpaper">
      <nav class="rp-views" aria-label="Family notes views">
        <button type="button" class=${tab === "pulse" ? "btn main" : "btn quiet"} aria-current=${tab === "pulse" ? "page" : null} onClick=${() => setTab("pulse")}>Weekly class pulse</button>
        ${!safe && html`<button type="button" class=${tab === "family" ? "btn main" : "btn quiet"} aria-current=${tab === "family" ? "page" : null} onClick=${() => setTab("family")}>Family progress note</button>`}
      </nav>
      <span class="grow"></span>
    </div>
    ${tab === "family" && !safe
      ? html`
          ${students.length > 0 && html`<div class="rp-who rp-notpaper">
            <label for="rp-digest-student" class="small"><b>Student</b></label>
            <select id="rp-digest-student" value=${sid} onChange=${(e) => setSid(e.currentTarget.value)}>
              ${students.map((s) => html`<option key=${s.id} value=${s.id}>${s.name}</option>`)}
            </select>
          </div>`}
          ${noteState.error
            ? html`<${Calm} error=${noteState.error} retry=${retryNote} clear=${clear} />`
            : noteState.busy && !noteState.data
              ? html`<div class="rp-ghost" role="status" style=${{ minHeight: "260px" }}><span class="sr">Preparing family note…</span></div>`
              : html`<${FamilyDigestCard} note=${noteState.data} />`}`
      : html`<${Frame} of=${pulseOf} tall=${320} clear=${clear}>${(pulse) => html`<${ClassPulseView} pulse=${pulse} safe=${safe} />`}</${Frame}>`}
  </section>`;
}

export default DigestView;
