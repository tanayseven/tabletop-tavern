<!--
  The shogi table on its own: the board, both hands and the promotion choice
  drawn over the board. Shared by the hot-seat/computer game and the online
  one, which differ only in who decides that the table may be played and what
  happens to a finished move.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte'
  import {
    columnOf,
    destinations,
    dropTargets,
    HAND_KINDS,
    isDrop,
    kingSquare,
    other,
    promotionFor,
    rowOf,
    squareAt,
    squareName,
    type Game,
    type HandKind,
    type Move,
    type Side,
  } from './game'
  import { FACE, face, PROMOTED_FACE, pieceName, SIDE_LABEL } from './text'

  let {
    game,
    bottom,
    locked,
    onmove,
    onnotice,
  }: {
    game: Game
    /** The side drawn at the bottom of the board, with its hand below it. */
    bottom: Side
    /** True when a click on the table should do nothing. */
    locked: boolean
    /** A finished move, legal for `game`. */
    onmove: (move: Move) => void
    /** Why the last click did nothing, or `null` to clear it. */
    onnotice: (notice: string | null) => void
  } = $props()

  /** Player 1's rook-side pawn rather than a corner. */
  function startCursor(side: Side): number {
    return side === 'sente' ? squareAt('7g') : squareAt('3c')
  }

  /** A piece on the board or in hand, picked up and waiting for a square. */
  let selected = $state<{ from: number } | { drop: HandKind } | null>(null)
  /** A move that may promote, waiting for the player's choice. */
  let promoting = $state<{ from: number; to: number } | null>(null)
  /** The keyboard's position on the board: the board's one tab stop. */
  // Whatever side is at the bottom when the table first appears.
  let cursor = $state(untrack(() => startCursor(bottom)))

  let boardEl = $state<HTMLElement | null>(null)
  let promotionEl = $state<HTMLElement | null>(null)

  /** Starts the keyboard afresh, as a new game does. */
  export function reset() {
    selected = null
    promoting = null
    cursor = startCursor(bottom)
  }

  const result = $derived(game.status)
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.position.turn)
  const board = $derived(game.position.board)

  /**
   * Changes only when a move has been played, not whenever an equal game
   * arrives (as it does online, where every update is a fresh copy).
   */
  const moveKey = $derived(
    `${game.history.length}:${game.history[game.history.length - 1]}`,
  )

  // A move from anywhere drops whatever was picked up.
  $effect(() => {
    void moveKey
    selected = null
    promoting = null
  })

  /** Squares in reading order, top-left first, as seen from `bottom`. */
  const order = $derived(
    Array.from({ length: 81 }, (_, i) => (bottom === 'sente' ? i : 80 - i)),
  )

  const targets = $derived.by(() => {
    if (!selected || over) return new Set<number>()
    return new Set(
      'drop' in selected
        ? dropTargets(game, selected.drop)
        : destinations(game, selected.from),
    )
  })

  const checkedKing = $derived(
    result.kind === 'in-progress' && result.check
      ? kingSquare(board, turn)
      : // A mated king is still in check, and the board should say so.
        result.kind === 'won' && result.reason === 'checkmate'
        ? kingSquare(board, turn)
        : -1,
  )

  function squareLabel(square: number): string {
    const piece = board[square]
    let label = `${squareName(square)}, ${
      piece ? `${SIDE_LABEL[piece.side]} ${pieceName(piece)}` : 'empty'
    }`
    if (selected && 'from' in selected && selected.from === square) {
      label += ', selected'
    }
    if (square === checkedKing) label += ', in check'
    if (targets.has(square)) {
      label += piece ? ', legal move, capture' : ', legal move'
    }
    return label
  }

  function isLastMove(square: number): boolean {
    const last = game.lastMove
    if (!last) return false
    return last.to === square || (!isDrop(last) && last.from === square)
  }

  function commit(move: Move) {
    selected = null
    promoting = null
    onmove(move)
  }

  function canAct(): boolean {
    return !over && !locked && !promoting
  }

  /** One click (or Enter) on a square, per the doc's "Playing a move". */
  function activate(square: number) {
    cursor = square
    if (!canAct()) return
    onnotice(null)

    if (selected && targets.has(square)) {
      if ('drop' in selected) {
        commit({ drop: selected.drop, to: square })
        return
      }
      const from = selected.from
      const promotion = promotionFor(game, from, square)
      if (promotion === 'choice') promoting = { from, to: square }
      else commit({ from, to: square, promote: promotion === 'forced' })
      return
    }

    const piece = board[square]
    const reselect =
      selected !== null && 'from' in selected && selected.from === square
    if (reselect || !piece || piece.side !== turn) {
      selected = null
      return
    }
    if (destinations(game, square).length === 0) {
      selected = null
      onnotice(
        result.kind === 'in-progress' && result.check
          ? `That ${pieceName(piece)} can't move — your king is in check.`
          : `That ${pieceName(piece)} has no legal move.`,
      )
      return
    }
    selected = { from: square }
  }

  /** A click on a piece in hand: pick it up, or put it back. */
  function activateHand(side: Side, kind: HandKind) {
    if (!canAct() || side !== turn) return
    onnotice(null)
    if (selected && 'drop' in selected && selected.drop === kind) {
      selected = null
      return
    }
    if (dropTargets(game, kind).length === 0) {
      selected = null
      onnotice(`A ${kind} can't be dropped anywhere right now.`)
      return
    }
    selected = { drop: kind }
  }

  function promote(yes: boolean) {
    if (!promoting) return
    commit({ ...promoting, promote: yes })
    // The dialog that held focus is gone; hand it back to the board.
    focusCursor()
  }

  /** Cancelling takes the move back: the piece stays and nothing is selected. */
  function cancelPromotion() {
    promoting = null
    selected = null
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
    const row = Math.min(8, Math.max(0, Math.floor(index / 9) + delta[0]))
    const column = Math.min(8, Math.max(0, (index % 9) + delta[1]))
    cursor = order[row * 9 + column]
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

  const promotingPiece = $derived(promoting ? board[promoting.from] : null)
</script>

{#snippet hand(side: Side)}
  <div
    class="hand"
    role="group"
    aria-label={`${SIDE_LABEL[side]}'s hand`}
    inert={promoting !== null}
  >
    <!-- The name sits inside the row as a small tag rather than on a line of
         its own: at the 400x600 minimum there is no height to spare. -->
    <span class="tag" aria-hidden="true">{SIDE_LABEL[side]}<br />hand</span>
    {#each HAND_KINDS as kind (kind)}
      {@const count = game.position.hands[side][kind]}
      <button
        class="slot"
        class:empty={count === 0}
        disabled={count === 0}
        aria-pressed={side === turn &&
          selected !== null &&
          'drop' in selected &&
          selected.drop === kind}
        aria-label={`${SIDE_LABEL[side]}'s ${kind}s in hand: ${count}`}
        onclick={() => activateHand(side, kind)}
      >
        <span class="tile" class:away={side !== bottom} aria-hidden="true">
          <span class="face">{FACE[kind]}</span>
        </span>
        <span class="count" aria-hidden="true">{count}</span>
      </button>
    {/each}
  </div>
{/snippet}

<div class="table">
  {@render hand(other(bottom))}

  <div class="board-wrap">
    <!-- One tab stop for the whole board: only the cursor's square is
         tabbable, and the arrow keys move it. `group` rather than `grid`
         because the squares are buttons, not ARIA grid cells. -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      class="board"
      role="group"
      aria-label="Shogi board"
      bind:this={boardEl}
      inert={promoting !== null}
      onkeydown={onBoardKey}
    >
      {#each order as square, index (square)}
        {@const piece = board[square]}
        <button
          class="square"
          class:last={isLastMove(square)}
          class:check={square === checkedKing}
          class:selected={selected !== null &&
            'from' in selected &&
            selected.from === square}
          data-square={square}
          tabindex={square === cursor ? 0 : -1}
          aria-label={squareLabel(square)}
          onclick={() => activate(square)}
        >
          {#if piece}
            <span
              class="tile"
              class:away={piece.side !== bottom}
              class:promoted={piece.promoted}
              aria-hidden="true"
            >
              <span class="face">{face(piece)}</span>
            </span>
          {/if}
          {#if targets.has(square)}
            <span class="mark" class:capture={piece !== null} aria-hidden="true"
            ></span>
          {/if}
          {#if index < 9}
            <span class="coord file" aria-hidden="true"
              >{9 - columnOf(square)}</span
            >
          {/if}
          {#if index % 9 === 8}
            <span class="coord rank" aria-hidden="true"
              >{'abcdefghi'[rowOf(square)]}</span
            >
          {/if}
        </button>
      {/each}
    </div>

    {#if promoting && promotingPiece && promotingPiece.kind !== 'king'}
      <!-- Over the board rather than beside it, so the board never moves. -->
      <div
        class="promotion"
        role="dialog"
        aria-label="Promote this piece?"
        tabindex="-1"
        bind:this={promotionEl}
        onkeydown={onPromotionKey}
      >
        <div class="promotion-panel">
          <p>Promote this {pieceName(promotingPiece)}?</p>
          <div class="promotion-choices">
            <button aria-label="Promote" onclick={() => promote(true)}>
              <span class="choice-face" aria-hidden="true"
                >{PROMOTED_FACE[promotingPiece.kind]}</span
              >
              Promote
            </button>
            <button aria-label="Do not promote" onclick={() => promote(false)}>
              <span class="choice-face" aria-hidden="true"
                >{FACE[promotingPiece.kind]}</span
              >
              Do not promote
            </button>
          </div>
          <button class="cancel" onclick={cancelPromotion}>Cancel</button>
        </div>
      </div>
    {/if}
  </div>

  {@render hand(bottom)}
</div>

<style>
  .table {
    /* The shared sizing rule, so every board in the app shares one number:
       nine squares across 420px is about 46px each. */
    --board-size: var(--shogi-board-size, min(90vw, 55vh, 420px));

    /* Squares, tiles and highlights are blends of the game palette -- no new
       colours. The tiles take the board background and the squares a wash of
       amber over it, so a piece reads as a tile in both themes. */
    --sq: color-mix(in srgb, var(--game-win-highlight) 35%, var(--game-bg));
    --sq-last: color-mix(
      in srgb,
      var(--game-win-highlight) 70%,
      var(--game-bg)
    );
    --sq-check: color-mix(in srgb, var(--game-x) 55%, var(--game-bg));
    --sq-empty: color-mix(in srgb, var(--game-grid) 18%, var(--game-bg));
    --tile: var(--game-bg);
    --target: var(--game-o);

    display: flex;
    flex-direction: column;
    gap: 4px;
    width: var(--board-size);
  }

  /* Seven equal slots and the tag, as wide as the board and one square tall.
     Every kind is always shown, even at zero, so the row never changes size
     when the first piece is captured. */
  .hand {
    display: grid;
    grid-template-columns: 2.6em repeat(7, minmax(0, 1fr));
    grid-template-rows: calc(var(--board-size) / 9);
    gap: 3px;
    font-size: 0.75rem;
  }

  .tag {
    min-width: 0;
    align-self: center;
    line-height: 1.1;
    text-align: center;
    color: var(--text-muted);
  }

  .slot {
    position: relative;
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--sq);
    color: var(--game-text);
    cursor: pointer;
  }

  .slot.empty {
    background: var(--sq-empty);
    color: var(--text-muted);
    cursor: default;
  }

  /* Greyed by mixing colours rather than fading: opacity would blend the
     tile into whatever themed colour lies behind it. */
  .slot.empty .face {
    background: var(--sq-empty);
    color: var(--text-muted);
  }

  .slot[aria-pressed='true'] {
    box-shadow: inset 0 0 0 3px var(--target);
  }

  .slot .tile {
    position: relative;
    width: 52%;
    height: 78%;
    font-size: max(14px, calc(var(--board-size) / 26));
  }

  .count {
    font-size: 0.875rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .slot:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .board-wrap {
    position: relative;
    width: var(--board-size);
    aspect-ratio: 1;
  }

  .board {
    display: grid;
    /* Both axes explicit. Implicit rows are content-sized, so a row would grow
       the moment a piece arrived in it. */
    grid-template-columns: repeat(9, 1fr);
    grid-template-rows: repeat(9, 1fr);
    gap: 1px;
    width: 100%;
    height: 100%;
    background: var(--game-grid);
    border: 3px solid var(--game-grid);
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
    background: var(--sq);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .square.last {
    background: var(--sq-last);
  }

  .square.check {
    background: var(--sq-check);
  }

  /* The selected piece: a ring on the square's edge, told apart from a
     capture's ring, which sits inside it. */
  .square.selected {
    box-shadow: inset 0 0 0 calc(var(--board-size) / 110) var(--target);
  }

  .square:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
    z-index: 1;
  }

  /* A piece: a five-sided tile pointing at its opponent, outlined by a drop
     shadow (a border would be clipped away with the corners). Ownership is
     the direction it points, never its colour. */
  .tile {
    pointer-events: none;
    filter: drop-shadow(0 0 1px var(--game-grid));
  }

  .square .tile {
    position: absolute;
    left: 9%;
    top: 5%;
    width: 82%;
    height: 90%;
    /* 20px at the 400x600 minimum, the smallest that stays readable. */
    font-size: max(20px, calc(var(--board-size) * 0.06));
  }

  .tile.away {
    transform: rotate(180deg);
  }

  .face {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding-top: 12%;
    clip-path: polygon(50% 0, 86% 16%, 100% 100%, 0 100%, 14% 16%);
    background: var(--tile);
    color: var(--game-text);
    font-family:
      'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif JP', 'Noto Serif CJK JP',
      serif;
    font-weight: 700;
    line-height: 1;
  }

  /* A second cue only: promoted pieces already have their own characters. */
  .tile.promoted .face {
    color: var(--game-x);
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
    box-shadow: 0 0 0 2px var(--game-bg);
    pointer-events: none;
  }

  .mark.capture {
    top: 4%;
    left: 4%;
    width: 92%;
    height: 92%;
    background: none;
    border: calc(var(--board-size) / 120) solid var(--target);
    box-shadow: none;
  }

  .coord {
    position: absolute;
    font-size: calc(var(--board-size) / 48);
    font-weight: 700;
    line-height: 1;
    color: color-mix(in srgb, var(--game-text) 70%, var(--sq));
    pointer-events: none;
  }

  .coord.file {
    top: 2%;
    left: 4%;
  }

  .coord.rank {
    bottom: 3%;
    right: 4%;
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

  .promotion-choices button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 8px 12px;
    background: var(--sq);
    border: 1px solid var(--border);
    border-radius: 8px;
    color: var(--game-text);
    cursor: pointer;
  }

  .choice-face {
    font-size: 1.5rem;
    font-weight: 700;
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
    .promotion-choices button:hover,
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
