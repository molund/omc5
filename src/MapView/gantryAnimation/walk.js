// The walks over the double girder spans: spans 43 to 47 (from span 41, across Highway 15) and spans 52 to 54 (from
// span 51), each from where the crews have the supports at the start (from span 41, placeNowLayout() in walkStart.js: A
// and C half way through the normal move, the short support off its long blue legs 15 ft behind A, B craned across the
// double girders at the first double girder joint, its deck facing west; from span 51, the normal move's layout, the
// front lifting jacks having set the short support, legs off, on the span 52 girders): a span built and the supports
// spread out a spacing apart (entry), the walk over the double girder spans as a loop (four
// supports a spacing apart, the trolley carrying the back one to the front each time, no lifting jacks), and the supports
// brought into the normal move's half-way layout for the move off the last double girder span (exit), where the normal
// move takes over at its step 11. Worked out with the model of the move (every rule Mike gave, the tipping margin kept at
// 3.93 or more) and played by walkPlayer.js. Positions are metres along the guideway's middle line from the back of the
// span the walk starts from. See docs/double-girder/the-walk.md.

import { playSteps } from "./walkPlayer.js";

/**
 * From the Nov. 19 layout through the supports' places in Mike's two photos since. They show only places, never a
 * move: the moves are the only plausible way from one layout to the next. Span 42 is built (the trusses slide onto it on
 * A at 41/42 and B at 42/43); the rear lifting jacks pick up C and the trusses carry it forward, leaving just enough room behind the
 * short support for it to spin; the trusses go back so the trolley reaches it, and the trolley carries C lengthwise over
 * the others to just behind B, spinning it across before setting it down; then the trolley leaves the short support
 * lengthwise behind C and B (his photo at 5:34 p.m. on Nov. 27). Past his later photo the steps are a prediction (marked
 * below), through the four-support leapfrog; EXIT_41 then hands over to the normal move.
 */
