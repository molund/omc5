// Hearts on Trackside's updates: tap to heart an update, tap again to take it back. And views: the updates read in this
// browser, once each, which only browsers that ask see until they're public (hearts/README.md). They're kept by the hearts service
// (hearts/ in this repo) on the comment server, at comments.olund.ca/hearts/, or on the local one (remark42/compose.local.yaml)
// in `npm run dev`. Every call is a GET or a POST with a plain-text body, so the browser makes it with no CORS preflight
// (see hearts/README.md for the payloads).
import { REMARK42 } from "./comments.js";

/** The hearts service's address. */
export const HEARTS = import.meta.env.DEV ? "http://localhost:8042/hearts" : `${REMARK42.host}/hearts`;

/**
 * This browser's own id for hearts, made once and kept in localStorage; one heart per update per id. Not tied to the
 * reader in any other way.
 * @returns {string}
 */
function clientId() {
  try {
    let id = localStorage.getItem("hearts-client");
    if (!id) localStorage.setItem("hearts-client", (id = crypto.randomUUID()));
    return id;
  } catch {
    return "";
  }
}

/**
 * Whether the browser says it's driven by automation (Playwright, Puppeteer, Selenium and the like, unless they hide it).
 * Hearts aren't offered there; the hearts service's own checks are what really keep bots out.
 * @returns {boolean}
 */
export const automated = () => typeof navigator !== "undefined" && navigator.webdriver === true;

const post = (path, body) => fetch(`${HEARTS}${path}`, { method: "POST", body: JSON.stringify(body) });

/**
 * Whether this browser asks for the views while they're hidden: set by hand in the console, on Mike's own browsers
 * (`localStorage.setItem("hearts-views", "true")`), or, where there's no console (his phone), by opening any page of the
 * site once with ?views=true in the address (?views=false takes it back). Kept in localStorage either way.
 * @returns {boolean}
 */
function wantsViews() {
  try {
    const asked = new URLSearchParams(location.search).get("views");
    if (asked === "true") localStorage.setItem("hearts-views", "true");
    else if (asked === "false") localStorage.removeItem("hearts-views");
    return localStorage.getItem("hearts-views") === "true";
  } catch {
    return false;
  }
}

/**
 * The hearts on a page of updates, in one request, and the views when the service sends them.
 * @param {string[]} slugs The updates' slugs (at most 50).
 * @returns {Promise<{ counts: Record<string, number>, mine: Record<string, boolean>,
 *   views: Record<string, number> | null } | null>} Each update's hearts, the ones this browser has hearted, and each
 *   update's views (null while they're hidden from this browser); null if the service can't be reached.
 */
export function fetchHearts(slugs) {
  return post("/counts", { slugs, client: clientId(), ...(wantsViews() && { views: true }) })
    .then((r) => (r.ok ? r.json() : null))
    .then((r) =>
      r
        ? {
            counts: Object.fromEntries(slugs.map((s, i) => [s, r.hearts[i] ?? 0])),
            mine: Object.fromEntries(slugs.map((s, i) => [s, r.hearted.includes(i)])),
            views: r.views ? Object.fromEntries(slugs.map((s, i) => [s, r.views[i] ?? 0])) : null,
          }
        : null,
    )
    .catch(() => null);
}

/** What the reader is told when the service can't be reached, or answers with no message of its own. */
const UNAVAILABLE = "Hearts are unavailable right now";

const answer = async (r) => {
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || UNAVAILABLE);
  return body;
};

/**
 * Hearts an update, or takes the heart back: fetches a challenge, solves it, and sends the answer with the heart.
 * @param {string} slug The update's slug.
 * @param {boolean} on Heart it (true) or take it back (false).
 * @returns {Promise<number>} The update's hearts now.
 * @throws {Error} With a sentence for the reader, when it didn't work.
 */
export async function setHeart(slug, on) {
  const client = clientId();
  try {
    const ch = await fetch(`${HEARTS}/challenge?${new URLSearchParams({ slug, client })}`).then(answer);
    // the solver (heartsSolve.js) loads on the first tap, not with the page
    const { solve } = await import("./heartsSolve.js");
    const number = await solve(ch);
    if (number === null) throw new Error(UNAVAILABLE);
    const r = await post(`/${slug}`, { client, heart: on, number, salt: ch.salt, signature: ch.signature }).then(
      answer,
    );
    return r.count;
  } catch (e) {
    throw new Error(e instanceof Error && e.message && !(e instanceof TypeError) ? e.message : UNAVAILABLE);
  }
}

// the updates this browser has reported as read, kept so each goes to the service only once
const SEEN = "hearts-seen";
// the ones read since the last report, sent together
const queue = [];
let flushTimer;

/**
 * Marks an update as read in this browser. It's reported to the service once, with any others read around then, 10
 * seconds after the last, or as the page is hidden or left. Not in a browser that says it's automated.
 * @param {string} slug The update's slug.
 * @returns {boolean} Whether it's new, so the page can count it at once.
 */
export function markSeen(slug) {
  // not in the Leash Log's preview (?embed, trackside/index.html): those are Mike's views, not readers'
  if (document.documentElement.classList.contains("embedded")) return false;
  if (automated() || !clientId() || queue.includes(slug)) return false;
  try {
    const seen = JSON.parse(localStorage.getItem(SEEN) ?? "[]");
    if (seen.includes(slug)) return false;
    localStorage.setItem(SEEN, JSON.stringify([...seen, slug]));
  } catch {
    return false;
  }
  queue.push(slug);
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flushSeen, 10_000);
  return true;
}

// a beacon, which the browser sends even as the page goes away; plain text, so there's no CORS preflight, and the
// service answers with an empty 204
function flushSeen() {
  clearTimeout(flushTimer);
  while (queue.length) {
    const body = JSON.stringify({ slugs: queue.splice(0, 50), client: clientId() });
    navigator.sendBeacon?.(`${HEARTS}/seen`, new Blob([body], { type: "text/plain" }));
  }
}

if (typeof document !== "undefined") {
  addEventListener("pagehide", flushSeen);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flushSeen());
}
