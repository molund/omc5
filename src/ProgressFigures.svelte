<script>
  // The progress card's figures, shared by the map's card (ProgressCard.svelte) and Trackside's: the logo with "Progress"
  // beside it, "36 (+8) / 105 spans", the progress bar, the velocity with its mini chart, and "As of". Each number has its
  // tip, shown when it's hovered or clicked with a mouse, tapped (tap again to hide) or pressed with Enter/Space.
  import { status } from "./lib/status.js";
  import { track } from "./lib/track.js";

  /**
   * @type {{
   *   gantry: { span: number, ahead: number|null, total: number },
   *   barColour: string,
   *   when?: string,
   *   onchart?: (() => void) | null,
   *   title?: boolean,
   * }}
   * `when`: "today", "yesterday" or a date, for "As of"; none, no line. `onchart`: makes the mini chart a button that calls it
   * (Trackside's, on a phone, opens the full chart). `title`: false leaves out the logo and "Progress" (Trackside's).
   */
  let { gantry, barColour, when = "", onchart = null, title = true } = $props();

  // the velocity the Leash Log writes, how far the gantry got in the last week, and its chart, drawn when the site is
  // built (trackside/prerender.js); a new address for each update, so a browser doesn't show an old one, and none shown
  // when there isn't one (too few values yet, or `npm run dev`, which doesn't draw it)
  const pace = status.spansPerWeek;
  const CHART = `${import.meta.env.BASE_URL}velocity.svg?v=${+status.updated}`;
  let chart = $state(true);

  const percent = $derived((gantry.span / gantry.total) * 100);

  // what each number counts
  const TIPS = $derived({
    span: "<strong>The span the Clayton Clipper is currently working on.</strong> Its colour changes on the map once all the segments are hung.",
    ahead:
      "<strong>Built ahead by mobile cranes.</strong> Parallel guideways count as one position. Single guideways do not count.",
    total: "<strong>Route total.</strong> Parallel guideways count as one position.",
    percent:
      gantry.ahead == null
        ? `<strong>${gantry.span} ÷ ${gantry.total}.</strong>`
        : `<strong>${gantry.span} ÷ ${gantry.total}.</strong> Excludes the ${gantry.ahead} built ahead.`,
    pace: "<strong>Approximate.</strong> Based on 2-3 site visits per day during the 168 hours preceding the last check-in. A statutory holiday extends the week by the hours without gantry work, up to 24. Significant figures are for entertainment purposes only.",
  });
  let tip = $state(null);
  // a click with a mouse shows the tip (hovering already has); a tap or a key shows it, or hides it if it's showing. Only
  // a tip shown this way goes to Google Analytics, not one shown by hovering
  function clickTip(e, k) {
    const show = e.pointerType === "mouse" || tip !== k;
    tip = show ? k : null;
    if (show) track("show_tip", { tip: k });
  }
  // a tap anywhere else, or Escape, closes the tip
  function outside(e) {
    if (!e.target.closest("[data-num]")) tip = null;
  }
  function keydown(e) {
    if (e.key === "Escape") tip = null;
  }

  function stripHtml(html) {
    return html.replace(/<[^>]*>/g, "");
  }
</script>

<svelte:window onpointerdown={outside} onkeydown={keydown} />

