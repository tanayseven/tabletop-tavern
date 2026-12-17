<script module lang="ts">
  export type Labels = 'characters' | 'letters'
</script>

<!--
  The Xiangqi board on its own, with its coordinate strips: shared by the
  hot-seat/computer game and the online one, which differ only in who decides
  that the board may be played and what happens to a finished move.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte'
  import {
    COLUMNS,
    destinations,
    generalPoint,
    isCapture,
    letterOf,
    pointName,
    POINTS,
    positionKey,
    ROWS,
    type Game,
    type Move,
    type Piece,
    type PieceType,
    type Side,
  } from './game'

  let {
    game,
    bottom,
    labels,
    locked,
    onmove,
    onnotice,
  }: {
    game: Game
    /** The side drawn at the bottom of the board. */
    bottom: Side
    labels: Labels
    /** True when a click on the board should do nothing. */
    locked: boolean
    /** A finished move, legal for `game`. */
    onmove: (move: Move) => void
    /** Why the last click did nothing, or `null` to clear it. */
    onnotice: (notice: string | null) => void
  } = $props()

  const SIDE_LABEL: Record<Side, string> = { red: 'Red', black: 'Black' }

  /**
   * The traditional characters. The two sides use different ones for most
   * pieces, which is one of the ways the sides are told apart without colour.
   */
  const CHARACTER: Record<Side, Record<PieceType, string>> = {
    red: {
      general: '帥',
      advisor: '仕',
      elephant: '相',
      horse: '傌',
      chariot: '俥',
      cannon: '炮',
      soldier: '兵',
    },
    black: {
      general: '將',
      advisor: '士',
      elephant: '象',
      horse: '馬',
      chariot: '車',
      cannon: '砲',
      soldier: '卒',
    },
  }

  const FILES = 'abcdefghi'

  /** The point whose piece is picked up, waiting for a destination. */
  let selected = $state<number | null>(null)
  /** The keyboard's position on the board: the board's one tab stop. */
  // Player 1's general rather than a corner, whichever side is at the bottom
  // when the board first appears.
  let cursor = $state(untrack(() => generalPoint(game.board, bottom)))

  let boardEl = $state<HTMLElement | null>(null)

  /** Starts the keyboard afresh, as a new game does. */
  export function reset() {
    selected = null
    cursor = generalPoint(game.board, bottom)
  }

  const result = $derived(game.status)
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.turn)
  const board = $derived(game.board)

  /**
   * Changes only when a move has been played, not whenever an equal game
   * arrives (as it does online, where every update is a fresh copy).
   */
  const moveKey = $derived(
    `${game.history.length}:${positionKey(game.board, game.turn)}`,
  )

  // A move from anywhere drops whatever was picked up.
  $effect(() => {
    void moveKey
    selected = null
  })

  /** Points in reading order, top-left first, as seen from `bottom`. */
  const order = $derived(
    Array.from({ length: POINTS }, (_, i) => {
      const row = Math.floor(i / COLUMNS)
      const column = i % COLUMNS
      return bottom === 'red'
        ? (ROWS - 1 - row) * COLUMNS + column
        : row * COLUMNS + (COLUMNS - 1 - column)
    }),
  )

  /** The coordinate strips, in the order they are drawn. */
  const rowNumbers = $derived(
    Array.from({ length: ROWS }, (_, i) =>
      bottom === 'red' ? ROWS - i : i + 1,
    ),
  )
  const columnLetters = $derived(
    bottom === 'red' ? [...FILES] : [...FILES].reverse(),
  )

  const targets = $derived(
    selected === null
      ? new Set<number>()
      : new Set(destinations(game, selected)),
  )

  // A mated general is still in check, and the board should say so.
  const checkedGeneral = $derived(
    (result.kind === 'in-progress' && result.check) ||
      (result.kind === 'won' && result.reason === 'checkmate')
      ? generalPoint(board, turn)
      : -1,
  )

  function pieceName(piece: Piece): string {
    return `${SIDE_LABEL[piece.side]} ${piece.type}`
  }

  function pieceText(piece: Piece): string {
    return labels === 'letters'
      ? letterOf(piece)
      : CHARACTER[piece.side][piece.type]
  }

  function isLastMove(point: number): boolean {
    return game.lastMove?.from === point || game.lastMove?.to === point
  }

  function pointLabel(point: number): string {
    const piece = board[point]
    let label = `${pointName(point)}, ${piece ? pieceName(piece) : 'empty'}`
    if (point === selected) label += ', selected'
    if (point === checkedGeneral) label += ', in check'
    if (targets.has(point)) {
      label += isCapture(game, { from: selected!, to: point })
        ? ', legal move, capture'
        : ', legal move'
    }
    if (isLastMove(point)) label += ', last move'
    return label
  }

  /** One click (or Enter) on a point, per the doc's "Playing a move". */
  function activate(point: number) {
    cursor = point
    if (over || locked) return
    onnotice(null)

    if (selected !== null && targets.has(point)) {
      const move = { from: selected, to: point }
      selected = null
      onmove(move)
      return
    }

    const piece = board[point]
    if (piece && piece.side !== turn) {
      selected = null
      onnotice(
        `That is a ${SIDE_LABEL[piece.side]} piece — it is ${SIDE_LABEL[turn]}'s move.`,
      )
      return
    }
    if (point === selected || !piece) {
      selected = null
      return
    }
    if (destinations(game, point).length === 0) {
      selected = null
      onnotice(
        result.kind === 'in-progress' && result.check
          ? `That ${piece.type} can't answer the check.`
          : `That ${piece.type} has no legal move.`,
      )
      return
    }
    selected = point
  }

  async function focusCursor() {
    await tick()
    boardEl?.querySelector<HTMLElement>(`[data-point="${cursor}"]`)?.focus()
  }

  function onBoardKey(event: KeyboardEvent) {
    const moves: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    }
    if (event.key === 'Escape') {
      selected = null
      onnotice(null)
      return
    }
    const delta = moves[event.key]
    if (!delta) return
    event.preventDefault()
    // Arrows move on screen, so they follow the board's orientation.
    const index = order.indexOf(cursor)
    const row = Math.min(
      ROWS - 1,
      Math.max(0, Math.floor(index / COLUMNS) + delta[0]),
    )
    const column = Math.min(
      COLUMNS - 1,
      Math.max(0, (index % COLUMNS) + delta[1]),
    )
    cursor = order[row * COLUMNS + column]
    focusCursor()
  }
