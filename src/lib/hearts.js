// Hearts on Trackside's updates: tap to heart an update, tap again to take it back. They're kept by the hearts service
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
 * The hearts on a page of updates, in one request.
 * @param {string[]} slugs The updates' slugs (at most 50).
 * @returns {Promise<{ counts: Record<string, number>, mine: Record<string, boolean> } | null>} Each update's hearts,
 *   and the ones this browser has hearted; null if the service can't be reached.
 */
export function fetchHearts(slugs) {
  return post("/counts", { slugs, client: clientId() })
    .then((r) => (r.ok ? r.json() : null))
    .then((r) =>
      r
        ? {
            counts: Object.fromEntries(slugs.map((s, i) => [s, r.counts[i] ?? 0])),
            mine: Object.fromEntries(slugs.map((s, i) => [s, r.mine.includes(i)])),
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
