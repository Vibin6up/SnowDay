/* 2-minute teacher small-group cards: misconception clusters ranked by class impact.
   In projector view (safe=1), student names, levels, and standard codes are omitted and groups
   below ClassReports::FEW (with complement suppression) are withheld by the server. */
import { useState } from "../vendor/hooks.js";
import { Button, Icon, html, plural } from "../ui.js";
import { query, write } from "./address.js";
import { RateBar } from "./charts.js";
import { Frame, SUBJECT, codeOf, num, short, useReport } from "./data.js";
import { About, Nothing, TooFew } from "./index.js";

/** One 2-minute mini-lesson card. Student chips and Focus button stay hidden when safe=true. */
export function GroupCard({ a, o, group: g, safe, levels, onSetFocus, focused }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const isFocused = !!(focused || done);
  const meta = [
    SUBJECT[g.subject],
    !safe && levels && g.level_name ? `Level ${g.level_name}${g.standard_code ? ` · ${g.standard_code}` : ""}` : ""
  ].filter(Boolean).join(" · ");

  const setFocus = async () => {
    if (safe || !onSetFocus || busy) return;
    setBusy(true);
    try {
      const ok = await onSetFocus(g);
      if (ok !== false) setDone(true);
    } finally {
      setBusy(false);
    }
  };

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
        <${Button} kind=${isFocused ? "" : "main"} icon=${isFocused ? "check" : "plus"} busy=${busy}
          disabled=${!onSetFocus || isFocused}
          title=${onSetFocus ? "Set this skill as a class Focus skill" : "Connect onSetFocus to change class Focus"}
          onClick=${setFocus}>
          ${isFocused ? "In class Focus" : "Set as class Focus"}
        </${Button}>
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
                <h2>No small groups stand out</h2>
                <p>No shared mistake pattern reached ${d.min_students} students in these dates.</p>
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
