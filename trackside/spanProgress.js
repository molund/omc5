// The data for Trackside's span cards (SpanProgress.svelte): the span the gantry is on, stage by stage, with when each was
// first seen, from gantry-cycles.yaml's entries when the site is built. The stages' names and descriptions are
// docs/gantry-cycle.md's "The stages in plain words". Plain JS, no Svelte.
import cycles from "../gantry-cycles.yaml?raw";
import { status } from "../src/lib/status.js";
import { TOTAL_SPANS } from "../src/lib/statusData.js";
import { DOUBLE_GIRDER } from "../src/lib/doubleGirder.js";
import { monthName, steps } from "./velocityData.js";

// BC time is UTC−7 all year
const BC = 7 * 3600 * 1000;

/**
 * The stages in cycle order, by their tags in gantry-cycles.yaml. A `brief` one is only listed when it was seen: it's short in
 * working time, and no news when it's missed.
 */
const STAGES = [
  { tag: "arrived at span", name: "Ready to hang", text: "The gantry is in position over the span." },
  {
    tag: "hanging started",
    name: "Hanging",
    text: "The segments are lifted from flatbed trucks by the trolley crane and hung from the gantry’s trusses.",
  },
  {
    tag: "hung",
    name: "All segments hung",
    text: "Every segment is up. This is often where a shift ends, with gluing next.",
    brief: true,
  },
  { tag: "gluing started", name: "Gluing", text: "Epoxy joins the segments together." },
  {
    tag: "glued",
    name: "Glued",
    text: "The segments are joined, and the plastic that protected the road is gone. Often the end of a shift too, with post-tensioning next.",
    brief: true,
  },
  {
    tag: "post-tensioning started",
    name: "Post-tensioning",
    text: "Steel tendons are threaded through the segments and pulled tight.",
  },
  {
    tag: "cables down",
    name: "Post-tensioning complete",
    text: "The tendons now hold the span up, so the cables from the trusses to the segment hangers can come down.",
  },
  {
    tag: "hangers down",
    name: "Ready to move",
    text: "The segment hangers are back on the ground, and the gantry is ready to start moving to the next span.",
  },
  {
    tag: "supports started",
    name: "Moving to the next span",
    text: "The gantry moves itself forward, with its supports and trusses taking turns.",
    moving: true,
  },
];
// on a double girder span there's nothing to hang: the gantry arrives, and moves on
const GIRDER_STAGES = [
  { tag: "arrived at span", name: "In position", text: "This span is prebuilt, so there are no segments to hang." },
  STAGES.at(-1),
];

const stagesOf = (span) => (DOUBLE_GIRDER.has(span) ? GIRDER_STAGES : STAGES);

/** "Dec. 21, 4:45 PM", or with its weekday, "Mon, Dec. 21, 4:45 PM": BC time. */
export function stamp(time, weekday = false) {
  const d = new Date(time - BC);
  const h = d.getUTCHours();
  const day = weekday ? `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]}, ` : "";
  const minutes = String(d.getUTCMinutes()).padStart(2, "0");
  return `${day}${monthName(d)} ${d.getUTCDate()}, ${h % 12 || 12}:${minutes} ${h < 12 ? "AM" : "PM"}`;
}

/** "Dec. 17, 11 AM": an estimate, to the nearest hour. */
const toTheHour = (time) => stamp(new Date(Math.round(time / 3600000) * 3600000)).replace(":00", "");

/** "9 days 11 hours", "5 hours", "less than an hour": the time from one time to another. */
export function duration(from, to) {
  const hours = Math.floor((to - from) / 3600000);
  if (hours < 1) return "less than an hour";
  const some = (n, unit) => (n ? `${n} ${unit}${n === 1 ? "" : "s"}` : "");
  return [some(Math.floor(hours / 24), "day"), some(hours % 24, "hour")].filter(Boolean).join(" ");
}

/** gantry-cycles.yaml's `estimated-arrival:`, when it's for this span: the Leash Log's estimate, while none is logged. */
function estimatedArrival(text, span) {
  const m = text.match(/^estimated-arrival: \{ span: (\d+), time: (\S+) \}/m);
  const time = m && +m[1] === span ? new Date(m[2]) : null;
  return time && !isNaN(time) ? time : null;
}

/**
 * @returns {{
 *   span: number,
 *   stage: { name: string, text: string, moving?: boolean, time: Date },
 *   next: { name: string, text: string, moving?: boolean } | null,
 *   arrival: { time: Date, how: "seen" | "estimated" | "unknown" },
 *   rows: { name: string, state: "seen" | "current" | "missed" | "ahead", when: string }[],
 * } | null} `arrival` is the first stage seen when nothing says when the gantry got there. Null with nothing logged on the
 *   span yet.
 */
export function spanProgress(span = status.span, text = cycles) {
  const stages = stagesOf(span);
  const seen = new Map();
  for (const s of steps(text)) if (s.span === span && !seen.has(s.stage)) seen.set(s.stage, s.time);
  const at = stages.findLastIndex((s) => seen.has(s.tag));
  if (at < 0) return null;
  const estimate = seen.has(stages[0].tag) ? null : estimatedArrival(text, span);
  const last = span >= TOTAL_SPANS;
  const named = (s) => (s.moving ? { ...s, name: `Moving to span ${span + 1}` } : s);
  const shown = stages.map((s, i) => ({ ...named(s), i })).filter((s) => seen.has(s.tag) || !s.brief);
  const next = shown.find((s) => s.i > at);
  const row = (s) => {
    if (seen.has(s.tag)) return { state: s.i === at ? "current" : "seen", when: stamp(seen.get(s.tag)) };
    if (s.i === 0 && estimate) return { state: "seen", when: `about ${toTheHour(estimate)}` };
    return s.i < at ? { state: "missed", when: "not seen" } : { state: "ahead", when: s === next ? "next" : "" };
  };
  const after = stagesOf(span + 1)[0];
  return {
    span,
    stage: { ...named(stages[at]), time: seen.get(stages[at].tag) },
    next: last && (!next || next.moving) ? null : (next ?? { ...after, name: `${after.name} at span ${span + 1}` }),
    arrival: seen.has(stages[0].tag)
      ? { time: seen.get(stages[0].tag), how: "seen" }
      : estimate
        ? { time: estimate, how: "estimated" }
        : { time: new Date(Math.min(...seen.values())), how: "unknown" },
    rows: shown.filter((s) => !(last && s.moving)).map((s) => ({ name: s.name, ...row(s) })),
  };
}
