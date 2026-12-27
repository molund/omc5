// The data for Trackside's velocity chart (VelocityChart.svelte), read from the Leash Log's files when the site is built. The
// same module goes into the browser, so the built page and the browser draw the same chart.
// - the velocity at each step: gantry-cycles.yaml's `calculated-chart-data` (lib/velocityChart.js reads it)
// - the span the gantry was on at each step: gantry-cycles.yaml's entries, for the span numbers along the top and the double
//   girder stretches
// - when two shifts were running: all the time that shift-schedule.yaml's `no-second-shift` doesn't take out
// Plain JS, no Svelte.
import cycles from "../gantry-cycles.yaml?raw";
import schedule from "../shift-schedule.yaml?raw";
import { velocityPoints } from "../src/lib/velocityChart.js";
import { DOUBLE_GIRDER } from "../src/lib/doubleGirder.js";

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
/** How far back the chart goes from the latest step, at most: it grows until it covers this, then slides. */
export const WINDOW_DAYS = 42;
// BC time is UTC−7 all year, as in the files' time stamps
const BC = 7 * HOUR;

/**
 * Every step logged with a span, and its stage, from gantry-cycles.yaml's entries ("  - 2026-10-15T17:15-07:00:" with "span: 32" and
 * "stage: hung" indented under it), oldest first.
 * @param {string} text
 * @returns {{ span: number, time: Date, stage?: string }[]}
 */
export function steps(text) {
  const out = [];
  let section = null,
    time = null;
  for (const line of String(text ?? "").split("\n")) {
    const key = line.match(/^([a-z][a-z-]*):/);
    if (key) section = key[1];
    if (section !== "entries") continue;
    const item = line.match(/^ {2}-\s+(\S+):\s*$/);
    if (item) time = new Date(item[1]);
    const span = line.match(/^\s+span:\s*(\d+)/);
    if (span && time && !isNaN(time)) out.push({ span: +span[1], time });
    const stage = line.match(/^\s+stage:\s*(.+?)\s*$/);
    if (stage && out.at(-1)?.time === time) out.at(-1).stage = stage[1];
  }
  return out.sort((a, b) => a.time - b.time);
}

/**
 * The first step logged on each span, oldest first.
 * @param {{ span: number, time: Date }[]} all From steps().
 * @returns {{ span: number, time: Date }[]}
 */
export function spanStarts(all) {
  const first = new Map();
  for (const s of all) if (!first.has(s.span)) first.set(s.span, s.time);
  return [...first].map(([span, time]) => ({ span, time })).sort((a, b) => a.time - b.time);
}

/**
 * The stretches with one shift working, from shift-schedule.yaml's `no-second-shift`: each "  - working: day" (or night) with
 * "    start: 2026-11-16" and maybe "    end: 2026-11-30", the first and last day without the other shift, dates in BC time, in any
 * order. The two lists it replaced are read too: `night-shift-off` (the day shift working) and `day-shift-off` (the night
 * shift working). Each is given as the time the two-shift bar stops, 6 a.m. on its first date (the end of the last night shift
 * before it), to the time it starts again: the first night shift after a stretch of days only, 8 p.m. the day after its end, or
 * the first day shift after a stretch of nights only, 7 a.m. the day after its end. An open one has no end.
 * @param {string} text
 * @returns {{ from: Date, to: Date|null }[]}
 */
