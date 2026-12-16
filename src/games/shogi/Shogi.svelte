<script lang="ts">
  import { tick } from 'svelte'
  import type { Player } from '../shared/grid3'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    isComputer,
    roleLabel,
    roleOf,
    stepFor,
    tossWinner,
    type Coin,
    type Mode,
    type Setup,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { chooseMove, DIFFICULTIES } from './ai'
  import {
    capturedBy,
    columnOf,
    destinations,
    dropTargets,
    HAND_KINDS,
    isDrop,
    kingSquare,
    MOVE_LIMIT,
    newGame,
    other,
    play,
    promotionFor,
    rowOf,
    squareAt,
    squareName,
    type Game,
    type HandKind,
    type Move,
    type Piece,
    type Side,
  } from './game'

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  // The shared setup flow speaks in X and O. Shogi's sides map onto them here
  // and nowhere else: the toss winner's "mark" is the side they chose.
  const MARK_OF: Record<Side, Player> = { sente: 'X', gote: 'O' }
  const SIDE_LABEL: Record<Side, string> = { sente: 'Sente', gote: 'Gote' }

  // The traditional characters. Ownership is shown by which way a tile
  // points, never by colour; the kings differ only by convention.
  const FACE: Record<HandKind, string> = {
    rook: '飛',
    bishop: '角',
    gold: '金',
    silver: '銀',
    knight: '桂',
    lance: '香',
    pawn: '歩',
  }
  const PROMOTED_FACE: Partial<Record<HandKind, string>> = {
    rook: '龍',
    bishop: '馬',
    silver: '全',
    knight: '圭',
    lance: '杏',
    pawn: 'と',
  }
  const PROMOTED_NAME: Partial<Record<HandKind, string>> = {
    rook: 'dragon',
    bishop: 'horse',
    silver: 'promoted silver',
    knight: 'promoted knight',
    lance: 'promoted lance',
    pawn: 'tokin',
  }

  function face(piece: Piece): string {
    if (piece.kind === 'king') return piece.side === 'sente' ? '玉' : '王'
    return piece.promoted ? PROMOTED_FACE[piece.kind]! : FACE[piece.kind]
  }

  function pieceName(piece: Piece): string {
    if (piece.kind === 'king' || !piece.promoted) return piece.kind
    return PROMOTED_NAME[piece.kind]!
  }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole, and the
  // rules compare pieces by reference, which a proxy would silently break.
  let game = $state.raw<Game>(newGame())

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** A piece on the board or in hand, picked up and waiting for a square. */
  let selected = $state<{ from: number } | { drop: HandKind } | null>(null)
  /** A move that may promote, waiting for the player's choice. */
  let promoting = $state<{ from: number; to: number } | null>(null)
  /** Why the last click did nothing, shown in place of the last move. */
  let notice = $state<string | null>(null)
  /** The last move in words, written as it is played. */
  let lastText = $state('')
  /** The keyboard's position on the board: the board's one tab stop. */
  let cursor = $state(0)

  let boardEl = $state<HTMLElement | null>(null)
  let promotionEl = $state<HTMLElement | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(game.status)
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.position.turn)
  const board = $derived(game.position.board)

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, MARK_OF[turn]),
  )

  /** Player 1's side, which is drawn at the bottom and never turns round. */
  const bottom = $derived<Side>(
    roleOf(setup, 'X') === 'first' ? 'sente' : 'gote',
  )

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

  function sideLabelOf(side: Side): string {
    const who = roleLabel(setup.mode, roleOf(setup, MARK_OF[side]))
    return `${who} (${SIDE_LABEL[side]})`
  }

  const headline = $derived.by(() => {
    switch (result.kind) {
      case 'won':
        if (result.reason === 'checkmate') {
          return `Checkmate — ${sideLabelOf(result.winner)} wins!`
        }
        if (result.reason === 'no-moves') {
          return `No legal move — ${sideLabelOf(result.winner)} wins!`
        }
        return `Perpetual check — ${sideLabelOf(result.winner)} wins!`
      case 'draw':
        return result.reason === 'repetition'
          ? 'Draw by fourfold repetition.'
          : `Draw — the ${MOVE_LIMIT}-move limit was reached.`
      case 'in-progress': {
        const mover = `${sideLabelOf(turn)} to move`
        return result.check ? `${mover} — in check!` : mover
      }
    }
  })

  /** The second line: why a click was refused, how the game ended, or the last move. */
  const detail = $derived.by(() => {
    if (notice) return notice
    if (result.kind === 'won' && result.reason === 'no-moves') {
      return `${SIDE_LABEL[other(result.winner)]} has no legal move, and loses. ${lastText}`
    }
    if (result.kind === 'won' && result.reason === 'perpetual-check') {
      return `${SIDE_LABEL[other(result.winner)]} repeated the position by checking every move.`
    }
    if (result.kind === 'draw' && result.reason === 'repetition') {
      return 'The same position occurred four times.'
    }
    return lastText
  })

  function describe(move: Move): string {
    const side = SIDE_LABEL[game.position.turn]
    if (isDrop(move)) {
      return `Last move: ${side} dropped a ${move.drop} on ${squareName(move.to)}.`
    }
    const piece = board[move.from]!
    const taken = capturedBy(game.position, move)
    return (
      `Last move: ${side} ${pieceName(piece)} ` +
      `${squareName(move.from)}–${squareName(move.to)}` +
      (taken ? `, taking a ${pieceName(taken)}` : '') +
      (move.promote ? ', promoting' : '') +
      '.'
    )
  }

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

  function choose(mode: Mode) {
    setup = { ...setup, mode }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin() }
  }

  function resetBoard() {
    game = newGame()
    selected = null
    promoting = null
    notice = null
    lastText = ''
    // Start the keyboard on Player 1's rook-side pawn rather than a corner.
    cursor = bottom === 'sente' ? squareAt('7g') : squareAt('3c')
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    let next: Setup = { ...setup, call: c, flip }

    // The computer picks its own side, so that screen is skipped for it.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: Math.random() < 0.5 ? 'X' : 'O' }
    }

    setup = next
    pendingToss = null
    resetBoard()
  }

  function chooseSide(side: Side) {
    setup = { ...setup, startingMark: MARK_OF[side] }
    resetBoard()
  }

  function goBack() {
    // Clear any un-acknowledged toss first, so Back from the result panel
    // returns to the call rather than skipping the screen entirely.
    if (pendingToss) {
      pendingToss = null
      return
    }
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    setup = previous
  }

  /** Plays a move for either player, recording it in words first. */
  function commit(move: Move) {
    const text = describe(move)
    const next = play(game, move)
    selected = null
    promoting = null
    notice = null
    if (next === game) return
    lastText = text
    game = next
  }

  function canAct(): boolean {
    return !over && !awaitingComputer && !promoting
  }

  /** One click (or Enter) on a square, per the doc's "Playing a move". */
  function activate(square: number) {
    cursor = square
    if (!canAct()) return
    notice = null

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
      notice =
        result.kind === 'in-progress' && result.check
          ? `That ${pieceName(piece)} can't move — your king is in check.`
          : `That ${pieceName(piece)} has no legal move.`
      return
    }
    selected = { from: square }
  }

  /** A click on a piece in hand: pick it up, or put it back. */
  function activateHand(side: Side, kind: HandKind) {
    if (!canAct() || side !== turn) return
    notice = null
    if (selected && 'drop' in selected && selected.drop === kind) {
      selected = null
      return
    }
    if (dropTargets(game, kind).length === 0) {
      selected = null
      notice = `A ${kind} can't be dropped anywhere right now.`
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
      notice = null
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

  function playAgain() {
    // Same mode, difficulty and sides — only the board is reset.
    resetBoard()
  }

  // Put focus in the promotion choice when it opens, so the keyboard can
  // reach it: the board behind it is inert until it closes.
  $effect(() => {
    if (promoting && promotionEl) {
      promotionEl.querySelector<HTMLElement>('button')?.focus()
    }
  })

  // Drive the computer's turn. The search runs *after* the delay, so its cost
  // is on top of it -- which is why Hard is bounded by a work budget.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      commit(chooseMove(snapshot, difficulty))
    }, COMPUTER_DELAY_MS)

    return () => clearTimeout(timer)
  })

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const sideChooserLabel = $derived(
    setup.call && setup.flip
      ? roleLabel(setup.mode, tossWinner(setup.call, setup.flip))
      : '',
  )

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

