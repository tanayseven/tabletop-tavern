<!--
  The backgammon board: twenty-four points, the two bars and the two trays,
  drawn from `bottom`'s side. Shared by the local screen and the online one.
  It holds only keyboard focus; which checker is selected and where it may go
  are the caller's.
-->
<script lang="ts">
  import { BAR, CHECKERS, OFF, other, type Position, type Side } from './game'

  let {
    position,
    bottom,
    mover,
    selected,
    targets,
    onpress,
    oncancel,
  }: {
    position: Position
    /** The side drawn at the bottom; the points are numbered from it. */
    bottom: Side
    /** The side whose turn it is, or null before the opening roll. */
    mover: Side | null
    /** The selected checker, in the mover's own numbering. */
    selected: number | null
    /** Destinations for the selected checker, with the die each would spend. */
    targets: Partial<Record<number, number>>
    /** A press on a cell the mover owns, in the mover's own numbering. */
    onpress: (index: number) => void
    /** Escape: drop the selection. */
    oncancel: () => void
  } = $props()

  const SIDE_NAME: Record<Side, string> = { light: 'Light', dark: 'Dark' }

  /** Slots for the checkers drawn on one point. */
  const STACK = [0, 1, 2, 3, 4]

  /** Two rows of fourteen: twelve points, a bar and a tray in each. */
  const COLUMNS = 14

  type Cell =
    | { kind: 'point'; label: number }
    | { kind: 'bar'; side: Side }
    | { kind: 'tray'; side: Side }

  /** The one cell in the tab order; the arrow keys move it. */
  let tabStop = $state(0)
  let buttons = $state<HTMLButtonElement[]>([])

  const top = $derived(other(bottom))

  const cells = $derived<Cell[]>([
    ...[13, 14, 15, 16, 17, 18].map(
      (label) => ({ kind: 'point', label }) as const,
    ),
    { kind: 'bar', side: bottom },
    ...[19, 20, 21, 22, 23, 24].map(
      (label) => ({ kind: 'point', label }) as const,
    ),
    { kind: 'tray', side: top },
    ...[12, 11, 10, 9, 8, 7].map(
      (label) => ({ kind: 'point', label }) as const,
    ),
    { kind: 'bar', side: top },
    ...[6, 5, 4, 3, 2, 1].map((label) => ({ kind: 'point', label }) as const),
    { kind: 'tray', side: bottom },
  ])

  /** A cell's index in `side`'s own numbering, or null if it isn't theirs. */
  function ownIndex(cell: Cell, side: Side): number | null {
    if (cell.kind === 'point') {
      return side === bottom ? cell.label : 25 - cell.label
    }
    if (cell.side !== side) return null
    return cell.kind === 'bar' ? BAR : OFF
  }

  function plural(n: number, word: string): string {
    return `${n} ${word}${n === 1 ? '' : 's'}`
  }

  function checkersOn(cell: Cell): { side: Side | null; count: number } {
    if (cell.kind === 'point') {
      const own = position[bottom][cell.label]
      if (own) return { side: bottom, count: own }
      const theirs = position[top][25 - cell.label]
      return { side: theirs ? top : null, count: theirs }
    }
    if (cell.kind === 'bar') {
      return { side: cell.side, count: position[cell.side][BAR] }
    }
    return { side: cell.side, count: position[cell.side][OFF] }
  }

  function isSelected(cell: Cell): boolean {
    return (
      selected !== null &&
      mover !== null &&
      cell.kind !== 'tray' &&
      ownIndex(cell, mover) === selected
    )
  }

  function dieFor(cell: Cell): number | undefined {
    if (mover === null) return undefined
    const index = ownIndex(cell, mover)
    return index === null ? undefined : targets[index]
  }

  function cellLabel(cell: Cell): string {
    const { side, count } = checkersOn(cell)
    const die = dieFor(cell)
    if (cell.kind === 'tray') {
      return (
        `${SIDE_NAME[cell.side]} borne off: ${count} of ${CHECKERS}` +
        (die !== undefined ? `, bear off here with the ${die}` : '')
      )
    }
    const name =
      cell.kind === 'point'
        ? `Point ${cell.label}`
        : `Bar, ${SIDE_NAME[cell.side]}`
    return (
      `${name}: ` +
      (count && side ? plural(count, `${SIDE_NAME[side]} checker`) : 'empty') +
      (isSelected(cell) ? ', selected' : '') +
      (die !== undefined ? `, move here with the ${die}` : '')
    )
  }

  function press(cell: Cell) {
    if (mover === null) return
    const index = ownIndex(cell, mover)
    if (index !== null) onpress(index)
  }

  function onKeydown(event: KeyboardEvent, index: number) {
    const row = Math.floor(index / COLUMNS)
    const column = index % COLUMNS
    let next: number
    switch (event.key) {
      case 'ArrowLeft':
        next = row * COLUMNS + Math.max(0, column - 1)
        break
      case 'ArrowRight':
        next = row * COLUMNS + Math.min(COLUMNS - 1, column + 1)
        break
      case 'ArrowUp':
      case 'ArrowDown':
        next = (1 - row) * COLUMNS + column
        break
      case 'Escape':
        oncancel()
        return
      default:
        return
    }
    event.preventDefault()
    tabStop = next
    buttons[next]?.focus()
  }
</script>

<!-- `group` rather than `grid`, as in the other games: one flat run of
     buttons in board order. Only one is in the tab order at a time; the
     arrow keys move between the rest. -->
