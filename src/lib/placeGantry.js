import { STAND_IN, acSwap, cAcross, isDoubleGirder, isStandIn, prevSpan, standIn } from "./doubleGirder.js";

/**
 * Where each support of the gantry goes on its span, keyed by the anchor's name. `span`: S plus this; `end`: which end of
 * that span; `edge`: which edge of the support is lined up with that end (the middle of the edge on the middle of the
 * end); `gap`: how far in from the end, into the span, as a fraction of the support's width; `along`: keep the along
 * offset it is drawn with; `lies`: S plus this is the span the support stands on, and `cap`: which end of that span
 * has the bent cap it stands at. A support with a cap is kept square to that cap, one without parallel or perpendicular
 * to its span.
 * @type {Record<string, { span: number, lies: number, cap?: string, end?: string, edge?: string, gap?: number, along?: boolean }>}
 */
const SUPPORTS = {
  front: { span: 0, lies: 0, cap: "front", end: "front", edge: "rear" },
  second: { span: 0, lies: 0, cap: "back", end: "back", edge: "front" },
  rear: { span: -1, lies: -1, cap: "back", end: "back", edge: "rear", gap: 1 / 3 },
  fourth: { span: -1, lies: -1, along: true },
};

/** The rear support on a stop an A/C swap arrives at (acSwap()): where the second support stood on the stop before, its
 * front edge flush with that stop's back end, as A, which never moves, is left standing. */
const REAR_AFTER_SWAP = { span: -1, lies: -1, cap: "back", end: "back", edge: "front" };

/**
 * Anchors the Clayton Clipper gantry to the span it is working on. #clayton-clipper is drawn for span data-drawn-at; this
 * moves each of its data-anchor groups to span data-span (the ccnumber span numbers, 1-105). Spans are found from the
 * drawing:
 * - the joint between spans n and n+1 is the bent cap (rect.g) nearest the midpoint of their two labels; the last span
 *   (105) has no label after it, so its far end is the cap nearest half a span past its label (stepping on from the label
 *   before), if there is one that close
 * - span n runs from joint n-1/n to joint n/n+1, centred on its gantry box (a gi or p polygon) where it has one, so the
 *   gantry stays on its own track; crane spans with no gantry box use the midpoint between their joints
 *
 * Anchors (S is the working span):
 * - front: just ahead of S, its rear edge flush with S's front end
 * - second: just behind S, its front edge flush with S's back end
 * - rear: fully on S-1, its rear edge a third of its width in from S-1's back end; on a stop an A/C swap arrives at
 *   (acSwap() in doubleGirder.js), where the second support stood on S-1, its front edge flush with S-1's back end
 * - fourth: on S-1, at the same fraction of the way along it as drawn (the supports keep the across offsets they are drawn
 *   with, and the fourth its along offset too, turned with the span); on a double girder S-1 it is turned across the span and
 *   centred across the double girder, and on any S-1 before span 32 turned across too (cAcross in doubleGirder.js)
 * - body: centred on S's midpoint, between its outer edges, and parallel to them
 *
 * Every support ends exactly square to the bent cap it stands at (the front support at S's front end, the second at its
 * back end, the rear at the back end of S-1), or, for the fourth, parallel or perpendicular to S-1: the turn is the
 * change in direction of the cap (or span), less any skew the support is drawn with, so a few tenths of a degree in the
 * drawing don't carry from span to span.
 *
 * @param {SVGSVGElement} root The map's <svg>.
 * @returns {{ x: number, y: number }|undefined} The middle of the span the gantry is on, in canvas units, for views that
 * centre on it; undefined when the drawing has no gantry or no span for it.
 */
