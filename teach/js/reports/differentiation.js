/* Teacher Differentiation Hub: filter pills, inline SVG trajectory sparklines,
   plain-English rationale + next step, 1-click Focus / Review / Stretch / Level-Nudge callbacks,
   and strict projector-safe masking (safe=1). */
import { useState } from "../vendor/hooks.js";
import { Button, Icon, html, plural } from "../ui.js";
import { query, write } from "./address.js";
import { Frame, SUBJECT, num, short, useReport } from "./data.js";
import { About, Nothing, TooFew } from "./index.js";

export const PROJECTOR_FEW_TEXT = "Too few students to show on the board";
export const FEW_STUDENTS = 5;

export const BUCKET_FILTERS = [
  { key: "all", label: "All" },
  { key: "needs_me", label: "Needs Me Today" },
  { key: "reteach", label: "Needs Reteach" },
  { key: "enrichment", label: "Ready for Enrichment" },
  { key: "rushing", label: "Rushing Check-in" },
  { key: "growing", label: "Steady Growth" }
];

const NEEDS_ME_BUCKETS = new Set(["reteach", "rushing"]);
const BUCKET_LABELS = Object.fromEntries(BUCKET_FILTERS.filter((b) => b.key !== "all" && b.key !== "needs_me").map((b) => [b.key, b.label]));
const SAFE_BUCKET_LABELS = { all: "All", needs_me: "Priority", reteach: "Group A", enrichment: "Group B", rushing: "Group C", growing: "Group D" };
const VALID_BUCKET_KEYS = new Set(BUCKET_FILTERS.map((b) => b.key));
const ACTION_TYPES = new Set(["focus", "review", "extra", "level_nudge"]);
const bucketLabel = (key, safe) => (safe ? SAFE_BUCKET_LABELS[key] || "Group" : BUCKET_LABELS[key] || (key === "needs_me" ? "Needs Me Today" : key));

const BUCKET_ICONS = {
  reteach: "alert",
  enrichment: "play",
  rushing: "swap",
  growing: "check"
};

/** Normalize any unknown filter key to "all". */
export function normalizeBucketFilter(key) {
  return VALID_BUCKET_KEYS.has(key) ? key : "all";
}

/** Return buckets matching the selected pill filter. */
export function filterBuckets(data, activeKey = "all") {
  const buckets = Array.isArray(data && data.buckets) ? data.buckets : [];
  const key = normalizeBucketFilter(activeKey);
  if (key === "all") return buckets;
  if (key === "needs_me") return buckets.filter((b) => b && NEEDS_ME_BUCKETS.has(b.bucket));
  return buckets.filter((b) => b && b.bucket === key);
}

/** Build a crisp plain-English action rationale explaining why to act on a bucket today (always safe for suppressed/projector views). */
export function actionRationale(bucket, safe = false) {
  if (!bucket || typeof bucket !== "object" || bucket.suppressed) {
    return safe ? PROJECTOR_FEW_TEXT : "";
  }
  const byBucket = {
    reteach: "Check in today with a brief small-group reteach before moving on.",
    rushing: "Quick pacing check-in today helps slow down guesswork and build confidence.",
    enrichment: "Ready for a stretch challenge while keeping core mastery strong.",
    growing: "Making steady progress — keep current practice rhythm."
  };
  if (safe) return bucket.next_step || "";
  return bucket.rationale || byBucket[bucket.bucket] || bucket.next_step || "";
}

/** Return flat roster rows matching the filter; always empty in projector-safe mode. */
export function filterStudents(data, activeKey = "all", safe = false) {
  if (safe || !data || data.few) return [];
  const out = [];
  for (const b of filterBuckets(data, activeKey)) {
    if (!b || b.suppressed || !Array.isArray(b.students)) continue;
    for (const s of b.students) {
      out.push({ ...s, bucket: b.bucket, bucket_label: b.label || BUCKET_LABELS[b.bucket] || b.bucket });
    }
  }
  return out;
}

