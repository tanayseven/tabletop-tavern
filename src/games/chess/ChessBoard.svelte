<!--
  The chess board on its own, with the promotion choice drawn over it: shared
  by the hot-seat/computer game and the online one, which differ only in who
  decides that the board may be played and what happens to a finished move.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte'
  import {
    destinations,
    fileOf,
    inCheck,
    isCapture,
    isLightSquare,
    isPromotion,
    kingSquare,
    PROMOTION_PIECES,
    rankOf,
    repetitionKey,
    squareName,
    status,
    type Game,
    type Move,
    type Piece,
    type PieceType,
    type PromotionPiece,
    type Side,
  } from './game'

  let {
    game,
    bottom,
    locked,
    onmove,
    onnotice,
  }: {
    game: Game
    /** The side drawn at the bottom of the board. */
    bottom: Side
    /** True when a click on the board should do nothing. */
    locked: boolean
    /** A finished move, legal for `game`. */
    onmove: (move: Move) => void
    /** Why the last click did nothing, or `null` to clear it. */
    onnotice: (notice: string | null) => void
  } = $props()

  // The solid glyphs for both sides, coloured per side, so the two sets are
  // the same shape and differ only in fill. U+FE0E asks for the text form:
  // some platforms otherwise draw the pawn as an emoji.
  const GLYPH: Record<PieceType, string> = {
    king: '♚︎',
    queen: '♛︎',
    rook: '♜︎',
    bishop: '♝︎',
    knight: '♞︎',
    pawn: '♟︎',
  }

  /** Player 1's e-pawn row, rather than a corner. */
  function startCursor(side: Side): number {
    return side === 'light' ? 12 : 52
  }

  /** The square whose piece is picked up, waiting for a destination. */
  let selected = $state<number | null>(null)
  /** A pawn move to the far row, waiting for the choice of piece. */
  let promoting = $state<{ from: number; to: number } | null>(null)
  /** The keyboard's position on the board: the board's one tab stop. */
  // Whatever side is at the bottom when the board first appears.
  let cursor = $state(untrack(() => startCursor(bottom)))

  let boardEl = $state<HTMLElement | null>(null)
  let promotionEl = $state<HTMLElement | null>(null)

  /** Starts the keyboard afresh, as a new game does. */
  export function reset() {
    selected = null
    promoting = null
    cursor = startCursor(bottom)
  }

  const result = $derived(status(game))
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.position.turn)
  const board = $derived(game.position.board)

  /**
   * Changes only when a move has been played, not whenever an equal game
   * arrives (as it does online, where every update is a fresh copy).
   */
  const moveKey = $derived(
    `${game.history.length}:${repetitionKey(game.position)}`,
  )

  // A move from anywhere drops whatever was picked up.
  $effect(() => {
    void moveKey
    selected = null
    promoting = null
  })

  /** Squares in reading order, top-left first, as seen from `bottom`. */
  const order = $derived(
    Array.from({ length: 64 }, (_, i) => {
      const row = Math.floor(i / 8)
      const column = i % 8
      return bottom === 'light'
        ? (7 - row) * 8 + column
        : row * 8 + (7 - column)
    }),
  )

  const targets = $derived(
    selected === null
      ? new Set<number>()
      : new Set(destinations(game, selected)),
  )

  const checkedKing = $derived(
    !over && inCheck(game.position) ? kingSquare(board, turn) : -1,
  )
  // A mated king is still in check, and the board should say so.
  const matedKing = $derived(
    result.kind === 'checkmate' ? kingSquare(board, turn) : -1,
  )

  function pieceName(piece: Piece): string {
    return `${piece.side} ${piece.type}`
  }

  function squareLabel(square: number): string {
    const piece = board[square]
    let label = `${squareName(square)}, ${piece ? pieceName(piece) : 'empty'}`
    if (square === selected) label += ', selected'
    if (square === checkedKing || square === matedKing) label += ', in check'
    if (targets.has(square)) {
      label += isCapture(game.position, { from: selected!, to: square })
        ? ', legal move, capture'
        : ', legal move'
    }
    return label
  }

  function isLastMove(square: number): boolean {
    return game.lastMove?.from === square || game.lastMove?.to === square
  }

  function commit(from: number, to: number, promotion?: PromotionPiece) {
    selected = null
    promoting = null
    onmove(promotion ? { from, to, promotion } : { from, to })
  }

  /** One click (or Enter) on a square, per the doc's "Playing a move". */
  function activate(square: number) {
    cursor = square
    if (over || locked || promoting) return
    onnotice(null)

    if (selected !== null && targets.has(square)) {
      if (isPromotion(game, selected, square)) {
        promoting = { from: selected, to: square }
      } else {
        commit(selected, square)
      }
      return
    }

    const piece = board[square]
    if (square === selected || !piece || piece.side !== turn) {
      selected = null
      return
    }
    if (destinations(game, square).length === 0) {
      selected = null
      onnotice(
        inCheck(game.position)
          ? `That ${piece.type} can't move — your king is in check.`
          : `That ${piece.type} has no legal move.`,
      )
      return
    }
    selected = square
  }

  function promote(piece: PromotionPiece) {
    if (!promoting) return
    commit(promoting.from, promoting.to, piece)
    // The dialog that held focus is gone; hand it back to the board.
    focusCursor()
  }

  /** Cancelling leaves the pawn where it was, still selected. */
  function cancelPromotion() {
    promoting = null
    focusCursor()
  }

  async function focusCursor() {
    await tick()
    boardEl?.querySelector<HTMLElement>(`[data-square="${cursor}"]`)?.focus()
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
    const row = Math.min(7, Math.max(0, Math.floor(index / 8) + delta[0]))
    const column = Math.min(7, Math.max(0, (index % 8) + delta[1]))
    cursor = order[row * 8 + column]
    focusCursor()
  }

  function onPromotionKey(event: KeyboardEvent) {
    if (event.key === 'Escape') cancelPromotion()
  }

  // Put focus in the promotion choice when it opens, so the keyboard can
  // reach it: the board behind it is inert until it closes.
  $effect(() => {
    if (promoting && promotionEl) {
      promotionEl.querySelector<HTMLElement>('button')?.focus()
    }
  })