<div class="board" role="group" aria-label="Backgammon board">
  {#each cells as cell, index (index)}
    {@const { side, count } = checkersOn(cell)}
    {@const die = dieFor(cell)}
    <button
      bind:this={buttons[index]}
      class="cell {cell.kind}"
      class:bottom={index >= COLUMNS}
      class:alt={cell.kind === 'point' && index % 2 === 1}
      class:selected={isSelected(cell)}
      class:target={die !== undefined}
      tabindex={index === tabStop ? 0 : -1}
      aria-label={cellLabel(cell)}
      onclick={() => press(cell)}
      onfocus={() => (tabStop = index)}
      onkeydown={(event) => onKeydown(event, index)}
    >
      <span class="num" aria-hidden="true"
        >{cell.kind === 'point'
          ? cell.label
          : cell.kind === 'bar'
            ? 'bar'
            : 'off'}</span
      >
      {#if cell.kind === 'tray'}
        <span class="tray-count" aria-hidden="true">{count}</span>
      {:else if side}
        <!-- At most five drawn; from the sixth on, the fifth carries the
             count, so a tall stack never grows its point. -->
        {#each STACK.slice(0, Math.min(count, 5)) as i (i)}
          <span class="checker {side}" aria-hidden="true"
            >{i === 4 && count > 5 ? count : ''}</span
          >
        {/each}
      {/if}
    </button>
  {/each}
</div>

<style>
  .board {
    /* Checkers keep their lightness in both palettes, so "Light" and "Dark"
       never swap meaning: --game-bg and --game-text trade places between the
       palettes, so the dark-palette blocks below trade them back. */
    --piece-light: var(--game-bg);
    --piece-dark: var(--game-text);
    --tri-a: color-mix(in srgb, var(--game-x) 40%, var(--game-bg));
    --tri-b: color-mix(in srgb, var(--game-o) 40%, var(--game-bg));
    --strip: color-mix(in srgb, var(--game-bg) 70%, var(--game-grid));
  }

  /* The same two routes to the dark palette as app.css: the system preference
     unless light is forced, or dark forced outright. */
  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .board {
      --piece-light: var(--game-text);
      --piece-dark: var(--game-bg);
    }
  }

  :global(:root[data-theme='dark']) .board {
    --piece-light: var(--game-text);
    --piece-dark: var(--game-bg);
  }

  /* The shared sizing rule, also capped by the height left after the header,
     status, dice, info and endgame rows: with a wider system font (Linux's
     DejaVu Sans) the status wraps and the shared rule alone overflowed the
     400x600 window. Fourteen columns: six points, the bar, six points and the
     tray; two rows for the two halves of the board. */
  .board {
    /* A screen with more rows around the board sets its own cap. */
    --board-size: var(
      --backgammon-board-size,
      min(90vw, 55vh, 420px, calc(100vh - 298px))
    );
    display: grid;
    /* Both axes set, so a point's size never depends on what stands on it. */
    grid-template-columns: repeat(6, 1fr) 0.9fr repeat(6, 1fr) 1fr;
    grid-template-rows: repeat(2, 1fr);
    column-gap: 2px;
    row-gap: 12px;
    padding: 4px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
  }

  /* The whole strip is the press target, never the individual checker. Grid
     items opt out of min-size auto so a stack can't blow out a track. */
  .cell {
    position: relative;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: 1px 1px 4px;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    font: inherit;
    font-size: 10px;
    cursor: pointer;
  }

  .cell.bottom {
    flex-direction: column-reverse;
    padding: 4px 1px 1px;
  }

  /* The triangle, drawn behind the checkers. */
  .cell.point::before {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--tri-a);
    clip-path: polygon(0 0, 100% 0, 50% 88%);
  }

  .cell.point.bottom::before {
    clip-path: polygon(0 100%, 100% 100%, 50% 12%);
  }

  .cell.point.alt::before {
    background: var(--tri-b);
  }

  .cell.bar,
  .cell.tray {
    background: var(--strip);
  }

  .cell > * {
    position: relative;
  }

  .num {
    flex: none;
    line-height: 1.1;
  }

  .checker {
    flex: none;
    width: 88%;
    aspect-ratio: 1;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    font-weight: 700;
    line-height: 1;
  }

  .checker.light {
    background: var(--piece-light);
    border: 2px solid var(--piece-dark);
    color: var(--piece-dark);
  }

  /* Dark checkers carry an inner ring, so the sides differ in shape as well
     as shade. */
  .checker.dark {
    background: var(--piece-dark);
    border: 2px solid var(--piece-light);
    box-shadow:
      inset 0 0 0 3px var(--piece-dark),
      inset 0 0 0 4px var(--piece-light);
    color: var(--piece-light);
  }

  .tray-count {
    flex: none;
    font-weight: 700;
    font-size: 12px;
  }

  /* Outlines, not borders: they take no space, so selecting a point or
     marking a destination never changes a track. Neither relies on colour --
     a thick solid line for the selection, a dashed one and a dot for a
     destination. */
  .cell.selected {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  .cell.target {
    outline: 2px dashed var(--game-win-highlight);
    outline-offset: -2px;
  }

  .cell.target::after {
    content: '●';
    position: absolute;
    left: 50%;
    bottom: 30%;
    transform: translateX(-50%);
    color: var(--game-win-highlight);
    font-size: 14px;
  }

  .cell.bottom.target::after {
    bottom: auto;
    top: 30%;
  }

  .cell:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }
</style>
