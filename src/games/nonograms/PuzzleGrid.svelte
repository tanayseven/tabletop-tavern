<!--
  The puzzle square on its own -- column clues, row clues and cells -- shared
  by the local puzzle and the online one. Clicking a cell or pressing a mark
  key asks the screen to apply that mark; the arrow keys move the selection.
  What a mark does to the game is the screen's business, not the grid's.
  The screen sets --board-size; the grid fills it.
-->
<script lang="ts">
  import {
    commandForKey,
    describeCell,
    describeClue,
    guideAfter,
    lineStates,
    move,
    type Action,
    type Game,
    type Tool,
  } from './game'

  let {
    game,
    tool,
    selected = $bindable(0),
    locked = false,
    onmark,
  }: {
    game: Game
    /** What a click or Space/Enter on a cell applies. */
    tool: Tool
    /** The grid's single tab stop, and the tinted cross. */
    selected?: number
    /** Solved, or only watching: the grid takes no marks. */
    locked?: boolean
    onmark: (cell: number, action: Action) => void
  } = $props()

  /**
   * Clue digits as a share of the whole square, per grid size: each is the
   * largest that still fits that size's longest possible clue (three, four
   * and five numbers, plus the over-full "!") in the band, which works out at
   * about 12px for Hard at the 400x600 minimum -- the smallest the doc
   * accepts.
   */
  const CLUE_SCALE: Record<number, number> = { 5: 0.055, 8: 0.045, 10: 0.036 }

  const cellEls: HTMLButtonElement[] = []

  const size = $derived(game.puzzle.size)
  const lines = $derived(lineStates(game))
  const selectedRow = $derived(Math.floor(selected / size))
  const selectedColumn = $derived(selected % size)

  /** Puts focus on the selected cell, for a screen that just replaced it. */
  export function focusSelected() {
    cellEls[selected]?.focus()
  }

  function apply(cell: number, action: Action) {
    selected = cell
    onmark(cell, action)
  }

  function onkeydown(event: KeyboardEvent) {
    if (locked || event.ctrlKey || event.metaKey || event.altKey) return
    const command = commandForKey(event.key)
    if (!command) return
    event.preventDefault()
    if (command.kind === 'move') {
      selected = move(selected, command.direction, size)
      cellEls[selected]?.focus()
    } else {
      apply(selected, command.action)
    }
  }
</script>

<!-- Three grids inside one square: column clues across the top, row clues
     down the left, cells in the rest. Every one sets both axes, so no track
     is content-sized and nothing resizes when a mark lands. -->
<div
  class="puzzle"
  class:locked
  style:--n={size}
  style:--clue-scale={CLUE_SCALE[size] ?? 0.036}
