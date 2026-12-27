<script>
  // The site's name, "Clayton Clipper Tracker", for the map's menu (LayerPanel.svelte) and progress card
  // (ProgressFigures.svelte): the logo has the first two words and the rest is text. The row they sit in, and whether it's a
  // heading, is up to where it's used. The pages' bars have the same
  // words with the page's name on the grey line (.wordmark in app.css).

  /** @type {{ name?: string }} `name`: the grey line's words, in capitals (the card's "Progress"); none, what's tracked */
  let { name = "" } = $props();
</script>

<img
  class="h-9 w-auto logo"
  src="{import.meta.env.BASE_URL}images/logo.png"
  alt="Clayton Clipper"
  width="625"
  height="351"
/>
<span class="wordmark">
  <span class="wordmark-word">Tracker</span>
  {#if name}<span class="wordmark-line wordmark-name">{name}</span>
  {:else}<span class="wordmark-line">Surrey Langley SkyTrain</span>{/if}
</span>
