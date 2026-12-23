<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import { chooseMove, DIFFICULTIES, type Difficulty } from './ai'
  import {
    currentPlayer,
    emptyBoard,
    place,
    status,
    winningLine,
    type Board,
    type Player,
  } from './board'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    isComputer,
    randomMark,
    roleLabel,
    roleOf,
    stepFor,
    tossWinner,
    withToss,
    type Coin,
    type Mode,
    type Setup,
  } from '../shared/setup'
  import BoardGrid from './BoardGrid.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { CELL_NAMES } from './history'
  import type { Stat } from '../shared/hud/stat'
  import { createTally, versusStats } from '../shared/hud/versus.svelte'
  import { router } from '../../lib/router.svelte'

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  let board = $state<Board>(emptyBoard())
  const tally = createTally()
  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(status(board))
  const over = $derived(result.kind !== 'in-progress')
  const line = $derived(winningLine(board))
  const turn = $derived(currentPlayer(board))

  const statusText = $derived(
    result.kind === 'won'
      ? `${result.winner} wins!`
      : result.kind === 'draw'
        ? "It's a draw!"
        : `${turn}'s turn`,
  )

  const stats = $derived<Stat[]>([
    ...versusStats(
      setup,
      (mark) => mark,
      (_, role) => ({ value: tally.won[role], unit: 'won', pulse: true }),
      over ? null : turn,
    ),
    { label: 'Played', value: tally.played },
  ])

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, turn),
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

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer picks its own mark, so that screen is skipped for it.
    const next = withToss(setup, c, flip, randomMark)

    setup = next
    pendingToss = null
    startRound(next.startingMark ?? 'X')
  }

  function chooseMark(mark: Player) {
    setup = { ...setup, startingMark: mark }
    startRound(mark)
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

  function startRound(mark: Player) {
    board = emptyBoard(mark)
    history.start()
  }

  /** Puts a mark down for either player and writes it in the log. */
  function put(index: number, mark: Player) {
    const next = place(board, index, mark)
    if (next === board) return // illegal move
    board = next
    const role = roleOf(setup, mark)
    history.add('move', CELL_NAMES[index], {
      name: `${roleLabel(setup.mode, role)} (${mark})`,
      side: role === 'first' ? 'left' : 'right',
    })
  }

  function take(index: number) {
    if (over || isComputer(setup, turn)) return
    put(index, turn)
  }

  function playAgain() {
    // Same mode, difficulty and starting mark — only the board is cleared.
    startRound(setup.startingMark ?? 'X')
  }

  // Tally each round exactly once, the moment it ends.
  let recordedFor = $state<Board | null>(null)
  $effect(() => {
    if (!over || recordedFor === board) return
    recordedFor = board

    tally.record(result.kind === 'won' ? roleOf(setup, result.winner) : null)
    history.add('result', statusText.replace('!', ''))
  })

  // Drive the computer's turn.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = board
    const mark = turn
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the board having moved on (reset, navigation) while the
      // timer was pending.
      if (board !== snapshot) return
      put(chooseMove(snapshot, mark, difficulty), mark)
    }, COMPUTER_DELAY_MS)

    return () => clearTimeout(timer)
  })

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const markChooserLabel = $derived(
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
        <button class="wide" onclick={() => chooseDifficulty(level.id)}>
          <span class="level">{level.label}</span>
          <span class="blurb">{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'toss'}
    <CoinToss
      toss={pendingToss}
      outcome={`${tossWinnerLabel} goes first.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
  {:else if step === 'mark'}
    <h2>{markChooserLabel}, pick your mark</h2>
    <div class="choices">
      <button class="mark" onclick={() => chooseMark('X')}>X</button>
      <button class="mark" onclick={() => chooseMark('O')}>O</button>
    </div>
  {:else}
    <HudLayout {stats} {history}>
      {#snippet above()}
        <!-- The tiles show whose turn it is, so that sentence is only read
             out. The line stays, empty, so a result never moves the board. -->
        <p class="status" aria-live="polite">
          <span class:sr-only={!over}>{statusText}</span>
        </p>
      {/snippet}

      {#snippet surface()}
        <BoardGrid
          cells={board.cells}
          {line}
          disabled={(index) =>
            board.cells[index] !== null || over || awaitingComputer}
          ontake={take}
        />
      {/snippet}

      {#snippet below()}
        <!-- Always rendered, only hidden, so the row keeps its space in the
             column. Inserting it at game over grew the centred column and
             shunted the board upwards mid-game. `inert` keeps the hidden
             buttons out of the focus order and the accessibility tree. -->
        <div class="choices row endgame" class:hidden={!over} inert={!over}>
          <button onclick={playAgain}>Play Again</button>
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* The playing surface draws from the --game-* set rather than the shell's, so
     it can carry more contrast than the menu without dragging the menu with it.
     The pre-game screens are chrome, so their buttons stay on the shell tokens;
     only the labels and the board itself are the game's own. */
  .game {
    --hud-gap: var(--gap-grid);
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

  .mark {
    font-size: 2rem !important;
    font-weight: 600;
  }

  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 1.3em;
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