>
  <div class="clues columns" role="group" aria-label="Column clues">
    {#each game.puzzle.columns as clue, c (c)}
      {@const state = lines.columns[c]}
      <div
        class="clue"
        class:matched={state === 'matched'}
        class:over={state === 'over'}
        class:tinted={!locked && c === selectedColumn}
        role="img"
        aria-label={describeClue('column', c, clue, state)}
      >
        {#if state === 'over'}<span class="warn">!</span>{/if}
        {#each clue as run, k (k)}<span>{run}</span>{/each}
      </div>
    {/each}
  </div>

  <div class="clues rows" role="group" aria-label="Row clues">
    {#each game.puzzle.rows as clue, r (r)}
      {@const state = lines.rows[r]}
      <div
        class="clue"
        class:matched={state === 'matched'}
        class:over={state === 'over'}
        class:tinted={!locked && r === selectedRow}
        role="img"
        aria-label={describeClue('row', r, clue, state)}
      >
        {#if state === 'over'}<span class="warn">!</span>{/if}
        {#each clue as run, k (k)}<span>{run}</span>{/each}
      </div>
    {/each}
  </div>

  <!-- `group`, not `grid`: ARIA's grid wants row elements this layout has
       no use for. Each cell names its own row and column instead. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="cells" role="group" aria-label="Nonograms grid" {onkeydown}>
    {#each game.marks as cellMark, cell (cell)}
      {@const r = Math.floor(cell / size)}
      {@const c = cell % size}
      <button
        bind:this={cellEls[cell]}
        class="cell"
        class:shaded={cellMark === 'shaded'}
        class:tinted={!locked && (r === selectedRow || c === selectedColumn)}
        class:selected={!locked && cell === selected}
        class:guide-right={guideAfter(size, c)}
        class:guide-below={guideAfter(size, r)}
        tabindex={cell === selected ? 0 : -1}
        aria-label={describeCell(game, cell)}
        aria-disabled={locked}
        onfocus={() => (selected = cell)}
        onclick={() => {
          if (locked) selected = cell
          else apply(cell, tool)
        }}
      >
        {cellMark === 'crossed' ? '×' : ''}
      </button>
    {/each}
  </div>
</div>

<style>
  .puzzle {
    display: grid;
    /* The clue band takes three-tenths of each side at every size. */
    grid-template-columns: 3fr 7fr;
    grid-template-rows: 3fr 7fr;
    gap: 2px;
    width: var(--board-size);
    aspect-ratio: 1;
    --clue-font: calc(var(--board-size) * var(--clue-scale));
  }

  /* A grid item won't shrink below its content by default. */
  .puzzle > *,
  .clue,
  .cell {
    min-width: 0;
    min-height: 0;
  }

  .clues {
    display: grid;
    gap: 1px;
  }

  .columns {
    grid-area: 1 / 2;
    grid-template-columns: repeat(var(--n), 1fr);
    grid-template-rows: 1fr;
    padding-inline: 1px;
  }

  .rows {
    grid-area: 2 / 1;
    grid-template-columns: 1fr;
    grid-template-rows: repeat(var(--n), 1fr);
    padding-block: 1px;
  }

  .clue {
    display: flex;
    gap: 0.15em 0.35em;
    overflow: hidden;
    color: var(--game-text);
    font-size: var(--clue-font);
    font-weight: 600;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
    transition: background-color 120ms ease;
  }

  .columns .clue {
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
    padding-bottom: 0.2em;
  }

  .rows .clue {
    flex-direction: row;
    justify-content: flex-end;
    align-items: center;
    padding-right: 0.35em;
  }

  /* Mixed rather than faded with opacity, so the tint reads the same over the
     light and dark --game-bg. */
  .clue.tinted {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
  }

  /* Struck through as well as faded, so it never rests on colour alone. */
  .clue.matched {
    color: color-mix(in srgb, var(--game-text) 45%, var(--game-bg));
    text-decoration: line-through;
    text-decoration-thickness: 2px;
  }

  /* The warning colour plus a "!" and a wavy underline. */
  .clue.over {
    color: var(--game-x);
    text-decoration: underline wavy;
    text-decoration-thickness: 1px;
    text-underline-offset: 0.15em;
  }

  .warn {
    font-weight: 800;
  }

  .cells {
    grid-area: 2 / 2;
    display: grid;
    grid-template-columns: repeat(var(--n), 1fr);
    grid-template-rows: repeat(var(--n), 1fr);
    /* The grid lines are the container showing through the gaps. */
    gap: 1px;
    padding: 1px;
    background: var(--game-grid);
  }

  .cell {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: color-mix(in srgb, var(--game-text) 70%, var(--game-bg));
    /* Sized from the square, not the window, so the cross tracks its cell. */
    font-size: calc(var(--board-size) * 0.45 / var(--n));
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  /* The heavier guide lines. Borders sit inside the border-box, so the
     tracks stay equal. */
  .cell.guide-right {
    border-right: 2px solid var(--game-grid);
  }

  .cell.guide-below {
    border-bottom: 2px solid var(--game-grid);
  }

  .cell.tinted {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
  }

  /* A solid block, a touch away from the grid lines so neighbours still read
     as separate cells. Listed after the tint, which it outranks. */
  .cell.shaded {
    background: color-mix(in srgb, var(--game-grid) 92%, var(--game-text));
  }

  .cell.selected {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  .cell:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  .locked .cell {
    cursor: default;
  }

  @media (prefers-reduced-motion: reduce) {
    .cell,
    .clue {
      transition: none;
    }
  }
</style>
