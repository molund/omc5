// The hearts' proof of work, solved with ALTCHA's own solver (altcha-lib), split across a few Web Workers so the page
// stays smooth while it runs. Loaded by hearts.js on the first tap of a heart, not with the page.
import { solveChallengeWorkers } from "altcha-lib/v1";
import AltchaWorker from "altcha-lib/v1/worker?worker";

/**
 * Solves a challenge from the hearts service.
 * @param {{ challenge: string, salt: string, maxNumber: number }} ch
 * @returns {Promise<number|null>} The number that solves it, or null if there's none.
 */
export async function solve(ch) {
  const workers = Math.min(4, navigator.hardwareConcurrency || 2);
  const solution = await solveChallengeWorkers(
    () => new AltchaWorker(),
    workers,
    ch.challenge,
    ch.salt,
    "SHA-256",
    ch.maxNumber,
  );
  return solution?.number ?? null;
}