</script>

<div class="board-wrap">
  <!-- One tab stop for the whole board: only the cursor's square is
       tabbable, and the arrow keys move it. `group` rather than `grid`
       because the squares are buttons, not ARIA grid cells. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="board"
    role="group"
    aria-label="Chess board"
    bind:this={boardEl}
    inert={promoting !== null}
    onkeydown={onBoardKey}
  >
    {#each order as square, index (square)}
      {@const piece = board[square]}
      <button
        class="square"
        class:light={isLightSquare(square)}
        class:dark={!isLightSquare(square)}
        class:last={isLastMove(square)}
        class:check={square === checkedKing || square === matedKing}
        class:selected={square === selected}
        data-square={square}
        tabindex={square === cursor ? 0 : -1}
        aria-label={squareLabel(square)}
        onclick={() => activate(square)}
      >
        {#if piece}
          <span
            class="piece"
            class:light-piece={piece.side === 'light'}
            class:dark-piece={piece.side === 'dark'}
            aria-hidden="true">{GLYPH[piece.type]}</span
          >
        {/if}
        {#if targets.has(square)}
          <span
            class="mark"
            class:capture={isCapture(game.position, {
              from: selected!,
              to: square,
            })}
            aria-hidden="true"
          ></span>
        {/if}
        {#if index % 8 === 0}
          <span class="coord rank" aria-hidden="true">{rankOf(square) + 1}</span
          >
        {/if}
        {#if index >= 56}
          <span class="coord file" aria-hidden="true"
            >{'abcdefgh'[fileOf(square)]}</span
          >
        {/if}
      </button>
    {/each}
  </div>

  {#if promoting}
    <!-- Over the board rather than beside it, so the board never moves. -->
    <div
      class="promotion"
      role="dialog"
      aria-label="Promote the pawn"
      tabindex="-1"
      bind:this={promotionEl}
      onkeydown={onPromotionKey}
    >
      <div class="promotion-panel">
        <p>Promote to</p>
        <div class="promotion-choices">
          {#each PROMOTION_PIECES as type (type)}
            <button
              class="promotion-choice"
              aria-label={type[0].toUpperCase() + type.slice(1)}
              onclick={() => promote(type)}
            >
              <span
                class="piece"
                class:light-piece={turn === 'light'}
                class:dark-piece={turn === 'dark'}
                aria-hidden="true">{GLYPH[type]}</span
              >
            </button>
          {/each}
        </div>
        <button class="cancel" onclick={cancelPromotion}>Cancel</button>
      </div>
    </div>
  {/if}
</div>

<style>
  /* The shared sizing rule, so all three games' boards share one number:
     eight squares across 420px is about 52px each. */
  .board-wrap {
    /* Pieces keep their lightness in both palettes, so "Light" and "Dark"
       never swap meaning with the theme. --game-bg and --game-text trade
       places between the palettes, so these trade them back. The overrides
       below repeat app.css's own two dark selectors -- the system preference
       and the manual switch -- because CSS cannot share one block between a
       media query and an attribute selector. */
    --piece-light: var(--game-bg);
    --piece-dark: var(--game-text);

    /* Squares are blends of the pieces' colours with the amber highlight, so
       they too read the same in both themes, and each kind of piece keeps a
       contrasting outline on either kind of square. */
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
    --sq-last-light: color-mix(
      in srgb,
      var(--game-win-highlight) 55%,
      var(--sq-light)
    );
    --sq-last-dark: color-mix(
      in srgb,
      var(--game-win-highlight) 55%,
      var(--sq-dark)
    );
    --sq-check: color-mix(in srgb, var(--game-x) 70%, var(--sq-light));
    --target: var(--game-o);

    --board-size: min(90vw, 55vh, 420px);
    position: relative;
    width: var(--board-size);
    aspect-ratio: 1;
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .board-wrap {
      --piece-light: var(--game-text);
      --piece-dark: var(--game-bg);
    }
  }

  :global(:root[data-theme='dark']) .board-wrap {
    --piece-light: var(--game-text);
    --piece-dark: var(--game-bg);
  }

  .board {
    display: grid;
    /* Both axes explicit. Implicit rows are content-sized, so a row would grow
       the moment a piece arrived in it. */
    grid-template-columns: repeat(8, 1fr);
    grid-template-rows: repeat(8, 1fr);
    width: 100%;
    height: 100%;
    border: 4px solid var(--game-grid);
  }

  .square {
    position: relative;
    /* A grid item won't shrink below its content by default; opt out so no
       glyph can ever widen a track. Everything inside is absolutely placed
       anyway, so it never takes part in sizing. */
    min-width: 0;
    min-height: 0;
    margin: 0;
    padding: 0;
    border: none;
    background: var(--sq-light);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .square.dark {
    background: var(--sq-dark);
  }

  .square.light.last {
    background: var(--sq-last-light);
  }

  .square.dark.last {
    background: var(--sq-last-dark);
  }

  .square.check {
    background: var(--sq-check);
  }

  /* The selected piece: a ring, told apart from a capture's ring by sitting
     on the square's edge rather than inside it. */
  .square.selected {
    box-shadow: inset 0 0 0 calc(var(--board-size) / 110) var(--target);
  }

  .square:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
    z-index: 1;
  }

  .piece {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-family: 'Segoe UI Symbol', 'Noto Sans Symbols 2', 'DejaVu Sans', serif;
    font-size: calc(var(--board-size) / 10.5);
    line-height: 1;
    pointer-events: none;
  }

  /* A thin outline in the opposite colour keeps each piece readable on both
     kinds of square. */
  .light-piece {
    color: var(--piece-light);
    text-shadow:
      1px 0 0 var(--piece-dark),
      -1px 0 0 var(--piece-dark),
      0 1px 0 var(--piece-dark),
      0 -1px 0 var(--piece-dark);
  }

  .dark-piece {
    color: var(--piece-dark);
    text-shadow:
      1px 0 0 var(--piece-light),
      -1px 0 0 var(--piece-light),
      0 1px 0 var(--piece-light),
      0 -1px 0 var(--piece-light);
  }

  /* Legal destinations: always drawn, never hover-only. A dot on an empty
     square, a ring around a capture. */
  .mark {
    position: absolute;
    top: 35%;
    left: 35%;
    width: 30%;
    height: 30%;
    border-radius: 50%;
    background: var(--target);
    box-shadow: 0 0 0 2px var(--piece-light);
    pointer-events: none;
  }

  .mark.capture {
    top: 6%;
    left: 6%;
    width: 88%;
    height: 88%;
    background: none;
    border: calc(var(--board-size) / 120) solid var(--target);
    box-shadow: none;
  }

  .coord {
    position: absolute;
    font-size: calc(var(--board-size) / 42);
    font-weight: 700;
    line-height: 1;
    pointer-events: none;
  }

  .coord.rank {
    top: 3%;
    left: 4%;
  }

  .coord.file {
    bottom: 3%;
    right: 5%;
  }

  .square.light .coord {
    color: var(--sq-dark);
  }

  .square.dark .coord {
    color: var(--sq-light);
  }

  .promotion {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
  }

  .promotion-panel {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 12px;
    background: var(--btn);
    border: 2px solid var(--border);
    border-radius: 10px;
    color: var(--text);
  }

  .promotion-panel p {
    margin: 0;
    font-weight: 600;
  }

  .promotion-choices {
    display: flex;
    gap: 6px;
  }

  .promotion-choice {
    position: relative;
    width: calc(var(--board-size) / 7);
    height: calc(var(--board-size) / 7);
    padding: 0;
    background: var(--sq-light);
    border: 1px solid var(--border);
    border-radius: 8px;
    cursor: pointer;
  }

  .promotion-choice .piece {
    font-size: calc(var(--board-size) / 10);
  }

  .cancel {
    padding: 6px 16px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
  }

  /* A hover tint is a nicety on top of the always-visible marks, never the
     only signal, so it is gated to devices that really hover. */
  @media (hover: hover) and (pointer: fine) {
    .promotion-choice:hover,
    .cancel:hover {
      background: var(--btn-hover);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .square {
      transition: none;
    }
  }
</style>
