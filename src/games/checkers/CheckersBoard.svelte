<!--
  The checkers board on its own, with a multi-jump played one landing at a
  time: shared by the hot-seat/computer game and the online one, which differ
  only in who decides that the board may be played and what happens to a
  finished move.
-->
<script lang="ts">
  import {
    between,
    completedMove,
    fileOf,
    isPlayable,
    legalMoves,
    nextLandings,
    rankOf,
    SIZE,
    squareAt,
    squareName,
    status,
    type Game,
    type Move,
    type Piece,
    type Side,
  } from './game'

  let {
    game,
    bottom,
    locked,
    onmove,
    onnotice,
    onchaining,
  }: {
    game: Game
    /** The side whose pieces start at the bottom of the board. */
    bottom: Side
    /** True when a click on the board should do nothing. */
    locked: boolean
    /** A finished move, chain and all, legal for `game`. */
    onmove: (move: Move) => void
    /** Why the last click did nothing, or `null` to clear it. */
    onnotice: (notice: string | null) => void
    /** Whether a multi-jump is part-played and must be finished. */
    onchaining: (chaining: boolean) => void
  } = $props()

  const FILES = 'abcdefgh'
  const CROWN = '♛︎'

  /** The piece picked up, and the landings played so far of a multi-jump. */
  let selected = $state<number | null>(null)
  let landed = $state<number[]>([])

  /** The square last focused or clicked; `null` until the player does so. */
  let focused = $state<number | null>(null)
  let buttons = $state<HTMLButtonElement[]>([])

  const over = $derived(status(game).kind !== 'in-progress')
  const turn = $derived(game.turn)
  const moves = $derived(legalMoves(game))
  const capturing = $derived(moves.length > 0 && moves[0].captures.length > 0)

  const targets = $derived(
    selected === null ? [] : nextLandings(moves, selected, landed),
  )
  const midChain = $derived(selected !== null && landed.length > 0)
  const jumped = $derived(
    selected === null
      ? []
      : landed.map((to, i) => between(i === 0 ? selected! : landed[i - 1], to)),
  )

  /** Where the selected piece stands now: its start, or its latest landing. */
  const pieceAt = $derived(
    selected === null
      ? null
      : landed.length > 0
        ? landed[landed.length - 1]
        : selected,
  )

  $effect(() => {
    onchaining(midChain)
  })

  /**
   * Changes only when a move has been played, not whenever an equal game
   * arrives (as it does online, where every update is a fresh copy).
   */
  const moveKey = $derived(
    `${game.turn}:${game.quietMoves}:${game.lastMove?.from}:${game.lastMove?.to}`,
  )

  // A move from anywhere drops whatever was picked up.
  $effect(() => {
    void moveKey
    cancel()
  })

  /** The 64 squares in screen order, top-left first. */
  const order = $derived(
    Array.from({ length: SIZE * SIZE }, (_, i) => {
      const row = Math.floor(i / SIZE)
      const column = i % SIZE
      return bottom === 'light'
        ? squareAt(column, SIZE - 1 - row)
        : squareAt(SIZE - 1 - column, row)
    }),
  )

  /** The board's single tab stop: the top-left square until one is chosen. */
  const tabStop = $derived(focused ?? order[0])

  /** The board as drawn, with a multi-jump in progress shown part-played. */
  function pieceOn(square: number): Piece | null {
    if (selected !== null && landed.length > 0) {
      if (square === selected) return null
      if (square === pieceAt) return game.board[selected]
    }
    return game.board[square]
  }

  function squareLabel(square: number): string {
    const name = squareName(square)
    if (!isPlayable(square)) return `${name}, unused light square`
    const piece = pieceOn(square)
    let text = piece
      ? `${name}, ${piece.side} ${piece.king ? 'king' : 'man'}`
      : `${name}, empty`
    if (jumped.includes(square)) text += ', jumped'
    if (square === pieceAt) text += ', selected'
    if (targets.includes(square)) text += ', legal move'
    return text
  }

  function cancel() {
    selected = null
    landed = []
  }

  /** Drops any piece picked up, as a new game does. */
  export function reset() {
    cancel()
  }

  function land(square: number) {
    if (selected === null) return
    const path = [...landed, square]
    const done = completedMove(moves, selected, path)
    if (done) {
      cancel()
      onmove(done)
    } else {
      landed = path
    }
  }

  function activate(square: number) {
    focused = square
    if (over || locked) return
    onnotice(null)

    if (targets.includes(square)) {
      land(square)
      return
    }
    // The start square cancels, both before the first jump and part-way
    // through a chain. Nothing else does anything mid-chain.
    if (square === selected) {
      cancel()
      return
    }
    if (midChain) return

    const piece = game.board[square]
    if (piece?.side !== turn) return // empty, the opponent's, or a light square

    if (moves.some((move) => move.from === square)) {
      selected = square
      landed = []
    } else {
      cancel()
      onnotice(
        capturing
          ? `${squareName(square)} can't capture, and a capture is compulsory`
          : `${squareName(square)} has no legal move`,
      )
    }
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      cancel()
      onnotice(null)
      return
    }
    const deltas: Record<string, [number, number]> = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    }
    const delta = deltas[event.key]
    if (!delta) return
    event.preventDefault()

    const at = order.indexOf(tabStop)
    const row = Math.min(
      SIZE - 1,
      Math.max(0, Math.floor(at / SIZE) + delta[1]),
    )
    const column = Math.min(SIZE - 1, Math.max(0, (at % SIZE) + delta[0]))
    const index = row * SIZE + column
    focused = order[index]
    buttons[index]?.focus()
  }