<div class="game" class:playing={step === 'play'}>
  {#if step === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => choose('pvp')}>Player vs Player</button>
      <button onclick={() => choose('pvc')}>Player vs Computer</button>
    </div>
  {:else if step === 'difficulty'}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <!-- Named by the level alone and described by its blurb, so a screen
             reader announces the two separately (the Hard blurb's "beatable"
             matters) instead of running them together into one name. -->
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby={`blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`blurb-${level.id}`}>{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'toss'}
    {#if pendingToss}
      <h2>Coin toss</h2>
      <p class="toss-result" aria-live="polite">
        You called {pendingToss.call}. It was
        <strong>{pendingToss.flip}</strong>.<br />
        {tossWinnerLabel} wins the toss.
      </p>
      <div class="choices">
        <button onclick={acknowledgeToss}>Continue</button>
      </div>
    {:else}
      <h2>Call the coin</h2>
      <div class="choices">
        <button onclick={() => call('heads')}>Heads</button>
        <button onclick={() => call('tails')}>Tails</button>
      </div>
    {/if}
  {:else if step === 'mark'}
    <h2>{sideChooserLabel}, choose a side</h2>
    <!-- Said in so many words: the pieces are not coloured, so nothing else
         tells a newcomer that Sente opens. -->
    <p class="note">
      Sente moves first. Pick Sente to open the game, or Gote to answer.
    </p>
    <div class="choices">
      <button
        class="wide"
        aria-label="Sente"
        onclick={() => chooseSide('sente')}
      >
        <span class="level">Sente</span>
        <span class="blurb">Moves first</span>
      </button>
      <button class="wide" aria-label="Gote" onclick={() => chooseSide('gote')}>
        <span class="level">Gote</span>
        <span class="blurb">Moves second</span>
      </button>
    </div>
  {:else}
    <p class="status" aria-live="polite">
      <span class="headline">{headline}</span>
      <span class="detail">{detail}</span>
    </p>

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
                <span
                  class="mark"
                  class:capture={piece !== null}
                  aria-hidden="true"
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
                <button
                  aria-label="Do not promote"
                  onclick={() => promote(false)}
                >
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

    <!-- Always rendered, only hidden, so the row keeps its space in the column.
         Inserting it at game over grew the centred column and shunted the board
         upwards mid-game. `inert` keeps the hidden buttons out of the focus
         order and the accessibility tree. -->
    <div class="choices row endgame" class:hidden={!over} inert={!over}>
      <button onclick={playAgain}>Play Again</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the Chess screens; see Tic Tac Toe for why the pre-game
     screens stay on the shell tokens while the board takes the --game-* set. */
  .game {
    /* The shared sizing rule, so every board in the app shares one number:
       nine squares across 420px is about 46px each. */
    --board-size: min(90vw, 55vh, 420px);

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
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  /* The play screen is tight on height at the 400x600 minimum: status, two
     hands, the board and the end-of-game row must all fit without scrolling. */
  .game.playing {
    gap: 8px;
  }

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  .note {
    margin: 0;
    max-width: 420px;
    text-align: center;
    font-size: var(--fs-note);
    color: var(--text-muted);
  }

  .choices {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
    max-width: 420px;
  }

  .choices.row {
    flex-direction: row;
    justify-content: center;
    flex-wrap: wrap;
  }

  .choices button {
    width: 100%;
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices.row button {
    width: auto;
    min-width: 160px;
  }

  /* Slimmer than the setup buttons, for the height budget. */
  .endgame button {
    padding: 8px 12px;
    font-size: 1.0625rem;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover {
    background: var(--btn-hover);
  }

  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .wide {
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: center;
  }

  .level {
    font-size: var(--fs-button);
  }

  .blurb {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .toss-result {
    margin: 0;
    text-align: center;
    font-size: 1.125rem;
    line-height: 1.6;
  }

  /* Exactly two lines, each kept to one line, so no message -- however long
     -- can grow the status and push the board down mid-game. The full text
     is still read out in full. */
  .status {
    margin: 0;
    width: min(90vw, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    line-height: 1.25;
  }

  .headline,
  .detail {
    max-width: 100%;
    min-height: 1.25em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .headline {
    font-size: 1.0625rem;
    font-weight: 600;
  }

  /* Muted caption text, so it takes the shell's secondary token. */
  .detail {
    font-size: 0.8125rem;
    color: var(--text-muted);
  }

  .table {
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

  .back {
    padding: 8px 16px;
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 1rem;
    cursor: pointer;
    text-decoration: underline;
  }

  .back:hover {
    color: var(--text);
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
    .square,
    .choices button {
      transition: none;
    }
  }
</style>
