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
    columnOf,
    counts,
    legalMoves,
    newGame,
    play,
    rowOf,
    SIZE,
    squareName,
    status,
    type EndReason,
    type Game,
    type Side,
  } from './game'

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  // The shared setup flow speaks in X and O. Reversi's sides map onto them
  // here and nowhere else: the toss winner's "mark" is the side they chose,
  // and X is Dark because Dark always moves first.
  const MARK_OF: Record<Side, Player> = { dark: 'X', light: 'O' }
  const SIDE_LABEL: Record<Side, string> = { dark: 'Dark', light: 'Light' }

  /** Why the game ended, given the final counts. */
  function endText(reason: EndReason, dark: number): string {
    if (reason === 'full') return 'The board is full.'
    if (reason === 'blocked') return 'Neither side can move.'
    return `${dark === 0 ? 'Dark' : 'Light'} has no discs left.`
  }

  const FILES = [...'abcdefgh']
  const RANKS = [1, 2, 3, 4, 5, 6, 7, 8]
  const SQUARE_INDEXES = Array.from({ length: SIZE * SIZE }, (_, i) => i)

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole, and the
  // component compares games by reference to spot a stale computer move.
  let game = $state.raw<Game>(newGame())

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** The keyboard's position on the board: the board's one tab stop. */
  let cursor = $state(0)
  let boardEl = $state<HTMLElement | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(status(game))
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.turn)
  const tally = $derived(counts(game.board))

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, MARK_OF[turn]),
  )

  /** Legal squares are only marked while a person is to move. */
  const targets = $derived(
    over || awaitingComputer ? new Set<number>() : new Set(legalMoves(game)),
  )

  function sideLabelOf(side: Side): string {
    const who = roleLabel(setup.mode, roleOf(setup, MARK_OF[side]))
    return `${who} (${SIDE_LABEL[side]})`
  }

  const statusText = $derived.by(() => {
    if (result.kind === 'over') {
      const reason = endText(result.reason, tally.dark)
      if (result.winner === null) {
        return `${reason} It's a draw, ${tally.dark} to ${tally.light}.`
      }
      const loser = result.winner === 'dark' ? 'light' : 'dark'
      const who = roleLabel(setup.mode, roleOf(setup, MARK_OF[result.winner]))
      return (
        `${reason} ${who} wins (${SIDE_LABEL[result.winner]}), ` +
        `${tally[result.winner]} to ${tally[loser]}.`
      )
    }
    const mover = `${sideLabelOf(turn)} to move`
    // The pass stays announced until the next disc is placed.
    if (game.passed) {
      return `${sideLabelOf(game.passed)} has no legal move and passes. ${mover} again.`
    }
    return mover
  })

  const countText = $derived(
    `Dark ${tally.dark} · Light ${tally.light} · Empty ${tally.empty}`,
  )

  function squareLabel(square: number): string {
    const cell = game.board[square]
    let label = `${squareName(square)}, ${cell ? `${SIDE_LABEL[cell]} disc` : 'empty'}`
    if (targets.has(square)) label += ', legal move'
    if (square === game.lastMove) label += ', last move'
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
    // Start the keyboard on d3, one of Dark's four opening squares.
    cursor = 19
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

  /** One click (or Enter or Space) on a square. */
  function activate(square: number) {
    cursor = square
    // An occupied or non-flipping square, a finished game or the computer's
    // turn: nothing happens, and the turn isn't used up.
    if (over || awaitingComputer) return
    game = play(game, square)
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
    const delta = moves[event.key]
    if (!delta) return
    event.preventDefault()
    const row = Math.min(SIZE - 1, Math.max(0, rowOf(cursor) + delta[0]))
    const column = Math.min(SIZE - 1, Math.max(0, columnOf(cursor) + delta[1]))
    cursor = row * SIZE + column
    focusCursor()
  }

  function playAgain() {
    // Same mode, difficulty and sides -- Dark still moves first.
    resetBoard()
  }

  // Drive the computer's turn. A pass by the person leaves the turn with the
  // computer, which hands this effect a new game and so a fresh move.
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
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby={`reversi-blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`reversi-blurb-${level.id}`}
            >{level.blurb}</span
          >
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
      Dark always moves first. Pick Dark to open the game, or Light to answer.
    </p>
    <div class="choices">
      <button
        class="wide"
        aria-label="Dark"
        aria-describedby="reversi-dark-blurb"
        onclick={() => chooseSide('dark')}
      >
        <span class="level">Dark</span>
        <span class="blurb" id="reversi-dark-blurb">Moves first</span>
      </button>
      <button
        class="wide"
        aria-label="Light"
        aria-describedby="reversi-light-blurb"
        onclick={() => chooseSide('light')}
      >
        <span class="level">Light</span>
        <span class="blurb" id="reversi-light-blurb">Moves second</span>
      </button>
    </div>
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <div class="board-wrap">
      <span class="corner" aria-hidden="true"></span>
      <div class="files" aria-hidden="true">
        {#each FILES as file (file)}<span>{file}</span>{/each}
      </div>
      <div class="ranks" aria-hidden="true">
        {#each RANKS as rank (rank)}<span>{rank}</span>{/each}
      </div>

      <!-- One tab stop for the whole board: only the cursor's square is
           tabbable, and the arrow keys move it. `group` rather than `grid`
           because the squares are buttons, not ARIA grid cells. -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        class="board"
        role="group"
        aria-label="Reversi board"
        bind:this={boardEl}
        onkeydown={onBoardKey}
      >
        {#each SQUARE_INDEXES as square (square)}
          {@const cell = game.board[square]}
          <button
            class="square"
            class:target={targets.has(square)}
            data-square={square}
            tabindex={square === cursor ? 0 : -1}
            aria-label={squareLabel(square)}
            onclick={() => activate(square)}
          >
            {#if cell}
              <span
                class="disc"
                class:dark={cell === 'dark'}
                class:light={cell === 'light'}
                aria-hidden="true"
              ></span>
            {:else if targets.has(square)}
              <span class="dot" aria-hidden="true"></span>
            {/if}
            {#if square === game.lastMove}
              <span class="last" aria-hidden="true"></span>
            {/if}
          </button>
        {/each}
      </div>
    </div>

    <!-- Always present, so it never appears mid-game and pushes the board. -->
    <p class="count">{countText}</p>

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
    /* Discs keep their lightness in both palettes, so "Light" and "Dark"
       never swap meaning with the theme. --game-bg and --game-text trade
       places between the palettes, so these trade them back. The overrides
       below repeat app.css's own two dark selectors -- the system preference
       and the manual switch -- because CSS cannot share one block between a
       media query and an attribute selector. */
    --disc-light: var(--game-bg);
    --disc-dark: var(--game-text);

    /* The traditional green baize, as a blend of the teal O mark with the
       light disc colour: a mid tone, so the dark disc and the light ring both
       stand off it in either palette. */
    --felt: color-mix(in srgb, var(--game-o) 70%, var(--disc-light));
    --mark: var(--game-win-highlight);

    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .game {
      --disc-light: var(--game-text);
      --disc-dark: var(--game-bg);
    }
  }

  :global(:root[data-theme='dark']) .game {
    --disc-light: var(--game-text);
    --disc-dark: var(--game-bg);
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

  /* Two lines reserved, for the longest message: a pass followed by whose
     turn it is. A status line that grew by a line mid-game would push the
     board down. */
  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 2.6em;
    max-width: min(90vw, 420px);
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }

  /* The shared sizing rule. The coordinates sit inside this same box, in a
     thin first row and column, so they never add to it. */
  .board-wrap {
    --board-size: min(90vw, 55vh, 420px);
    --label: calc(var(--board-size) / 24);
    display: grid;
    /* Both axes explicit, at this level and inside the board below. */
    grid-template-columns: var(--label) 1fr;
    grid-template-rows: var(--label) 1fr;
    width: var(--board-size);
    aspect-ratio: 1;
  }

  .files,
  .ranks {
    display: grid;
    min-width: 0;
    min-height: 0;
    font-size: calc(var(--label) * 0.8);
    font-weight: 700;
    line-height: 1;
    color: var(--text-muted);
  }

  .files {
    grid-column: 2;
    grid-row: 1;
    grid-template-columns: repeat(8, 1fr);
    grid-template-rows: 1fr;
    place-items: center;
  }

  .ranks {
    grid-column: 1;
    grid-row: 2;
    grid-template-columns: 1fr;
    grid-template-rows: repeat(8, 1fr);
    place-items: center;
  }

  .corner {
    grid-column: 1;
    grid-row: 1;
  }

  .board {
    grid-column: 2;
    grid-row: 2;
    display: grid;
    /* Both axes explicit. Implicit rows are content-sized, so a row would grow
       the moment a disc arrived in it. */
    grid-template-columns: repeat(8, 1fr);
    grid-template-rows: repeat(8, 1fr);
    min-width: 0;
    min-height: 0;
    /* The grid lines are the board showing through the gaps, as in Tic Tac
       Toe; the padding carries the same colour round the outside. */
    gap: 1px;
    padding: 3px;
    background: var(--game-grid);
  }

  .square {
    position: relative;
    /* A grid item won't shrink below its content by default; opt out so
       nothing can ever widen a track. Everything inside is absolutely placed
       anyway, so it never takes part in sizing. */
    min-width: 0;
    min-height: 0;
    margin: 0;
    padding: 0;
    border: none;
    background: var(--felt);
    cursor: default;
  }

  .square.target {
    cursor: pointer;
  }

  .square:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
    z-index: 1;
  }

  /* Dark is a solid disc and Light a thick ring: they differ by shape, not
     only by shade. Each carries a thin edge in the other's colour so it stays
     readable on the felt in either palette. */
  .disc {
    position: absolute;
    inset: 12%;
    border-radius: 50%;
    pointer-events: none;
  }

  .disc.dark {
    background: var(--disc-dark);
    box-shadow: 0 0 0 1px var(--disc-light);
  }

  .disc.light {
    border: calc(var(--board-size) / 56) solid var(--disc-light);
    box-shadow:
      0 0 0 1px var(--disc-dark),
      inset 0 0 0 1px var(--disc-dark);
  }

  /* A legal square: a small dot, always drawn, never hover-only. */
  .dot {
    position: absolute;
    inset: 40%;
    border-radius: 50%;
    background: var(--mark);
    box-shadow: 0 0 0 1px var(--disc-dark);
    pointer-events: none;
  }

  /* The last disc placed: a dashed square frame, a shape neither disc nor dot
     has. */
  .last {
    position: absolute;
    inset: 4%;
    border: 2px dashed var(--mark);
    pointer-events: none;
  }

  /* Muted caption text, so it takes the shell's secondary rather than a game
     token. One short line that fits at 400px wide. */
  .count {
    margin: 0;
    font-size: var(--fs-note);
    color: var(--text-muted);
    text-align: center;
    white-space: nowrap;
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

  /* A hover tint is a nicety on top of the always-visible dots, never the
     only signal, so it is gated to devices that really hover. */
  @media (hover: hover) and (pointer: fine) {
    .square.target:hover {
      background: color-mix(in srgb, var(--mark) 25%, var(--felt));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