/** Build zero-dependency SVG sparkline path coordinates from a 14-day series.
    Handles empty series, single point, null/undefined/NaN/suppressed values with zero NaN output. */
export function buildSparklinePath(series, { width = 120, height = 28, pad = 2 } = {}) {
  const w = Number.isFinite(width) && width > 0 ? width : 120;
  const h = Number.isFinite(height) && height > 0 ? height : 28;
  const p = Number.isFinite(pad) && pad >= 0 ? Math.min(pad, Math.min(w, h) / 4) : 2;
  const list = Array.isArray(series) ? series : [];
  const innerW = Math.max(1, w - p * 2);
  const innerH = Math.max(1, h - p * 2);
  const denom = list.length > 1 ? list.length - 1 : 1;

  const points = [];
  let linePath = "";
  let areaPath = "";
  let segStart = null;
  let prev = null;
  let min = Infinity;
  let max = -Infinity;

  const closeSeg = () => {
    if (segStart && prev && prev !== segStart) {
      const baseY = (p + innerH).toFixed(1);
      areaPath += `M${segStart.x.toFixed(1)} ${baseY}L${segStart.x.toFixed(1)} ${segStart.y.toFixed(1)}`;
      for (const pt of segStart._seg) {
        areaPath += `L${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      }
      areaPath += `L${prev.x.toFixed(1)} ${baseY}Z`;
    }
    segStart = null;
    prev = null;
  };

  for (let i = 0; i < list.length; i++) {
    const raw = list[i];
    if (raw && typeof raw === "object" && raw.suppressed) {
      closeSeg();
      continue;
    }
    const vRaw = typeof raw === "number" ? raw : raw && typeof raw === "object" ? (raw.first_try ?? raw.value) : null;
    if (vRaw === null || vRaw === undefined || typeof vRaw !== "number" || !Number.isFinite(vRaw)) {
      closeSeg();
      continue;
    }
    const val = Math.max(0, Math.min(100, vRaw));
    const x = list.length === 1 ? w / 2 : p + (i / denom) * innerW;
    const y = p + innerH - (val / 100) * innerH;
    const pt = { i, x, y, value: val, day: raw && typeof raw === "object" ? raw.day || "" : "" };
    points.push(pt);
    if (val < min) min = val;
    if (val > max) max = val;

    if (!segStart) {
      segStart = pt;
      segStart._seg = [];
      linePath += `${linePath ? " " : ""}M${x.toFixed(1)} ${y.toFixed(1)}`;
    } else {
      segStart._seg.push(pt);
      linePath += `L${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    prev = pt;
  }
  closeSeg();

  for (const pt of points) {
    delete pt._seg;
  }

  return {
    width: w,
    height: h,
    linePath,
    areaPath,
    points,
    validCount: points.length,
    min: points.length ? min : null,
    max: points.length ? max : null
  };
}

/** Client-side projector privacy guard mirroring server safe=1 rules (D116).
    Strips all student names/IDs/levels/standard codes/actions and applies <5 + complement suppression. */
export function maskForProjector(data, minStudents = FEW_STUDENTS) {
  const floor = Number.isInteger(minStudents) && minStudents > 0 ? minStudents : FEW_STUDENTS;
  if (!data || typeof data !== "object") {
    return {
      active_students: null,
      counts: { reteach: null, enrichment: null, rushing: null, growing: null },
      buckets: [],
      trend: [],
      withheld: 0,
      few: true,
      few_why: null
    };
  }
  const rawBuckets = Array.isArray(data.buckets) ? data.buckets : [];
  const rawCounts = {};
  for (const b of rawBuckets) {
    if (!b || !b.bucket) continue;
    const c = b.suppressed || b.student_count === null || b.student_count === undefined
      ? null
      : Math.max(0, Number(b.student_count) || 0);
    rawCounts[b.bucket] = c;
  }

  // Complement suppression mirroring ClassReports::covered().
  const nonZero = Object.entries(rawCounts).filter(([, c]) => c !== null && c > 0);
  nonZero.sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  const masked = new Set();
  for (const [k, c] of Object.entries(rawCounts)) {
    if (c === null) masked.add(k);
  }
  let n = 0;
  let sum = 0;
  for (const [k, c] of nonZero) {
    if (c >= floor && (n === 0 || (n >= 2 && sum >= floor))) break;
    masked.add(k);
    n++;
    sum += c;
  }

  const totalKnown = Object.values(rawCounts).every((c) => c !== null);
  const totalStudents = totalKnown ? Object.values(rawCounts).reduce((a, b) => a + b, 0) : null;
  const activeFew = totalStudents !== null && totalStudents > 0 && totalStudents < floor;
  const withheld = rawBuckets.filter((b) => b && masked.has(b.bucket)).length;
  const allSuppressed = nonZero.length > 0 && nonZero.every(([k]) => masked.has(k));
  const few = !!data.few || activeFew || allSuppressed;

  const cleanCounts = {};
  const cleanBuckets = rawBuckets.map((b) => {
    const isHidden = few || masked.has(b.bucket);
    cleanCounts[b.bucket] = isHidden ? null : rawCounts[b.bucket];
    if (isHidden) {
      return {
        bucket: b.bucket,
        label: b.label || BUCKET_LABELS[b.bucket] || b.bucket,
        student_count: null,
        suppressed: true,
        first_try: null,
        questions: null,
        rushed: null,
        rushed_pct: null,
        average_s: null,
        trend_direction: "not_enough",
        delta_pct: null,
        why: PROJECTOR_FEW_TEXT,
        next_step: "Pick more days or turn projector view off on your own screen.",
        trend: [],
        actions: [],
        students: null
      };
    }
    return {
      bucket: b.bucket,
      label: b.label || BUCKET_LABELS[b.bucket] || b.bucket,
      student_count: rawCounts[b.bucket],
      suppressed: false,
      first_try: b.first_try ?? null,
      questions: b.questions ?? null,
      rushed: b.rushed ?? null,
      rushed_pct: b.rushed_pct ?? null,
      average_s: b.average_s ?? null,
      trend_direction: b.trend_direction || "not_enough",
      delta_pct: b.delta_pct ?? null,
      why: b.why || "",
      next_step: b.next_step || "",
      trend: Array.isArray(b.trend)
        ? b.trend.map((pt) => (pt && pt.suppressed
          ? { day: pt.day || "", questions: null, right_first: null, first_try: null, rushed: null, suppressed: true }
          : { day: pt.day || "", questions: pt.questions ?? null, right_first: pt.right_first ?? null, first_try: pt.first_try ?? null, rushed: pt.rushed ?? null, suppressed: false }))
        : [],
      actions: [],
      students: null
    };
  });

  return {
    ...data,
    active_students: few || withheld > 0 ? null : (data.active_students ?? totalStudents),
    counts: cleanCounts,
    buckets: cleanBuckets,
    trend: few
      ? []
      : (Array.isArray(data.trend)
        ? data.trend.map((pt) => (pt && pt.suppressed
          ? { day: pt.day || "", questions: null, right_first: null, first_try: null, rushed: null, suppressed: true }
          : { day: pt.day || "", questions: pt.questions ?? null, right_first: pt.right_first ?? null, first_try: pt.first_try ?? null, rushed: pt.rushed ?? null, suppressed: false }))
        : []),
    withheld,
    few,
    few_why: data.few_why || null
  };
}

/** Normalize a 1-click action descriptor into a validated settings-change payload for teacher callbacks. */
export function formatActionPayload(action, student = null) {
  if (!action || typeof action !== "object" || !ACTION_TYPES.has(action.type)) return null;
  const studentId = (student && student.id) || action.student_id || null;
  const studentIds = studentId ? [studentId] : (Array.isArray(action.student_ids) ? [...action.student_ids] : []);
  const scope = studentId ? "child" : (studentIds.length ? "students" : "class");

  if (action.type === "focus" || action.type === "review") {
    const skill = typeof action.skill === "string" && action.skill ? action.skill : null;
    if (!skill) return null;
    const skillName = action.skill_name || skill;
    const baseLabel = action.label || (action.type === "focus" ? `Focus: ${skillName}` : `Review: ${skillName}`);
    const label = action.skill_name && !baseLabel.includes(action.skill_name)
      ? `${action.type === "focus" ? "Focus" : "Review"}: ${action.skill_name}`
      : baseLabel;
    return {
      type: action.type,
      scope,
      studentId,
      studentIds,
      label,
      skill,
      skillName,
      subject: action.subject || null,
      body: { skills: { [skill]: action.type } }
    };
  }

  if (action.type === "extra") {
    const skill = typeof action.skill === "string" && action.skill ? action.skill : null;
    const rawLevel = Number(action.target_level);
    if (!skill || !Number.isInteger(rawLevel) || rawLevel < 1 || rawLevel > 5) return null;
    const skillName = action.skill_name || skill;
    const baseLabel = action.label || `Stretch: ${skillName}`;
    const label = action.skill_name && !baseLabel.includes(action.skill_name)
      ? `Stretch: ${action.skill_name}`
      : baseLabel;
    return {
      type: "extra",
      scope: studentIds.length > 1 ? "students" : "child",
      studentId,
      studentIds,
      label,
      skill,
      skillName,
      subject: action.subject || null,
      targetLevel: rawLevel,
      body: { extra: { [skill]: rawLevel } }
    };
  }

  // level_nudge
  const rawLevel = Number(action.target_level);
  const settingKey = action.setting_key === "q_grade_ela" || action.subject === "ela" ? "q_grade_ela" : "q_grade_math";
  if (!Number.isInteger(rawLevel) || rawLevel < 1 || rawLevel > 5) return null;
  return {
    type: "level_nudge",
    scope,
    studentId,
    studentIds,
    label: action.label || "Nudge Level Up",
    subject: action.subject || (settingKey === "q_grade_ela" ? "ela" : "math"),
    settingKey,
    fromLevel: Number.isInteger(Number(action.from_level)) ? Number(action.from_level) : null,
    targetLevel: rawLevel,
    body: { set: { [settingKey]: rawLevel } }
  };
}

/** Inline SVG sparkline (zero external deps). */
export function Sparkline({ series, width = 120, height = 28, label = "14-day accuracy trend", cls = "" }) {
  const g = buildSparklinePath(series, { width, height });
  return html`<svg class=${`rp-spark ${cls}`} width=${g.width} height=${g.height} viewBox=${`0 0 ${g.width} ${g.height}`} role="img" aria-label=${label}>
    <line x1="2" x2=${g.width - 2} y1=${g.height - 2} y2=${g.height - 2} stroke="currentColor" stroke-opacity="0.18" stroke-width="1" />
    ${g.areaPath && html`<path d=${g.areaPath} fill="currentColor" fill-opacity="0.14" stroke="none" />`}
    ${g.linePath && html`<path d=${g.linePath} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />`}
    ${g.points.length === 1 && html`<circle cx=${g.points[0].x.toFixed(1)} cy=${g.points[0].y.toFixed(1)} r="2.5" fill="currentColor" />`}
  </svg>`;
}

/** Filter pills for the 4 differentiation buckets plus All and Needs Me Today. */
export function BucketPills({ active = "all", counts = {}, safe = false, onSelect }) {
  const current = normalizeBucketFilter(active);
  const c = counts || {};
  const totalKnown = Object.values(c).every((n) => n !== null && n !== undefined);
  const total = totalKnown ? Object.values(c).reduce((acc, n) => acc + (Number(n) || 0), 0) : null;
  const needsMeKnown = c.reteach !== null && c.reteach !== undefined && c.rushing !== null && c.rushing !== undefined;
  const needsMeCount = needsMeKnown ? (Number(c.reteach) || 0) + (Number(c.rushing) || 0) : null;
  return html`<div class="row rp-diff-pills" role="group" aria-label="Filter differentiation buckets">
    ${BUCKET_FILTERS.map(({ key, label }) => {
      const n = key === "all" ? total : key === "needs_me" ? needsMeCount : c[key];
      const badge = n === null || n === undefined ? (safe ? "some" : "–") : String(n);
      const selected = current === key;
      const text = safe ? SAFE_BUCKET_LABELS[key] || label : label;
      return html`<button key=${key} type="button" class=${"btn quiet rp-pill" + (selected ? " on" : "") + (key === "needs_me" ? " rp-pill-priority" : "")} style="min-height:44px" aria-pressed=${String(selected)} onClick=${() => onSelect && onSelect(key)}>
        ${text} <span class="rp-chip">${badge}</span>
      </button>`;
    })}
  </div>`;
}

/** Action button cluster for Focus / Review / Stretch Skill / Nudge Level Up callbacks. Hidden when safe=true. */
export function ActionButtons({ actions, student = null, safe = false, onFocus, onReview, onStretch, onLevelNudge, onAction }) {
  const [busyKey, setBusyKey] = useState("");
  const [doneKeys, setDoneKeys] = useState({});
  if (safe || !Array.isArray(actions) || !actions.length) return null;

  const dispatch = async (raw, key) => {
    const payload = formatActionPayload(raw, student);
    if (!payload || busyKey) return;
    const handler = {
      focus: onFocus,
      review: onReview,
      extra: onStretch,
      level_nudge: onLevelNudge
    }[payload.type] || onAction;
    if (!handler) return;
    setBusyKey(key);
    try {
      const res = await handler(payload, raw, student);
      if (res !== false) setDoneKeys((prev) => ({ ...prev, [key]: true }));
    } finally {
      setBusyKey("");
    }
  };

  return html`<div class="row rp-diff-actions">
    ${actions.map((raw, i) => {
      const payload = formatActionPayload(raw, student);
      if (!payload) return null;
      const key = `${payload.type}:${payload.skill || payload.settingKey || i}`;
      const done = !!doneKeys[key];
      const hasHandler = !!(({ focus: onFocus, review: onReview, extra: onStretch, level_nudge: onLevelNudge }[payload.type]) || onAction);
      return html`<${Button} key=${key} kind=${done ? "" : i === 0 ? "main" : "quiet"} icon=${done ? "check" : payload.type === "level_nudge" ? "swap" : "plus"}
        busy=${busyKey === key} disabled=${!hasHandler || done} onClick=${() => dispatch(raw, key)}>
        ${done ? `${payload.label} ✓` : payload.label}
      </${Button}>`;
    })}
  </div>`;
}

/** One bucket card in the Differentiation Hub. */
export function DifferentiationCard({ a, o, bucket: b, safe, levels, onFocus, onReview, onStretch, onLevelNudge, onAction }) {
  const icon = BUCKET_ICONS[b.bucket] || "info";
  const shownLabel = bucketLabel(b.bucket, safe);
  if (b.suppressed) {
    return html`<article class="card rp-card rp-diff-card suppressed" data-bucket=${b.bucket}>
      <div class="rp-title">
        <div>
          <h3><${Icon} n=${icon} s="18" /> ${shownLabel}</h3>
          <p class="small">${PROJECTOR_FEW_TEXT}</p>
        </div>
        <span class="rp-chip">some</span>
      </div>
      <p class="small">${b.next_step}</p>
    </article>`;
  }

  return html`<article class="card rp-card rp-diff-card" data-bucket=${b.bucket}>
    <div class="rp-title">
      <div>
        <h3><${Icon} n=${icon} s="18" /> ${shownLabel}</h3>
        <p class="small">${b.why}</p>
      </div>
      <div class="rp-diff-stat">
        <b><${Icon} n="people" s="16" /> ${b.student_count === null ? "some" : plural(b.student_count, "student")}</b>
        ${b.first_try !== null && html`<span class="small">${b.first_try}% first-try</span>`}
      </div>
    </div>

    <div class="rp-diff-summary">
      <${Sparkline} series=${b.trend} label=${`${shownLabel} 14-day first-try trend`} cls=${`b-${b.bucket}`} />
      <div>
        <p class="small"><b>Next step:</b> ${b.next_step}</p>
        ${!safe && actionRationale(b, false) && html`<p class="small rp-diff-why"><b>Why act now:</b> ${actionRationale(b, false)}</p>`}
        ${b.rushed_pct !== null && b.bucket === "rushing" && html`<p class="small">${b.rushed_pct}% rushed across ${num(b.questions + b.rushed)} tries</p>`}
      </div>
    </div>

    ${!safe && html`<${ActionButtons} actions=${b.actions} safe=${safe} onFocus=${onFocus} onReview=${onReview} onStretch=${onStretch} onLevelNudge=${onLevelNudge} onAction=${onAction} />`}

    ${!safe && Array.isArray(b.students) && b.students.length > 0 && html`
      <ul class="rp-diff-students" aria-label=${`Students in ${shownLabel}`}>
        ${b.students.map((s) => html`<li key=${s.id} class="rp-diff-student">
          <div class="rp-diff-student-head">
            <div>
              <a href=${write({ ...a, view: "student", sid: s.id, sort: "" })}><b>${s.name}</b></a>
              ${levels && s.level_name && html`<span class="small"> · Level ${s.level_name}${s.top_skill && s.top_skill.standard_code ? ` · ${s.top_skill.standard_code}` : ""}</span>`}
              ${s.subject && html`<span class="small"> · ${SUBJECT[s.subject] || s.subject}</span>`}
            </div>
            <${Sparkline} series=${s.sparkline} width=${88} height=${22} label=${`${s.name} 14-day trend`} />
          </div>
          <p class="small">${s.why}</p>
          <p class="small"><b>Next:</b> ${s.next_step}</p>
          <${ActionButtons} actions=${s.actions} student=${s} safe=${safe} onFocus=${onFocus} onReview=${onReview} onStretch=${onStretch} onLevelNudge=${onLevelNudge} onAction=${onAction} />
        </li>`)}
      </ul>`}
  </article>`;
}

/** Full Differentiation Hub report view matching teach/js/reports/index.js props contract. */
export function DifferentiationView({ a, o, safe, levels, clear, onFocus, onReview, onStretch, onLevelNudge, onAction }) {
  const [filter, setFilter] = useState("all");
  const of = useReport(a.cid, "differentiation" + query(a, o.today, { safe }));
  return html`<${Frame} of=${of} tall=${520} clear=${clear}>${(raw) => {
    const d = safe ? maskForProjector(raw, (o && o.rules && o.rules.few_students) || FEW_STUDENTS) : raw;
    const shown = filterBuckets(d, filter);
    const win = d.window ? `${short(d.window.from)} to ${short(d.window.to)}` : "";
    return html`<${About} a=${a} o=${o} data=${d} />
      ${d.few
        ? html`<${TooFew} o=${o} why=${d.few_why} />`
        : d.active_students === 0
          ? html`<${Nothing} a=${a} o=${o} safe=${safe} />`
          : html`<section class="rp-diff" aria-label="Differentiation hub">
              <div class="rp-title">
                <div>
                  <h2>Differentiation hub</h2>
                  <p class="small">Actionable student groups${win ? ` (${win})` : ""} with trends and 1-click next steps.</p>
                </div>
              </div>
              <${BucketPills} active=${filter} counts=${d.counts} safe=${safe} onSelect=${setFilter} />
              <div class="rp-diff-list">
                ${shown.map((b) => html`<${DifferentiationCard} key=${b.bucket} a=${a} o=${o} bucket=${b} safe=${safe} levels=${levels}
                  onFocus=${onFocus} onReview=${onReview} onStretch=${onStretch} onLevelNudge=${onLevelNudge} onAction=${onAction} />`)}
              </div>
              ${safe && d.withheld > 0 && html`<p class="small rp-withheld"><${Icon} n="info" s="16" />${PROJECTOR_FEW_TEXT} (${plural(d.withheld, "bucket")} hidden so small groups cannot be worked out).</p>`}
            </section>`}`;
  }}</${Frame}>`;
}