export function placeGantry(root) {
  const gantry = root.querySelector("#clayton-clipper");
  if (!gantry || !gantry.dataset.span) return;
  // spans 45 and 46 have no stop of their own on the stand-in spans (standIn())
  const S = standIn(+gantry.dataset.span),
    D = +(gantry.dataset.drawnAt || S);
  const groups = [...gantry.querySelectorAll(":scope > [data-anchor]")];
  // start from the drawn position, so placing again is safe
  groups.forEach((g) => {
    if (g.dataset.drawnTransform == null) g.dataset.drawnTransform = g.getAttribute("transform") || "";
    else g.setAttribute("transform", g.dataset.drawnTransform);
  });
  const found = gantryMoves(root, D, S);
  if (!found) {
    console.warn(`gantry: span ${S} or a span next to it has no joints; left where it is drawn`);
    return;
  }
  const { moves, spans } = found;
  const toRoot = ctm(root).inverse();

  groups.forEach((g) => {
    const m = moves[g.dataset.anchor];
    if (!m) return;
    const T = new DOMMatrix().translate(m.to.x, m.to.y).rotate(m.turn).translate(-m.from.x, -m.from.y);
    // the same move in the group's own (narrowed, rotated) frame
    const P = toRoot.multiply(ctm(gantry)),
      M = P.inverse().multiply(T).multiply(P);
    g.setAttribute(
      "transform",
      `matrix(${[M.a, M.b, M.c, M.d, M.e, M.f].map((x) => +x.toFixed(6)).join(" ")}) ${g.dataset.drawnTransform}`.trim(),
    );
  });
  stackSupports(root);
  // the middle of the span the gantry is on, in canvas units, for views that centre on it
  return spans[S].c;
}

/**
 * Stacks the supports: a support that lies lengthwise (along the trusses) is drawn above, parts and all, those that lie
 * across them. A support is carried over the others lengthwise, lifted up between the trusses, and drawn alone it would
 * blend with the support under it. SVG draws in document order, so the groups are put in order, each support's own pieces
 * in their drawn order (beam, walkway, wheels); the gantry's other groups are still above them all.
 * @param {SVGSVGElement} root The map's <svg>.
 * @param {string[]} [lifted] Anchors of supports to count as lengthwise whichever way they lie now: a support being lifted
 * to turn lengthwise, or turning back across while it is still in the air.
 */
export function stackSupports(root, lifted = []) {
  const gantry = root.querySelector("#clayton-clipper"),
    truss = gantry?.querySelector(".clipper-truss"),
    firstBody = gantry?.querySelector(':scope > [data-anchor="body"]');
  if (!truss || !firstBody) return;
  const groups = [...gantry.querySelectorAll(":scope > [data-anchor]")].filter((g) => g.dataset.anchor !== "body");
  // the drawn order, noted the first time
  groups.forEach((g, i) => (g.dataset.stackOrder ??= i));
  // the gantry's own styles hide it, and a hidden element has no box to measure
  const display = gantry.style.display;
  gantry.style.display = "inline";
  const toRoot = ctm(root).inverse();
  const toCanvas = (el, x, y) => new DOMPoint(x, y).matrixTransform(ctm(el)).matrixTransform(toRoot);
  // the direction of an element's long side on the canvas
  const longSide = (el) => {
    const b = el.getBBox(),
      p = toCanvas(el, b.x, b.y),
      q = b.width > b.height ? toCanvas(el, b.x + b.width, b.y) : toCanvas(el, b.x, b.y + b.height);
    return { x: q.x - p.x, y: q.y - p.y };
  };
  const along = longSide(truss),
    lengthwise = {};
  new Set(groups.map((g) => g.dataset.anchor)).forEach((a) => {
    const v = longSide(gantry.querySelector(`:scope > [data-anchor="${a}"] > *`)),
      cos = Math.abs(v.x * along.x + v.y * along.y) / (Math.hypot(v.x, v.y) * Math.hypot(along.x, along.y));
    lengthwise[a] = lifted.includes(a) || cos > Math.SQRT1_2;
  });
  gantry.style.display = display;
  const rank = (g) => (lengthwise[g.dataset.anchor] ? 1000 : 0) + +g.dataset.stackOrder;
  const ordered = [...groups].sort((a, b) => rank(a) - rank(b));
  // only touch the document when the order changes: moving an element in it is not free
  if (ordered.every((g, i) => g === groups[i])) return;
  ordered.forEach((g) => gantry.insertBefore(g, firstBody));
}

