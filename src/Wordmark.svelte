<script>
  // The site's name, "Clayton Clipper Tracker", for the map's menu (LayerPanel.svelte) and progress card
  // (ProgressFigures.svelte): the logo has the first two words and the rest is text. The row they sit in, and whether it's a
  // heading, is up to where it's used.
</script>

<img
  class="h-9 w-auto logo"
  src="{import.meta.env.BASE_URL}images/logo.png"
  alt="Clayton Clipper"
  width="625"
  height="351"
/>
<span class="wordmark">
  <span class="page-header-title wordmark-word">Tracker</span>
  <span class="wordmark-line">Surrey Langley SkyTrain</span>
</span>

<style>
  @reference "./app.css";

  /* the words beside the logo, one above the other, level with the logo's own two lines of lettering; the grey line wraps
     where the row is too narrow for it (computers, small phones, large text) */
  .wordmark {
    @apply mt-2 flex min-w-0 flex-col;
  }
  /* the gold word and the grey line under it grow with the logo: half px, half rem (see .page-header-title in app.css) */
  .wordmark-word {
    font-size: calc(8.5px + 0.53125rem);
    line-height: 1.2;
  }
  .wordmark-line {
    @apply font-medium text-(--mute);
    font-size: calc(5.75px + 0.359375rem);
    line-height: 1.3;
  }
</style>
