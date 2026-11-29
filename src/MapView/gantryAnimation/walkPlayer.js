// Plays a walk over double girder spans as a list of steps worked out with the model of the move (the rules Mike gave, the
// tipping margin kept at 3.93 or more, repeated steps preferred), and snaps the gantry onto the last double girder span for
// the normal move. Every walk in walk.js plays through it. Positions are
// metres along the guideway's middle line (the girders' middle on the double girder spans), from the back of span S (the
// span the gantry is on when the move starts). Each truss move ends with the trusses lined up again along the guideway (a
// swing where the curve calls for one). See docs/double-girder/the-walk.md.
//
// Steps: trusses: slide until the rear tips' rear end is at R (the trolley parked over `anchor`, or over `then` once it
// reaches its limit), a jack picking up (`pick`) or setting down (`drop`) a support, then lined up again (unless `align` is
// false); carry: the trolley carries `who` to `to`,
// turned lengthwise first (`turnFirst`) and/or across at the end (`turnLast`, deck facing `deck`: E or W, the regular way when
// left out), its wheel assemblies left where they are on its beam with `keepWheels`; turn: `who` turned `to` L
// (lengthwise) or x (across, deck facing `deck`); fill: span `span` is built (the trolley goes back to its drawn place
// first, as the fill's run starts there); park: the trolley to `to` for the normal move.

import { gantryMoves, stackSupports } from "../../lib/placeGantry.js";
import { DOUBLE_GIRDER } from "../../lib/doubleGirder.js";
import { UNITS_PER_METRE } from "../../lib/layerSwitches.js";
import { gantryProgress, markReached } from "../gantryProgress.js";
import { SPEED, pause, setInstant } from "./clock.js";
import { clearHangers } from "./fill.js";
import { girderEdges } from "./guideway.js";
import { between, centreIn } from "./measure.js";
import { slideC, swingC } from "./supports.js";
import { step0FillSpan } from "./normalMove.js";
import { holders } from "./holders.js"; // TEMP
import { followLetters, longSupportsAt } from "./letters.js"; // TEMP
import { debugLog } from "./debug.js";
import { STEPS, markStep } from "../../lib/animationMark.js";
import { walkSpanAt } from "./walk.js";

/** The trolley's closest approach to either end's blue tips, as a share of a tip's length (as TIP_GAP_SHARE elsewhere). */
const TIP_GAP_SHARE = 0.5;
/** A support set down on the girders is nudged onto their middle line when it is further off than this, in metres. */
const NUDGE_METRES = 0.02;
/** A support is squared to the guideway when it is turned further off than this, in degrees. */
const SQUARE_DEGREES = 0.2;

const dot = (a, b) => a.x * b.x + a.y * b.y;
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
const deg = (v) => (Math.atan2(v.y, v.x) * 180) / Math.PI;
/**
 * How far a long support's wheel assemblies may slide along its beam from centred, in metres: they can't go into the last
 * 8% of the beam at either end (Mike). The beam is 16.5 m long and the two assemblies span 9.07 m outside to outside
 * (map.svg: 90 and 49.46 units), so 0.42 × 16.5 − 9.07 / 2. Only for the supports bearing the trusses' weight (the two
 * outermost standing across under them, bearing()); there must always be at least two (Mike).
 */
const WHEEL_TRAVEL = 2.4;
/** The same for the short support (Mike): it pivots under the trusses, its middle at most this far off their middle line. */
const SHORT_TRAVEL = 0.6;
/** How far past the trusses' rear end the front lifting jacks are, in metres (their tip's middle, as in walk.js). */
const JACK_REACH = 102.2;
const small = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

/**
 * The guideway's middle line from span 40 to the span after the walk, on the map: each span from its back end to its front
 * end, moved across to the middle of its two girders on a double girder span. `at(s)` is the point s metres from the 40/41
 * joint, `u(s)` the forward direction there and `v(s)` the direction across; `arc(p)` how far along a point on the map is.
 */
function middleLine(svg, gantry, S, last) {
  const pieces = [];
  let start = 0,
    zero = 0,
    // where the line steps across onto the girders' middle: the start of the first double girder span, from the 40/41 joint
    jog = null;
  for (let n = S - 3; n <= last + 1; n++) {
    const sp = gantryMoves(svg, n, n)?.spans[n];
    if (!sp) continue;
    // from two spans on (the walk from 41 builds 42 first), or a double girder span straight after (the walk from 51)
    const e = n > S + 1 || DOUBLE_GIRDER.has(n) ? girderEdges(svg, gantry, sp) : null,
      shift = e ? (e.edge0 + e.edge1) / 2 : 0,
      a = add(sp.ends.back, mul(sp.v, shift)),
      b = add(sp.ends.front, mul(sp.v, shift)),
      len = Math.hypot(b.x - a.x, b.y - a.y);
    if (n === S) zero = start;
    if (e && jog == null) jog = start;
    pieces.push({ a, b, len, start, u: mul(sub(b, a), 1 / len), v: sp.v });
    start += len;
  }
  const find = (s) => pieces.find((p) => s * UNITS_PER_METRE + zero <= p.start + p.len) ?? pieces[pieces.length - 1];
  return {
    // the step across, in metres along the line
    get jog() {
      return jog == null ? null : (jog - zero) / UNITS_PER_METRE;
    },
    at(s) {
      const p = find(s),
        t = s * UNITS_PER_METRE + zero - p.start;
      return add(p.a, mul(p.u, t));
    },
    u: (s) => find(s).u,
    v: (s) => find(s).v,
    arc(q) {
      let best = null;
      for (const p of pieces) {
        const t = Math.max(-20, Math.min(p.len + 20, dot(sub(q, p.a), p.u))),
          d = Math.hypot(...Object.values(sub(q, add(p.a, mul(p.u, t)))));
        if (!best || d < best.d) best = { d, s: (p.start + t - zero) / UNITS_PER_METRE };
      }
      return best.s;
    },
  };
}

