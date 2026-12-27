<script>
  // The top of /trackside/: the card's text as the news, in a card of its own over everything, while there is one (on a
  // phone it's in the progress card, under the figures, as on the map); the map's
  // progress card (ProgressFigures.svelte, with no buttons), and on a
  // computer the velocity chart (VelocityChart.svelte) beside it, as tall as the card. On a phone the card is on its own,
  // and its mini chart opens the velocity chart in a sheet from the bottom, scrolled to the newest end. The cards for the span
  // and stage the gantry is at (SpanProgress.svelte) are under them, or under the chart in the sheet.
  import { onMount, tick } from "svelte";
  import ProgressFigures from "../src/ProgressFigures.svelte";
  import VelocityChart from "./VelocityChart.svelte";
  import SpanProgress from "./SpanProgress.svelte";
  import Icon from "../src/Icon.svelte";
  import { status, asOf, dayOf } from "../src/lib/status.js";
  import { inline } from "../src/lib/inline.js";
  import { headline } from "./headline.js";
  import { track } from "../src/lib/track.js";
  import { PROGRESS_COLOUR } from "../src/lib/layerSwitches.js";
  import { TOTAL_SPANS } from "../src/lib/statusData.js";
  import { chartData } from "./velocityData.js";

  const gantry = { span: status.span, ahead: status.ahead, total: TOTAL_SPANS };
  const hasChart = !!chartData();

  // "As of today" and the card's text depend on the reader's clock, so the built page has neither and they're filled in
  // here: the text as the map's card shows it (`card-text:` until the end of its `card-text-until:` day, BC time), left out
  // when it's the same as the summary of the first update under the card
  let when = $state("");
  let note = $state("");
  const news = $derived(headline(note));
  // on a phone the mini chart is a button that opens the sheet; the built page has the plain chart
  let phone = $state(false);
  onMount(() => {
    when = asOf(status.updated, true);
    note =
      status.cardText && status.cardTextUntil >= dayOf(new Date()) && status.cardText !== status.history[0]?.summary
        ? status.cardText
        : "";
    const mq = matchMedia("(max-width: 760px)");
    phone = mq.matches;
    const change = () => (phone = mq.matches);
    mq.addEventListener("change", change);
    return () => mq.removeEventListener("change", change);
  });

  // the chart beside the card: drawn to the size of its box, which the card's height sets
  let boxWidth = $state(400),
    boxHeight = $state(200);

  // the phone's sheet: a <dialog>, so Escape closes it and the page behind can't be reached; a tap on the dimmed page closes
  // it too. It opens at the chart's newest end
  let sheet = $state(),
    scroller = $state();
  async function openSheet() {
    sheet.showModal();
    track("open_velocity_chart", { where: "card" });
    await tick();
    scroller.scrollLeft = scroller.scrollWidth;
  }
  const SHEET_WIDTH = 1080,
    SHEET_HEIGHT = 250;
</script>