/**
 * getScreenCTM as a 2D DOMMatrix, from its six numbers: it gives an SVGMatrix in some browsers, which DOMMatrix maths won't
 * take, and with some views' CSS on the page DOMMatrix.fromMatrix() makes one Chrome treats as 3D, which a 2D matrix then
 * can't be multiplied with
 */
const ctm = (el) => {
  const m = el.getScreenCTM();
  return new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]);
};

/**
 * Where placeGantry() would put each part of the gantry on span S, wherever the parts stand now: gantryMoves() from the
 * drawn layout, as placeGantry() works it out (the fourth support's place depends on where it starts, so measuring from
 * where it stands would only give its place when it stands on its own place on span S − 1). Each group is put back
 * where it is drawn just for the measuring, and back where it was straight after, with nothing drawn in between. The
 * groups must have no animations on them (a move's own `transform` and `translate` would win over the attribute).
 * @param {SVGSVGElement} root The map's <svg>.
 * @param {number} S The span.
 * @returns {Record<string, { from: { x: number, y: number }, to: { x: number, y: number }, turn: number }>|null} Each
 * anchor's place (`to`), as in gantryMoves(); null when there is no gantry or no span for its rules to find.
 */
export function placesOn(root, S) {
  const gantry = root.querySelector("#clayton-clipper");
  if (!gantry) return null;
  const groups = [...gantry.querySelectorAll(":scope > [data-anchor]")].filter((g) => g.dataset.drawnTransform != null),
    now = groups.map((g) => g.getAttribute("transform"));
  groups.forEach((g) => g.setAttribute("transform", g.dataset.drawnTransform));
  try {
    return gantryMoves(root, +(gantry.dataset.drawnAt || S), S)?.moves ?? null;
  } finally {
    groups.forEach((g, i) => (now[i] == null ? g.removeAttribute("transform") : g.setAttribute("transform", now[i])));
  }
}

/**
 * Works out, without moving anything, where each part of the gantry goes to move it from span D to span S: the rules
 * above, measured from where the gantry is now (so it must be sitting on span D). placeGantry() uses it to move the
 * drawing from span data-drawn-at to data-span; the gantry animations use it to find where the supports go on the next
 * span.
 * @param {SVGSVGElement} root The map's <svg>.
 * @param {number} D The span the gantry is on now.
 * @param {number} S The span to move it to.
 * @returns {{ moves: Record<string, { from: { x: number, y: number }, to: { x: number, y: number }, turn: number }>,
 *   spans: Record<number, { c: { x: number, y: number }, u: { x: number, y: number }, v: { x: number, y: number } }> }|null}
 * Each anchor's move in canvas units (its middle from `from` to `to`, turned by `turn` degrees), and spans S-1, S, D-1
 * and D: each one's middle `c`, its forward direction `u` and its across direction `v`. Null when the drawing has no
 * gantry or no joints for one of those spans.
 */
