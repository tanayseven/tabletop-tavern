<script lang="ts">
  import type { Snippet } from 'svelte'
  import StatTile from './StatTile.svelte'
  import type { Stat } from './stat'

  /**
   * A game's play screen with its stats: to the right of the board when both
   * fit, otherwise in a row directly above it, shared with the toolbar.
   *
   * `boardWidth` is the CSS width the game draws its board at. It is also
   * published as `--hud-board`, and may use `--hud-row`: the height the tiles
   * take above the board, which is 0px when they sit beside it.
   */
  let {
    stats,
    boardWidth = 'min(90vw, 55vh, 420px)',
    wide = false,
    above,
    actions,
    surface,
    below,
  }: {
    stats: Stat[]
    boardWidth?: string
    /** A card table up to 682px across, rather than a 420px board. */
    wide?: boolean
    above?: Snippet
    actions?: Snippet
    /** The board itself. */
    surface: Snippet
    below?: Snippet
  } = $props()
</script>

<div class="frame">
  <div
    class="layout"
    class:wide
    class:bare={!actions}
    style:--hud-board={boardWidth}
  >
    <div class="above">{@render above?.()}</div>
    <div class="bar">
      <div class="hud" role="group" aria-label="Game stats">
        {#each stats as stat, index (index)}
          <StatTile {stat} />
        {/each}
      </div>
      {#if actions}
        <div class="actions toolbar">{@render actions()}</div>
      {/if}
    </div>
    <div class="board-slot">{@render surface()}</div>
    <div class="below">{@render below?.()}</div>
  </div>
</div>

<style>
  .frame {
    container-type: inline-size;
    width: 100%;
  }

  .layout {
    --hud-row: 56px;
    --column: 420px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--hud-gap, var(--pad-btn));
  }

  .wide {
    --column: 682px;
  }

  .above,
  .below,
  .board-slot {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: inherit;
    width: 100%;
    min-width: 0;
  }

  .bar {
    display: flex;
    align-items: center;
    gap: 6px;
    width: var(--hud-board);
    max-width: var(--column);
  }

  .hud {
    display: flex;
    flex: 1 1 0;
    justify-content: var(--hud-justify, center);
    min-width: 0;
    gap: 6px;
  }

  .bar:has(.actions) {
    --hud-justify: flex-start;
  }

  .actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }

  @media (max-height: 700px) {
    .layout {
      --hud-row: 40px;
    }
  }

  /* Where each part goes once the layout below becomes a grid; ignored while
     it is a flex column. */
  .above {
    grid-area: 1 / 1;
  }

  .actions {
    grid-area: 2 / 1;
  }

  .board-slot {
    grid-area: 3 / 1;
  }

  .below {
    grid-area: 4 / 1;
  }

  .hud {
    grid-area: 3 / 2;
  }

  /* No toolbar: close up the row it would have had, and its gap. */
  .bare .above {
    grid-row: 1 / 3;
  }

  /* Beside the board. The column has a fixed width rather than the board's,
     so messages keep their room when a short window shrinks the board; the
     negative margin then keeps the tiles next to the board itself. Container
     queries can't read custom properties, so each width is the column plus a
     16px gap and the 116px tiles, written out once per column width. */
  @container (min-width: 552px) {
    .layout:not(.wide) {
      --hud-row: 0px;
      display: grid;
      grid-template-columns: var(--column) 116px;
      column-gap: 16px;
      justify-content: center;
      justify-items: center;
    }

    .layout:not(.wide) .bar {
      display: contents;
    }

    .layout:not(.wide) .hud {
      flex-direction: column;
      align-self: start;
      width: 116px;
      margin-left: calc(
        (min(var(--hud-board), var(--column)) - var(--column)) / 2
      );
    }

    .layout:not(.wide) .hud > :global(.tile) {
      flex: none;
    }
  }

  @container (min-width: 814px) {
    .layout.wide {
      --hud-row: 0px;
      display: grid;
      grid-template-columns: var(--column) 116px;
      column-gap: 16px;
      justify-content: center;
      justify-items: center;
    }

    .layout.wide .bar {
      display: contents;
    }

    .layout.wide .hud {
      flex-direction: column;
      align-self: start;
      width: 116px;
    }

    .layout.wide .hud > :global(.tile) {
      flex: none;
    }
  }
</style>
