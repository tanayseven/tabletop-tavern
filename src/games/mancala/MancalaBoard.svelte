<!--
  The board on its own: two rows of pits and a store at each end, with the
  row captions. Shared by the hot-seat and computer game and the online one,
  which differ only in who may sow and how holes are described.
-->
<script lang="ts">
  import {
    pitNumber,
    pitsOf,
    store,
    storeOf,
    type Game,
    type Side,
  } from './game'

  let {
    game,
    canPlay,
    pitLabel,
    storeLabel,
    storeName,
    rowLabel,
    onsow,
  }: {
    game: Game
    canPlay: (hole: number) => boolean
    pitLabel: (hole: number) => string
    storeLabel: (side: Side) => string
    /** The short tag drawn on each store. */
    storeName: (side: Side) => string
    rowLabel: (side: Side) => string
    onsow: (hole: number) => void
  } = $props()

  const last = $derived(game.lastMove)

  /** Screen order: the top row runs right to left, so pit 6 comes first. */
  const topRow = [...pitsOf('top')].reverse()
  const bottomRow = pitsOf('bottom')
</script>

<div class="table">
  <p class="row-label">{rowLabel('top')}</p>

  <div class="board" role="group" aria-label="Mancala board">
    {#each [{ side: 'top' as Side, column: 1 }, { side: 'bottom' as Side, column: 8 }] as { side, column } (side)}
      <div
        class="hole store"
        class:top={side === 'top'}
        class:bottom={side === 'bottom'}
        class:last={last?.last === storeOf(side)}
        style:grid-column={column}
        role="img"
        aria-label={storeLabel(side)}
      >
        <span class="tag" aria-hidden="true">{storeName(side)}</span>
        <span class="count" aria-hidden="true">{store(game, side)}</span>
        {#if last?.last === storeOf(side)}
          <span class="marker" aria-hidden="true"></span>
        {/if}
      </div>
    {/each}

    {#each [{ row: 1, holes: topRow }, { row: 2, holes: bottomRow }] as { row, holes } (row)}
      {#each holes as hole, index (hole)}
        <button
          class="hole pit"
          class:top={row === 1}
          class:bottom={row === 2}
          class:playable={canPlay(hole)}
          class:last={last?.last === hole}
          style:grid-row={row}
          style:grid-column={index + 2}
          aria-disabled={!canPlay(hole)}
          aria-label={pitLabel(hole)}
          onclick={() => onsow(hole)}
        >
          <span class="tag" aria-hidden="true">{pitNumber(hole)}</span>
          <span class="count" aria-hidden="true">{game.holes[hole]}</span>
          {#if last?.last === hole}
            <span class="marker" aria-hidden="true"></span>
          {/if}
        </button>
      {/each}
    {/each}
  </div>

  <p class="row-label">{rowLabel('bottom')}</p>
</div>

<style>
  .table {
    /* The shared sizing rule; the local screen sets the same value on its
       column, so its status line can match it. */
    --board-size: min(90vw, 55vh, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }

  .row-label {
    margin: 0;
    font-size: 0.875rem;
    color: var(--text-muted);
    text-align: center;
  }

  /* The shared sizing rule sets the width; the board is eight columns (store,
     six pits, store) by two rows, about three and a third times as wide as it
     is tall -- roughly 420x126 in the default window and 330x99 at 400x600. */
  .board {
    display: grid;
    /* Both axes, so a pit's track never depends on what it holds. */
    grid-template-columns: repeat(8, 1fr);
    grid-template-rows: repeat(2, 1fr);
    gap: 4px;
    padding: 6px;
    width: var(--board-size);
    aspect-ratio: 10 / 3;
    background: var(--game-grid);
    border-radius: 12px;
  }

  /* A grid item defaults to min-width/min-height: auto and refuses to shrink
     below its content; every hole opts out so a two-digit count never widens
     a track. */
  .hole {
    position: relative;
    min-width: 0;
    min-height: 0;
    display: grid;
    place-items: center;
    padding: 0;
    border: none;
    border-radius: 999px;
    background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
    color: var(--game-text);
    font: inherit;
    line-height: 1;
    transition: background-color 120ms ease;
  }

  .store {
    grid-row: 1 / span 2;
    border-radius: 999px;
    background: color-mix(in srgb, var(--game-grid) 22%, var(--game-bg));
  }

  /* Sized for two digits from the start (counts run 0-48), and derived from
     the board so it tracks the pit at every size. */
  .count {
    font-size: calc(var(--board-size) / 17);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  /* The pit number and the store's owner are laid over the hole rather than
     sized into it, so they never take part in sizing the tracks. */
  .tag {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    font-size: calc(var(--board-size) / 42);
    color: color-mix(in srgb, var(--game-text) 65%, var(--game-bg));
    pointer-events: none;
  }

  .pit.top .tag,
  .store .tag {
    top: 3px;
  }

  .pit.bottom .tag {
    bottom: 3px;
  }

  .pit {
    cursor: default;
    box-shadow: inset 0 0 0 1px
      color-mix(in srgb, var(--game-grid) 35%, var(--game-bg));
  }

  /* "Can be played" is carried by a thicker outline, not by colour alone, and
     by each pit's accessible name. */
  .pit.playable {
    cursor: pointer;
    box-shadow: inset 0 0 0 3px var(--game-text);
  }

  .pit.playable:hover {
    background: color-mix(in srgb, var(--game-grid) 20%, var(--game-bg));
  }

  .pit:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: 1px;
  }

  /* Where the last seed landed: a tint, and a diamond as well, so the signal
     does not rest on colour. Both are the element's own colour rather than an
     opacity fade, which would read differently in the two palettes. */
  .hole.last {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 30%,
      var(--game-bg)
    );
  }

  .marker {
    position: absolute;
    /* Small and tucked against the rim, so it clears a two-digit count at
       every size instead of sitting on top of it. */
    width: calc(var(--board-size) / 60);
    height: calc(var(--board-size) / 60);
    background: var(--game-win-highlight);
    box-shadow: 0 0 0 1px var(--game-grid);
    transform: rotate(45deg);
    pointer-events: none;
  }

  .pit.top .marker,
  .store .marker {
    bottom: 3px;
  }

  .pit.bottom .marker {
    top: 3px;
  }

  @media (prefers-reduced-motion: reduce) {
    .hole {
      transition: none;
    }
  }
</style>
