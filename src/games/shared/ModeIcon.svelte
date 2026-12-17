<!--
  A picture of who plays, for the mode buttons: two people for Player vs
  Player, a person and a computer for Player vs Computer. It sits beside the
  button's text, never instead of it, and is hidden from assistive technology
  so the button's name stays the words.
-->
<script lang="ts">
  import type { Mode } from './setup'

  let { mode }: { mode: Mode } = $props()
</script>

{#snippet person(x: number)}
  <circle cx={x} cy="7" r="4" />
  <path d={`M${x - 8} 23 v-3 a8 7 0 0 1 16 0 v3`} />
{/snippet}

<svg class="mode-icon" viewBox="0 0 52 24" aria-hidden="true">
  {@render person(12)}
  {#if mode === 'pvp'}
    {@render person(40)}
  {:else}
    <!-- A small monitor with a friendly face, on a stand. -->
    <rect x="29" y="2" width="22" height="15" rx="2.5" />
    <circle class="dot" cx="36" cy="9" r="1.6" />
    <circle class="dot" cx="44" cy="9" r="1.6" />
    <path d="M36.5 12.5 q3.5 2 7 0" />
    <path d="M40 17 v3 M34 23 h12" />
  {/if}
</svg>

<style>
  .mode-icon {
    display: inline-block;
    width: 3em;
    height: 1.4em;
    margin-right: 0.6em;
    vertical-align: -0.3em;
    overflow: visible;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .dot {
    fill: currentColor;
    stroke: none;
  }
</style>
