# Trackside

Trackside is the site's updates page: every note in [`status.yaml`](../status.yaml), newest
first, with its photos and follow-ups, and on each update's own page, its comment thread. The map's progress card shows only the
latest text and a Comments button; the full notes live here.

**Live:** https://clayton-clipper.olund.ca/trackside/

It's built as plain HTML pages when the site is built, so search engines and link previews see
the real text, and then Svelte takes over in the browser for the comments and counts.

## Pages

- `/trackside/` — the featured updates: the newest 10, always, then every older one with `featured: true` in
  `status.yaml`, newest first, all in the built page; then an "Every update, page by page" button to `/trackside/page/2/`.
  Above them, the map's progress card (`ProgressRow.svelte`): its figures (`src/ProgressFigures.svelte`, shared with the
  map) and the card's text, with no buttons. On a computer the velocity chart (`VelocityChart.svelte`) is beside it, as tall
  as the card; on a phone the card is alone, and its mini chart opens the velocity chart in a sheet that scrolls sideways,
  opening at the newest end. Under them, or under the chart in the sheet, are the cards for the span and the stage the gantry is
  at (`SpanProgress.svelte`). From 1024px wide (`lg:`) the page has two columns: the
  progress card, the chart and the updates on the left, and the span's and the stage's cards on the right. The card's text (`card-text:`) is the news,
  in a card of its own over everything while there is one (on a phone, in the progress card, as on the map); when it's long, only its first sentence is big (`headline.js`). Only `/trackside/` has them.
- `/trackside/page/1/`, `/trackside/page/2/` and so on — every update, featured or not, 10 a page, newest first, with
  numbered page links. They're `noindex, follow` and left out of `sitemap.xml`: search engines follow their links to each
  update's own page but don't list the pages themselves.
- On both, a long update is cut off at 32rem with a fade and a Read more link to its own page; one that would hide less
  than 6rem more shows whole (measured in the browser, so the built pages start with every update cut off). The first
  update on `/trackside/` is never cut off. Each
  update's comments button (full width, on its own row above the actions: "Leave a comment", or "3 comments" once there are some) goes to its thread on its own page (`/trackside/<slug>/#comments`). On that page, where the thread is already open, there's no button: a quiet comments link (a speech bubble and the count) leads the actions row instead.
- `/trackside/<slug>/` — an update's own page, at a permanent address: just that update, whole, with its comments
  under it. It's listed in `sitemap.xml` for search engines. The title, Read more and the comments button go to it,
  and so does the Copy permalink icon at the foot of each update, a real link for search engines and anyone without
  JavaScript; a plain click on the icon copies the address instead (a cmd-, ctrl-, shift- or middle-click opens it).
  Its header's ← Trackside button goes back to the page of updates the reader came from, where they were on it (the
  browser's Back), or to `/trackside/` when they came from anywhere else. Its title, description and Open Graph tags
  use the update's title (or date) and summary; when the update has a photo, the first one is the preview image.
- An update is addressed by its slug: `/trackside/?post=clipper-completes-span-36` scrolls to it (the page's script
  calls `scrollIntoView()`, there are no hash anchors). The old `#slug` links still work, and an old
  `?post=<slug>&comments` link goes on to the update's own page at `#comments`.
- `/trackside/<slug>/?embed` — an update's own page as the Leash Log's preview shows it: no header or back link, and
  the update flat on the page instead of on a card (`html.embedded`, set in `index.html` before the page draws), with
  its comments as usual. It sends nothing to Google Analytics and doesn't count a view, as those are Mike's.

The progress card's Comments button (and a tap on its note) goes to the newest update's own page at its comments,
`/trackside/clipper-completes-span-36/#comments`. The card shows that text and button only while the newest
update's (or its newest follow-up's) time stamp is the file's `updated`. After a change to the span or Hung with no
text, `updated` is later than every note, and the card shows no text and a Trackside button to `/trackside/` instead.

## Files

| File                   | What it does                                                                                 |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| `index.html`           | The HTML shell. Vite builds `/trackside/` from it, so where it sits sets the address.        |
| `main.js`              | The browser entry. Takes over the built page, or draws it from scratch in `npm run dev`.     |
| `TracksidePage.svelte` | The page itself: the list pages, the head tags, the pager and the comments.                  |
| `prerender.js`         | The build step: writes every page, the sitemap, the comment-thread text and `status.json`.   |
| `ProgressRow.svelte`   | The top of `/trackside/`: the progress card, and the velocity chart beside it or in a sheet. |
| `VelocityChart.svelte` | The velocity chart, drawn to the size of its box.                                            |
| `SpanProgress.svelte`  | The span and stage cards.                                                                    |
| `spanProgress.js`      | What those say: the stages' names, and when each was first seen.                             |
| `velocityData.js`      | The chart's data, read from `gantry-cycles.yaml` and `shift-schedule.yaml` at build time.    |

