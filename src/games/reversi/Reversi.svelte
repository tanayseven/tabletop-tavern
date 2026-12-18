<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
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
  import Board from './Board.svelte'
  import {
    counts,
    legalMoves,
    newGame,
    play,
    status,
    type EndReason,
    type Game,
    type Side,
  } from './game'

  /** The keyboard's position on the board, which Play Again resets. */
  let cursor = $state(0)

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

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole, and the
  // component compares games by reference to spot a stale computer move.
  let game = $state.raw<Game>(newGame())

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(status(game))
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.turn)
  const tally = $derived(counts(game.board))

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, MARK_OF[turn]),
  )

  /** Legal squares are only marked while a person is to move. */
  const targets = $derived(over || awaitingComputer ? [] : legalMoves(game))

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
    // An occupied or non-flipping square, a finished game or the computer's
    // turn: nothing happens, and the turn isn't used up.
    if (over || awaitingComputer) return
    game = play(game, square)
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
      <button onclick={() => choose('pvp')}
        ><ModeIcon mode="pvp" />Player vs Player</button
      >
      <button onclick={() => choose('pvc')}
        ><ModeIcon mode="pvc" />Player vs Computer</button
      >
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
    <CoinToss
      toss={pendingToss}
      outcome={`${tossWinnerLabel} wins the toss.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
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

    <Board
      board={game.board}
      lastMove={game.lastMove}
      {targets}
      bind:cursor
      onactivate={activate}
    />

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

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
