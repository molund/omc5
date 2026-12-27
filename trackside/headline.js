// The progress card's text as the news at the top of Trackside (ProgressRow.svelte). Plain JS, no Svelte.

// longer than this, only the first sentence is the headline
const LONG = 140;
// "Dec. The" isn't the end of a sentence
const MONTH = /\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Oct|Nov|Dec)\.$/;

/**
 * The text as a headline: all of it, or, when it's long, its first sentence and the rest.
 * @param {string} text With links and bold, as in status.yaml (src/lib/inline.js); neither is ever split.
 * @returns {{ lead: string, rest: string }}
 */
export function headline(text) {
  const plain = text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
  if (plain.length <= LONG) return { lead: text, rest: "" };
  for (const m of text.matchAll(/[.!?][”’")]*\s+(?=\S)/g)) {
    const lead = text.slice(0, m.index + m[0].length).trimEnd();
    const rest = text.slice(m.index + m[0].length);
    const whole = lead.split("[").length === lead.split("]").length && lead.split("**").length % 2 === 1;
    if (whole && !MONTH.test(lead) && /^[*_[“‘"(]*[A-Z0-9]/.test(rest)) return { lead, rest };
  }
  return { lead: text, rest: "" };
}