const ENTRY_41 = [
  { op: "trusses", R: 4.0, anchor: "A" },
  { op: "fill" },
  { op: "trusses", R: 18.4, anchor: "B", pick: { who: "C", jacks: "rear" }, drop: ["C"] },
  { op: "trusses", R: 4.0, anchor: "A" },
  // spun across 15.5 m short of B, where its turn clears B's beam, then eased in behind B
  { op: "carry", who: "C", to: 66.6, turnFirst: true, turnLast: true },
  { op: "carry", who: "C", to: 80.1 },
  { op: "carry", who: "S", to: 72.0, turnFirst: true },
  // B onto the 43/44 joint at the end of the span 43 girders (seen there on Nov. 28), started by the trolley and
  // finished by the front lifting jacks, the only way it could be done (Mike): the trolley carries B (across) as far
  // forward as it reaches and sets it on the girders, the trusses go back until the front jacks are over it (their tip's
  // middle about 102.2 m past the rear end), and they carry it on to the joint, the trolley parked over A
  { op: "carry", who: "B", to: 100.0, keepWheels: true },
  { op: "trusses", R: -2.2, anchor: "A" },
  { op: "trusses", R: 9.6, anchor: "A", pick: { who: "B", jacks: "front" }, drop: ["B"] },
  // the trolley to C, and the trusses forward until their middle is halfway between C (80.1 m) and B (111.8 m): 95.95 m,
  // less half the trusses' length (51.97 m) (his photo at 4:26 p.m. on Nov. 28)
  { op: "trusses", R: 43.99, anchor: "C" },

  // ---- A PREDICTION from here on (Mike, Nov. 28): not seen, and not worked out from a photo ----

  // the trolley drives to the short support (over it in the 4:26 p.m. photo) and carries it, lengthwise, over C and B
  // as far forward as it may go (the front tip's middle less half a tip and 3.8 m, plus half a tip's gap: about 8.9 m
  // short of the trusses' front end, 147.9 m), turns it across and sets it down on the span 44 girders
  { op: "carry", who: "S", to: 139.0, turnLast: true },
  // then the front lifting jacks take it on to the 44/45 joint (152.1 m), the east end of span 45, with A on the rear
  // lifting jacks as counter-ballast: the trusses go back until the front jacks are over the short support (102.2 m past
  // the rear end), pick it up and carry it forward; the rear jacks pick up A when they reach it (just behind the rear
  // end), and both are set down once the short support is at the joint. The trolley is parked over C. Going back, the
  // trusses still ride on the short support's wheel assemblies, so they slide straight back, not lined up (nothing across)
  { op: "trusses", R: 36.8, anchor: "C", align: false },
  { op: "trusses", R: 40.5, anchor: "C", pick: { who: "S", jacks: "front" }, align: false },
  // the trolley parked over B while they carry the short support on to the joint (Mike)
  { op: "trusses", R: 49.9, anchor: "B", pick: { who: "A", jacks: "rear" }, drop: ["S"] },
  // A, still on the rear jacks, is brought close enough for the trolley to pick it up (Mike): the trusses go on forward
  // 12 m and set it down (61.3 m), then go back to where they were, leaving A 11.4 m ahead of their rear end, where the
  // trolley reaches it (8.9 m or more), and 18.8 m behind C, room to turn it lengthwise. The trolley stays parked over B
  // for both (Mike)
  { op: "trusses", R: 61.9, anchor: "B", drop: ["A"] },
  { op: "trusses", R: 49.9, anchor: "B" },
  // the trolley carries A, lengthwise over C, to right behind B (Mike), so A stands on the west end of span 43 and B on the
  // east end of span 44, both at the 43/44 pillar; as with C behind B, it is spun across 15.5 m short of B, where its
  // turn clears B's beam, then eased in (109.8 m, the same 2 m gap)
  { op: "carry", who: "A", to: 96.3, turnFirst: true, turnLast: true },
  { op: "carry", who: "A", to: 109.8 },
  // the trusses forward, the trolley parked over B (Mike), as far as a trolley over C would let them: until C is as close
  // to the rear tip as the trolley may come (8.93 m in from the rear end, the same margin as at the front), so the rear
  // end is at 80.1 − 8.93 m; the front end (175.1 m) rests on the short support at the 44/45 pillar
  { op: "trusses", R: 71.17, anchor: "B" },
  // the rear lifting jacks bring C forward as far as they can while leaving it room to spin (Mike): the trolley to A, the
  // trusses forward until the rear jacks (just behind the rear end) are over C, and on with C until it is 15.5 m behind
  // A (94.3 m); A and the short support hold the trusses throughout, the trusses' middle well ahead of A
  { op: "trusses", R: 80.7, anchor: "A" },
  { op: "trusses", R: 94.9, anchor: "A", pick: { who: "C", jacks: "rear" }, drop: ["C"] },

  // the four-support leapfrog (Mike), ending with the short support on its blue legs on the 47/48 hammerhead (301.04 m):
  // each carry sets a support down 18.62 m past the front one, (301.04 − 152.1) / 8, so the eighth carry is the short
  // support's second. Worked out against the trolley's reach (8.93 m in from either end), the room to turn (15.5 m), the
  // tipping margin (4.8 or more both ways, against 3.93) and the span 43 and 44 girders bearing the trusses only over a
  // hammerhead. Carries 1 to 3 are the lead-in that spreads the supports out a spacing apart; the leapfrog itself (4 to
  // 8) uses no lifting jacks. The lead-in can't do without them once: whichever support leaves the 43/44 pillar last can't
  // be picked up by the trolley there (its rear end at most 101 m, the trusses' middle would be barely past the short
  // support at 152.1 m, the only support ahead that can bear them, with the load 42 m behind it), so the rear jacks bring
  // it forward first, as they did C
  // 1. the trusses back (the trolley over A), and C carried over A, B and the short support onto span 45 (170.72 m)
  { op: "trusses", R: 80.0, anchor: "A", align: false },
  { op: "carry", who: "C", to: 170.72, turnFirst: true, turnLast: true },
  // 2. A and B stand too close to turn either: the trolley eases B forward 15.5 m, still across, onto the span 44 girders
  // (resting there, not holding), then carries it on over the short support and C (189.34 m)
  { op: "carry", who: "B", to: 127.3 },
  { op: "trusses", R: 99.0, anchor: "B" },
  { op: "carry", who: "B", to: 189.34, turnFirst: true, turnLast: true },
  // 3. A is too far back for the trolley to carry it to the front: the rear lifting jacks bring it forward to 18.6 m
  // behind the short support (the trolley over C), and the trolley carries it over the others (207.95 m)
  { op: "trusses", R: 110.4, anchor: "C" },
  { op: "trusses", R: 134.1, anchor: "C", pick: { who: "A", jacks: "rear" }, drop: ["A"] },
  { op: "trusses", R: 118.7, anchor: "C" },
  { op: "carry", who: "A", to: 207.95, turnFirst: true, turnLast: true },
  // 4 to 8. the regular leapfrog, the four a spacing apart: the trusses' rear end 70.5 m behind the front support (their
  // middle 18.5 m behind it), the trolley parked over the support it carries next (over the front long support when that
  // is the short support, which can't anchor it), and the back support carried to a spacing past the front one. The
  // trusses line up only when the short support stands in the middle two
  { op: "trusses", R: 137.4, anchor: "A", align: false },
  { op: "carry", who: "S", to: 226.57, turnFirst: true, turnLast: true },
  { op: "trusses", R: 156.0, anchor: "C", align: false },
  { op: "carry", who: "C", to: 245.19, turnFirst: true, turnLast: true },
  { op: "trusses", R: 174.7, anchor: "B" },
  { op: "carry", who: "B", to: 263.81, turnFirst: true, turnLast: true },
  { op: "trusses", R: 193.3, anchor: "A" },
  { op: "carry", who: "A", to: 282.42, turnFirst: true, turnLast: true },
  { op: "trusses", R: 211.9, anchor: "A", align: false },
  // the short support onto the 47/48 hammerhead, on its blue legs
  { op: "carry", who: "S", to: 301.04, turnFirst: true, turnLast: true },
];