export function gantryMoves(root, D, S) {
  const gantry = root.querySelector("#clayton-clipper");
  if (!gantry) return null;
  D = standIn(D);
  S = standIn(S);
  const toRoot = ctm(root).inverse();
  const toCanvas = (el, x, y) => new DOMPoint(x, y).matrixTransform(ctm(el)).matrixTransform(toRoot);
  const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y }),
    sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
    mul = (a, k) => ({ x: a.x * k, y: a.y * k }),
    dot = (a, b) => a.x * b.x + a.y * b.y,
    unit = (a) => mul(a, 1 / Math.hypot(a.x, a.y)),
    mid = (a, b) => mul(add(a, b), 0.5);

  const labels = {};
  root.querySelectorAll("text.ccnumber").forEach((t) => {
    labels[+t.textContent.trim()] = toCanvas(t, +t.getAttribute("x"), +t.getAttribute("y"));
  });
  const caps = [...root.querySelectorAll("rect.g")]
    .filter((el) => !gantry.contains(el))
    .map((el) => {
      const x = +el.getAttribute("x"),
        y = +el.getAttribute("y"),
        c = toCanvas(el, x + +el.getAttribute("width") / 2, y + +el.getAttribute("height") / 2);
      // its middle, and the direction of its x axis on the canvas (a cap is about as wide as it is long, so which axis
      // doesn't matter: only the angle to within a quarter turn is used)
      return { x: c.x, y: c.y, dir: unit(sub(toCanvas(el, x + 1, y), toCanvas(el, x, y))) };
    });
  const nearest = (list, p, at = (q) => q) => {
    let best = null,
      d = Infinity;
    list.forEach((q) => {
      const e = Math.hypot(at(q).x - p.x, at(q).y - p.y);
      if (e < d) {
        d = e;
        best = q;
      }
    });
    return [best, d];
  };
  const joint = (n) => {
    if (labels[n] && labels[n + 1]) return nearest(caps, mid(labels[n], labels[n + 1]))[0];
    // the start of the line: no label for span n (before span 1), so on back from span 1's label, the way span 2's label
    // points, to where joint n/n+1 would be (half a span back for 0/1, a span and a half for −1/0); the nearest cap counts
    // only if it is within a quarter span of that, as at the end
    if (n < 1 && labels[1] && labels[2]) {
      const on = sub(labels[2], labels[1]),
        [cap, d] = nearest(caps, add(labels[1], mul(on, n - 0.5)));
      return d < Math.hypot(on.x, on.y) / 4 ? cap : null;
    }
    // the end of the line: no label after span n, so half a span on from its label, the way the label before it points;
    // the nearest cap counts only if it is within a quarter span of that, so there is no joint past the last cap
    if (!labels[n] || !labels[n - 1]) return null;
    const on = sub(labels[n], labels[n - 1]),
      [cap, d] = nearest(caps, add(labels[n], mul(on, 0.5)));
    return d < Math.hypot(on.x, on.y) / 4 ? cap : null;
  };
  // the joint at the front of the gantry's span s: the real joint for a whole span; on the stand-in spans (STAND_IN), the
  // point that share of the way along the real joints from the first to the last, measured along the line through them,
  // with the direction across there in place of a bent cap's
  const jointAt = (s) => {
    if (!isStandIn(s) || Number.isInteger(s)) return joint(s);
    const pts = [];
    for (let n = STAND_IN.from; n <= STAND_IN.to; n++) pts.push(joint(n));
    if (pts.some((p) => !p)) return null;
    const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y)),
      total = lens.reduce((a, b) => a + b, 0);
    let left = ((s - STAND_IN.from) / (STAND_IN.to - STAND_IN.from)) * total;
    for (let i = 0; i < lens.length; i++) {
      if (left <= lens[i] || i === lens.length - 1) {
        const a = pts[i],
          b = pts[i + 1],
          u = unit(sub(b, a)),
          p = add(a, mul(u, left));
        return { x: p.x, y: p.y, dir: { x: -u.y, y: u.x } };
      }
      left -= lens[i];
    }
    return null;
  };
  const boxes = [...root.querySelectorAll("polygon.gi, polygon.p")]
    .filter((el) => !gantry.contains(el))
    .map((el) => {
      const pts = [...el.points].map((p) => toCanvas(el, p.x, p.y));
      return { pts, c: mul(pts.reduce(add), 1 / pts.length) };
    });
  // span n: its centre, its direction (forward, towards higher numbers) and the projected positions of its joints
  const span = (n) => {
    const back = jointAt(prevSpan(n)),
      front = jointAt(n);
    if (!back || !front) return null;
    let u = unit(sub(front, back)),
      c = mid(back, front),
      ends = null;
    const [box, d] = nearest(boxes, c, (b) => b.c);
    if (box && d < 0.4 * Math.hypot(front.x - back.x, front.y - back.y)) {
      c = box.c;
      // the box's long edges, pointing forward
      const edges = box.pts.map((p, i) => sub(box.pts[(i + 1) % box.pts.length], p));
      edges.sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y));
      const e = edges
        .slice(0, 2)
        .map((v) => (dot(v, u) < 0 ? mul(v, -1) : v))
        .reduce(add);
      u = unit(e);
      // the middles of its back and front ends: the two corners furthest back and the two furthest forward
      const pts = [...box.pts].sort((a, b) => dot(a, u) - dot(b, u));
      ends = { back: mid(pts[0], pts[1]), front: mid(pts[2], pts[3]) };
    }
    const on = (p) => add(c, mul(u, dot(sub(p, c), u)));
    // without a box, the span ends at its joints
    return {
      c,
      u,
      // the directions of the bent caps at its ends
      cap: { back: back.dir, front: front.dir },
      v: { x: -u.y, y: u.x },
      back: on(back),
      front: on(front),
      ends: ends || { back: on(back), front: on(front) },
    };
  };
  const needed = [...new Set([prevSpan(S), S, prevSpan(D), D])];
  const spans = Object.fromEntries(needed.map((n) => [n, span(n)]));
  if (needed.some((n) => !spans[n])) return null;
  const angle = (u) => (Math.atan2(u.y, u.x) * 180) / Math.PI;

  // the gantry's own styles hide it, and a hidden element has no box to measure
  const display = gantry.style.display;
  gantry.style.display = "inline";
  const centre = (el) => {
    const b = el.getBBox();
    return toCanvas(el, b.x + b.width / 2, b.y + b.height / 2);
  };
  // how far a support's long side is from parallel or perpendicular to direction u, in degrees (−45 to 45): the angle it is
  // drawn at, less the nearest quarter turn from u
  const skewFrom = (el, u) => {
    const b = el.getBBox(),
      p = toCanvas(el, b.x, b.y),
      q = b.width > b.height ? toCanvas(el, b.x + b.width, b.y) : toCanvas(el, b.x, b.y + b.height),
      off = angle(sub(q, p)) - angle(u);
    return off - 90 * Math.round(off / 90);
  };
  // the canvas-space move for each anchor: turn by `turn` degrees about `from`, then move `from` onto `to`
  const moves = {};
  const rules = acSwap(prevSpan(S)) ? { ...SUPPORTS, rear: REAR_AFTER_SWAP } : SUPPORTS;
  Object.entries(rules).forEach(([a, rule]) => {
    const key = gantry.querySelector(`:scope > [data-anchor="${a}"] > *`);
    if (!key) return;
    const from = centre(key),
      // the span it stands on: this one, or the one before (rule.span −1)
      rel = (x, k) => (k ? prevSpan(x) : x),
      was = spans[rel(D, rule.span)],
      now = spans[rel(S, rule.span)],
      // the span the support stands on, before and after
      wasLies = spans[rel(D, rule.lies)],
      nowLies = spans[rel(S, rule.lies)],
      // what it is kept square to: the bent cap at its end of that span, or the span itself
      wasFace = rule.cap ? wasLies.cap[rule.cap] : wasLies.u,
      nowFace = rule.cap ? nowLies.cap[rule.cap] : nowLies.u;
    // a support always ends exactly square to its cap, or parallel or perpendicular to its span: the turn that carries it
    // from the direction of that now to its direction then (a cap's direction is only known to within a quarter turn, so
    // it is the one nearest the span's own change of direction), less whatever skew it is drawn with
    let change = angle(nowLies.u) - angle(wasLies.u);
    if (rule.cap) {
      const d = angle(nowFace) - angle(wasFace);
      change = d - 90 * Math.round((d - change) / 90);
    }
    let to,
      turn = change - skewFrom(key, wasFace);
    if (rule.along) {
      const t = dot(sub(from, was.back), was.u) / dot(sub(was.front, was.back), was.u);
      let across = dot(sub(from, was.c), was.v);
      // across the span (cAcross: a double girder, or any span before the crews laid it lengthwise), a quarter turn
      // anticlockwise (−90, not +90: the other way round faces it backwards); on a double girder, centred on it: midway
      // between the outer edges of its two girders
      if (cAcross(rel(S, rule.span))) turn -= 90;
      if (isDoubleGirder(rel(S, rule.span))) {
        const alongPos = (p) => dot(sub(p, now.back), now.u),
          lo = Math.min(alongPos(now.back), alongPos(now.front)),
          hi = Math.max(alongPos(now.back), alongPos(now.front));
        let edge0 = Infinity,
          edge1 = -Infinity;
        root.querySelectorAll("polygon.guideway").forEach((el) => {
          if (gantry.contains(el)) return;
          const pts = [...el.points].map((q) => toCanvas(el, q.x, q.y));
          const c = mul(pts.reduce(add), 1 / pts.length),
            ca = alongPos(c);
          if (ca < lo || ca > hi) return;
          // only girders count: not the gantry boxes (gi, p) or the unfinished ramps and decks
          if (el.matches(".gi, .p, .unfinished")) return;
          const v = pts.map((q) => dot(sub(q, now.c), now.v));
          if (Math.abs(dot(sub(c, now.c), now.v)) > 60) return;
          edge0 = Math.min(edge0, ...v);
          edge1 = Math.max(edge1, ...v);
        });
        if (edge0 < edge1) across = (edge0 + edge1) / 2;
      }
      to = add(add(now.back, mul(sub(now.front, now.back), t)), mul(now.v, across));
    } else {
      const off = sub(from, was[rule.end]);
      to = add(now[rule.end], add(mul(now.u, dot(off, was.u)), mul(now.v, dot(off, was.v))));
    }
    if (rule.edge) {
      // the support is its beam and its walkway (the wheel assemblies sit on top): the middle of its rear edge (its two
      // corners furthest back) or front edge (furthest forward), carried through the move
      const corners = [
        ...gantry.querySelectorAll(`:scope > [data-anchor="${a}"] > :not(.gantry-support-wheels)`),
      ].flatMap((el) => {
        const b = el.getBBox();
        return [
          [b.x, b.y],
          [b.x + b.width, b.y],
          [b.x + b.width, b.y + b.height],
          [b.x, b.y + b.height],
        ].map(([x, y]) => toCanvas(el, x, y));
      });
      corners.sort((p, q) => dot(p, was.u) - dot(q, was.u));
      // its width along the span
      const width = dot(sub(corners[corners.length - 1], corners[0]), was.u);
      const n = corners.length,
        facing = rule.edge === "rear" ? mid(corners[0], corners[1]) : mid(corners[n - 2], corners[n - 1]);
      const r = (turn * Math.PI) / 180,
        o = sub(facing, from),
        edge = add(to, {
          x: o.x * Math.cos(r) - o.y * Math.sin(r),
          y: o.x * Math.sin(r) + o.y * Math.cos(r),
        });
      // into the span is forward from its back end, backward from its front end
      const target = add(now.ends[rule.end], mul(now.u, (rule.end === "back" ? 1 : -1) * (rule.gap || 0) * width));
      to = add(to, mul(now.u, dot(sub(target, edge), now.u)));
    }
    moves[a] = { from, to, turn };
  });
  // body: the midpoint between the two trusses onto the span centre, trusses parallel to the span's edges
  const trusses = [...gantry.querySelectorAll(".clipper-truss")];
  if (trusses.length === 2) {
    const from = mid(centre(trusses[0]), centre(trusses[1]));
    const b = trusses[0].getBBox(),
      p0 = toCanvas(trusses[0], b.x, b.y),
      along =
        b.width > b.height
          ? sub(toCanvas(trusses[0], b.x + b.width, b.y), p0)
          : sub(toCanvas(trusses[0], b.x, b.y + b.height), p0);
    const now = spans[S],
      dir = dot(along, now.u) < 0 ? mul(along, -1) : along;
    moves.body = { from, to: now.c, turn: angle(now.u) - angle(dir) };
  }
  gantry.style.display = display;
  return { moves, spans };
}
