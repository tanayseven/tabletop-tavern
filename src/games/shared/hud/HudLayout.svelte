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
    column = 420,
    above,
    actions,
    surface,
    below,
  }: {
    stats: Stat[]
    boardWidth?: string
    /** The widest the board is ever drawn, in px: more for a card table. */
    column?: number
    above?: Snippet
    actions?: Snippet
    /** The board itself. */
    surface: Snippet
    below?: Snippet
  } = $props()

  const GAP = 16
  const TILES = 116

  // Measured rather than a container query: those can't read a custom
  // property, so every column width would need its own copy of the rules. The
  // effect runs before the first paint, so nothing jumps. Without
  // ResizeObserver (jsdom, old webviews) the first measurement stands.
  let frame = $state<HTMLElement | null>(null)
  let width = $state(0)
  $effect(() => {
    const el = frame
    if (!el) return
    const measure = () => (width = el.clientWidth)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  })
  const beside = $derived(width >= column + GAP + TILES)

  // How far a board narrower than its column stands off its right edge. A
  // percentage would resolve against the tiles here, not the board, and such a
  // board fills its column anyway.
  const inset = $derived(
    boardWidth.includes('%')
      ? '0px'
      : `calc((min(var(--hud-board), ${column}px) - ${column}px) / 2)`,
  )
</script>

<div class="frame" bind:this={frame}>
  <div
    class="layout"
    class:beside
    class:bare={!actions}
    style:--hud-board={boardWidth}
    style:--inset={inset}
    style:--column={`${column}px`}
    style:--tiles={`${TILES}px`}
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
    width: 100%;
  }

  .layout {
    --hud-row: 56px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--hud-gap, var(--pad-btn));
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
     negative margin then keeps the tiles next to the board itself. */
  .beside {
    --hud-row: 0px;
    display: grid;
    grid-template-columns: var(--column) var(--tiles);
    column-gap: 16px;
    justify-content: center;
    justify-items: center;
  }

  .beside .bar {
    display: contents;
  }

  .beside .hud {
    flex-direction: column;
    align-self: start;
    width: var(--tiles);
    /* Not centred like the rest of the grid, or only half the inset counts. */
    justify-self: start;
    margin-left: var(--inset);
  }

  .beside .hud > :global(.tile) {
    flex: none;
  }
</style>