/**
 * The loop: `times` carries, the trolley each time turning the back support lengthwise, carrying it over the others to
 * `spacing` past the front one and turning it across the regular way (it lands on the girders' middle line by itself; B's
 * deck faces east again after its first carry), and the trusses moving on so their middle is over the third support from
 * the back, with the trolley parked over the support it carries next (over the front long support when that is the short
 * support, which can't anchor it). B stands where the crane set it (82.1 m), and the spacing is chosen so the last carry
 * sets the short support down on the 47/48 hammerhead (301.04 m), 14 spacings past B. The trusses line up again only when
 * the short support stands in the middle two, so it never holds them during a swing.
 */
const LOOP_41 = { order: ["C", "S", "A", "B"], spacing: (301.04 - 82.1) / 14, times: 14 };

/**
 * From the end of the leapfrog (C, B and A a spacing apart behind the short support on its legs on the 47/48 hammerhead,
 * 245.19, 263.81 and 282.42 m, the trusses' rear end at 211.9 m) to the normal move's half-way layout for the move from
 * span 47 to 48, the fewest moves to the places the snap gives (the long supports are interchangeable there): B carried
 * back over C to 223.9 m (C, 21.3 m ahead, holding the rear: the tipping margin 4.25; the back one carried straight back
 * would tip the gantry), C forward to 256.4 m and A to just behind the short support (299.05 m), both across, with
 * nothing in their way, all from where the trusses are, then the trusses to 215.1 m. The normal move goes on from its
 * step 11, as on main.
 *
 * B and C have to go back: the normal move's steps 12 to 14 slide the trusses back about 36 m to pick up the short
 * support with the front jacks, which needs a long support behind their middle (about 249 m). B is the rear support, the
 * ballast: it goes back far enough that the rear lifting jacks pick it up about 70% of the way through the front
 * support's trip (steps 13 and 14), as in a normal move. Span 47 is 55.6 m long, so the places the normal move's rules
 * give (made for 40 m spans) would leave it out of their reach.
 */
