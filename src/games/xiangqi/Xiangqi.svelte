<script module lang="ts">
  export type Labels = 'characters' | 'letters'

  /**
   * The piece-label choice outlives the component, so it is remembered for
   * the rest of the session -- leaving for the menu and coming back keeps it.
   */
  let rememberedLabels: Labels = 'characters'
</script>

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
    COLUMNS,
    destinations,
    generalPoint,
    isCapture,
    letterOf,
    newGame,
    other,
    play,
    pointName,
    POINTS,
    ROWS,
    type Game,
    type Piece,
    type PieceType,
    type Side,
  } from './game'

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  // The shared setup flow speaks in X and O. Xiangqi's sides map onto them
  // here and nowhere else: the toss winner's "mark" is the side they chose.
  const MARK_OF: Record<Side, Player> = { red: 'X', black: 'O' }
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

  const DRAW_TEXT = {
    repetition: 'Draw — the same position arose three times.',
    'sixty-move': 'Draw — sixty moves each without a capture.',
    'no-attackers': 'Draw — neither side has a piece that can cross the river.',
  } as const

  const FILES = 'abcdefghi'

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole.
  let game = $state.raw<Game>(newGame())

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** The point whose piece is picked up, waiting for a destination. */
  let selected = $state<number | null>(null)
  /** Why the last click did nothing, shown in place of the status line. */
  let notice = $state<string | null>(null)
  /** The keyboard's position on the board: the board's one tab stop. */
  let cursor = $state(0)
  let labels = $state<Labels>(rememberedLabels)

  let boardEl = $state<HTMLElement | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(game.status)
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.turn)
  const board = $derived(game.board)

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, MARK_OF[turn]),
  )

  /** Player 1's side, which is drawn at the bottom and never turns round. */
  const bottom = $derived<Side>(
    roleOf(setup, 'X') === 'first' ? 'red' : 'black',
  )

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

  function sideLabelOf(side: Side): string {
    const who = roleLabel(setup.mode, roleOf(setup, MARK_OF[side]))
    return `${who} (${SIDE_LABEL[side]})`
  }

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      const winner = sideLabelOf(result.winner)
      switch (result.reason) {
        case 'checkmate':
          return `Checkmate — ${winner} wins!`
        case 'no-moves':
          return `${sideLabelOf(turn)} has no legal move — ${winner} wins!`
        case 'perpetual':
          // Whoever gave the checks lost, whichever side the cycle ended on.
          return `Perpetual check by ${sideLabelOf(other(result.winner))} — ${winner} wins!`
      }
    }
    if (result.kind === 'draw') return DRAW_TEXT[result.reason]
    if (notice) return notice
    const mover = `${sideLabelOf(turn)} to move`
    return result.check ? `${mover} — in check!` : mover
  })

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
    notice = null
    // Start the keyboard on Player 1's general rather than a corner.
    cursor = generalPoint(game.board, bottom)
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

  /** One click (or Enter) on a point, per the doc's "Playing a move". */
  function activate(point: number) {
    cursor = point
    if (over || awaitingComputer) return
    notice = null

    if (selected !== null && targets.has(point)) {
      const next = play(game, { from: selected, to: point })
      selected = null
      if (next !== game) game = next
      return
    }

    const piece = board[point]
    if (piece && piece.side !== turn) {
      selected = null
      notice = `That is a ${SIDE_LABEL[piece.side]} piece — it is ${SIDE_LABEL[turn]}'s move.`
      return
    }
    if (point === selected || !piece) {
      selected = null
      return
    }
    if (destinations(game, point).length === 0) {
      selected = null
      notice =
        result.kind === 'in-progress' && result.check
          ? `That ${piece.type} can't answer the check.`
          : `That ${piece.type} has no legal move.`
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
      notice = null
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

  function toggleLabels() {
    labels = labels === 'letters' ? 'characters' : 'letters'
    rememberedLabels = labels
  }

  function playAgain() {
    // Same mode, difficulty and sides — only the board is reset.
    resetBoard()
  }

  // Drive the computer's turn. The search runs *after* the delay, so its cost
  // is on top of it -- which is why Hard is bounded by a node budget.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      game = play(snapshot, chooseMove(snapshot, difficulty))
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
</script>

<div class="game">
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
    <!-- Said in so many words, because in Tic Tac Toe the toss winner moves
         first whatever they pick, and here they would not. -->
    <p class="note">
      Red always moves first. Choose Red to open the game, or Black to answer.
    </p>
    <div class="choices">
      <button class="wide" aria-label="Red" onclick={() => chooseSide('red')}>
        <span class="level">Red</span>
        <span class="blurb">Moves first</span>
      </button>
      <button
        class="wide"
        aria-label="Black"
        onclick={() => chooseSide('black')}
      >
        <span class="level">Black</span>
        <span class="blurb">Moves second</span>
      </button>
    </div>
  {:else}
    <div class="status-row">
      <p class="status" aria-live="polite">{statusText}</p>
      <!-- On the Play screen rather than in setup: a player may want to flip
           it mid-game to check which piece is which. -->
      <button
        class="labels-switch"
        role="switch"
        aria-checked={labels === 'letters'}
        onclick={toggleLabels}>Letters</button
      >
    </div>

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
                <span
                  class="mark"
                  class:capture={piece !== null}
                  aria-hidden="true"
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
  /* Same shape as the Tic Tac Toe screens; see that component for why the
     pre-game screens stay on the shell tokens while the board takes the
     --game-* set. */
  .game {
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

    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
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

  .status-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: min(90vw, 420px);
  }

  /* Two lines reserved: "Player 2 (Black) to move — in check!" and the longer
     results wrap at the narrowest window, and a status line that grew by a
     line mid-game would push the board down. */
  .status {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: var(--fs-button);
    min-height: 2.6em;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }

  .labels-switch {
    flex: none;
    padding: 4px 10px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--btn);
    color: var(--text);
    font-size: 0.875rem;
    cursor: pointer;
  }

  .labels-switch[aria-checked='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  /* The shared sizing rule, applied to the board's taller side: its height is
     the shared maximum and its width nine-tenths of that. */
  .frame {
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

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