</script>

<!-- `group` rather than `grid`, as in Advanced Tic Tac Toe: the squares are
     one flat run of buttons, without the row elements ARIA's grid needs.
     It is still a single tab stop -- only the focused square has
     tabindex 0, and the arrow keys move between the rest. -->
<div class="board" role="group" aria-label="Checkers board">
  {#each order as square, index (square)}
    {@const piece = pieceOn(square)}
    <button
      bind:this={buttons[index]}
      class="square"
      class:dark={isPlayable(square)}
      class:last={game.lastMove?.from === square ||
        game.lastMove?.to === square}
      class:selected={square === pieceAt}
      class:target={targets.includes(square)}
      tabindex={square === tabStop ? 0 : -1}
      aria-label={squareLabel(square)}
      onclick={() => activate(square)}
      onkeydown={onKeydown}
    >
      {#if index % SIZE === 0}
        <span class="coord rank" aria-hidden="true">{rankOf(square) + 1}</span>
      {/if}
      {#if index >= SIZE * (SIZE - 1)}
        <span class="coord file" aria-hidden="true"
          >{FILES[fileOf(square)]}</span
        >
      {/if}
      {#if piece}
        <span
          class="disc"
          class:light={piece.side === 'light'}
          class:taken={jumped.includes(square)}
          aria-hidden="true">{piece.king ? CROWN : ''}</span
        >
      {/if}
      {#if targets.includes(square)}
        <span class="dot" aria-hidden="true"></span>
      {/if}
    </button>
  {/each}
</div>

<style>
  /* The shared sizing rule. Eight squares across 420px is about 52px each. */
  .board {
    /* Pieces keep their lightness in both palettes, so "Light" and "Dark"
       never swap meaning: --game-bg and --game-text trade places between the
       palettes, so the dark-palette blocks below trade them back. The board
       is built from exactly the same blends as Chess's, so the two games look
       related; change one and change the other. */
    --piece-light: var(--game-bg);
    --piece-dark: var(--game-text);
    --sq-light: color-mix(
      in srgb,
      var(--piece-light) 62%,
      var(--game-win-highlight)
    );
    --sq-dark: color-mix(
      in srgb,
      var(--piece-dark) 45%,
      var(--game-win-highlight)
    );
    --sq-last: color-mix(
      in srgb,
      var(--game-win-highlight) 55%,
      var(--sq-dark)
    );
    --select: var(--game-o);
    --target: var(--game-o);

    display: grid;
    /* Both axes explicit, so all 64 tracks stay equal whatever lands in them. */
    grid-template-columns: repeat(8, 1fr);
    grid-template-rows: repeat(8, 1fr);
    width: min(90vw, 55vh, 420px);
    aspect-ratio: 1;
    border: 4px solid var(--game-grid);
    /* Discs, crowns and labels are sized off the board, via cqi. */
    container-type: inline-size;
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

  /* Grid items refuse to shrink below their content by default; every square
     opts out. Everything drawn on a square is absolutely positioned on top of
     it, so nothing takes part in sizing the tracks. */
  .square {
    position: relative;
    min-width: 0;
    min-height: 0;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: var(--sq-light);
    cursor: default;
    transition: background-color 120ms ease;
  }

  .square.dark {
    background: var(--sq-dark);
    cursor: pointer;
  }

  .square.dark.last {
    background: var(--sq-last);
  }

  .square.selected {
    box-shadow: inset 0 0 0 0.9cqi var(--select);
  }

  .square:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
    z-index: 1;
  }

  /* Drawn discs, with a rim in the opposite colour so each stands out on the
     dark squares, and a crown for a king -- told apart by shape, not colour. */
  .disc {
    position: absolute;
    inset: 12%;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--piece-dark);
    border: 0.7cqi solid var(--piece-light);
    box-shadow: inset 0 0 0 1.2cqi var(--sq-dark);
    color: var(--piece-light);
    font-family: 'Segoe UI Symbol', 'Noto Sans Symbols 2', 'DejaVu Sans', serif;
    font-size: 6.5cqi;
    line-height: 1;
    pointer-events: none;
  }

  .disc.light {
    background: var(--piece-light);
    border-color: var(--piece-dark);
    color: var(--piece-dark);
  }

  /* A piece jumped during a capture still in progress: hollow, not faded. */
  .disc.taken {
    background: none;
    box-shadow: none;
    border-style: dashed;
  }

  /* Legal destinations: always drawn, never hover-only. */
  .dot {
    position: absolute;
    inset: 35%;
    border-radius: 50%;
    background: var(--target);
    box-shadow: 0 0 0 0.4cqi var(--piece-light);
    pointer-events: none;
  }

  .coord {
    position: absolute;
    font-size: 2.3cqi;
    font-weight: 700;
    line-height: 1;
    pointer-events: none;
    color: var(--sq-dark);
  }

  .square.dark .coord {
    color: var(--sq-light);
  }

  .coord.rank {
    top: 0.5cqi;
    left: 0.6cqi;
  }

  .coord.file {
    bottom: 0.4cqi;
    right: 0.7cqi;
  }

  @media (prefers-reduced-motion: reduce) {
    .square {
      transition: none;
    }
  }
</style>