const EXIT_41 = [
  { op: "carry", who: "B", to: 223.9, turnFirst: true, turnLast: true },
  { op: "carry", who: "C", to: 256.4 },
  { op: "carry", who: "A", to: 299.05 },
  { op: "trusses", R: 215.1, anchor: "C", align: false },
];

/**
 * The walk over spans 52 to 54 from span 51. No crane (Mike): as at span 30, the normal move from span 50 has the front
 * lifting jacks set the short support, its legs off, on the span 52 girders at the 51/52 joint (30.96 m), so the walk
 * starts from the normal move's layout on span 51: B at the 49/50 joint, C lengthwise on span 50, A at the 50/51 tulip.
 * Positions are metres along the guideway's middle line from the 50/51 joint. Span 51 is built before the walk starts
 * (startMove()'s step 0, as before every move); the trusses slide back in two goes, so they roll onto B before their
 * middle passes A; then A, C (turned across) and B go to the loop's places, a spacing apart behind the short support,
 * which stays where the jacks set it. Worked out with the same model as the walk from span 41: the tipping margin 4.84 at
 * the least (the loop's carries).
 */
const ENTRY_51 = [
  { op: "trusses", R: -46.24, anchor: "A", align: false },
  { op: "trusses", R: -54.24, anchor: "A", align: false },
  { op: "carry", who: "A", to: 10.81 },
  { op: "carry", who: "C", to: -29.5, turnLast: true, deck: "E" },
  { op: "carry", who: "B", to: -9.34, turnFirst: true, turnLast: true },
  { op: "trusses", R: -41.16, anchor: "C", align: false },
];
/** The short support starts at the front, so it comes round every fourth carry: the eighth sets it down on the 54/55
 * hammerhead (192.18 m), 20.15 m a carry (the trolley's reach behind the trusses' middle allows up to about 21.5 m). */
const LOOP_51 = { order: ["C", "B", "A", "S"], spacing: (192.18 - 30.96) / 8, times: 8 };
/**
 * To the same half-way layout as the walk from span 50 had (and the same trusses, 1 m further back, so the trolley reaches
 * B): A to its place just behind the short support (190.17 m), the trusses back, B back over C to 112.16 m, where the rear
 * lifting jacks pick it up about 70% of the way through the front support's trip, and C to the place the snap gives it on
 * span 55 (142.78 m). B goes before C, or the two would stand only 9 m apart; the normal move's step 11 sends the trolley to
 * C anyway.
 */
const EXIT_51 = [
  { op: "carry", who: "A", to: 190.17, turnFirst: true, turnLast: true },
  { op: "trusses", R: 102.76, anchor: "B", align: false },
  { op: "carry", who: "B", to: 112.16, turnFirst: true, turnLast: true },
  { op: "carry", who: "C", to: 142.78, turnFirst: true, turnLast: true },
];

/** Half the trusses' length (tip to tip), in metres: the trusses' middle stands over the third support from the back. */
const HALF_TRUSSES = 103.93 / 2;

/**
 * The walks, by the span each starts from: the last double girder span, where the normal move takes over (`last`);
 * the span built first (`built`); where the supports stand at the start (`start`: as placeNowLayout() puts them with
 * `crane`, B lifted across by a mobile crane; as placeGantry() does without); the joints at the far ends of the double
 * girder spans before the last (`farJoint`); and the steps.
 */
