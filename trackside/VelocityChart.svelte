<script>
  // Trackside's velocity chart (beside the progress card on a computer, in the card's sheet on a phone): the Clayton Clipper's
  // spans per week over the past 60 days, or since the Leash Log began, whichever is shorter (trackside/velocityData.js). Time
  // runs along the bottom, a tick a day, the day under each Monday and the months under those; the span the gantry reached
  // when is along the top, each in a small circle, the double girder spans dark; the double girder crossings are shaded, and
  // a dark bar along the bottom marks when two shifts were working. Drawn at the size it's given, in px, so the type and
  // the marks keep their size whatever the box.
  import { chartData, axisDays, monthName } from "./velocityData.js";
  import { asOf } from "../src/lib/status.js";

  /** `axisOnly`: just the values up the side, 30 wide, for the sheet's column that stays put while it scrolls. */
  let { width = 400, height = 200, axisOnly = false } = $props();

  const data = chartData();
  const days = data ? axisDays(data.start, data.end) : [];

  // room round the plot: the values on the left, the span circles on top, the night bar and the two rows of dates below
  const LEFT = 30,
    RIGHT = 12,
    TOP = 24,
    BOTTOM = 44;
  // how far under the plot the dates start, clear of the night bar
  const BAR = 7;
  // the top of the scale: the highest value's whole number, plus two thirds of a step of room above it
  const max = data ? Math.max(1, Math.ceil(Math.max(...data.points.map((p) => p.value)))) : 1;
  const top = max + 0.66;
  const levels = Array.from({ length: max + 1 }, (_, i) => i);

  const x = $derived((t) =>
    data ? LEFT + ((+t - +data.start) / (+data.end - +data.start)) * Math.max(1, width - LEFT - RIGHT) : LEFT,
  );
  const y = $derived((v) => TOP + (1 - v / top) * Math.max(1, height - TOP - BOTTOM));
  const base = $derived(height - BOTTOM);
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
      <!-- the double girder crossings, shaded and labelled: on one line inside where there's room, on two where there's
           less, and just outside to the left, in two lines, where the stretch is too narrow for them -->
      {#each data.girders as g}
        {@const gx = x(g.from)}
        {@const gw = Math.max(0, x(g.to) - gx)}
        <rect class="girder-band" x={gx} y={TOP} width={gw} height={Math.max(0, base - TOP)} />
        {#if gw >= 120}<text class="band-label" x={gx + 4} y={TOP + 12}>Crossing double girders</text>
        {:else}<text class={["band-label", gw < 80 && "band-label-outside"]} y={TOP + 12}
            ><tspan x={gw < 80 ? gx - 4 : gx + 4}>Crossing</tspan><tspan x={gw < 80 ? gx - 4 : gx + 4} dy="11"
              >double girders</tspan
            ></text
          >{/if}
      {/each}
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
      <!-- when two shifts were working: a dark bar along the bottom, with its key at the top left -->
      {#each data.shifts as r}<rect
          class="night-bar"
          x={x(r.from)}
          y={base + 1}
          width={Math.max(0, x(r.to) - x(r.from))}
          height="5"
        />{/each}
      {#if data.shifts.length}<rect class="night-bar" x={LEFT + 6} y={TOP + 5} width="12" height="5" /><text
          class="key-label"
          x={LEFT + 22}
          y={TOP + 11}>Two shifts</text
        >{/if}
      <!-- the dates: a tick a day, longer on Mondays, the day under each Monday, and each month's name at its 1st, with a
           short divider, in a row under the days; the first month at the left edge -->
      {#each days as d}
        {@const dx = x(d.time)}
        <line
          class="day-tick"
          class:monday={d.monday}
          x1={dx}
          x2={dx}
          y1={base + BAR}
          y2={base + BAR + (d.monday ? 4 : 2)}
        />
        {#if d.monday}<text class="day-label" x={dx} y={base + BAR + 15}>{d.day}</text>{/if}
        {#if d.month}<line class="month-divider" x1={dx} x2={dx} y1={base + BAR + 20} y2={base + BAR + 32} /><text
            class="month-label"
            x={dx + 4}
            y={base + BAR + 30}>{d.month}</text
          >{/if}
      {/each}
      {#if firstMonth}<text class="month-label" x={LEFT} y={base + BAR + 30}>{firstMonth}</text>{/if}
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
  .band-label,
  .key-label {
    @apply fill-(--mute) text-[length:calc(var(--text-xs)*0.8)];
  }
  .band-label-outside {
    text-anchor: end;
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
  .night-bar {
    @apply fill-(--ink) opacity-75;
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
