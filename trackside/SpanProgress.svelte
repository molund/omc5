<script>
  // The two cards under the velocity chart on a computer, and in its sheet on a phone (`sheet`): the span the gantry is on, stage
  // by stage, and the stage it's at, with what's next. What they say is spanProgress.js's.
  import { onMount } from "svelte";
  import { PROGRESS_COLOUR } from "../src/lib/layerSwitches.js";
  import { duration, spanProgress, stamp } from "./spanProgress.js";

  let { sheet = false } = $props();
  const p = spanProgress();

  // how long ago depends on the reader's clock, so the built page leaves it out
  let now = $state(null);
  onMount(() => (now = Date.now()));
  const about = { seen: "", estimated: "about ", unknown: "at least " };
</script>

{#snippet watch(stage)}
  {#if stage.moving}{" "}<a class="watch-link" href={`${import.meta.env.BASE_URL}play/?span=${p.span}`}
      >Watch how it works</a
    >{/if}
{/snippet}

{#snippet spanCard()}
  <section class="span-card min-w-0 flex-1" class:in-sheet={sheet}>
    <h2 class="card-label">This span</h2>
    <p class="card-title">Span {p.span}</p>
    <p class="card-detail">
      {now ? `Here for ${about[p.arrival.how]}${duration(p.arrival.time, now)}` : "\u00a0"}
    </p>
    <table class="stages mt-2 w-full" style:--progress={PROGRESS_COLOUR}>
      <thead>
        <tr><th scope="col">Stage</th><th scope="col" class="when">Observed</th></tr>
      </thead>
      <tbody>
        {#each p.rows as row}
          <tr class={row.state}><td class="stage">{row.name}</td><td class="when">{row.when}</td></tr>
        {/each}
      </tbody>
    </table>
    <p class="small-print">
      Each stage started at or before the time I observed it, but after the one above it.{p.arrival.how === "estimated"
        ? " I didn’t see the gantry arrive, so that time is an estimate."
        : ""}
    </p>
  </section>
{/snippet}

{#snippet stageCard()}
  <section class={["span-card stage-card", !sheet && "w-60 shrink-0"]} class:in-sheet={sheet}>
    <h2 class="card-label">This stage</h2>
    <p class="card-title">{p.stage.name}</p>
    <p class="card-text">{p.stage.text}{@render watch(p.stage)}</p>
    <p class="card-heading">First observed</p>
    <p class="card-value">{stamp(p.stage.time, true)}</p>
    <p class="card-detail">{now ? `${duration(p.stage.time, now)} ago` : "\u00a0"}</p>
    {#if p.next}
      <div class="next">
        <p class="card-heading">Next</p>
        <p class="card-value">{p.next.name}</p>
        <p class="card-text">{p.next.text}{@render watch(p.next)}</p>
      </div>
    {/if}
  </section>
{/snippet}

{#if p}
  {#if sheet}
    {@render stageCard()}
    {@render spanCard()}
  {:else}
    <div class="cards mt-4 flex gap-4 phone:hidden">
      {@render spanCard()}
      {@render stageCard()}
    </div>
  {/if}
{/if}

<style>
  @reference "../src/app.css";

  /* on a wide screen they're in the page's right column (TracksidePage.svelte): the span's beside the progress card and the chart,
     and the stage's beside the updates, however many there are */
  .cards {
    @apply lg:contents;
  }
  .cards .span-card {
    @apply lg:mt-5 lg:w-auto;
  }
  .cards .stage-card {
    @apply lg:col-start-2 lg:row-start-3 lg:row-end-[span_30] lg:self-start;
  }
  /* a row further down when the news is over everything (ProgressRow.svelte) */
  :global(.top-cards:has(.news-card)) .cards .stage-card {
    @apply lg:row-start-4;
  }
  .span-card {
    @apply rounded-lg border border-(--line) bg-(--panel) px-3.5 pt-3 pb-3.5 text-(--ink) shadow-card;
  }
  /* in the phone's sheet they're sections of it, a line above each */
  .span-card.in-sheet {
    @apply mt-3 rounded-none border-0 border-t px-4 pb-0 shadow-none;
  }
  .card-label {
    @apply m-0 text-xs font-bold tracking-[0.2em] text-(--mute) uppercase;
  }
  .card-title {
    @apply m-0 mt-1 text-xl font-bold;
  }
  .card-text {
    @apply m-0 mt-1 text-sm;
  }
  .card-heading {
    @apply m-0 mt-2 text-sm font-semibold text-(--mute);
  }
  .card-value {
    @apply m-0 font-semibold;
  }
  .card-detail {
    @apply m-0 text-sm text-(--mute);
  }
  .next {
    @apply mt-3 border-t border-(--line) pt-1;
  }
  .watch-link {
    @apply text-(--link) underline;
  }
  .small-print {
    @apply m-0 mt-2 text-xs text-(--mute);
  }

  .stages {
    @apply border-collapse text-sm tabular-nums;
  }
  .stages th {
    @apply border-b border-(--line) p-0 pb-1 text-left text-xs font-semibold text-(--mute);
  }
  .stages td {
    @apply p-0 py-0.75;
  }
  .stages .when {
    @apply text-right whitespace-nowrap;
  }
  .stages td.when {
    @apply text-(--mute);
  }
  /* the line down the stages, a dot at each: filled where it was seen, hollow where it wasn't, grey for what's to come */
  .stages .stage {
    @apply relative pl-5.5 font-medium;
  }
  .stages .stage::before {
    @apply absolute top-1/2 left-0.5 z-1 -mt-1.25 size-2.5 rounded-full border-2 border-(--progress) bg-(--progress) content-[""];
  }
  .stages .stage::after {
    @apply absolute inset-y-0 left-1.5 w-0.5 bg-(--progress) content-[""];
  }
  .stages tbody tr:first-child .stage::after {
    @apply top-1/2;
  }
  .stages .current .stage::after {
    @apply bottom-1/2;
  }
  .stages .ahead .stage::after {
    @apply hidden;
  }
  .stages .missed .stage::before {
    @apply bg-(--panel);
  }
  .stages .ahead .stage::before {
    @apply border-(--line) bg-(--panel);
  }
  .stages .missed .stage,
  .stages .ahead .stage {
    @apply text-(--mute);
  }
  .stages .current td {
    @apply font-bold text-(--ink);
  }
</style>