const WALKS = {
  41: {
    last: 47,
    built: 42,
    crane: true,
    start: { A: 39.9, B: 82.1, S: 33.3, C: 3.4 },
    farJoint: { 43: 111.8, 44: 152.1, 45: 197.6, 46: 253.2 },
    entry: ENTRY_41,
    // where the walk has the gantry for a span, in steps made, where that isn't when two supports stand past its far
    // joint: on span 43, the trusses centred between C and B (Mike's photo at 4:26 p.m. on Nov. 28)
    partWay: { 43: 11 },
    // where an animation that starts on a span (+1, −1) starts, in steps made, where that isn't walkStartAt()'s rule
    // (Mike): span 43 from the 4:26 p.m. photo on Nov. 28; 44 as the trusses go forward onto the short support at 44/45;
    // 45 as they go back after the rear jacks set A down; 46 as they go on with C at 245.19 m; 47 as the exit starts.
    // Their girders are already up, so each turns to the progress colour there too (playWalk())
    startAt: { 43: 11, 44: 19, 45: 29, 46: 35, 47: 41 },
    // the span 43 and 44 girders are precast concrete: they bear the trusses only over a hammerhead (Mike)
    concrete: { from: 82.1, to: 152.1, hammers: [82.1, 111.8, 152.1] },
    // the leapfrog is in the entry (a prediction, from the layouts in Mike's photos), so no loop
    loop: null,
    exit: EXIT_41,
  },
  51: {
    last: 54,
    built: 51,
    crane: false,
    start: { A: -1.0, B: -45.05, S: 30.96, C: -13.52 },
    farJoint: { 52: 79.21, 53: 139.58 },
    entry: ENTRY_51,
    loop: LOOP_51,
    exit: EXIT_51,
  },
};

/** Whether the walk from span S starts with B lifted across by a mobile crane (placeNowLayout() in walkStart.js). */
export const craneStart = (S) => !!WALKS[S]?.crane;

/** The loop's steps, one carry and one move of the trusses each time round, from where the entry leaves the supports. */
function loopSteps({ start, entry, loop, exit }) {
  if (!loop) return [];
  const { order, spacing, times } = loop,
    // every support's place at the start, then the entry's carries (the walk from 51 never carries the short support)
    at = { ...start },
    roles = [...order],
    steps = [];
  for (const st of entry) if (st.op === "carry") at[st.who] = st.to;
  for (let k = 1; k <= times; k++) {
    const back = roles.shift(),
      to = at[roles[roles.length - 1]] + spacing;
    steps.push({ op: "carry", who: back, to, turnFirst: true, turnLast: true });
    at[back] = to;
    roles.push(back);
    const next = k < times ? roles[0] : exit[0].who,
      anchor = next !== "S" ? next : [...roles].reverse().find((n) => n !== "S"),
      s = roles.indexOf("S");
    steps.push({ op: "trusses", R: at[roles[2]] - HALF_TRUSSES, anchor, align: s > 0 && s < roles.length - 1 });
  }
  return steps;
}

/** A walk's steps, start to end (only the entry for a walk that `ends` there). */
const walkSteps = (c) => (c.ends ? [...c.entry] : [...c.entry, ...loopSteps(c), ...c.exit]);

/**
 * Where the walk under way on span S started and how many of its steps the crews have made by then (played with no time
 * before the rest plays); null when S isn't part way through one. The gantry stands where span S turns to the progress
 * colour, as the progress card counts it: the span built first (hung) once it is built; a double girder span once two
 * supports stand at or past its far joint (markPassedSpans() in walkPlayer.js); the last one at the hand-off to the
 * normal move (the whole walk).
 * @param {number} S The span status.yaml gives.
 * @returns {{ from: number, done: number }|null}
 */
export function walkPartWay(S) {
  for (const [from, c] of Object.entries(WALKS)) {
    if (S < c.built || S > c.last) continue;
    const steps = walkSteps(c);
    // the span built first: once it is built (its fill); a walk that starts on it (from 51) isn't part way there
    if (S === c.built) return +from === S ? null : { from: +from, done: steps.findIndex((st) => st.op === "fill") + 1 };
    // a walk that stops after its entry doesn't reach the double girder spans
    if (c.ends) return null;
    if (S === c.last) return { from: +from, done: steps.length };
    if (c.partWay?.[S] != null) return { from: +from, done: c.partWay[S] };
    const joint = c.farJoint[S];
    if (joint == null) return null;
    const at = { ...c.start };
    for (const [i, st] of steps.entries()) {
      if (st.op === "carry") at[st.who] = st.to;
      if (Object.values(at).filter((x) => x >= joint - 0.5).length >= 2) return { from: +from, done: i + 1 };
    }
  }
  return null;
}

