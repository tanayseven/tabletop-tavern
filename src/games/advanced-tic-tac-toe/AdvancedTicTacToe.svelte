<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import type { Player } from '../shared/grid3'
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
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import type { Stat } from '../shared/hud/stat'
  import { createTally, versusStats } from '../shared/hud/versus.svelte'
  import { chooseMove, DIFFICULTIES } from './ai'
  import { changesBetween } from './history'
  import {
    boardsWon,
    emptyGame,
    isPlayable,
    matchStatus,
    play,
    type Game,
    type Move,
  } from './game'
  import UltimateBoard, { POSITIONS } from './UltimateBoard.svelte'

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  let game = $state<Game>(emptyGame())
  const tally = createTally()

  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(matchStatus(game))
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.turn)
  const won = $derived(boardsWon(game))

  const statusText = $derived(
    result.kind === 'won'
      ? `${result.winner} wins the match!`
      : result.kind === 'draw'
        ? "It's a draw!"
        : `${turn}'s turn — play in ${
            game.target === null
              ? 'any board'
              : `the ${POSITIONS[game.target]} board`
          }`,
  )

  /** The first player's mark, then the other: the order of their tiles. */
  const marks = $derived<[Player, Player]>(
    roleOf(setup, 'X') === 'first' ? ['X', 'O'] : ['O', 'X'],
  )

  const stats = $derived<Stat[]>([
    ...versusStats(
      setup,
      (mark) => mark,
      (_, role) => ({ value: tally.won[role], unit: 'won', pulse: true }),
      over ? null : turn,
    ),
    // Shown because it is interesting, never because it decides anything: all
    // boards decided with no line is a draw whatever this reads.
    {
      label: `Boards ${marks.join('–')}`,
      value: marks.map((mark) => won[mark]).join('–'),
    },
    { label: 'Played', value: tally.played },
  ])

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, turn),
  )

  function canPlay(board: number, cell: number): boolean {
    return (
      !over &&
      !awaitingComputer &&
      game.boards[board][cell] === null &&
      isPlayable(game, board)
    )
  }

  /** Every change within a game goes through here, so the log follows it. */
  function advance(next: Game) {
    const changes = changesBetween(game, next)
    game = next
    for (const { side, kind, text } of changes) {
      if (side === null) history.add(kind, text)
      else {
        const role = roleOf(setup, side)
        const name = `${roleLabel(setup.mode, role)} (${side})`
        const at = role === 'first' ? 'left' : 'right'
        history.add(kind, text, { name, side: at })
      }
    }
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

  function startMatch(mark: Player) {
    game = emptyGame(mark)
    history.start()
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer picks its own mark, so that screen is skipped for it.
    const next = withToss(setup, c, flip, randomMark)

    setup = next
    pendingToss = null
    startMatch(next.startingMark ?? 'X')
  }

  function chooseMark(mark: Player) {
    setup = { ...setup, startingMark: mark }
    startMatch(mark)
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

  function take(move: Move) {
    if (over || isComputer(setup, turn)) return
    const next = play(game, move)
    if (next === game) return // illegal move
    advance(next)
  }

  function playAgain() {
    // Same mode, difficulty and starting mark — only the board is cleared.
    startMatch(setup.startingMark ?? 'X')
  }

  // Tally each match exactly once, the moment it ends.
  let recordedFor = $state<Game | null>(null)
  $effect(() => {
    if (!over || recordedFor === game) return
    recordedFor = game

    tally.record(result.kind === 'won' ? roleOf(setup, result.winner) : null)
  })

  // Drive the computer's turn. Note the search runs *after* the delay, so its
  // cost is on top of it rather than hidden by it -- which is why Hard is
  // bounded by a node budget.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = game
    const mark = turn
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      advance(play(snapshot, chooseMove(snapshot, mark, difficulty)))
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
        <p class="status" aria-live="polite">{statusText}</p>
      {/snippet}

      {#snippet surface()}
        <UltimateBoard {game} {canPlay} ontake={take} />
      {/snippet}

      {#snippet below()}
        <!-- Always rendered, only hidden, so the row keeps its space in the column.
         Inserting it at game over grew the centred column and shunted the board
         upwards mid-game. `inert` keeps the hidden buttons out of the focus
         order and the accessibility tree. -->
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
  /* Same shape as Tic Tac Toe's screen; see that component for why the pre-game
     screens stay on the shell tokens while the board takes the --game-* set. */
  .game {
    --hud-gap: var(--gap-grid);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  /* Above the board, four tiles share their row with the History button: each
     takes the width its own label needs, or the players' names are cut off. */
  .game :global(.layout:not(.beside) .tile) {
    flex: 1 1 auto;
    padding-inline: 2px;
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
    text-align: center;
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
