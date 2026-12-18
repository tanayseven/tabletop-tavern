<!--
  The two halves of a domino, drawn as pips. It renders no wrapper: the halves
  become items of whatever tile element holds them, which sets the grid that
  lays them out (one above the other, or side by side). Shared by the local
  and online screens.
-->
<script lang="ts">
  import { pipCells } from './tiles'

  interface Props {
    /** The number on the first half (top, or left). */
    a: number
    /** The number on the second half (bottom, or right). */
    b: number
    /** Halves on their side, where a six runs in rows rather than columns. */
    turned?: boolean
    /** Where the line between the halves runs: under the first, or beside it. */
    split?: 'top' | 'left'
  }

  let { a, b, turned = false, split = 'top' }: Props = $props()
</script>

{#each [a, b] as n, i (i)}
  <span
    class="half"
    class:split-top={i === 1 && split === 'top'}
    class:split-left={i === 1 && split === 'left'}
    aria-hidden="true"
  >
    {#each pipCells(n, turned) as cell (cell)}
      <span
        class="pip"
        style:grid-row={Math.floor(cell / 3) + 1}
        style:grid-column={(cell % 3) + 1}
      ></span>
    {/each}
  </span>
{/each}

<style>
  .half {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    padding: var(--half-pad, 12%);
    min-width: 0;
    min-height: 0;
  }

  .split-top {
    border-top: 1px solid var(--game-grid);
  }

  .split-left {
    border-left: 1px solid var(--game-grid);
  }

  .pip {
    align-self: center;
    justify-self: center;
    width: 70%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: currentColor;
  }
</style>