</script>

<div class="frame">
  <div class="rows" aria-hidden="true">
    {#each rowNumbers as n (n)}
      <span>{n}</span>
    {/each}
  </div>

  <div class="board-wrap">
    <!-- The lines, river and palace diagonals are a drawing underneath the
           points, never sized into them. They are symmetric under a half
           turn, so one drawing serves both orientations. -->
    <svg
      class="lines"
      viewBox="0 0 9 10"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {#each Array.from({ length: ROWS }, (_, r) => r) as r (r)}
        <line x1="0.5" y1={r + 0.5} x2="8.5" y2={r + 0.5} />
      {/each}
      <line x1="0.5" y1="0.5" x2="0.5" y2="9.5" />
      <line x1="8.5" y1="0.5" x2="8.5" y2="9.5" />
      {#each Array.from({ length: COLUMNS - 2 }, (_, c) => c + 1.5) as x (x)}
        <!-- Broken at the river. -->
        <line x1={x} y1="0.5" x2={x} y2="4.5" />
        <line x1={x} y1="5.5" x2={x} y2="9.5" />
      {/each}
      <line x1="3.5" y1="0.5" x2="5.5" y2="2.5" />
      <line x1="5.5" y1="0.5" x2="3.5" y2="2.5" />
      <line x1="3.5" y1="7.5" x2="5.5" y2="9.5" />
      <line x1="5.5" y1="7.5" x2="3.5" y2="9.5" />
    </svg>

    <!-- One tab stop for the whole board: only the cursor's point is
           tabbable, and the arrow keys move it. `group` rather than `grid`
           because the points are buttons, not ARIA grid cells. -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      class="board"
      role="group"
      aria-label="Xiangqi board"
      bind:this={boardEl}
      onkeydown={onBoardKey}
    >
      {#each order as point (point)}
        {@const piece = board[point]}
        <button
          class="point"
          class:selected={point === selected}
          data-point={point}
          tabindex={point === cursor ? 0 : -1}
          aria-label={pointLabel(point)}
          onclick={() => activate(point)}
        >
          {#if isLastMove(point)}
            <span class="last" aria-hidden="true"></span>
          {/if}
          {#if piece}
            <span
              class="disc"
              class:red={piece.side === 'red'}
              class:black={piece.side === 'black'}
              class:letter={labels === 'letters'}
              aria-hidden="true">{pieceText(piece)}</span
            >
          {/if}
          {#if point === checkedGeneral}
            <span class="check" aria-hidden="true"></span>
          {/if}
          {#if targets.has(point)}
            <span class="mark" class:capture={piece !== null} aria-hidden="true"
            ></span>
          {/if}
        </button>
      {/each}
    </div>
  </div>

  <span></span>
  <div class="columns" aria-hidden="true">
    {#each columnLetters as letter (letter)}
      <span>{letter}</span>
    {/each}
  </div>
</div>

<style>
  /* The shared sizing rule, applied to the board's taller side: its height is
     the shared maximum and its width nine-tenths of that. */
  .frame {
    /* Red takes the game's first mark colour. Black takes the board's ink,
       which is dark in the light palette and light in the dark one, so it
       always stands off the board -- unlike Chess, the side's name here is a
       tradition rather than a shade. Ring style and characters carry the
       difference too, so colour is never the only signal. */
    --ink-red: var(--game-x);
    --ink-black: var(--game-text);
    --surface: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
    --disc: var(--game-bg);
    --target: var(--game-o);
    --last: var(--game-win-highlight);
    --check: var(--game-x);

    --board-h: min(90vw, 55vh, 420px);
    --cell: calc(var(--board-h) / 10);
    display: grid;
    grid-template-columns: auto calc(var(--board-h) * 0.9);
    grid-template-rows: var(--board-h) auto;
    column-gap: 4px;
  }

  /* The coordinate strips outside two edges, one track per line. */
  .rows,
  .columns {
    display: grid;
    font-size: calc(var(--cell) * 0.32);
    font-weight: 700;
    color: var(--text-muted);
    line-height: 1;
  }

  .rows {
    grid-template-rows: repeat(10, 1fr);
    align-items: center;
    justify-items: end;
  }

  .columns {
    grid-template-columns: repeat(9, 1fr);
    justify-items: center;
    padding-top: 2px;
  }

  .board-wrap {
    position: relative;
    background: var(--surface);
    border: 2px solid var(--game-grid);
  }

  .lines {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .lines line {
    stroke: var(--game-grid);
    stroke-width: 1.5px;
    vector-effect: non-scaling-stroke;
  }

  .board {
    position: absolute;
    inset: 0;
    display: grid;
    /* Both axes explicit. Implicit rows are content-sized, so a row would grow
       the moment a piece arrived in it. */
    grid-template-columns: repeat(9, 1fr);
    grid-template-rows: repeat(10, 1fr);
  }

  /* The touch target is the whole cell around the point, not just the disc. */
  .point {
    position: relative;
    /* A grid item won't shrink below its content by default; opt out so no
       glyph can ever widen a track. Everything inside is absolutely placed
       anyway, so it never takes part in sizing. */
    min-width: 0;
    min-height: 0;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
  }

  .point:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
    z-index: 1;
  }

  .disc {
    position: absolute;
    inset: 7%;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--disc);
    font-size: calc(var(--cell) * 0.5);
    font-weight: 600;
    line-height: 1;
    pointer-events: none;
  }

  .disc.letter {
    font-family: inherit;
    font-weight: 700;
  }

  /* A single ring for Red, a double ring for Black. */
  .disc.red {
    color: var(--ink-red);
    border: calc(var(--cell) / 16) solid var(--ink-red);
  }

  .disc.black {
    color: var(--ink-black);
    border: calc(var(--cell) / 8) double var(--ink-black);
  }

  /* The selected piece sits on a wash of the target colour. */
  .point.selected .disc {
    background: color-mix(in srgb, var(--target) 30%, var(--disc));
  }

  /* The last move: a dashed outline around each of its two points. */
  .last {
    position: absolute;
    inset: 2%;
    border: 2px dashed var(--last);
    border-radius: 18%;
    pointer-events: none;
  }

  /* A general in check: a heavy ring around its own disc. */
  .check {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    border: calc(var(--cell) / 10) solid var(--check);
    pointer-events: none;
  }

  /* Legal destinations: always drawn, never hover-only. A dot on an empty
     point, a ring around a piece that can be captured. */
  .mark {
    position: absolute;
    top: 36%;
    left: 36%;
    width: 28%;
    height: 28%;
    border-radius: 50%;
    background: var(--target);
    box-shadow: 0 0 0 2px var(--surface);
    pointer-events: none;
  }

  .mark.capture {
    top: 1%;
    left: 1%;
    width: 98%;
    height: 98%;
    background: none;
    border: calc(var(--cell) / 14) solid var(--target);
    box-shadow: none;
  }
</style>
