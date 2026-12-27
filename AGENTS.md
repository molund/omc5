# Clayton Clipper Tracker

Svelte 5 + Vite site, deployed to GitHub Pages (https://clayton-clipper.olund.ca/) by
`.github/workflows/deploy.yml` on every push to `main`.

## Working from the Claude app (phone or desktop)

- Commit author for changes made from the Claude app is `Mike Olund (Claude app)`
  (changes made from Claude Code in Visual Studio stay as `Mike Olund`). Set this in
  the clone before the first commit:
  `git config author.name "Mike Olund (Claude app)"` and `git config author.email "mike@oxd.com"`.
  Leave the committer (`user.name` / `user.email`) as the app's signing identity
  (`Claude` / `noreply@anthropic.com`) so GitHub shows the commits as Verified.
- One change, one commit, pushed straight to `main` — don't batch several requested
  changes into one commit.
- Commit messages follow the existing style: a short plain-English summary of what
  changed on the site (e.g. "Show Highway labels only in the two SFMSF views").
- Make small, exact edits; change nothing that wasn't asked for, and mention other
  issues instead of fixing them.
- Format every changed file with Prettier (`prettier --write <file>`; the project's options, including the 120-character
  width, are in `.prettierrc`), before committing — this matches VS Code's format-on-save. `.svelte` files need
  `prettier-plugin-svelte`; if it isn't available, match the surrounding style by hand.

## Local server

- `npm ci` once, then `npm run dev` (Vite dev server, http://localhost:5173/).
- `npm run build` must pass before pushing; Pages deploys whatever lands on `main`.

## Layout

- `src/assets/map.svg` — the map.
- `src/MapView/` — `MapView.svelte` and the code only it uses (`builtBy.js`, `gantryProgress.js`, `esriTiles.js`, which draws the Esri basemaps, and `aerialImages.js`, which shows the Apple Maps basemap: the overview aerial and the close-up photos. Every aerial view has a dropdown for the basemap, one at a time: SFMSF aerial starts on Apple aerial and the others on Esri aerial, and the Apple Maps photos load only when that basemap is showing); code shared by more
  than one place stays in `src/lib/`.
- `src/lib/appState/` — the shared state and view code, imported from `appState.svelte.js`: `state.svelte.js` (layers, ui,
  els), `viewport.svelte.js` (zoom and the canvas views), the layer switch logic (`appState.svelte.js` itself),
  `hash.svelte.js` (address bookmarks), `persist.svelte.js` (saved panel settings) and `drawingBounds.js`.
- `src/lib/layerSwitches.js` — layer definitions; `LayerPanel.svelte` the switches.
- `src/lib/statusData.js` — the current span and velocity as data (CC0): `trackside/prerender.js` writes `status.json` and the schema.org
  Dataset in the map page's head from it when the site is built. `public/llms.txt` points AI tools at them.
- `src/app.css` — Tailwind, the colour variables and the base styles; see Styling below.
- `trackside/` — Trackside (`/trackside/`), the updates page; read `trackside/README.md` before changing it.
- `play/` — `/play/`, the gantry animation launcher for the blog: it sends phones to `/?view=vertical&animate=true` and
  computers to `/?view=horizontal&animate=true`; `/play/?span=42` passes the span on, so the animation starts on span 42
  (`?span=N` alongside `?animate=true` does that in any address); `/play/?animate=false` picks the view the same way
  without playing. Not in the sitemap (it only redirects), and only Trackside's stage
  cards link to it.
- `captions.json` — captions over the gantry animation, each tied to a span and step (the address's hash while it plays,
  `src/lib/animationMark.js`), so they show at the same moment from any start span; the format is at the top of
  `src/MapView/captions.js` (a caption's text is a list of `parts`, shown one after another, each whole, as one block, timed at 17 characters a
  second). Keep captions concise; start each about a second before
  the moment asked for.
- `docs/gantry-cycle.md` — the Clayton Clipper's cycle, stage by stage: the input for its velocity (spans per week).
- `gantry-cycles.yaml` — the Leash Log's own records (molund/omc5-admin): notes to self, and the steps of the cycle seen at each
  time stamp, which the desk turns into the velocity. The site reads its velocity (`calculated-chart-data`), the
  span and stage of each step and `estimated-arrival`, for Trackside's velocity chart (`trackside/velocityData.js`) and its
  span and stage cards (`trackside/spanProgress.js`). Keep a note's or follow-up's time stamp in
  step with it when one changes.
- `shift-schedule.yaml` — the work schedule, written by hand: irregular shutdowns and stretches with no second shift, for the Leash Log's velocity.
  Trackside's velocity chart reads its `no-second-shift`: two shifts are running at every other time.
- `status.yaml` — gantry span / hung / spans ahead (`ahead:`, Trackside's card; the map counts its own) / time-stamped notes (all on Trackside; the progress card shows the newest update's latest text). Site news
  only: update this file, don't change the drawing unless asked. Follow-ups get no title.
  Titles (the value after a note's time stamp; it leads a post and is the source of the update's `?post=` slug on Trackside; see the format in `status.yaml`):
  - A note gets the date title by default, "Clayton Clipper construction update for Monday, Nov. 2, 2026" (weekday, month
    abbreviated with a period, day, year; BC time), always for a routine step (hung, glued, moved, about to lift). That holds
    with more than one note on a day: a status update's heading comes from its time stamp, not its title, and the later
    note's address gets `-2`. An earlier note's title stays as it is.
  - When a note has news worth a title of its own, write a short headline of what it says, under 60 characters, in plain words (span numbers, places,
    gantry names), nothing the note doesn't say. Never a bare span number: name the gantry the span belongs to (e.g.
    "The Clayton Clipper moves to span 38"), even when the note doesn't, so the title, and the anchor made from it, make
    sense on their own.
- `public/images/` — aerial photos.
- `public/images/sorry-im-a-shitty-photographer/` — update photos (see the `photo:` format in `status.yaml`). Resize every
  uploaded photo to at most 1440 pixels wide, save it as JPEG at quality 85, and strip all metadata before committing it.
  Name it for what it shows, after its date (`2026-11-22-the-langley-launchers-next-moves.jpg`, not
  `2026-11-20-photo-2.jpg`): image search reads file names.

## Styling

- Tailwind v4, through `@tailwindcss/vite`. `src/app.css` is the global stylesheet: Tailwind (with preflight), the colour
  variables, `@theme` and the base rules.
- Existing markup is styled with Tailwind classes; new work follows the rules below. Don't rewrite existing components
  to match: apply them only to new components and to the elements a change actually touches (boy scout rule).
- Inline classes are for layout only: at most 4 Tailwind utilities on an element, and only positioning and layout
  (`flex`, `grid`, `items-center`, `gap-2`, `mt-4`, `w-full`, `hidden`, `phone:hidden`). No colours, type, padding,
  borders, backgrounds, shadows or hover/focus states inline.
- Everything visual goes in the component's own `<style>` block under a semantic class name (`.card-header`,
  `.btn-primary`, `.span-count`), written with `@apply` (or plain CSS where `@apply` doesn't fit). Keep one class per
  role, and a short comment above it when the purpose isn't obvious.
- Every `<style>` block that uses `@apply` starts with `@reference` to `app.css` (relative to the component:
  `"./app.css"` in `src/`, `"../app.css"` in `src/MapView/`, `"../src/app.css"` in `trackside/`), so it sees our
  `@theme`, the `phone:` variant and the colour variables. Never `@import` there: that would copy Tailwind into the
  component.
- The size, colour and `phone:` rules below apply inside `<style>` too (`@apply text-sm p-4 bg-(--panel) phone:hidden`):
  no px or rem values, no hex colours.
- A look used by more than one component still belongs in `@layer components` in `app.css` (see below); use those
  before writing a new class.
- Sizes are Tailwind's standard ones (`text-sm`, `p-4`, `rounded-md`), all in rem, so they follow the iPhone's Text Size
  setting (the `html` rule in `src/app.css` hands 1rem to the iPhone's body text size). Use the named font sizes and radii,
  and the spacing numbers (`mt-3.5` is 14px at 16px to the rem). Don't write px or rem values (`mt-[14px]`). The one
  exception is the logo and the words beside it (`.logo`, `.wordmark-word`, `.wordmark-line`, `.eyebrow span` in
  `src/app.css`): half px and half rem (`calc(7px + 0.4375rem)` for 14px), so they grow with Text Size at half the rate.
- Colours come from the variables in `app.css` (`bg-(--panel)`, `text-(--mute)`, `border-(--line)`, `bg-(--primary-button)`,
  `bg-(--button-bg)` and so on), which already switch in dark mode. Don't hard-code hex colours; add a variable to `:root`
  as `light-dark(light, dark)`.
- Looks shared by pages are classes in `@layer components` in `app.css` (`.page-column`, `.page-header`, `.btn` with
  `.btn-grey` / `.btn-green`, `.pager-link`, `.eyebrow`, `.group-label`, `.fine-print`); use them before repeating a long
  run of utilities.
- A new page or folder with markup needs an `@source` line in `app.css`, or its classes won't be generated. The map
  drawing and `data/` are deliberately not scanned.
- `phone:` is the phone layout (up to 760px wide, the same width as `PHONE` in `src/lib/appState/appState.svelte.js`).
- The map drawing's own styles (`map.svg`) and the layer rules built in `src/lib/layerSwitches.js` stay plain CSS: the
  drawing is injected as raw markup and can't take classes.
- After a styling change, `npm run build` must pass with no `Cannot apply unknown utility class` errors, and
  `prettier --write` the changed files.

## Writing style (status updates and posts)

- Spans: lowercase, "span 50", like "page 5"; capitalised only at the start of a sentence.
- Spans and girders: a span is the space between two supports, numbered along the route; a girder is a precast concrete or
  steel one connecting two supports, as opposed to the segmental spans the gantry builds from segments. Always call a
  precast concrete or steel one a "girder" and avoid "span" or "beam" for it; use the span's number only to say where it
  goes ("both precast concrete girders for span 34").
- Avoid "complete" for a span. Nothing marks one as finished: after its segments are hung come gluing, post-tensioning
  and the hangers coming down (the nearest thing to done is all the hangers lowered), and girders can go in later still.
  Say which step happened instead: "all the segments for span 38 are hung", "span 38 is post-tensioned", "the hangers
  are down". `status.yaml`'s `hung:` and the map's drawing are only about the segments; the progress card counts the
  span the gantry is on.
- Say each thing once: keep the whole post concise, and never restate in a caption what the body (the summary and
  paragraphs) says, or in the body what a caption says.
- Captions: a caption accompanies the body as an extension of the story, with a detail the body doesn't have. Captions have
  nothing to do with accessibility, so don't describe what anyone can see in the photo. They're optional: with nothing to
  add, leave it empty (`caption: ""`), and the photo gets `alt=""`, so screen readers skip it.
- Titles: sentence case for everything, posts included ("The curious case of Clayton Clipper span 50").
- Gantries: the full name first, with "the" whenever the name is the gantry itself, in titles too ("the Clayton Clipper is post-tensioning", "The Surrey Sprinter hangs its first span"); no "the" when the name describes another noun ("Clayton Clipper span 50", "Clayton Clipper construction update"). Then "the Sprinter" or "the gantry". Never "the Clipper": to shorten "Clayton Clipper", say "the gantry".
- Segments: always "segments", never "rocks".
- Pillar, support, tulip, hammerhead: use the word as written in the note.
- Supports by name: "where spans 70 and 71 meet" in the text; "70/71" is fine in titles and short form.
- Roads: Surrey's style, "176 St", "152 St" (no "th"); "Highway 15 (176 St)" on first mention; "Fraser Highway" in text
  (the map labels stay "Fraser Hwy (1A)").
- SkyTrain: always "SkyTrain", never "Skytrain".
- Stations: the official names ("Green Timbers Station", "Hillcrest-184 Street Station").
- Times: "AM" and "PM", BC time; posts show the date only.
