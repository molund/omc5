// The spans with two girders.

/**
 * Spans with two girders. The fourth support can't lie lengthwise on one of these, so on them it is turned across the span,
 * like the other supports, and centred across the double girder.
 */
export const DOUBLE_GIRDER = new Set([31, 43, 44, 45, 46, 47, 52, 53, 54]);

/** Before this span, the crews set Support C (the fourth support) down across the span everywhere, as on a double girder:
 * they only found that it could lie lengthwise on a gantry box later. */
const C_LENGTHWISE_FROM = 32;

/**
 * Whether Support C (the fourth support) is set down across span `s` rather than lengthwise: on a double girder, and on
 * every span before C_LENGTHWISE_FROM.
 * @param {number} s The span it stands on.
 * @returns {boolean}
 */
export const cAcross = (s) => DOUBLE_GIRDER.has(s) || (s > STAND_IN.from && s <= STAND_IN.to) || s < C_LENGTHWISE_FROM;

/**
 * The steel double girders from the 44/45 hammerhead to the 47/48 one (spans 45 to 47) have places made for the gantry's
 * supports every 29.8 m, four between the two hammerheads (Mike, seen driving by): the gantry crosses them in `parts`
 * normal moves between those places, as if they were joints, not at the spans' own joints. Its stops there are numbered
 * `from` plus a share of the way: 44.6, 45.2, 45.8, 46.4 and 47 (the last on the 47/48 hammerhead, where span 47 really
 * ends). gantryMoves() puts each stand-in joint that share of the way along the real joints.
 */
export const STAND_IN = { from: 44, to: 47, parts: 5 };

const round = (x) => Math.round(x * 1000) / 1000;
/** The gantry's stops on the stand-in spans, in order (STAND_IN). */
export const STAND_IN_STOPS = Array.from({ length: STAND_IN.parts }, (_, k) =>
  round(STAND_IN.from + ((k + 1) * (STAND_IN.to - STAND_IN.from)) / STAND_IN.parts),
);

/**
 * Whether span number `s` is one of the stand-in spans (STAND_IN): 44.6 to 47.
 * @param {number} s
 * @returns {boolean}
 */
export const isStandIn = (s) => s > STAND_IN.from && s <= STAND_IN.to;

/**
 * The gantry's stop for span `s`: `s` itself, except for spans 45 and 46, which have no stop of their own on the stand-in
 * spans: the last stop at or before them (44.6 for 45, 45.8 for 46), so the gantry is drawn working on that span.
 * @param {number} s
 * @returns {number}
 */
export function standIn(s) {
  s = round(+s);
  if (!isStandIn(s) || STAND_IN_STOPS.includes(s)) return s;
  return [STAND_IN.from, ...STAND_IN_STOPS].filter((t) => t <= s).pop();
}

/**
 * The span after `s` for the gantry: the next stand-in stop on spans 44 to 47, otherwise s + 1.
 * @param {number} s
 * @returns {number}
 */
export function nextSpan(s) {
  s = standIn(s);
  if (s >= STAND_IN.from && s < STAND_IN.to) return STAND_IN_STOPS.find((t) => t > s);
  return s + 1;
}

/**
 * The span before `s` for the gantry: the stand-in stop before it on 44.6 to 47, otherwise s − 1.
 * @param {number} s
 * @returns {number}
 */
export function prevSpan(s) {
  s = standIn(s);
  if (isStandIn(s)) return [STAND_IN.from, ...STAND_IN_STOPS].filter((t) => t < s).pop();
  return s - 1;
}

/**
 * Whether the move from the gantry's stop `s` is an A/C swap (Mike, from span 45 on): on the steel double girders, the
 * second support (A) is already standing where the rear support goes for the next stop, so it never moves, and the
 * trolley carries the fourth support (C) over the others to the second support's place instead, where it takes A's job.
 * Steps 1 to 4 of the normal move are left out, and steps 5 to 10 carry C. The moves from 44.6, 45.2, 45.8 and 46.4; not
 * the one from 44 (handed over from the walk half way through) or from 47 (onto span 48, a normal span).
 * @param {number} s
 * @returns {boolean}
 */
export const acSwap = (s) => isStandIn(standIn(s)) && standIn(s) < STAND_IN.to;

/**
 * Whether the gantry's span `s` has two girders: DOUBLE_GIRDER, or a stand-in span.
 * @param {number} s
 * @returns {boolean}
 */
export const isDoubleGirder = (s) => DOUBLE_GIRDER.has(s) || isStandIn(s);