{#snippet rich(text)}{#each inline(text) as p}{#if p.href}<a class="note-link" href={p.href}
        >{#if p.bold}<strong>{p.text}</strong>{:else}{p.text}{/if}</a
      >{:else if p.bold}<strong>{p.text}</strong>{:else}{p.text}{/if}{/each}{/snippet}

{#if status.span}
  <div class="top-cards mt-5">
    {#if note && !phone}<section class="news-card" aria-label="The latest">
        <p class="news-time">{when}</p>
        <p class="news-headline">{@render rich(news.lead)}</p>
        {#if news.rest}<p class="news-rest">{@render rich(news.rest)}</p>{/if}
      </section>{/if}
    <section class="figures flex items-stretch gap-4" aria-label="Progress">
      {#if hasChart}<div class="velocity-card flex flex-1 flex-col phone:hidden">
          <h2 class="velocity-title">Velocity</h2>
          <p class="velocity-subtitle">Spans per week, past 60 days</p>
          <div class="relative min-h-40 flex-1" bind:clientWidth={boxWidth} bind:clientHeight={boxHeight}>
            <div class="absolute inset-0"><VelocityChart width={boxWidth} height={boxHeight} /></div>
          </div>
        </div>{/if}
      <div class="progress-card relative w-60 shrink-0 phone:w-full">
        <ProgressFigures
          {gantry}
          barColour={PROGRESS_COLOUR}
          when={note && !phone ? "" : when}
          onchart={phone && hasChart ? openSheet : null}
          title={false}
        />
        {#if note && phone}<p class="card-note">{@render rich(note)}</p>{/if}
      </div>
    </section>
    <SpanProgress />
  </div>
  {#if hasChart}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <dialog
      class="velocity-sheet"
      aria-label="Velocity"
      bind:this={sheet}
      onclick={(e) => e.target === sheet && sheet.close()}
    >
      <div class="sheet-handle"></div>
      <div class="sheet-header flex items-start justify-between">
        <div>
          <h2 class="velocity-title">Velocity</h2>
          <p class="velocity-subtitle">Spans per week, past 60 days</p>
        </div>
        <button class="sheet-close" aria-label="Close" title="Close" onclick={() => sheet.close()}
          ><Icon kind="close" /></button
        >
      </div>
      <!-- the values stay put on the left while the chart scrolls under them -->
      <div class="sheet-scroll flex overflow-x-auto" bind:this={scroller}>
        <div class="sheet-axis sticky left-0 z-1 shrink-0">
          <VelocityChart width={SHEET_WIDTH} height={SHEET_HEIGHT} axisOnly />
        </div>
        <div class="sheet-chart shrink-0"><VelocityChart width={SHEET_WIDTH} height={SHEET_HEIGHT} /></div>
      </div>
      <p class="sheet-hint">← Scroll back for earlier weeks</p>
      <SpanProgress sheet />
    </dialog>
  {/if}
{/if}

<style>
  @reference "../src/app.css";

  /* on a wide screen the cards go in the page's two columns (TracksidePage.svelte), in the first row under its bar: the progress
     card over the velocity chart on the left, and the span's on the right */
  .top-cards {
    @apply lg:contents;
  }
  .figures {
    @apply lg:mt-5 lg:flex-col-reverse;
  }
  .figures .progress-card {
    @apply lg:w-full;
  }
  /* the card, as on the map, and the chart's card beside it, alike */
  .progress-card,
  .velocity-card {
    @apply rounded-lg border border-(--line) bg-(--panel) px-3.5 pt-3 pb-3.5 text-(--ink) shadow-card;
  }
  .velocity-card {
    @apply min-w-0 pb-2;
  }
  .velocity-title {
    @apply m-0 text-xs font-bold tracking-[0.2em] text-(--mute) uppercase;
  }
  .velocity-subtitle {
    @apply m-0 mt-0.5 mb-1 text-sm text-(--mute);
  }
  /* the card's text on a phone, under the figures, as on the map's card */
  .card-note {
    @apply m-0 mt-2 text-sm;
  }
  /* the card's text, the news, across the page over the other cards: when, in gold as over an update, then what, big */
  .news-card {
    @apply mb-4 rounded-lg border border-(--line) bg-(--panel) px-3.5 pt-3 pb-3.5 text-(--ink) shadow-card lg:col-span-full lg:mt-5 lg:mb-0;
  }
  .news-time {
    @apply m-0 mb-0.5 text-sm font-bold tracking-wide text-(--date) uppercase;
  }
  .news-headline {
    @apply m-0 text-xl leading-snug font-bold lg:text-2xl lg:leading-snug;
  }
  .news-rest {
    @apply m-0 mt-1.5;
  }
  .note-link {
    @apply text-(--link);
  }
  /* the phone's sheet: along the bottom of the screen, full width, over the dimmed page */
  .velocity-sheet {
    @apply mt-auto mb-0 w-full max-w-none rounded-t-2xl border-0 bg-(--panel) px-0 pt-2 pb-7 text-(--ink) shadow-card;
  }
  .velocity-sheet::backdrop {
    background: color-mix(in srgb, var(--map-shade) 45%, transparent);
  }
  .sheet-header {
    @apply pr-2 pl-4;
  }
  .sheet-handle {
    @apply mx-auto mb-1.5 h-1 w-9 rounded-full bg-(--line);
  }
  .sheet-close {
    @apply flex h-11 w-11 items-center justify-center border-0 bg-transparent p-0 text-(--mute);
  }
  .sheet-scroll {
    @apply mt-2 pr-2.5 pb-1.5;
  }
  /* the values' column, from the sheet's edge, so nothing of the chart shows beside it as it scrolls */
  .sheet-axis {
    @apply bg-(--panel) pl-1.5;
  }
  /* the chart's own values sit under the column that stays put */
  .sheet-chart {
    @apply -ml-9;
  }
  .sheet-hint {
    @apply m-0 mx-4 mt-1.5 text-xs text-(--mute);
  }
</style>
