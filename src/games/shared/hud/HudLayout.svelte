<script lang="ts">
  import { tick, type Snippet } from 'svelte'
  import { historyChoice } from './history-choice.svelte'
  import type { History } from './history.svelte'
  import HistoryPanel from './HistoryPanel.svelte'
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
    history,
    shortBoard = false,
    above,
    actions,
    surface,
    below,
  }: {
    stats: Stat[]
    boardWidth?: string
    /** The widest the board is ever drawn, in px: more for a card table. */
    column?: number
    /**
     * The log of the game so far. It fills the space under the tiles when they
     * sit beside the board, and otherwise opens over the screen from a button.
     */
    history?: History
    /**
     * The board is too short to stand level with the tiles and a readable log:
     * let the log run on down beside the rows under it.
     */
    shortBoard?: boolean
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

  // Room beyond the tiles' own column widens the log. The column itself stays
  // the same, so the board stands where it does in a game without one.
  const side = $derived(
    TILES +
      Math.max(
        0,
        Math.min(104, Math.floor((width - column - GAP - TILES) / 2)),
      ),
  )

  /** The log opened over the screen, when there is no room beside the board. */
  let sheet = $state(false)
  let bar = $state<HTMLElement | null>(null)

  /** The button just pressed goes away, so focus moves to its opposite. */
  async function swap(change: () => void, next: string) {
    change()
    await tick()
    bar?.querySelector<HTMLElement>(next)?.focus()
  }

  const closeSheet = () => swap(() => (sheet = false), '.open-history')

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !sheet || beside) return
    event.preventDefault()
    void closeSheet()
  }

  // How far a board narrower than its column stands off its right edge. A
  // percentage would resolve against the tiles here, not the board, and such a
  // board fills its column anyway.
  const inset = $derived(
    boardWidth.includes('%')
      ? '0px'
      : `calc((min(var(--hud-board), ${column}px) - ${column}px) / 2)`,
  )
</script>

<svelte:window {onkeydown} />

{#snippet tiles()}
  <div class="hud" role="group" aria-label="Game stats">
    {#each stats as stat, index (index)}
      <StatTile {stat} />
    {/each}
  </div>
{/snippet}

<div class="frame" bind:this={frame}>
  <div
    class="layout"
    class:beside
    class:logged={history !== undefined}
    class:short={shortBoard}
    class:bare={!actions}
    style:--hud-board={boardWidth}
    style:--inset={inset}
    style:--column={`${column}px`}
    style:--tiles={`${TILES}px`}
    style:--side={`${side}px`}
  >
    <div class="above">{@render above?.()}</div>
    <div class="bar" bind:this={bar}>
      {#if history && beside}
        <div class="side">
          {@render tiles()}
          {#if historyChoice.hidden}
            <button
              class="show-history"
              onclick={() => swap(() => historyChoice.set(false), '.hide')}
              >Show history</button
            >
          {:else}
            <HistoryPanel
              {history}
              onhide={() =>
                swap(() => historyChoice.set(true), '.show-history')}
            />
          {/if}
        </div>
      {:else}
        {@render tiles()}
      {/if}
      {#if actions}
        <div class="actions toolbar">{@render actions()}</div>
      {/if}
      {#if history && !beside}
        <button
          class="open-history"
          aria-expanded={sheet}
          onclick={() =>
            sheet ? closeSheet() : swap(() => (sheet = true), '.hide')}
          >History</button
        >
        {#if sheet}
          <div class="sheet">
            <HistoryPanel {history} onhide={closeSheet} />
          </div>
        {/if}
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

  /* The History button takes some of the tiles' width above the board, so the
     turn pointer slims down to stay clear of a full tile's numbers. */
  .logged {
    --pointer-left: 2px;
    --pointer-width: 5px;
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

  /* Tiles with the log under them, down to the bottom of the board. */
  .side {
    grid-area: 3 / 2;
    align-self: stretch;
    justify-self: start;
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: var(--side);
    margin-left: var(--inset);
    /* Beside a narrow board this overlaps the board's column, which comes later
       and would otherwise take the clicks meant for the log. Above every
       layer the boards use themselves (3 at most), below the sheet. */
    position: relative;
    z-index: 4;
  }

  .short .side {
    grid-row: 3 / 5;
  }

  .side .hud {
    flex: none;
    width: 100%;
    margin-left: 0;
  }

  .side .hud > :global(.tile) {
    max-width: none;
  }

  /* `contain` keeps the entries out of the row's height: the board alone sets
     it, however long the log grows. */
  .side > :global(.history) {
    flex: 1 1 0;
    min-height: 96px;
    contain: size;
  }

  .show-history,
  .open-history {
    flex: none;
    padding: 6px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 0.75rem;
    cursor: pointer;
  }

  .show-history:hover,
  .open-history:hover {
    background: var(--btn-hover);
  }

  /* Over the lower part of the window and out of the flow, so opening it
     never resizes or moves the board. */
  .sheet {
    position: fixed;
    z-index: 10;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    justify-content: center;
    height: 45%;
    padding: 0 8px calc(8px + env(safe-area-inset-bottom));
    pointer-events: none;
  }

  .sheet > :global(.history) {
    width: 100%;
    max-width: 480px;
    box-shadow: 0 0 0 1px var(--border);
    pointer-events: auto;
  }

  .sheet :global(ol) {
    font-size: 0.875rem;
  }

  .sheet :global(.name) {
    font-size: 0.75rem;
  }
</style>
