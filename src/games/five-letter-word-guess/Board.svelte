<!--
  The puzzle itself: the status line, the guess grid and the on-screen
  keyboard. Shared by the local screen and the online one, which differ only
  in where the game comes from and what a key press does.
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import {
    describeTile,
    keyMarks,
    MARK_SYMBOLS,
    MARK_WORDS,
    MAX_GUESSES,
    tileAt,
    WORD_LENGTH,
    type Game,
    type StatusParts,
  } from './game'
  import type { History } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import type { Stat } from '../shared/hud/stat'

  let {
    game,
    status,
    onpress,
    locked = false,
    gridEl = $bindable(),
    stats,
    history,
    endgame,
  }: {
    game: Game
    /** The status line's text; the screen decides when to blank it. */
    status: string | StatusParts
    onpress: (key: string) => void
    /** Keys can't be pressed, as when watching someone else's board. */
    locked?: boolean
    gridEl?: HTMLElement
    /** Drawn as tiles by the grid, where the screen has a HUD. */
    stats?: Stat[]
    /** Listed with the tile, where the screen keeps one. */
    history?: History
    /** Sits under the keyboard. */
    endgame?: Snippet
  } = $props()

  const ROWS = Array.from({ length: MAX_GUESSES }, (_, i) => i)
  const COLUMNS = Array.from({ length: WORD_LENGTH }, (_, i) => i)

  /**
   * The on-screen keyboard, row by row. `null` is a half-key spacer: the
   * keyboard is one grid of twenty half-key columns, so the middle row sits
   * indented by half a key and Enter and Back are a key and a half wide.
   */
  const KEY_ROWS: readonly (readonly (string | null)[])[] = [
    [...'qwertyuiop'],
    [null, ...'asdfghjkl', null],
    ['enter', ...'zxcvbnm', 'back'],
  ]

  /** The guess grid's height; the tiles above it take their share. */
  const GRID_HEIGHT =
    'min(40vh, 100vh - 400px - var(--hud-row, 0px), 504px, 108vw)'
  /** Five tiles of the six-tile height, and their four gaps. */
  const boardWidth = `calc((${GRID_HEIGHT} - 25px) * 5 / 6 + 20px)`

  /**
   * In a short, narrow window a tile above the grid would cost the guesses a
   * fifth of their height, while the grid is narrow enough to leave room
   * beside it. So the tile goes there, and the status and keyboard keep the
   * full width outside that pairing.
   */
  let innerWidth = $state(0)
  let innerHeight = $state(0)
  const short = $derived(
    innerHeight > 0 && innerHeight <= 700 && innerWidth < 584,
  )
  /** `boardWidth` as a number, for a tile beside the grid. */
  const gridWidth = $derived(
    Math.ceil(
      ((Math.min(innerHeight * 0.4, innerHeight - 400, 504, innerWidth * 1.08) -
        25) *
        5) /
        6 +
        20,
    ),
  )

  const marks = $derived(keyMarks(game))

  /**
   * Keeps a mouse or touch press from focusing the on-screen key, so a
   * physical Enter afterwards submits the row rather than re-pressing that
   * key. Keyboard users still reach the keys with Tab.
   */
  function keepFocus(event: MouseEvent) {
    event.preventDefault()
  }

  function keyLabel(key: string): string {
    if (key === 'enter') return 'Enter'
    if (key === 'back') return 'Back'
    const mark = marks.get(key)
    return mark
      ? `${key.toUpperCase()}, ${MARK_WORDS[mark]}`
      : key.toUpperCase()
  }
</script>

<svelte:window bind:innerWidth bind:innerHeight />

