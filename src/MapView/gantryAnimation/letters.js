// TEMP (GANTRY_DEBUG): which letter each long support goes by. The letters follow the supports themselves, not their jobs:
// the normal move's snap (step 28) and the walk's hand-off (swapPlaces() in walkPlayer.js) put every support back on its
// place by job (data-anchor), and the three long supports look the same, so nothing seems to move; the letter on each
// place stays with the support that was standing there. A gantry placed afresh (a new animation, Reset) starts as the
// drawing names them: A on the second support's place, B on the rear one's, C on the fourth's. Kept on the gantry as
// data-letters.

import { centreIn } from "./measure.js";

/** The letters as the drawing names them, by data-anchor. */
const DRAWN = { second: "A", rear: "B", fourth: "C" };
/** Each long support's beam, by data-anchor. */
const BEAMS = { second: "#gantry-support-a", rear: "#gantry-support-b", fourth: "#gantry-support-c" };

/**
 * The letter of the support doing each job now, by data-anchor ("short" for the front support).
 * @param {Element|null|undefined} gantry #clayton-clipper.
 * @returns {Record<string, string>}
 */
export function lettersOf(gantry) {
  let kept = null;
  try {
    kept = gantry?.dataset.letters ? JSON.parse(gantry.dataset.letters) : null;
  } catch {
    kept = null;
  }
  return { ...DRAWN, ...kept, front: "short" };
}

/** Back to the letters as the drawing names them, for a gantry placed afresh. */
export function resetLetters(gantry) {
  if (gantry) delete gantry.dataset.letters;
}

/**
 * Where each long support's beam is on the map now, by data-anchor: measured before a snap or a swap, for followLetters().
 * @param {SVGSVGElement} svg The map's <svg>.
 * @returns {Record<string, DOMPoint>}
 */
export function longSupportsAt(svg) {
  return Object.fromEntries(Object.entries(BEAMS).map(([a, sel]) => [a, centreIn(svg.querySelector(sel), svg)]));
}

/**
 * After a snap or a swap, gives each job the letter of the support that stood nearest its place just before (`before`,
 * from longSupportsAt()), nearest pairs first.
 * @param {SVGSVGElement} svg The map's <svg>.
 * @param {Record<string, DOMPoint>} before
 * @returns {void}
 */
export function followLetters(svg, before) {
  const gantry = svg.querySelector("#clayton-clipper"),
    now = longSupportsAt(svg),
    letters = lettersOf(gantry),
    pairs = Object.keys(now)
      .flatMap((a) =>
        Object.keys(before).map((b) => [a, b, Math.hypot(now[a].x - before[b].x, now[a].y - before[b].y)]),
      )
      .sort((p, q) => p[2] - q[2]),
    next = {},
    used = new Set();
  for (const [a, b] of pairs) {
    if (a in next || used.has(b)) continue;
    next[a] = letters[b];
    used.add(b);
  }
  gantry.dataset.letters = JSON.stringify(next);
}
