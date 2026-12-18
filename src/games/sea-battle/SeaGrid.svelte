<!--
  One 10x10 sea with its row and column headers, shared by the local screen
  and the online one. It only draws what it is given: each caller decides
  what every cell shows, so a secret it hasn't got can't leak through here.

  The main board is a set of buttons and one Tab stop -- only the focused
  cell carries tabindex 0 -- and the arrow keys move within it. The small
  board is only looked at, never tapped.
-->
<script module lang="ts">
  import type { Mark } from './game'

  export type Look =
    'empty' | 'ship' | 'miss' | 'hit' | 'sunk' | 'water' | 'unfound'

  export interface CellView {
    look: Look
    label: string
  }

  export const GLYPH: Record<Look, string> = {
    empty: '',
    ship: '■',
    miss: '•',
    hit: '✕',
    sunk: '✖',
    water: '~',
    unfound: '○',
  }

  export const WORD: Record<Mark, string> = {
    untried: 'untried',
    miss: 'miss',
    hit: 'hit',
    sunk: 'sunk ship',
    water: 'water beside a sunk ship',
  }

  /** A shot mark as it looks on either grid. */
  export function markLook(mark: Mark): Look {
    return mark === 'untried' ? 'empty' : mark
  }
</script>

<script lang="ts">
  import { CELL_COUNT, columnOf, rowOf, SIZE } from './fleet'

  let {
    cells,
    label,
    size = 'main',
    focusIndex = $bindable(0),
    actionable = () => false,
    oncell = () => {},
    onkey = () => {},
  }: {
    /** What each of the hundred cells shows, row by row. */
    cells: readonly CellView[]
    label: string
    size?: 'main' | 'small'
    /** The main board's one Tab stop: the cell the arrow keys move from. */
    focusIndex?: number
    /** Whether clicking a cell could do anything right now. */
    actionable?: (cell: number) => boolean
    oncell?: (cell: number) => void
    /** Keys the board itself doesn't use, such as R to rotate. */
    onkey?: (event: KeyboardEvent) => void
  } = $props()

  const ROW_LETTERS = 'ABCDEFGHIJ'
  const CELLS = Array.from({ length: CELL_COUNT }, (_, index) => index)
  /** Row or column numbers 0–9, for the header labels. */
  const AXIS = Array.from({ length: SIZE }, (_, index) => index)

  let boardEl = $state<HTMLElement | null>(null)

  function moveFocus(cell: number) {
    focusIndex = cell
    boardEl?.querySelectorAll<HTMLButtonElement>('.cell')[cell]?.focus()
  }

  function keyDown(event: KeyboardEvent) {
    const steps: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    }
    const move = steps[event.key]
    if (move) {
      event.preventDefault()
      const r = rowOf(focusIndex) + move[0]
      const c = columnOf(focusIndex) + move[1]
      if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) moveFocus(r * SIZE + c)
      return
    }
    // Enter and Space need no handler: they click the focused button.
    onkey(event)
  }

  function click(cell: number) {
    focusIndex = cell
    oncell(cell)
  }
</script>

{#snippet headers()}
  <span class="corner" aria-hidden="true"></span>
  {#each AXIS as c (c)}
    <span class="head" aria-hidden="true" style:grid-area={`1 / ${c + 2}`}
      >{c + 1}</span
    >
  {/each}
  {#each AXIS as r (r)}
    <span class="head" aria-hidden="true" style:grid-area={`${r + 2} / 1`}
      >{ROW_LETTERS[r]}</span
    >
  {/each}
{/snippet}

{#if size === 'main'}
  <!-- `group` rather than `grid`, as in Minesweeper: the cells are plain
       buttons in one flat list, which ARIA's grid/row/gridcell model
       doesn't describe. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="board main"
    role="group"
    aria-label={label}
    bind:this={boardEl}
    onkeydown={keyDown}
  >
    {@render headers()}
    {#each CELLS as cell (cell)}
      {@const view = cells[cell]}
      <button
        class="cell {view.look}"
        style:grid-area={`${rowOf(cell) + 2} / ${columnOf(cell) + 2}`}
        tabindex={cell === focusIndex ? 0 : -1}
        aria-label={view.label}
        aria-disabled={!actionable(cell)}
        onclick={() => click(cell)}
        onfocus={() => (focusIndex = cell)}>{GLYPH[view.look]}</button
      >
    {/each}
  </div>
{:else}
  <div class="board small" role="group" aria-label={label}>
    {@render headers()}
    {#each CELLS as cell (cell)}
      {@const view = cells[cell]}
      <span
        class="cell {view.look}"
        role="img"
        style:grid-area={`${rowOf(cell) + 2} / ${columnOf(cell) + 2}`}
        aria-label={view.label}>{GLYPH[view.look]}</span
      >
    {/each}
  </div>
{/if}

<style>
  .board {
    display: grid;
    /* Eleven tracks each way: a header row and column, then the sea. Both
       axes are explicit and every track may shrink below its content, so a
       mark landing never resizes a row or column. */
    grid-template-columns: repeat(11, minmax(0, 1fr));
    grid-template-rows: repeat(11, minmax(0, 1fr));
    gap: 1px;
    aspect-ratio: 1;
    /* The glyphs size from the board, not the window. */
    container-type: inline-size;
  }

  /* The shared rule, also capped by the height left after the header, status,
     tally and endgame rows: with a wider system font (Linux's DejaVu Sans)
     the tally wraps and the shared rule alone overflowed 400x600. */
  .board.main {
    width: min(90vw, 55vh, 420px, calc(100vh - 285px));
  }

  /* Only looked at, never tapped: a quarter of the window height. */
  .board.small {
    width: min(25vh, 90vw);
  }

  .head,
  .corner {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    font-size: calc(100cqw / 11 * 0.42);
    color: var(--text-muted);
  }

  .corner {
    grid-area: 1 / 1;
  }

  .cell {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 0;
    padding: 0;
    overflow: hidden;
    border: none;
    /* The grid lines: each cell's shadow spills one pixel into the gaps
       around it. A shadow takes no layout space, so the tracks stay equal. */
    --line: 0 0 0 1px var(--game-grid);
    box-shadow: var(--line);
    background: var(--game-bg);
    color: var(--game-text);
    font-size: calc(100cqw / 11 * 0.6);
    line-height: 1;
    transition: background-color 120ms ease;
  }

  button.cell {
    cursor: pointer;
  }

  button.cell[aria-disabled='true'] {
    cursor: default;
  }

  .cell:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }

  /* Each result has its own symbol as well as its own colour, so nothing is
     told by colour alone. */
  .cell.ship {
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    color: var(--game-o);
  }

  .cell.miss {
    color: var(--text-muted);
  }

  .cell.hit {
    color: var(--game-x);
  }

  .cell.sunk {
    background: color-mix(in srgb, var(--game-x) 18%, var(--game-bg));
    color: var(--game-x);
    /* Sunk ships are outlined as well as marked. */
    box-shadow:
      var(--line),
      inset 0 0 0 2px var(--game-x);
  }

  .cell.water {
    background: color-mix(in srgb, var(--game-o) 10%, var(--game-bg));
    color: var(--game-o);
  }

  .cell.unfound {
    color: var(--game-o);
    box-shadow:
      var(--line),
      inset 0 0 0 2px var(--game-o);
  }

  @media (prefers-reduced-motion: reduce) {
    .cell {
      transition: none;
    }
  }
</style>