<!-- `display: contents`, so the parts sit straight in the screen's column. -->
<div class="board">
  {#snippet above()}
    <!-- The only live region: each result is heard here once, and the tiles
       and keys carry their own labels for anyone exploring them. -->
    <p class="status" aria-live="polite">
      {#if typeof status === 'string'}{status}{:else}<span class="sr-only"
          >{status.before}</span
        >{status.note}<span class="sr-only">{status.after}</span>{/if}
    </p>
  {/snippet}

  {#snippet surface()}
    <!-- tabindex -1 lets Play Again park focus here. -->
    <div
      class="grid"
      role="group"
      aria-label="Guesses"
      style:--grid-height={GRID_HEIGHT}
      tabindex="-1"
      bind:this={gridEl}
    >
      {#each ROWS as row (row)}
        {#each COLUMNS as column (column)}
          {@const tile = tileAt(game, row, column)}
          <div
            class="tile {tile.mark ?? ''}"
            class:typed={tile.letter !== '' && tile.mark === null}
            role="img"
            aria-label={describeTile(game, row, column)}
          >
            <span aria-hidden="true">{tile.letter.toUpperCase()}</span>
            {#if tile.mark}
              <!-- In the corner and absolutely positioned, so the symbol
                 never takes part in sizing the tile. -->
              <span class="symbol" aria-hidden="true"
                >{MARK_SYMBOLS[tile.mark]}</span
              >
            {/if}
          </div>
        {/each}
      {/each}
    </div>
  {/snippet}

  {#snippet below()}
    <div class="keyboard" role="group" aria-label="Keyboard">
      {#each KEY_ROWS as keys, r (r)}
        {#each keys as key, k (k)}
          {#if key === null}
            <span class="spacer" aria-hidden="true"></span>
          {:else}
            {@const mark = marks.get(key)}
            <!-- Every key stays pressable whatever its mark. -->
            <button
              class="key {mark ?? ''}"
              class:wide-key={key.length > 1}
              aria-label={keyLabel(key)}
              disabled={locked}
              onmousedown={keepFocus}
              onclick={() => onpress(key)}
            >
              <span aria-hidden="true"
                >{key.length > 1 ? keyLabel(key) : key.toUpperCase()}</span
              >
              {#if mark}
                <span class="symbol" aria-hidden="true"
                  >{MARK_SYMBOLS[mark]}</span
                >
              {/if}
            </button>
          {/if}
        {/each}
      {/each}
    </div>
    {@render endgame?.()}
  {/snippet}

  {#if stats && short}
    {@render above()}
    <HudLayout {stats} {history} {boardWidth} column={gridWidth} {surface} />
    {@render below()}
  {:else if stats}
    <HudLayout {stats} {history} {boardWidth} {above} {surface} {below} />
  {:else}
    {@render above()}
    {@render surface()}
    {@render below()}
  {/if}
</div>

<style>
  .board {
    /* This game departs from the shared square-board rule, as its design doc
       says: the screen is two stacked parts, and the keyboard needs height of
       its own. The guess grid takes at most 40% of the window height, and
       never more than the shared 420px cap across. The `100vh - 400px` term
       only bites near the 400x600 minimum, where it keeps the header, status,
       grid, keyboard and end-game row on one screen without scrolling. */
    --tile-gap: 5px;
    /* The keyboard takes the full shared board width. */
    --keyboard-width: min(90vw, 420px);
    display: contents;
  }

  /* A guess read out letter by letter is long, so the line is smaller than
     the other games' and reserves three lines: the column must not grow when
     a long readout replaces a short prompt. */
  .status {
    margin: 0;
    width: var(--keyboard-width);
    font-size: 0.875rem;
    line-height: 1.3;
    min-height: calc(3 * 1.3em);
    text-align: center;
  }

  .grid {
    /* Here rather than on `.board`: it needs the HUD's `--hud-row`, which
       is only known inside the layout. */
    --tile: calc((var(--grid-height) - 5 * var(--tile-gap)) / 6);
    display: grid;
    /* Both axes, so a row never grows when its letters arrive. */
    grid-template-columns: repeat(5, 1fr);
    grid-template-rows: repeat(6, 1fr);
    gap: var(--tile-gap);
    height: var(--grid-height);
    width: calc(5 * var(--tile) + 4 * var(--tile-gap));
  }

  /* Focus is only parked here by Play Again; nothing in it is focusable. */
  .grid:focus {
    outline: none;
  }

  .tile,
  .key {
    position: relative;
    /* A grid item won't shrink below its content by default. */
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    font-weight: 700;
    transition: background-color 120ms ease;
  }

  .tile {
    background: var(--game-bg);
    color: var(--game-text);
    box-shadow: inset 0 0 0 2px
      color-mix(in srgb, var(--game-grid) 30%, var(--game-bg));
    /* Sized with the tile, not the window, so the letter tracks its square. */
    font-size: calc(var(--tile) * 0.55);
  }

  .tile.typed {
    box-shadow: inset 0 0 0 2px var(--game-grid);
  }

  /* The three results. Each is a fill of the element's own colour -- never an
     opacity fade -- so it reads the same over either palette. Letters sit in
     --game-bg on all three, which is light on dark in the light palette and
     dark on light in the dark one; the symbol carries the result again for
     anyone who cannot separate the fills. */
  .right {
    background: var(--game-o);
    color: var(--game-bg);
  }

  .elsewhere {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 80%,
      var(--game-grid)
    );
    color: var(--game-bg);
  }

  .absent {
    background: color-mix(in srgb, var(--game-grid) 70%, var(--game-bg));
    color: var(--game-bg);
  }

  .tile.right,
  .tile.elsewhere,
  .tile.absent {
    box-shadow: none;
  }

  .symbol {
    position: absolute;
    top: 2px;
    right: 3px;
    font-size: max(9px, calc(var(--tile) * 0.22));
    font-weight: 400;
    line-height: 1;
    pointer-events: none;
  }

  .keyboard {
    display: grid;
    /* Twenty half-key columns and three fixed rows: both axes set, so a key
       never resizes when its mark arrives. */
    grid-template-columns: repeat(20, 1fr);
    grid-template-rows: repeat(3, 42px);
    gap: 6px 4px;
    width: var(--keyboard-width);
  }

  .spacer {
    grid-column: span 1;
  }

  .key {
    grid-column: span 2;
    padding: 0;
    border: none;
    border-radius: 4px;
    background: color-mix(in srgb, var(--game-grid) 15%, var(--game-bg));
    color: var(--game-text);
    font-size: 1rem;
    cursor: pointer;
  }

  .key:disabled {
    cursor: default;
  }

  .key.wide-key {
    grid-column: span 3;
    font-size: 0.75rem;
  }

  .key.right,
  .key.elsewhere,
  .key.absent {
    color: var(--game-bg);
  }

  .key.right {
    background: var(--game-o);
  }

  .key.elsewhere {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 80%,
      var(--game-grid)
    );
  }

  .key.absent {
    background: color-mix(in srgb, var(--game-grid) 70%, var(--game-bg));
  }

  .key .symbol {
    font-size: 9px;
  }

  .key:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  /* Decoration only, and only where hover exists. */
  @media (hover: hover) and (pointer: fine) {
    .key:not(:disabled):hover {
      box-shadow: inset 0 0 0 2px var(--game-grid);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tile,
    .key {
      transition: none;
    }
  }
</style>