/**
 * Long supports trade places, all at once (the hand-off, playSteps()'s swap): `to` gives, for each one that moves, the
 * support whose place it takes ({ A: "B", B: "A" } swaps two; { A: "B", B: "C", C: "A" } turns three round). Each one's
 * groups (beam, walkway and wheel assemblies) are moved so its beam lies where the other's does. They look the same, so
 * nothing seems to move. Worked out on the map, where the beams are drawn the same size: the gantry's own frame is
 * squashed across.
 * @param {SVGSVGElement} svg The map's <svg>.
 * @param {SVGGElement} gantry #clayton-clipper.
 * @param {Record<string, { beam: SVGGraphicsElement, anchor: string }>} sups The supports (supportsOf()).
 * @param {Record<string, string>} to
 * @returns {void}
 */
function swapPlaces(svg, gantry, sups, to) {
  // a beam's place on the map, as a frame with no stretch: its middle, and its long side as the x axis
  const place = (beam) => {
    const b = beam.getBBox(),
      t = between(beam, svg),
      o = new DOMPoint(b.x, b.y + b.height / 2).matrixTransform(t),
      e = new DOMPoint(b.x + b.width, b.y + b.height / 2).matrixTransform(t),
      len = Math.hypot(e.x - o.x, e.y - o.y),
      u = { x: (e.x - o.x) / len, y: (e.y - o.y) / len };
    return new DOMMatrix([u.x, u.y, -u.y, u.x, (o.x + e.x) / 2, (o.y + e.y) / 2]);
  };
  const toMap = between(gantry, svg),
    fromMap = toMap.inverse(),
    groups = (s) => [...gantry.querySelectorAll(`:scope > [data-anchor="${s.anchor}"]`)],
    // every place is measured before anything moves
    places = Object.fromEntries(
      Object.keys(to)
        .flatMap((n) => [n, to[n]])
        .map((n) => [n, place(sups[n].beam)]),
    ),
    moves = Object.entries(to).map(([n, other]) => [groups(sups[n]), places[other].multiply(places[n].inverse())]);
  for (const [gs, x] of moves)
    for (const g of gs) {
      const t = fromMap.multiply(x).multiply(toMap).multiply(between(g, gantry));
      g.setAttribute("transform", `matrix(${t.a} ${t.b} ${t.c} ${t.d} ${t.e} ${t.f})`);
    }
}

/** The four supports, each with its beam, data-anchor, and how it moves on the map (a slide by a map vector, a swing). */
function supportsOf(m) {
  const slider = (s) => ({ by: (v, ms) => s.by(0, ms, v), swing: (p, t, ms) => s.swing(p, t, ms) });
  return {
    A: { beam: m.secondBeam, anchor: "second", long: true, ...slider(m.second) },
    B: { beam: m.thirdBeam, anchor: "rear", long: true, ...slider(m.third) },
    S: { beam: m.frontBeam, anchor: "front", long: false, ...slider(m.front) },
    C: {
      beam: m.beam,
      anchor: "fourth",
      long: true,
      by: (v, ms) => slideC(m, 0, ms, v),
      swing: (p, t, ms) => swingC(m, p, t, ms),
    },
  };
}

/**
 * Plays `steps` from where the gantry is now (span S of the move), then snaps it onto span `last` for the normal move.
 * @param {object} m What the steps share (startMove()).
 * @param {object[]} steps The walk (see the top of this file).
 * @param {number} last The last double girder span, where the normal move takes over.
 * @param {{ halfway?: boolean }} [options] halfway: the steps end in the normal move's half-way layout (after its step 10),
 * so the normal move goes on from its step 11 (gantry.dataset.halfway tells it); done: how many of the steps are already
 * made, played with no time while the gantry is see-through, which shows again as the rest starts; pose: only those
 * steps, then it stops (the gantry stays where they leave it, its pieces held there by their moves); lead: how many of the
 * steps come before the walk's own (playWalk()'s carryShort), numbered apart in the address (animationMark.js); stay: the
 * gantry stays where the last step leaves it, with no snap and no hand-off (a walk worked out only that far); swap: long
 * supports that trade places at the hand-off (swapPlaces()); steel: the
 * steel double girders' hammerheads and reach (see canBear); reached: the
 * spans that turn to the progress colour as a step starts, by the step's number (counted with the lead), instead of once
 * two supports stand past their far joint; swap: two long supports that trade places at the hand-off, so each stands
 * where the normal move expects it (as the normal move's own snap trades B and C).
 * @returns {Promise<boolean>} true, so playToEnd() goes on with the normal move; false with `pose` or `stay`.
 */