/**
 * Where an animation that starts on span S (?span=N with ?animate=true, +1, −1) starts in a walk: when the gantry reaches
 * the span, before it turns to the progress colour, as a normal move starts before its span fills, so +1 and −1 go one span
 * at a time. For the span built first (42) just before its fill; for the first double girder span (43, 52) once the
 * entry has set the supports in the loop's places; for the others where walkPartWay() has the span before it.
 * @param {number} S The span to start on.
 * @returns {{ from: number, done: number }|null} null where the animation starts on the span itself (41, 51, or not on a
 * walk).
 */
export function walkStartAt(S) {
  for (const [from, c] of Object.entries(WALKS)) {
    if (S <= +from || S < c.built || S > c.last) continue;
    if (S === c.built) return { from: +from, done: walkSteps(c).findIndex((st) => st.op === "fill") };
    if (c.startAt?.[S] != null) return { from: +from, done: c.startAt[S] };
    if (c.ends) return null;
    if (S === c.built + 1 && c.loop) return { from: +from, done: c.entry.length };
    return { from: +from, done: walkPartWay(S - 1)?.done ?? 0 };
  }
  return null;
}

/**
 * The span a walk from span S has reached once `done` of its steps are made: the last span whose walkStartAt() has no
 * more steps done than that (S itself before the gantry reaches the next).
 * @param {number} S The span the walk starts from (41 or 51).
 * @param {number} done How many of the walk's own steps are made.
 * @returns {number}
 */
export function walkSpanAt(S, done) {
  const c = WALKS[S];
  let on = S;
  if (!c) return on;
  for (let s = S + 1; s <= c.last; s++) {
    const p = walkStartAt(s);
    if (p && p.from === S && p.done <= done) on = s;
  }
  return on;
}

/** Whether there is a walk from span S (41 or 51), or one under way on it (29 isn't worked out). */
export const hasWalk = (S) => S in WALKS || walkPartWay(S) != null;

/**
 * Plays the walk on from its start (span S, about to build S + 1) and snaps the gantry onto the last double girder
 * span, half way through its normal move, for the normal move to go on from step 11.
 * @param {object} m What the steps share (startMove()).
 * @param {number} [done] How many of the steps the crews have already made: played with no time (see walkPartWay).
 * @param {boolean} [pose] Only those steps, to show the gantry where the crews have it (poseGantry()).
 * @param {boolean} [carryShort] First the trolley carries the short support back to its place in the start layout (after
 * placeNowLayout() has played the rest of the way into it).
 * @returns {Promise<boolean>} true when it played and handed over, so playToEnd() goes on with the normal move.
 */
export async function playWalk(m, done = 0, pose = false, carryShort = false) {
  const c = WALKS[m.S];
  if (!c) return false;
  // after the first half of a move into the start layout (placeNowLayout() in walkStart.js), the trolley carries the
  // short support back from the front to its place in it, behind A
  const lead = carryShort ? [{ op: "carry", who: "S", to: c.start.S, turnFirst: true, turnLast: true }] : [];
  // the spans with a start of their own turn to the progress colour as it comes (the step's number counted with the lead)
  const reached = Object.fromEntries(Object.entries(c.startAt ?? {}).map(([n, d]) => [d + lead.length, +n]));
  // a walk that `ends` after its entry stays where the entry leaves it, with no hand-off, so playToEnd() stops there
  return playSteps(m, [...lead, ...walkSteps(c)], c.last, {
    halfway: true,
    done,
    pose,
    lead: lead.length,
    stay: !!c.ends,
    concrete: c.concrete,
    reached,
  });
}