Shared with the map, in `src/`:

- `src/lib/status.js` — reads `status.yaml`. It's the only reader: the map, Trackside and the
  comment threads all go through it.
- `src/lib/comments.js` — each update's thread title, the comment and reaction counts,
  and `SITE`, the site's address.
- `src/app.css` — colours, base styles and Tailwind. Trackside is styled with Tailwind classes in
  `TracksidePage.svelte`; sizes are Tailwind's standard ones, in rem, so they follow the iPhone's Text
  Size setting. New and changed elements follow the styling rules in `AGENTS.md` (layout classes
  inline, the rest in the component's `<style>` block).

## How it's built

`npm run build` runs three steps:

1. `vite build` — the normal build of the map and of `index.html` here.
2. `vite build --ssr trackside/prerender.js` — builds the prerender step itself, so it can import
   the Svelte page and `status.yaml` the way the site does.
3. `node dist-ssr/prerender.js` — renders `TracksidePage.svelte` for every list page and every update's own page,
   using the built `dist/trackside/index.html` as the template. It writes:
   - `dist/trackside/…/index.html` — the pages
   - `dist/sitemap.xml` — every page on the site except the pages of updates, with when it last changed

The pages are laid out by Prettier so they're easy to read, with its strict whitespace setting.
That setting matters: Svelte has to match the built HTML exactly when it takes over, and normal
Prettier formatting adds spaces that make it give up and redraw the page.

`npm run dev` only draws the first list page, in the browser. To see the other pages, the sitemap
or the head tags, run `npm run build` and then `npm run preview` (http://localhost:4173/trackside/).

## What goes in `status.yaml`

Each update is a note: its time stamp and its title on one line, then indented under it:

- The title (the value after the time stamp) — a short headline. It leads a post, and it is where the
  update's slug comes from (below). It isn't shown on a status update. `""` for none: the slug comes
  from the time stamp.
- `slug:` — the update's `?post=` slug on its page. Optional: without it the slug is the title in
  lowercase words ("Clayton Clipper" becomes "Clipper", and is dropped from the date titles), cut at a
  word to 80 characters. The oldest update with a given title keeps the plain words and a later one
  gets `-2`, so adding an update never changes an old slug. **Editing a title changes its slug**, so
  once an update has been linked to, add its current slug as `slug:` before changing the title.
- `summary:` — the update's main text, in a sentence or two. The progress card shows it on its own, and Trackside
  leads with it.
- `photo:` — a photo and its caption (optional), shown under the summary.
- `block:` — more paragraphs and photos, after the summary.
- Summaries, paragraphs and captions can have links, `[text](https://…)` (or an address on this site, `/about/` or
  `?post=…`), and bold, `**text**` or `__text__`; `src/lib/inline.js` reads them. No other markdown: anything else shows
  as typed. Link previews and image descriptions get the plain text, and the comment threads get the links in full.
- Notes to self aren't here: they're in `gantry-cycles.yaml`, the Leash Log's file, which the site reads only for the velocity
  chart. (The reader
  still skips a `note-to-self:` line, so an old one would never be shown.)
- `follow-up:` — later, time-stamped additions, shown as a list under the update. Each has its own
  `summary:`, `photo:` and `block:`, like the update. The card shows only the newest follow-up's
  summary. They get no
  anchor, title or thread of their own.

Use the current entries in `status.yaml` as a guide for the format (its top comment covers the rules the entries
don't show). Photos go in
`public/images/sorry-im-a-shitty-photographer/`.

## Search and link previews

Each page of updates gets its own `<title>`, description, canonical link, and Open Graph and Twitter tags.

- The pages of updates use a fixed description and the newest photo; an update's own page uses its title, summary and
  photo.
- `sitemap.xml` is for search engines, and `robots.txt` points to it: submit https://clayton-clipper.olund.ca/sitemap.xml once
  in Google Search Console, and Google rereads it from then on.
- On the pages, the date links carry an `aria-label` with the date and the title, for screen
  readers.

## Comments

Comments use [Remark42](https://remark42.com), self-hosted at https://comments.olund.ca (site ID `trackside`): each
update has its own thread, keyed by its page's address (`threadUrl()` in `src/lib/comments.js`).

- **Thread addresses must never change**, or Remark42 loses the thread. They come from the update's `?post=` slug.
- The threads are only on the updates' own pages, at `#comments`, always shown (no button to open them). Remark42
  loads when the reader scrolls within a screen of the thread, or straight away when they arrive at `#comments`.
- The comment counts on the list pages and the progress card come from one Remark42 counts request per page.
- `comments:` under a note in `status.yaml` sets its comments: `on` (left out), `off` (no button: the speech bubble struck through in the actions row, not a link), or
  `readonly` (a quieter "Read 3 comments →" link, or "Comments closed →" when there are none, and the update's own page shows the comments as they were at the last deploy, read from Remark42 by
  `prerender.js` into `dist/trackside/comments.json`, so readers load them from GitHub Pages, not the comment server).
  Remark42 itself isn't told; a thread that can't be read at the deploy is left out, with a warning on the run.

## Hearts

Each update has a heart, Instagram-style: tap to heart it, tap again to take it back, with its count. Anyone can heart,
without signing in; the browser keeps its own id (one heart per update per browser). The hearts are kept by the hearts
service (`hearts/`, see its README) on the comment server, at https://comments.olund.ca/hearts/.

- The heart is in the actions row at the foot of every card, the same on a page of updates and on an update's own page:
  the comments button on its own row above, then the heart and the readers on the left, the permalink on the right, in one row that never wraps. It
  works whatever the update's `comments:` setting.
- One request per page for all its hearts (`fetchHearts()` in `src/lib/hearts.js`). The hearts show only once they've
  loaded, so there's no heart that can't be used when the service is down.
- A tap changes the heart at once, then solves a proof of work (ALTCHA's `altcha-lib`, in Web Workers;
  `src/lib/heartsSolve.js`, loaded on the first tap) and sends it; the heart changes back, with a short message under it,
  if that fails. A browser that says it's automated (`navigator.webdriver`) sends nothing.
- In `npm run dev` the hearts come from the local comment server (`remark42/compose.local.yaml`); with it not running,
  there are no hearts. Updates' own pages exist only in the build (`npm run build`, then `npx vite preview`).

## Settings

- `PAGE_SIZE` (10 updates a page) is set in both `TracksidePage.svelte` and `prerender.js`.
  Change both together, or the pager and the built pages won't agree.
- `SITE`, the site's address, is in `src/lib/comments.js`.

## The span and stage cards

`SpanProgress.svelte`, from `spanProgress.js`, which reads `gantry-cycles.yaml`'s entries for the span in `status.yaml` when the
site is built:

- **Words:** the stages are named for people who don't know the gantry ("Ready to move" for `hangers down`), as in
  `docs/gantry-cycle.md`: change the two together. On a double girder span there are only two, the arrival and the move.
- **Times** are each stage's first entry, so they say "observed": the stage started then or earlier. A stage passed with no entry is "not seen", but `hung` and
  `glued` are only listed when they were seen.
- **An arrival nobody saw** is the Leash Log's estimate, `estimated-arrival:` in `gantry-cycles.yaml`, and says "est.".

## The velocity chart

`VelocityChart.svelte`, from `velocityData.js`, which reads the Leash Log's files when the site is built (the same data goes
into the browser, so the built page and the browser draw the same chart):

- **Window:** from the first entry in `gantry-cycles.yaml`, or 60 days before the latest step, whichever is later, to the
  latest step. The Leash Log keeps 60 days of values in `calculated-chart-data`; the progress card's mini chart
  (`velocity.svg`) and `status.json` show the 96 hours up to the newest (`prerender.js`).
- **Line:** the velocity at each step, from 0 up to the highest value's whole number plus two thirds of a step.
- **Spans:** each span's first step, as a number in a circle along the top, the double girder spans (`DOUBLE_GIRDER` in
  `src/lib/doubleGirder.js`) dark; where the circles would overlap, the extras are small dots, and the latest span always
  has its number. The double girder crossings are shaded.
- **Brackets under the plot:** "Crossing prebuilt spans" for each double girder crossing, and "Two shifts" for every
  stretch that `shift-schedule.yaml`'s `no-second-shift` doesn't take out. A label goes in a gap in its
  bracket where it fits, otherwise a word at a time, centred on it: the first word above it, the second in the gap and the
  rest below ("Crossing", "prebuilt", "spans"). A bracket that would run into another drops a row, and the dates move down to
  make room. Stretches that overlap in time aren't handled yet.
- **Dates:** a tick a day, the day under each Monday, and the month's name under its 1st.