export async function playSteps(
  m,
  steps,
  last,
  {
    halfway = false,
    done = 0,
    pose = false,
    lead = 0,
    stay = false,
    concrete = null,
    steel = null,
    reached = {},
    swap = null,
  } = {},
) {
  const { svg, gantry, truss, trusses, S } = m;
  const line = middleLine(svg, gantry, S, last),
    sups = supportsOf(m),
    riding = new Map(); // support name -> "front" / "rear" jacks
  const mid = (n) => centreIn(sups[n].beam, svg);
  // the trusses' frame on the map now: their forward direction (a move of one truss unit) and its length
  const frame = () => {
    const t = between(truss, svg),
      y = { x: t.c * m.ahead, y: t.d * m.ahead };
    return { dir: mul(y, 1 / Math.hypot(y.x, y.y)), unit: Math.hypot(t.c, t.d) };
  };
  const trolleyMid = () => centreIn(m.trolley, svg);
  // the trolley moves by a map vector's component along the trusses
  const trolleyBy = (v, ms) => {
    const { dir, unit } = frame();
    return m.moveTrolley(m.trolleyY + (m.ahead * dot(v, dir)) / unit, ms);
  };
  const lengthwise = (n) => {
    const b = sups[n].beam.getBBox(),
      t = between(sups[n].beam, svg),
      o = new DOMPoint(b.x, b.y).matrixTransform(t),
      w = new DOMPoint(b.x + b.width, b.y).matrixTransform(t),
      h = new DOMPoint(b.x, b.y + b.height).matrixTransform(t),
      long = Math.hypot(w.x - o.x, w.y - o.y) >= Math.hypot(h.x - o.x, h.y - o.y) ? sub(w, o) : sub(h, o);
    return Math.abs(dot(mul(long, 1 / Math.hypot(long.x, long.y)), frame().dir)) > Math.SQRT1_2;
  };
  const longAngle = (n) => {
    const b = sups[n].beam.getBBox(),
      t = between(sups[n].beam, svg),
      o = new DOMPoint(b.x, b.y).matrixTransform(t),
      w = new DOMPoint(b.x + b.width, b.y).matrixTransform(t),
      h = new DOMPoint(b.x, b.y + b.height).matrixTransform(t);
    return deg(Math.hypot(w.x - o.x, w.y - o.y) >= Math.hypot(h.x - o.x, h.y - o.y) ? sub(w, o) : sub(h, o));
  };
  // the rear tips' rear end, in metres along the guideway
  const rearEnd = () => {
    const ys = [...gantry.querySelectorAll(".clipper-tip")].flatMap((t) => {
      const b = t.getBBox(),
        mt = between(t, svg);
      return [
        [b.x, b.y],
        [b.x + b.width, b.y + b.height],
      ].map(([x, y]) => line.arc(new DOMPoint(x, y).matrixTransform(mt)));
    });
    return Math.min(...ys);
  };
  // how far the trolley may still go along the trusses, forward (+1) or back (-1), on the map
  const room = (way) => {
    const tips = [...gantry.querySelectorAll(".clipper-tip")].map((t) => line.arc(centreIn(t, svg))),
      tipLen = 3.42,
      end = way > 0 ? Math.max(...tips) - tipLen / 2 : Math.min(...tips) + tipLen / 2,
      t = line.arc(trolleyMid());
    return Math.max(0, way * (end - t) - 3.8 - tipLen * TIP_GAP_SHARE) * UNITS_PER_METRE;
  };

  const driveTo = async (n) => {
    const v = sub(mid(n), trolleyMid()),
      { dir } = frame();
    if (Math.abs(dot(v, dir)) < 0.5) return;
    await trolleyBy(mul(dir, dot(v, dir)), 2500);
    await pause(400);
  };
  // the gantry rolls on the long supports' wheel assemblies, so they can't be out of line with the trusses: when the trusses
  // move, every long support standing across under them slides its wheel assemblies along its beam, in the same time, to
  // where the trusses' middle line will cross the beam (`after`: that line on the map, `rear`: where the trusses' rear end
  // will be; `only`: just that support). The short support's wheel assemblies hardly move on it, so they stay put
  // how far from centred on its beam a long support's wheel assemblies would be, in metres, with the trusses' middle line
  // `after` (at, dir) crossing it; null when the line runs along the beam
  const wheelsOffAfter = (n, { at, dir }) => {
    const c = mid(n),
      r = (longAngle(n) * Math.PI) / 180,
      b = { x: Math.cos(r), y: Math.sin(r) },
      den = b.x * dir.y - b.y * dir.x;
    if (Math.abs(den) < 1e-9) return null;
    const w = sub(at, c);
    return (w.x * dir.y - w.y * dir.x) / den / UNITS_PER_METRE;
  };
  const wheelsFollow = (after, rear, ms, only) =>
    Object.keys(sups)
      .filter((n) => sups[n].long && !riding.has(n) && !lengthwise(n) && (!only || n === only))
      .filter((n) => {
        const s = line.arc(mid(n));
        return s >= rear - 1 && s <= rear + 105;
      })
      .flatMap((n) => {
        const c = mid(n),
          r = (longAngle(n) * Math.PI) / 180,
          b = { x: Math.cos(r), y: Math.sin(r) },
          { at, dir } = after,
          den = b.x * dir.y - b.y * dir.x;
        if (Math.abs(den) < 1e-9) return [];
        const w = sub(at, c),
          cross = add(c, mul(b, (w.x * dir.y - w.y * dir.x) / den)),
          by = mul(b, dot(sub(cross, wheelsMid(n)), b)),
          offCentre = dot(sub(cross, c), b) / UNITS_PER_METRE;
        if (Math.abs(offCentre) > WHEEL_TRAVEL + 0.05 && bearing([], rear)?.includes(n))
          debugLog(`[gantry] WHEELS PAST THE LIMIT: ${n} ${offCentre.toFixed(2)} m off centre (±${WHEEL_TRAVEL})`); // TEMP
        if (Math.hypot(by.x, by.y) < NUDGE_METRES * UNITS_PER_METRE) return [];
        return [...gantry.querySelectorAll(`:scope > [data-anchor="${sups[n].anchor}"] > .gantry-support-wheels`)].map(
          (e) => {
            const [x = 0, y = 0] = getComputedStyle(e)
                .translate.split(" ")
                .map(parseFloat)
                .filter((v) => !Number.isNaN(v)),
              toLocal = between(e.parentNode, svg).inverse(),
              dx = toLocal.a * by.x + toLocal.c * by.y,
              dy = toLocal.b * by.x + toLocal.d * by.y;
            return e.animate([{ translate: `${x}px ${y}px` }, { translate: `${x + dx}px ${y + dy}px` }], {
              duration: ms / SPEED,
              easing: "ease-in-out",
              fill: "forwards",
            }).finished;
          },
        );
      });
  // the trusses (and whatever the jacks hold) slide by a map vector; the trolley stays still on the map
  const slideTrusses = async (v, ms) => {
    const { dir, unit } = frame(),
      l = m.trussLine(between(truss, svg));
    await Promise.all([
      ...wheelsFollow({ at: add(l.at, v), dir: l.dir }, rearEnd() + dot(v, dir) / UNITS_PER_METRE, ms),
      trusses.by(0, ms, v),
      m.moveTrolley(m.trolleyY - (m.ahead * dot(v, dir)) / unit, ms),
      ...[...riding.keys()].map((n) => sups[n].by(v, ms)),
    ]);
  };
  // the trusses (and whatever the jacks hold) swing by `turn` degrees about the map point p
  // the 8% rule (WHEEL_TRAVEL): a swing turns only as far as the long supports bearing the trusses let it, their wheel
  // assemblies staying within WHEEL_TRAVEL of centred (or, for one already past it, no further out)
  const swingTrusses = async (p, wanted, ms) => {
    const l = m.trussLine(between(truss, svg)),
      lineAfter = (t) => {
        const r = (t * Math.PI) / 180,
          rot = (v) => ({ x: v.x * Math.cos(r) - v.y * Math.sin(r), y: v.x * Math.sin(r) + v.y * Math.cos(r) });
        return { at: add(p, rot(sub(l.at, p))), dir: rot(l.dir) };
      },
      held = (bearing() ?? []).filter((n) => sups[n].long),
      ok = (t) =>
        held.every((n) => {
          const now = Math.abs(wheelsOffAfter(n, l) ?? 0),
            then = Math.abs(wheelsOffAfter(n, lineAfter(t)) ?? 0);
          return then <= Math.max(WHEEL_TRAVEL, now) + 1e-6;
        });
    let turn = wanted;
    if (!ok(turn)) {
      let lo = 0,
        hi = 1;
      for (let k = 0; k < 30; k++) {
        const f = (lo + hi) / 2;
        if (ok(wanted * f)) lo = f;
        else hi = f;
      }
      turn = wanted * lo;
      debugLog(`[gantry] swing held to ${turn.toFixed(2)}° of ${wanted.toFixed(2)}° by the 8% rule`); // TEMP
    }
    if (Math.abs(turn) < 1e-4) return;
    const r = (turn * Math.PI) / 180,
      rot = (v) => ({ x: v.x * Math.cos(r) - v.y * Math.sin(r), y: v.x * Math.sin(r) + v.y * Math.cos(r) });
    await Promise.all([
      ...wheelsFollow({ at: add(p, rot(sub(l.at, p))), dir: rot(l.dir) }, rearEnd(), ms),
      trusses.swing(p, turn, ms),
      ...[...riding.keys()].map((n) => sups[n].swing(p, turn, ms)),
    ]);
  };
  // the two main supports: the outermost long ones standing across under the trusses
  // (with the trusses' rear end at `rear`: where it is now, unless given)
  const mains = (moving = [], rear = rearEnd()) => {
    const under = Object.keys(sups)
      .filter((n) => sups[n].long && !riding.has(n) && !moving.includes(n) && !lengthwise(n))
      .map((n) => ({ n, s: line.arc(mid(n)) }))
      .filter(({ s }) => s >= rear - 1 && s <= rear + 105);
    under.sort((a, b) => a.s - b.s);
    return under.length >= 2 ? [under[0].n, under[under.length - 1].n] : null;
  };
  // the two outermost supports standing across under the trusses (any of the four), for the arrows
  // concrete double girders (`concrete`: from, to and the hammerheads between, in metres) bear the trusses only over a
  // hammerhead (Mike): a support standing on them anywhere else only rests there. Steel girders bear them anywhere
  // steel double girders (`steel`: the hammerheads and how far from one a support may stand) bear them only that close to
  // a hammerhead, to keep a support out of the middle of a span (Mike); half a metre over is allowed, as a support set
  // down by the jacks lands a little off the place it was aimed at (the short support's trips are relative moves)
  const canBear = (n) => {
    const s = line.arc(mid(n));
    if (steel && s > (concrete?.to ?? steel.hammers[0]) + 2.5)
      return steel.hammers.some((h) => Math.abs(s - h) <= steel.reach + 0.5);
    if (!concrete) return true;
    if (s <= concrete.from + 2.5 || s >= concrete.to - 2.5) return true;
    return concrete.hammers.some((h) => Math.abs(s - h) <= 2.5);
  };
  const bearing = (moving = [], rear = rearEnd()) => {
    const under = Object.keys(sups)
      .filter((n) => !riding.has(n) && !moving.includes(n) && !lengthwise(n) && canBear(n))
      .map((n) => ({ n, s: line.arc(mid(n)) }))
      .filter(({ s }) => s >= rear - 1 && s <= rear + 105);
    under.sort((a, b) => a.s - b.s);
    return under.length >= 2 ? [under[0].n, under[under.length - 1].n] : null;
  };
  // where a support's wheel assemblies are, between them: the trusses ride on them (its beam's middle, unless they have been
  // slid along it)
  const wheelsMid = (n) => {
    const w = [...gantry.querySelectorAll(`:scope > [data-anchor="${sups[n].anchor}"] > .gantry-support-wheels`)].map(
      (e) => centreIn(e, svg),
    );
    return w.length ? mul(w.reduce(add, { x: 0, y: 0 }), 1 / w.length) : mid(n);
  };
  // lines the trusses up again on their two main supports: a swing about the rear one and a slide across, skipped when too
  // small to see; what the jacks hold goes with them. The trusses always lie along the guideway (its direction halfway
  // between the two), never aimed from one support to the other: a support's wheel assemblies slid along its beam (B's,
  // set over span 42 until its first carry) would turn them off it, and the next line-up would turn them back. They are
  // centred on the guideway's middle line there; when the two stand either side of the step across onto the girders'
  // middle (one on the span just built, one on the double girders), halfway between the two supports' wheel assemblies,
  // so the span just built stays under the hangers
  // where a line-up puts the trusses, with their rear end at `rear`: the rear main support's middle (the swing's pivot), the
  // direction they lie in and a point their middle line goes through; null with fewer than two main supports
  // `toward`: a point their middle line goes through instead, aimed at from the rear main support (where the short support
  // will be set down next, shortLanding())
  const lineUpAim = (rear, toward) => {
    const pair = mains([], rear);
    if (!pair) return null;
    if (toward) return { p: mid(pair[0]), want: deg(sub(toward, mid(pair[0]))), through: toward };
    const p = mid(pair[0]),
      q = mid(pair[1]),
      ap = line.arc(p),
      aq = line.arc(q),
      straddle = line.jog != null && ap < line.jog !== aq < line.jog,
      want = deg(line.u((ap + aq) / 2)),
      through = straddle ? mul(add(wheelsMid(pair[0]), wheelsMid(pair[1])), 0.5) : line.at((ap + aq) / 2);
    return { p, want, through };
  };
  // the slide straight across the trusses that puts their middle line through `through`
  const acrossTo = (through) => {
    const l = m.trussLine(between(truss, svg)),
      across = { x: -l.dir.y, y: l.dir.x };
    return mul(across, dot(sub(through, l.at), across));
  };
  // the slide straight across the trusses that leaves them, once swung about `p` to lie along `want`, with their middle
  // line through `through`: a swing about p keeps the line's distance from p, so that distance is set now
  const acrossBeforeSwing = ({ p, want, through }) => {
    const l = m.trussLine(between(truss, svg)),
      { dir } = frame(),
      r = (want * Math.PI) / 180,
      now = { x: -dir.y, y: dir.x },
      then = { x: -Math.sin(r), y: Math.cos(r) };
    return mul(now, dot(sub(p, l.at), now) - dot(sub(p, through), then));
  };
  // while the short support holds the trusses (the front or rear one of the two outermost), they can only pivot on it: its
  // wheel assemblies can't slide along its beam, so it stays centred under them. The line-up is a swing about its middle
  // until they lie along the guideway (its direction halfway between the two), with nothing across. The support at the
  // other end goes with the swing on the lifting jacks at that end (Mike), and is set down again, squared to the guideway,
  // but only when it stands under them (the rear jacks just behind the rear end, the front ones JACK_REACH past it) and
  // they hold nothing else. Otherwise it stays where it stands, bearing the trusses, and its wheel assemblies slide along
  // its beam (within WHEEL_TRAVEL, swingTrusses())
  const pivotOnShort = async () => {
    const pair = bearing();
    if (!pair?.includes("S")) return false;
    const other = pair[0] === "S" ? pair[1] : pair[0],
      jacks = other === pair[0] ? "rear" : "front",
      past = line.arc(mid(other)) - rearEnd(),
      under = jacks === "rear" ? past > -3 && past < 2 : Math.abs(past - JACK_REACH) < 2.5,
      ride = under && ![...riding.values()].includes(jacks),
      p = mid("S"),
      want = deg(line.u((line.arc(mid(pair[0])) + line.arc(mid(pair[1]))) / 2)),
      turn = small(want - deg(frame().dir)),
      far = 110 * UNITS_PER_METRE;
    if (m.unseen((Math.abs(turn) * Math.PI * far) / 180)) return true;
    if (ride) riding.set(other, jacks);
    if (ride) await centreWheels(other);
    await swingTrusses(p, turn, 1500);
    if (!ride) return true;
    riding.delete(other);
    await squareUp(other);
    return true;
  };
  const lineUp = async (toward) => {
    const aim = lineUpAim(rearEnd(), toward);
    if (!aim) return;
    const { p, want, through } = aim,
      { dir } = frame(),
      turn = small(want - deg(dir)),
      far = 110 * UNITS_PER_METRE;
    if (!m.unseen((Math.abs(turn) * Math.PI * far) / 180)) {
      await swingTrusses(p, turn, 1500);
    }
    // across: the trusses' middle line through the guideway's middle line (or halfway between the two supports' wheel
    // assemblies)
    const off = acrossTo(through);
    if (!m.unseen(Math.hypot(off.x, off.y))) await slideTrusses(off, 1000);
  };
  // the short support bears the trusses only once they roll on its wheel assemblies. The line-up before it is set down on the
  // double girders already aims the trusses there (shortLanding()); for anything left over, the trusses swing about the long
  // main support furthest from it until their middle line goes through its wheel assemblies, with a slide across; skipped
  // when too small to see
  const ontoShort = async (n) => {
    const q = wheelsMid(n),
      pair = mains();
    if (!pair) return;
    const s = line.arc(q),
      far = pair.reduce((a, b) => (Math.abs(line.arc(mid(b)) - s) > Math.abs(line.arc(mid(a)) - s) ? b : a)),
      p = wheelsMid(far),
      v = sub(q, p);
    let turn = small(deg(v) - deg(m.trussLine(between(truss, svg)).dir));
    if (Math.abs(turn) > 90) turn = small(turn + 180);
    if (!m.unseen((Math.abs(turn) * Math.PI * Math.hypot(v.x, v.y)) / 180)) await swingTrusses(p, turn, 1500);
    const off = acrossTo(q);
    if (!m.unseen(Math.hypot(off.x, off.y))) await slideTrusses(off, 1000);
  };
  // turns a support about its own middle so it lies across the guideway there, its deck facing `facing` (E, back, or W,
  // forward; the regular way when left out: east for the long ones, west for the short one); or lengthwise along the trusses
  const turnTo = async (n, to, ms = 2000, facing) => {
    const s = sups[n],
      c = mid(n),
      cur = longAngle(n);
    let turn;
    if (to === "L") {
      turn = small(deg(frame().dir) - cur);
      if (Math.abs(turn) > 90) turn = small(turn + 180);
      stackSupports(svg, [s.anchor]);
    } else {
      const at = line.arc(c),
        base = small(deg(line.v(at)) - cur),
        deck = gantry.querySelector(`:scope > [data-anchor="${s.anchor}"] > .gantry-support-walkway`),
        d0 = deck ? sub(centreIn(deck, svg), c) : { x: 0, y: 0 },
        wantForward = facing ? facing === "W" : !s.long,
        ok = (t) => {
          const r = (t * Math.PI) / 180,
            d1 = { x: d0.x * Math.cos(r) - d0.y * Math.sin(r), y: d0.x * Math.sin(r) + d0.y * Math.cos(r) };
          return dot(d1, line.u(at)) > 0 === wantForward;
        };
      turn = [base, base + 180, base - 180].filter(ok).sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? base;
    }
    if (Math.abs(turn) > 0.2) await s.swing(c, turn, ms);
    if (to === "x") stackSupports(svg);
  };

  // squares a support across the guideway where it stands, keeping its deck facing the way it does (a turn of less than
  // a quarter either way); anything over SQUARE_DEGREES is played, whatever the zoom
  const squareUp = async (n, ms = 800) => {
    const c = mid(n);
    let turn = small(deg(line.v(line.arc(c))) - longAngle(n));
    if (turn > 90) turn -= 180;
    if (turn < -90) turn += 180;
    if (Math.abs(turn) > SQUARE_DEGREES) await sups[n].swing(c, turn, ms);
  };
  // before the jacks set a support down on the girders: the trusses (and whatever the jacks hold) swing about the long
  // support standing across under them furthest from it, so it comes onto the girders' middle line; the support closes any
  // small gap left by itself, and is squared to the guideway
  const landOnLine = async (n) => {
    const c = mid(n),
      standing = Object.keys(sups).filter((k) => k !== n && sups[k].long && !riding.has(k) && !lengthwise(k)),
      // with the short support involved, the swing never slides the trusses across it: setting it down, the swing is about
      // the support at the far end from it; with it holding the trusses, about the short support
      held = bearing([n]),
      far = !held
        ? null
        : n === "S"
          ? held.reduce((a, b) =>
              Math.abs(line.arc(mid(b)) - line.arc(c)) > Math.abs(line.arc(mid(a)) - line.arc(c)) ? b : a,
            )
          : held.includes("S")
            ? "S"
            : null;
    const pivotName =
      far ??
      standing.sort(
        (a, b) => Math.hypot(...Object.values(sub(mid(b), c))) - Math.hypot(...Object.values(sub(mid(a), c))),
      )[0];
    // a support set down where it can't bear the trusses (on the concrete girders away from a hammerhead) only rests
    // there: the trusses don't swing to bring it onto the middle line, it closes the gap itself
    if (pivotName && canBear(n)) {
      const p = mid(pivotName),
        target = line.at(line.arc(c)),
        turn = small(deg(sub(target, p)) - deg(sub(c, p)));
      if ((Math.abs(turn) * Math.PI * Math.hypot(c.x - p.x, c.y - p.y)) / 180 > NUDGE_METRES * UNITS_PER_METRE) {
        await swingTrusses(p, turn, 1500);
      }
    }
    const gap = sub(line.at(line.arc(mid(n))), mid(n));
    if (Math.hypot(gap.x, gap.y) > NUDGE_METRES * UNITS_PER_METRE) await sups[n].by(gap, 800);
    await squareUp(n);
  };

  // a double girder span turns to the progress colour (reached, as gantryProgress() marks spans behind the gantry) once two
  // supports stand on the ground at or past its joint with the next span
  const joints = {};
  for (let n = S + 1; n <= last; n++) {
    if (n === S + 1 && !DOUBLE_GIRDER.has(n)) continue;
    const sp = gantryMoves(svg, n, n)?.spans[n];
    if (sp && !Object.values(reached).includes(n)) joints[n] = line.arc(sp.ends.front);
  }
  const markPassedSpans = () => {
    const standing = Object.keys(sups)
      .filter((n) => !riding.has(n))
      .map((n) => line.arc(mid(n)));
    for (const [n, at] of Object.entries(joints)) {
      if (standing.filter((s) => s >= at - 0.5).length < 2) continue;
      markReached(svg, n);
      delete joints[n];
    }
  };

  // a support set down across the girders before the walk (B, by placeNowLayout()) has its wheel assemblies slid along its
  // beam to the middle of span S + 1, under the trusses; the first time it moves in the walk they slide back to the middle
  // of its beam (for one whose wheels are in the middle already, nothing moves)
  const wheelsCentred = new Set();
  const centreWheels = async (n) => {
    if (wheelsCentred.has(n)) return;
    wheelsCentred.add(n);
    const wheels = [...gantry.querySelectorAll(`:scope > [data-anchor="${sups[n].anchor}"] > .gantry-support-wheels`)];
    await Promise.all(
      wheels.map(
        (w) =>
          w.animate([{ translate: getComputedStyle(w).translate || "0px 0px" }, { translate: "0px 0px" }], {
            duration: 1500 / SPEED,
            easing: "ease-in-out",
            fill: "forwards",
          }).finished,
      ),
    );
  };

  // TEMP: where everything is, in metres along the middle line, for checking the steps against the model
  const layout = () => {
    // TEMP: the short support's middle from the trusses' middle line (it must stay 0: it can't slide), and how far a long
    // support's wheel assemblies are slid along its beam from centred (WHEEL_TRAVEL at the most), in metres
    const off = (n) => {
      if (riding.has(n) || lengthwise(n)) return "";
      const l = m.trussLine(between(truss, svg)),
        d = sub(mid(n), l.at),
        along = dot(d, l.dir);
      if (along < -2 * UNITS_PER_METRE || along > 106 * UNITS_PER_METRE) return "";
      if (!sups[n].long) return ` off ${((d.x * l.dir.y - d.y * l.dir.x) / UNITS_PER_METRE).toFixed(2)}`;
      const r = (longAngle(n) * Math.PI) / 180;
      return ` wheels ${(dot(sub(wheelsMid(n), mid(n)), { x: Math.cos(r), y: Math.sin(r) }) / UNITS_PER_METRE).toFixed(2)}`;
    };
    const facing = (n) => {
      const deck = gantry.querySelector(`:scope > [data-anchor="${sups[n].anchor}"] > .gantry-support-walkway`);
      return deck && dot(sub(centreIn(deck, svg), mid(n)), line.u(line.arc(mid(n)))) > 0 ? "W" : "E";
    };
    const sp = Object.keys(sups).map(
      (n) =>
        `${n} ${line.arc(mid(n)).toFixed(1)}${lengthwise(n) ? " L" : ` x${facing(n)}`}${riding.has(n) ? " riding" : ""}${off(n)}`,
    );
    return `${sp.join(", ")}, R ${rearEnd().toFixed(1)}, trolley ${line.arc(trolleyMid()).toFixed(1)}`;
  };
  debugLog(`[gantry] walk layout: ${layout()}`); // TEMP
  debugLog(
    `[gantry] walk joints: ${Object.entries(joints)
      .map(([n, a]) => `${n}/${+n + 1} ${a.toFixed(1)}`)
      .join(", ")}, ${S}/${S + 1} ${line.arc(gantryMoves(svg, S, S)?.spans[S].ends.front).toFixed(1)}`,
  ); // TEMP
  // where the short support is set down on the double girders next (on the girders' middle, see the carry), when that comes
  // before the trusses line up again after step i: the line-up at step i aims their middle line there, so they already
  // roll on its wheel assemblies when it is set down (the slides in between keep the line); null otherwise
  const shortLanding = (i) => {
    for (const st of steps.slice(i + 1)) {
      if (st.op === "trusses" && st.align !== false) return null;
      if (st.op === "carry" && st.who === "S" && line.jog != null && st.to >= line.jog) return line.at(st.to);
    }
    return null;
  };
  // the hangers the move's fill (step 0) put on the span come down as the walk starts, as in the normal move's step 1 (the
  // walk from span 51 starts straight after the fill; from span 41, the normal move's first half has taken them down)
  clearHangers();
  for (const [i, step] of steps.entries()) {
    // the steps already made are over: the rest plays at speed, with the gantry showing again
    setInstant(i < done);
    // only setting the gantry where the crews have it (pose): it stops there, with nothing snapped
    if (pose && i === done) return false;
    if (i === done) gantry.style.opacity = "";
    if (reached[i]) markReached(svg, reached[i]);
    if (i) debugLog(`[gantry] walk layout: ${layout()}`); // TEMP
    debugLog(`[gantry] walk ${i + 1}: ${JSON.stringify(step)}`); // TEMP
    markStep(S, i < lead ? STEPS.CARRY_SHORT_BACK : STEPS.WALK + i - lead, i < lead ? S : walkSpanAt(S, i - lead));
    // the arrows: the two outermost supports holding the trusses during this step (the short one too, when it stands
    // across under them), leaving out the one being carried or picked up
    const moving = [step.who, step.pick?.who].filter(Boolean),
      pair = bearing(moving);
    if (!pair) debugLog(`[gantry] FEWER THAN TWO SUPPORTS BEARING THE TRUSSES at walk ${i + 1}`); // TEMP
    if (pair) holders(m, sups[pair[0]].anchor, sups[pair[1]].anchor); // TEMP
    if (step.op === "trusses") {
      await driveTo(step.anchor);
      if (step.pick) riding.set(step.pick.who, step.pick.jacks);
      if (step.pick) await centreWheels(step.pick.who);
      const { dir } = frame(),
        total = (step.R - rearEnd()) * UNITS_PER_METRE;
      let first = total;
      if (step.then) {
        // the trolley reaches its limit on the trusses (forward room when they go back, and the other way round)
        const r = room(total > 0 ? -1 : 1);
        first = Math.sign(total) * Math.min(r, Math.abs(total));
      }
      // the move across that the line-up afterwards would make goes into the slide, so the trusses drift over to the
      // guideway's middle line as they go instead of stepping across at the end
      // no drift across while the short support is the front or rear support holding the trusses (it can't slide)
      const shortHolds = (rear) => !!bearing([], rear)?.includes("S"),
        toward = step.align !== false ? shortLanding(i) : null,
        aim =
          step.align !== false && !step.then && !step.drop?.length && !shortHolds(step.R) && lineUpAim(step.R, toward),
        side = aim ? acrossBeforeSwing(aim) : { x: 0, y: 0 };
      await slideTrusses(add(mul(dir, first), side), 3500 * Math.min(1, Math.abs(first / total) + 0.15));
      if (step.then && Math.abs(total - first) > 0.5) {
        await pause(400);
        await driveTo(step.then);
        await slideTrusses(mul(frame().dir, total - first), 2500);
      }
      for (const n of step.drop ?? []) {
        await landOnLine(n);
        riding.delete(n);
      }
      // lined up again on their two main supports, unless the step says not to (the loop does, when the short support
      // stands at the back or the front, so it never holds the trusses during a swing)
      if (step.align !== false && !(await pivotOnShort())) await lineUp(toward);
      if (bearing().includes?.("S")) {
        const l = m.trussLine(between(truss, svg)),
          d = sub(mid("S"), l.at),
          across = (d.x * l.dir.y - d.y * l.dir.x) / UNITS_PER_METRE;
        if (Math.abs(across) > SHORT_TRAVEL + 0.05)
          debugLog(
            `[gantry] SHORT SUPPORT PAST ITS LIMIT: ${across.toFixed(2)} m off the trusses' middle line (±${SHORT_TRAVEL})`,
          ); // TEMP
      }
      await pause(500);
    } else if (step.op === "carry") {
      await driveTo(step.who);
      // keepWheels: its wheel assemblies stay where they are on its beam, before the carry and after it (from then on too)
      if (step.keepWheels) wheelsCentred.add(step.who);
      await centreWheels(step.who);
      if (step.turnFirst) await turnTo(step.who, "L");
      // a long support lands on the girders' middle line (its wheel assemblies then slide to under the trusses), and so does
      // the short one on the double girders, so both its ends land on the girders (the support itself can be moved across, so
      // it is set there even when the trusses lie off the girders' middle); elsewhere the short one, whose wheel assemblies
      // hardly move on it, goes straight under the trusses' middle line, where it hangs
      const onLine = line.at(step.to),
        tl = m.trussLine(between(truss, svg)),
        onGirders = line.jog != null && step.to >= line.jog,
        target = sups[step.who].long || onGirders ? onLine : add(tl.at, mul(tl.dir, dot(sub(onLine, tl.at), tl.dir))),
        v = sub(target, mid(step.who)),
        { dir } = frame(),
        along = mul(dir, dot(v, dir));
      await Promise.all([sups[step.who].by(v, 3500), trolleyBy(along, 3500)]);
      // across at the end: turned the regular way round; otherwise squared to the guideway where it lands
      if (step.turnLast) await turnTo(step.who, "x", 2000, step.deck);
      else if (!lengthwise(step.who)) await squareUp(step.who);
      // set down under the trusses: its wheel assemblies slide along its beam to under them
      if (!lengthwise(step.who) && !step.keepWheels)
        await Promise.all(wheelsFollow(m.trussLine(between(truss, svg)), rearEnd(), 800, step.who));
      if (!sups[step.who].long && !lengthwise(step.who)) await ontoShort(step.who);
      await pause(500);
    } else if (step.op === "turn") {
      await driveTo(step.who);
      if (step.to === "L") await turnTo(step.who, "L");
      else await turnTo(step.who, "x", 2000, step.deck);
      await pause(500);
    } else if (step.op === "fill") {
      // the span is built, as step 0 does at the start of every move; the fill's trolley run starts from its drawn place
      await m.moveTrolley(0, 2500);
      gantry.dataset.span = step.span ?? S + 1;
      await step0FillSpan(svg, m.trolley);
      clearHangers();
      await pause(500);
    } else if (step.op === "park") {
      const v = sub(line.at(step.to), trolleyMid()),
        { dir } = frame();
      await trolleyBy(mul(dir, dot(v, dir)), 2500);
      await pause(500);
    }
    markPassedSpans();
  }

  // the gantry is on the last double girder span and the normal move takes over from where everything stands: each moved
  // piece's place is written into the drawing (its transform, as it is now) and its animations are dropped, so nothing
  // moves on the screen, and the normal move's steps measure the pieces where they are. Its own snap at the end puts them in
  // placeGantry()'s layout as usual
  if (pose) return false;
  // the pose MapView asks for when the run ends (poseGantry()) leaves it there; Reset clears the mark (stopGantry())
  if (stay) gantry.dataset.stayed = "true";
  if (stay) return false;
  debugLog("[gantry] walk: snap"); // TEMP
  const settled = [...gantry.querySelectorAll("*")]
    .filter((el) => el.getAnimations().length)
    .map((el) => [el, between(el, el.parentNode)]);
  gantry.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  for (const [el, t] of settled) el.setAttribute("transform", `matrix(${t.a} ${t.b} ${t.c} ${t.d} ${t.e} ${t.f})`);
  if (swap) {
    // TEMP: the letters stay with the supports standing on each place (letters.js)
    const at = longSupportsAt(svg);
    swapPlaces(svg, gantry, sups, swap);
    followLetters(svg, at);
  }
  gantry.dataset.span = last;
  gantryProgress(svg, false);
  // the last span turns to the progress colour only once two supports are at or past its far joint: in the normal move,
  // when its second support is set down there (step 10). Handing over half way, A is there already
  markReached(svg, last, halfway);
  if (halfway) gantry.dataset.halfway = "true";
  debugLog("[gantry] walk: snapped"); // TEMP
  return true;
}
