<script>
  // Trackside's velocity chart (beside the progress card on a computer, in the card's sheet on a phone): the Clayton Clipper's
  // spans per week over the past 60 days, or since the Leash Log began, whichever is shorter (trackside/velocityData.js). Time
  // runs along the bottom, a tick a day, the day under each Monday and the months under those; the span the gantry reached
  // when is along the top, each in a small circle, the double girder spans dark; the double girder crossings are shaded, and
  // brackets under the plot, labelled "Crossing prebuilt spans" and "Two shifts", mark them and when two shifts were working. Drawn at the size it's given, in px, so the type and
  // the marks keep their size whatever the box.
  import { chartData, axisDays, monthName } from "./velocityData.js";
  import { asOf } from "../src/lib/status.js";

  /** `axisOnly`: just the values up the side, 30 wide, for the sheet's column that stays put while it scrolls. */
  let { width = 400, height = 200, axisOnly = false } = $props();

  const data = chartData();
  const days = data ? axisDays(data.start, data.end) : [];

  // room round the plot: the values on the left, the span circles on top, the brackets and the two rows of dates below (the
  // brackets' second row, when there is one, adds ROW)
  const LEFT = 30,
    RIGHT = 12,
    TOP = 24;
  // how far under the plot the dates start, clear of one row of brackets
  const BAR = 14;
  // the brackets under the plot: the first row's line this far under it, each further row this much lower; the gap in one
  // for its label, about the label's width at the size it's drawn (5.3 px a character, and room either side)
  const BRACKET = 7;
  const ROW = 11;
  const gapFor = (label) => label.length * 5.3 + 6;
  // the top of the scale: the highest value's whole number, plus two thirds of a step of room above it
  const max = data ? Math.max(1, Math.ceil(Math.max(...data.points.map((p) => p.value)))) : 1;
  const top = max + 0.66;
  const levels = Array.from({ length: max + 1 }, (_, i) => i);

  const x = $derived((t) =>
    data ? LEFT + ((+t - +data.start) / (+data.end - +data.start)) * Math.max(1, width - LEFT - RIGHT) : LEFT,
  );
  // the brackets under the plot (the two-shift stretches, then the double girder crossings), each placed in turn on the first
  // row where it's clear of the ones already placed: its label in the gap in its middle where it fits, otherwise stacked on
  // it a word at a time, centred on it (kept inside the chart): the first word above it, the second in the gap in its middle
  // and the rest below ("Crossing", "double", "girders"), over three rows
  const brackets = $derived.by(() => {
    if (!data) return [];
    const items = [
      ...data.shifts.map((r) => ({ ...r, label: "Two shifts" })),
      ...data.girders.map((g) => ({ ...g, label: "Crossing prebuilt spans" })),
    ];
    const placed = [];
    const taken = [];
    const clear = (parts) =>
      parts.every((a) => taken.every((t) => t.row !== a.row || a.hi + 6 < t.lo || a.lo > t.hi + 6));
    for (const b of items) {
      const [x1, x2] = [x(b.from), x(b.to)];
      const inside = x2 - x1 >= gapFor(b.label) + 16;
      const [above, middle = "", ...rest] = b.label.split(" ");
      const below = rest.join(" ");
      const gap = inside ? gapFor(b.label) : gapFor(middle);
      // the words' middle: over the bracket's, but not so near the chart's edges that the widest word runs off
      const widest = Math.max(...[above, middle, below].map(gapFor));
      const mid = inside ? (x1 + x2) / 2 : Math.min(Math.max((x1 + x2) / 2, widest / 2 + 2), width - 2 - widest / 2);
      const word = (w, row) => ({ row, lo: mid - gapFor(w) / 2, hi: mid + gapFor(w) / 2 });
      const parts = (r) =>
        inside
          ? [{ row: r, lo: x1, hi: x2 }]
          : [word(above, r), { row: r + 1, lo: x1, hi: x2 }, ...(below ? [word(below, r + 2)] : [])];
      let row = 0;
      while (row < 3 && !clear(parts(row))) row++;
      taken.push(...parts(row));
      placed.push({ ...b, x1, x2, gap, mid, inside, above, middle, below, top: row, row: inside ? row : row + 1 });
    }
    return placed;
  });
  // the rows the brackets and their words take up
  const rows = $derived(
    brackets.length ? Math.max(...brackets.map((b) => b.row + (!b.inside && b.below ? 1 : 0))) + 1 : 1,
  );
  // under the plot: the brackets' rows and the two rows of dates
  const bottom = $derived(51 + (rows - 1) * ROW);
  const below = $derived(BAR + (rows - 1) * ROW);
  const y = $derived((v) => TOP + (1 - v / top) * Math.max(1, height - TOP - bottom));
  const base = $derived(height - bottom);
  // the month the chart starts in, at the left edge, unless a new month's name is about to start there anyway
  const firstMonth = $derived.by(() => {
    if (!data) return "";
    const next = days.find((d) => d.month);
    if (next && x(next.time) - LEFT < 40) return "";
    return monthName(new Date(+data.start - 7 * 3600 * 1000));
  });
  const line = $derived(
    data ? data.points.map((p, i) => `${i ? "L" : "M"}${x(p.time).toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ") : "",
  );
  // the span numbers that fit: left to right, each at least a circle and a bit from the last one shown, and the latest always;
  // a span whose number doesn't fit gets a small dot in its place
  const GAP = 17;
  const labelled = $derived.by(() => {
    const shown = [];
    for (const s of data?.spans ?? []) {
      if (!shown.length || x(s.time) - x(shown.at(-1).time) >= GAP) shown.push(s);
      else if (s === data.spans.at(-1)) shown[shown.length - 1] = s;
    }
    return new Set(shown);
  });
  const area = $derived(
    data
      ? `${line} L${x(data.points.at(-1).time).toFixed(1)} ${y(0).toFixed(1)} L${x(data.points[0].time).toFixed(1)} ${y(0).toFixed(1)} Z`
      : "",
  );
</script>

<!-- a stretch of time marked under the plot: a thin line with a cap at each end and its label in a gap in its middle, or
     a word at a time above it, in that gap and below it (`brackets` places it) -->
{#snippet bracket(b)}
  {@const at = (row) => base + BRACKET + row * ROW}
  {@const by = at(b.row)}
  {@const text = b.inside ? b.label : b.middle}
  <line class="bracket" x1={b.x1} x2={b.x1} y1={by - 3} y2={by + 3} />
  <line class="bracket" x1={b.x2} x2={b.x2} y1={by - 3} y2={by + 3} />
  <line class="bracket" x1={b.x1} x2={Math.max(b.x1, b.mid - b.gap / 2)} y1={by} y2={by} />
  <line class="bracket" x1={Math.min(b.x2, b.mid + b.gap / 2)} x2={b.x2} y1={by} y2={by} />
  <text class="bracket-label" x={b.mid} y={by + 3.5}>{text}</text>
  {#if !b.inside}<text class="bracket-label" x={b.mid} y={at(b.top) + 3.5}>{b.above}</text>{#if b.below}<text
        class="bracket-label"
        x={b.mid}
        y={at(b.row + 1) + 3.5}>{b.below}</text
      >{/if}{/if}
{/snippet}

{#if data}
  <svg
    class="velocity-chart block"
    width={axisOnly ? LEFT : width}
    {height}
    viewBox="0 0 {axisOnly ? LEFT : width} {height}"
    role={axisOnly ? undefined : "img"}
    aria-hidden={axisOnly ? "true" : undefined}
    aria-label={axisOnly
      ? undefined
      : `Spans per week from ${asOf(data.start).split(" on ")[1]} to ${asOf(data.end).split(" on ")[1]}: ${data.points[0].value.toFixed(2)} to ${data.points.at(-1).value.toFixed(2)}`}
  >
    {#if !axisOnly}
      <!-- the double girder crossings, shaded (labelled by their bracket under the plot) -->
      {#each data.girders as g}<rect
          class="girder-band"
          x={x(g.from)}
          y={TOP}
          width={Math.max(0, x(g.to) - x(g.from))}
          height={Math.max(0, base - TOP)}
        />{/each}
      <!-- the grid: faint dotted rows at each whole value, and faint dotted columns down from each span's circle -->
      {#each levels.slice(1) as v}<line class="grid" x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} />{/each}
      {#each data.spans as s}<line class="grid" x1={x(s.time)} x2={x(s.time)} y1={y(top)} y2={base} />{/each}
      <line class="baseline" x1={LEFT} x2={width - RIGHT} y1={base} y2={base} />
      <!-- the velocity, the area under it and a dot at each step, each with its time and value -->
      <path class="velocity-area" d={area} />
      <path class="velocity-line" d={line} />
      {#each data.points as p}<circle class="velocity-dot" cx={x(p.time)} cy={y(p.value)} r="2.5"
          ><title>{p.value.toFixed(2)} spans/wk at {asOf(p.time)}</title></circle
        >{/each}
      <!-- the span the gantry reached, in a circle along the top over its column, or a small dot where the number doesn't
           fit -->
      {#each data.spans as s}
        {#if labelled.has(s)}
          <line class="span-tick" x1={x(s.time)} x2={x(s.time)} y1={TOP - 4} y2={TOP} />
          <circle class={s.girder ? "span-badge-girder" : "span-badge"} cx={x(s.time)} cy={TOP - 11} r="7.5"
            ><title>Span {s.span}, from {asOf(s.time)}</title></circle
          >
          <text class={s.girder ? "span-number-girder" : "span-number"} x={x(s.time)} y={TOP - 7.6}>{s.span}</text>
        {:else}<circle class={s.girder ? "span-badge-girder" : "span-badge"} cx={x(s.time)} cy={TOP - 4} r="2.5"
            ><title>Span {s.span}, from {asOf(s.time)}</title></circle
          >{/if}
      {/each}
      <!-- when two shifts were working, and the double girder crossings: a bracket under the plot for each -->
      {#each brackets as b}{@render bracket(b)}{/each}
      <!-- the dates: a tick a day, longer on Mondays, the day under each Monday, and each month's name at its 1st, with a
           short divider, in a row under the days; the first month at the left edge -->
      {#each days as d}
        {@const dx = x(d.time)}
        <line
          class="day-tick"
          class:monday={d.monday}
          x1={dx}
          x2={dx}
          y1={base + below}
          y2={base + below + (d.monday ? 4 : 2)}
        />
        {#if d.monday}<text class="day-label" x={dx} y={base + below + 15}>{d.day}</text>{/if}
        {#if d.month}<line class="month-divider" x1={dx} x2={dx} y1={base + below + 20} y2={base + below + 32} /><text
            class="month-label"
            x={dx + 4}
            y={base + below + 30}>{d.month}</text
          >{/if}
      {/each}
      {#if firstMonth}<text class="month-label" x={LEFT} y={base + below + 30}>{firstMonth}</text>{/if}
    {/if}
    <!-- the values up the side -->
    {#each levels as v}<text class="value-label" x={LEFT - 7} y={y(v) + 4}>{v}</text>{/each}
  </svg>
{/if}

<style>
  @reference "../src/app.css";

  /* the chart's type follows the iPhone's Text Size with the rest of the site: fractions of text-xs */
  .value-label {
    @apply fill-(--mute) text-[length:calc(var(--text-xs)*0.875)];
    text-anchor: end;
  }
  /* a bracket's label under the plot ("Two shifts"), in the gap in its line, or a word at a time over, in and under it */
  .bracket-label {
    @apply fill-(--mute) text-[length:calc(var(--text-xs)*0.8)];
    text-anchor: middle;
  }
  .day-label {
    @apply fill-(--mute) text-[length:calc(var(--text-xs)*0.875)];
    text-anchor: middle;
  }
  /* the month names: a step above the days, darker and semibold */
  .month-label {
    @apply fill-(--ink) text-[length:calc(var(--text-xs)*0.875)] font-semibold opacity-75;
  }
  .girder-band {
    @apply fill-(--accent) opacity-12;
  }
  .grid {
    @apply stroke-(--mute) opacity-35;
    stroke-dasharray: 1 3;
    stroke-linecap: round;
  }
  .baseline,
  .span-tick {
    @apply stroke-(--mute);
  }
  .velocity-area {
    @apply fill-(--up) opacity-12;
  }
  .velocity-line {
    @apply fill-none stroke-(--up) stroke-2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .velocity-dot {
    @apply fill-(--up);
  }
  /* a span's number in its circle: light for most, dark for the double girders */
  .span-badge {
    @apply fill-(--line);
  }
  .span-badge-girder {
    @apply fill-(--girder);
  }
  .span-number,
  .span-number-girder {
    @apply text-[length:calc(var(--text-xs)*0.75)] font-bold;
    text-anchor: middle;
  }
  .span-number {
    @apply fill-(--ink);
  }
  .span-number-girder {
    @apply fill-(--girder-ink);
  }
  .bracket {
    @apply stroke-(--mute);
  }
  .day-tick {
    @apply stroke-(--mute) opacity-45;
  }
  .day-tick.monday {
    @apply opacity-90;
  }
  .month-divider {
    @apply stroke-(--line);
  }
</style>
