<!--
  The line of play: a fixed snake of slots with the laid tiles in it. Shared
  by the local and online screens, so both draw the table the same way.
-->
<script lang="ts">
  import { isDouble, tileKey, type Laid } from './game'
  import TileFace from './TileFace.svelte'
  import { layout, show, TABLE_COLUMNS, TABLE_ROWS } from './tiles'

  interface Props {
    line: readonly Laid[]
    /** Tiles laid on the left end so far: where the lead now sits. */
    laidLeft: number
  }

  let { line, laidLeft }: Props = $props()

  const placed = $derived(layout(line, laidLeft))
  const open = $derived(
    line.length === 0 ? null : [line[0].left, line[line.length - 1].right],
  )
</script>

<div
  class="table"
  role="group"
  aria-label={open
    ? `Line of play, ${line.length} ${line.length === 1 ? 'tile' : 'tiles'}: ${line.map((l) => show([l.left, l.right])).join(', ')}. Left end ${open[0]}, right end ${open[1]}.`
    : 'Line of play, empty'}
  style:--columns={TABLE_COLUMNS}
  style:--rows={TABLE_ROWS}
>
  {#if !open}
    <p class="empty">The table is empty: the leader sets down any tile.</p>
  {/if}
  {#each placed as spot (tileKey(spot.laid.tile))}
    {@const double = isDouble(spot.laid.tile)}
    {@const halves = spot.reversed
      ? [spot.laid.right, spot.laid.left]
      : [spot.laid.left, spot.laid.right]}
    <span
      class="tile laid"
      class:double
      aria-hidden="true"
      style:grid-row={spot.row}
      style:grid-column={spot.column}
    >
      <TileFace
        a={halves[0]}
        b={halves[1]}
        turned={!double}
        split={double ? 'top' : 'left'}
      />
    </span>
  {/each}
</div>

<style>
  .table {
    position: relative;
    display: grid;
    /* Both axes explicit, so the slots are fixed before any tile lands and
       nothing moves as the line grows. */
    grid-template-columns: repeat(var(--columns), 1fr);
    grid-template-rows: repeat(var(--rows), 1fr);
    box-sizing: border-box;
    width: var(--board);
    /* A little under the doc's two thirds: at 3:2 the Play screen fit the
       400x600 minimum with under 2px to spare. */
    aspect-ratio: 8 / 5;
    padding: 4px;
    border: 2px solid var(--game-grid);
    border-radius: 8px;
    /* Felt: a deep wash of the O colour over the board, readable in both
       palettes because the tiles keep their own --game-bg face. */
    background: color-mix(in srgb, var(--game-o) 30%, var(--game-bg));
  }

  .empty {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 0;
    padding: 16px;
    font-size: 0.875rem;
    text-align: center;
  }

  .tile {
    display: grid;
    box-sizing: border-box;
    border: 1px solid var(--game-grid);
    background: var(--game-bg);
    color: var(--game-text);
    padding: 0;
    min-width: 0;
    min-height: 0;
  }

  .tile.laid {
    grid-template-columns: 1fr 1fr;
    grid-template-rows: 1fr;
    align-self: center;
    justify-self: center;
    width: 92%;
    aspect-ratio: 2;
    border-radius: 4px;
  }

  /* A double lies crosswise: across the line rather than along it. */
  .tile.laid.double {
    grid-template-columns: 1fr;
    grid-template-rows: 1fr 1fr;
    width: auto;
    height: 80%;
    aspect-ratio: 0.5;
  }
</style>