export function oneShift(text) {
  const listed = { "no-second-shift": null, "night-shift-off": "day", "day-shift-off": "night" };
  const items = [];
  let section = null;
  for (const line of String(text ?? "").split("\n")) {
    const key = line.match(/^([a-z][a-z-]*):/);
    if (key) section = key[1];
    if (!(section in listed)) continue;
    const field = line.match(/^\s+(-\s+)?(working|start|end):\s*([^\s#]+)\s*(#.*)?$/);
    if (!field) continue;
    if (field[1]) items.push({ working: listed[section] });
    if (items.length) items.at(-1)[field[2]] = field[3];
  }
  const back = { day: 20, night: 7 };
  const out = items
    .filter((s) => s.working in back)
    .map(({ working, start, end }) => ({
      from: new Date(`${start}T06:00-07:00`),
      to: end ? new Date(+new Date(`${end}T00:00-07:00`) + DAY + back[working] * HOUR) : null,
    }));
  return out
    .filter((s) => !isNaN(s.from) && (!s.to || !isNaN(s.to)))
    .map(({ from, to }) => ({ from, to }))
    .sort((a, b) => a.from - b.from);
}

/**
 * When two shifts were running between `from` and `to`: the time outside the one-shift stretches.
 * @param {{ from: Date, to: Date|null }[]} off From oneShift(), oldest first.
 * @returns {{ from: Date, to: Date }[]}
 */
export function twoShifts(off, from, to) {
  const out = [];
  let at = from;
  for (const s of off) {
    if (s.from > at) out.push({ from: at, to: s.from < to ? s.from : to });
    if (!s.to) return out.filter((r) => r.to > r.from && r.from < to);
    if (s.to > at) at = s.to;
  }
  if (at < to) out.push({ from: at, to });
  return out.filter((r) => r.to > r.from && r.from < to);
}

/**
 * The chart's data: its time window (the first entry in the log or WINDOW_DAYS before the latest step, whichever is later, to
 * the latest step), the velocity points in it, the spans' first steps in it, the double girder stretches and the two-shift
 * stretches. Null with fewer than two points.
 */
export function chartData(cyclesText = cycles, scheduleText = schedule) {
  const all = velocityPoints(cyclesText);
  const logged = steps(cyclesText);
  const spans = spanStarts(logged);
  if (all.length < 2 || !spans.length) return null;
  // the chart ends at the latest step logged
  const end = new Date(Math.max(+all.at(-1).time, +logged.at(-1).time));
  const start = new Date(Math.max(+spans[0].time, +end - WINDOW_DAYS * DAY));
  const points = all.filter((p) => p.time >= start);
  const shown = spans.filter((s) => s.time >= start);
  // a double girder stretch runs from the first step on a double girder span to the first step on the next span that isn't
  // one, or to the end
  const girders = [];
  spans.forEach((s, i) => {
    const on = DOUBLE_GIRDER.has(s.span);
    const before = i > 0 && DOUBLE_GIRDER.has(spans[i - 1].span);
    if (on && !before) girders.push({ from: s.time, to: end });
    if (!on && before) girders.at(-1).to = s.time;
  });
  return {
    start,
    end,
    points,
    spans: shown.map((s) => ({ ...s, girder: DOUBLE_GIRDER.has(s.span) })),
    girders: girders.filter((g) => g.to > start).map((g) => ({ from: g.from < start ? start : g.from, to: g.to })),
    shifts: twoShifts(oneShift(scheduleText), start, end),
  };
}

/**
 * The days to mark along the time axis, in BC time: every midnight after `start` up to `end`, each with whether it's a
 * Monday (a day number under it) and whether it's the 1st (the month's name in the row under the days).
 * @returns {{ time: Date, day: number, monday: boolean, month: string|null }[]}
 */
export function axisDays(start, end) {
  const out = [];
  const local = new Date(+start - BC);
  let t = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1) + BC;
  for (; t <= +end; t += DAY) {
    const d = new Date(t - BC);
    out.push({
      time: new Date(t),
      day: d.getUTCDate(),
      monday: d.getUTCDay() === 1,
      month: d.getUTCDate() === 1 ? monthName(d) : null,
    });
  }
  return out;
}

/** "Oct.", "Nov.", "Dec.": the month of a BC-shifted date, abbreviated the site's way (May, June and July whole). */
export function monthName(d) {
  const m = d.getUTCMonth();
  return ["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."][m];
}