{#snippet num(k, value, big, bar = false)}
  <!-- the numbers are buttons, with room to tap, that look like plain figures with a dotted underline hinting at the tip;
       the ::after is an invisible extension of the tap area over the brackets and signs, so even the "8" is a comfortable
       target while the figure stays tight -->
  <button
    data-num
    class={[
      "num",
      bar ? "num-bar map-number tip-dots" : "num-figure",
      !bar && (big ? "num-big" : "num-inherit"),
      !bar && tip === k && "num-open",
    ]}
    aria-describedby={tip === k ? "progress-tip" : undefined}
    aria-label="{value}: {stripHtml(TIPS[k])}"
    onclick={(e) => clickTip(e, k)}
    onpointerenter={(e) => e.pointerType === "mouse" && (tip = k)}
    onpointerleave={(e) => e.pointerType === "mouse" && tip === k && (tip = null)}
    onblur={() => tip === k && (tip = null)}
    ><!-- on the bar, the type is 12% bigger than text-sm in text-sm's line height, so the button (and its dots) keep their
         place; a bigger font sinks in a line box of the same height by half its extra ascent less descent, about 0.35 of
         the extra size, so the figure is lifted by that: its bottom stays where it was and it grows at the top --><span
      class={bar && "num-lift"}>{value}</span
    ></button
  >
{/snippet}

<!-- floats over the progress bar (no top: it sits where it would have started, just under the figure), in the card's
     colours reversed so it stands out from the card in light and dark mode; the spans per week's floats under its own
     line, below -->
{#snippet tipBox(offset)}<div class={["tip-box absolute inset-x-2 z-1", offset]} id="progress-tip" role="tooltip">
    {@html TIPS[tip]}
  </div>{/snippet}

<!-- the title: the Clayton Clipper logo with "Progress" beside it, small and spaced out, as in Trackside's header -->
{#if title}<div class="eyebrow card-title flex items-center gap-1.25">
    <img
      class="card-logo logo"
      src="{import.meta.env.BASE_URL}images/logo.png"
      alt="Clayton Clipper"
      width="625"
      height="351"
    /><span>Progress</span>
  </div>{/if}
<!-- "36 (+8) / 105 spans": the spans done, the spans ahead built by cranes, and the total (non-breaking spaces, which the
     flex row keeps); without a count of the spans ahead, no "(+8)" -->
<div class="figures flex flex-wrap items-baseline">
  {@render num("span", gantry.span, true)}{#if gantry.ahead != null}&nbsp;(+{@render num(
      "ahead",
      gantry.ahead,
    )}){/if}&nbsp;/&nbsp;{@render num("total", gantry.total)}&nbsp;spans
</div>
{#if tip && tip !== "pace"}{@render tipBox(tip === "percent" ? "mt-7" : "-mt-0.5")}{/if}
<div class="progress-track relative">
  <div
    class="absolute inset-0"
    role="progressbar"
    aria-label="Clayton Clipper progress"
    aria-valuemin="0"
    aria-valuemax={gantry.total}
    aria-valuenow={gantry.span}
  >
    <div class="progress-fill" style:width="{percent}%" style:background={barColour}></div>
  </div>
  <div class="progress-label absolute inset-y-0 left-0 flex" style:width="{percent}%">
    {@render num("percent", `${Math.round(percent)}%`, false, true)}
  </div>
</div>
<!-- "〰 2.83 spans/wk velocity": the chart green going up, red going down, grey flat (src/lib/velocityChart.js); the
     figure has its tip, like the ones above. With `onchart`, the chart is a button with an expand mark -->
{#if pace}<div class="pace flex flex-wrap items-center">
    {#if chart}{#if onchart}<button
          class="pace-button flex items-center gap-1"
          aria-label="Open the velocity chart"
          title="Open the velocity chart"
          onclick={onchart}
          ><img class="pace-chart" src={CHART} alt="" width="48" height="16" onerror={() => (chart = false)} /><svg
            class="pace-expand"
            viewBox="0 0 12 12"
            aria-hidden="true"><path d="M7 1.5h3.5V5M10.5 1.5 6.5 5.5M5 10.5H1.5V7M1.5 10.5l4-4" /></svg
          ></button
        >{:else}<img
          class="pace-chart mr-1.5"
          src={CHART}
          alt="Velocity trend"
          width="48"
          height="16"
          onerror={() => (chart = false)}
        />{/if}{/if}{@render num("pace", pace)}&nbsp;spans/wk velocity
  </div>
  {#if tip === "pace"}{@render tipBox("-mt-1")}{/if}{/if}
{#if when}<div class="as-of">As of {when}</div>{/if}

<style>
  @reference "./app.css";

  /* the card's title row: room on the right for the map card's close button */
  .card-title {
    @apply pr-6 text-xs;
  }
  .card-logo {
    @apply h-7.5 w-auto;
  }
  /* "36 (+8) / 105 spans" */
  .figures {
    @apply mt-0.5 mb-2 text-base text-(--mute);
  }
  /* a number with a tip: a button that looks like a plain figure, its tap area stretched over the signs beside it */
  .num {
    @apply relative cursor-help rounded-sm border-0 bg-transparent px-0.75 py-0.5 after:absolute after:-inset-x-1.75 after:inset-y-0 after:content-[''];
  }
  .num-figure {
    @apply min-h-9 font-semibold text-(--ink) underline decoration-(--mute) decoration-dotted underline-offset-4 hover:bg-(--bg);
  }
  .num-big {
    @apply text-3xl;
  }
  .num-inherit {
    @apply [font-size:inherit];
  }
  .num-open {
    @apply bg-(--bg);
  }
  /* the percentage on the bar, in the map's span-number type */
  .num-bar {
    @apply min-h-6 text-[length:calc(var(--text-sm)*1.12)] leading-5 font-bold text-black hover:bg-transparent;
  }
  .num-lift {
    @apply relative bottom-[calc(var(--text-sm)*0.12*0.35)];
  }
  /* a number's tip, in the card's colours reversed */
  .tip-box {
    @apply rounded-md bg-(--ink) px-2.25 py-1.75 text-xs leading-snug text-(--panel) shadow-tip;
  }
  .progress-track {
    @apply h-6 overflow-hidden rounded-md bg-(--line);
  }
  .progress-fill {
    @apply h-full rounded-md;
  }
  /* the percentage sits at the end of the filled part, or at the start when that's too short for it */
  .progress-label {
    @apply max-w-full min-w-12 items-center justify-center;
  }
  .pace {
    @apply mt-1 text-sm text-(--mute);
  }
  .pace-chart {
    @apply h-4 w-12;
  }
  /* the mini chart as a button (Trackside on a phone): a faint outline and an expand mark, so it reads as something to tap */
  .pace-button {
    @apply mr-1.5 min-h-7 rounded-md border border-(--line) bg-(--bg) py-1 pr-1.5 pl-1 text-(--mute);
  }
  .pace-expand {
    @apply h-3 w-3 fill-none stroke-current stroke-[1.3];
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .as-of {
    @apply mt-2 text-xs text-(--mute);
  }
</style>
