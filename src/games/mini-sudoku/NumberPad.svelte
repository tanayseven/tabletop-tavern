<!--
  The row of digit keys and Erase under the board, shared by the local puzzle
  and the online one. The screen decides where it sits and when it is hidden.
-->
<script lang="ts">
  import { SHAPE } from './grid'

  let {
    onplace,
    onerase,
    hidden = false,
  }: {
    onplace: (digit: number) => void
    onerase: () => void
    /** Hidden with visibility and `inert`, so its space stays reserved. */
    hidden?: boolean
  } = $props()

  const DIGITS = Array.from({ length: SHAPE.size }, (_, d) => d + 1)
</script>

<div
  class="pad"
  class:hidden
  inert={hidden}
  role="group"
  aria-label="Number pad"
>
  {#each DIGITS as digit (digit)}
    <button class="key" onclick={() => onplace(digit)}>{digit}</button>
  {/each}
  <button class="key erase" onclick={onerase}>Erase</button>
</div>

<style>
  /* A single row keeps the pad's height fixed, which matters because the
     screen is height-bound at the minimum size. It takes the first cell of
     the screen's controls grid, which an endgame row may share. */
  .pad {
    grid-area: 1 / 1;
    min-width: 0;
    display: grid;
    grid-template-columns: repeat(6, 1fr) 1.8fr;
    grid-template-rows: 48px;
    gap: 6px;
  }

  .hidden {
    visibility: hidden;
  }

  .key {
    min-width: 0;
    padding: 0;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1.25rem;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .key.erase {
    font-size: 1rem;
  }

  @media (hover: hover) and (pointer: fine) {
    .key:hover {
      background: var(--btn-hover);
    }
  }

  .key:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  @media (prefers-reduced-motion: reduce) {
    .key {
      transition: none;
    }
  }
</style>
