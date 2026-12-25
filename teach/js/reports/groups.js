/* 2-minute teacher small-group cards: misconception clusters ranked by class impact.
   In projector view (safe=1), student names, levels, and standard codes are omitted and groups
   below ClassReports::FEW (with complement suppression) are withheld by the server. */
import { useState } from "../vendor/hooks.js";
import { Button, Icon, html, plural } from "../ui.js";
import { query, write } from "./address.js";
import { RateBar } from "./charts.js";
import { Frame, SUBJECT, codeOf, num, short, useReport } from "./data.js";
import { About, Nothing, TooFew } from "./index.js";

/** One 2-minute mini-lesson card. Student chips and Focus buttons stay hidden when safe=true. */
export function GroupCard({ a, o, group: g, safe, levels, onSetFocus, focused }) {
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState("");
  const isFocused = !!(focused || done);
  const meta = [
    SUBJECT[g.subject],
    !safe && levels && g.level_name ? `Level ${g.level_name}${g.standard_code ? ` · ${g.standard_code}` : ""}` : ""
  ].filter(Boolean).join(" · ");

  const setFocus = async (scope) => {
    if (safe || !onSetFocus || busy) return;
    setBusy(scope);
    try {
      const ok = await onSetFocus(g, scope);
      if (ok !== false) setDone(scope);
    } finally {
      setBusy("");
    }
  };
  const studentCount = Array.isArray(g.students) ? g.students.length : g.student_count;

  return html`<article class="card rp-card rp-group-card" data-error-tag=${g.error_tag}>
    <div class="rp-title">
      <div>
        <p class="small rp-group-meta">${meta}</p>
        <h3>${safe ? g.name : html`<a href=${write({ ...a, view: "skills", skills: [codeOf(o, g.skill)] })}>${g.name}</a>`}</h3>
        <p class="rp-group-tag"><span class="rp-chip">${g.label}</span></p>
      </div>
      <div class="rp-group-count">
        <b><${Icon} n="people" s="16" /> ${plural(g.student_count, "student")}</b>
      </div>
    </div>

    <div class="rp-group-rate">
      <${RateBar} row=${g} />
      ${g.questions > 0 && html`<span class="small">${num(g.right_first)} of ${num(g.questions)} right first try</span>`}
    </div>

    <div class="rp-group-script">
      <p class="small"><b>2-minute check-in:</b> ${g.step_focus}</p>
      <p>${g.two_min_prompt}</p>
    </div>

    ${!safe && Array.isArray(g.students) && g.students.length > 0 && html`
      <ul class="rp-group-students" aria-label="Students in this group">
        ${g.students.map((s) => html`<li key=${s.id}><a class="rp-chip" href=${write({ ...a, view: "student", sid: s.id, sort: "" })}>${s.name}</a></li>`)}
      </ul>`}

    ${!safe && html`
      <div class="row rp-group-actions">
        <${Button} kind=${isFocused ? "" : "main"} icon=${isFocused ? "check" : "plus"} busy=${busy === "students"}
          disabled=${!onSetFocus || isFocused || !studentCount}
          title=${onSetFocus ? `Set ${g.name} as Focus for these ${studentCount} students` : "Focus isn't available for this class."}
          onClick=${() => setFocus("students")}>
          ${done === "students" ? `Focus set for ${plural(studentCount, "student")}` : done === "class" || focused ? "Focus set" : `Give these ${plural(studentCount, "student")} this Focus`}
        </${Button}>
        ${onSetFocus && !isFocused && html`
          <${Button} kind="quiet" busy=${busy === "class"}
            title=${`Set ${g.name} as Focus for the whole class`}
            onClick=${() => setFocus("class")}>Whole class</${Button}>`}
      </div>`}
  </article>`;
}

/** Full "Small groups" report view. Matches the props contract of teach/js/reports/index.js. */
export function GroupsView({ a, o, safe, levels, clear, onSetFocus, limit }) {
  const of = useReport(a.cid, "groups" + query(a, o.today, { safe }));
  return html`<${Frame} of=${of} tall=${520} clear=${clear}>${(d) => {
    const rows = limit ? d.rows.slice(0, limit) : d.rows;
    const win = d.window ? `${short(d.window.from)} to ${short(d.window.to)}` : "";
    return html`<${About} a=${a} o=${o} data=${d} />
      ${!rows.length
        ? (d.few
          ? html`<${TooFew} o=${o} why=${d.few_why} />`
          : (d.active_students === 0
            ? html`<${Nothing} a=${a} o=${o} safe=${safe} />`
            : html`<section class="card empty">
                <${Icon} n="people" s="48" />
                <h2>No small groups stand out yet</h2>
                <p>Groups appear after about 2 sessions when ${d.min_students} or more students share the same kind of mix-up. For now, pick a Focus skill in Settings to start everyone together.</p>
                <a class="btn" href=${`#/c/${a.cid}/settings`}>Open class settings</a>
              </section>`))
        : html`<section class="rp-groups" aria-label="Recommended 2-minute small groups">
            <div class="rp-title">
              <div>
                <h2>2-minute small groups</h2>
                <p class="small">Grouped by shared mistake pattern${win ? ` (${win})` : ""}, highest class impact first.</p>
              </div>
            </div>
            <div class="rp-group-list">
              ${rows.map((g) => html`<${GroupCard} key=${g.id} a=${a} o=${o} group=${g} safe=${safe} levels=${levels} onSetFocus=${onSetFocus} />`)}
            </div>
            ${d.withheld > 0 && html`<p class="small rp-withheld"><${Icon} n="info" s="16" />${plural(d.withheld, "small group")} ${d.withheld === 1 ? "is" : "are"} left out here: too few students to show on the board.</p>`}
          </section>`}`;
  }}</${Frame}>`;
}

/** Compact top-2 preview strip for the overview page. */
export function GroupsStrip(props) {
  return html`<${GroupsView} ...${props} limit=${props.limit || 2} />`;
}
