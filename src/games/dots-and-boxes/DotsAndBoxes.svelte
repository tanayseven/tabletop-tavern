<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import type { Player } from '../shared/grid3'
  import {
    EMPTY_SETUP,
    flipCoin,
    isComputer,
    randomMark,
    roleLabel,
    roleOf,
    tossWinner,
    withToss,
    type Coin,
    type Mode,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { chooseLine, DIFFICULTIES } from './ai'
  import {
    BOARD_SIZES,
    DEFAULT_SIZE,
    backFrom,
    stageFor,
    type Flow,
  } from './flow'
  import {
    draw,
    emptyGame,
    geometryOf,
    other,
    scores,
    status,
    type BoardSize,
    type Game,
  } from './game'
  import Board from './Board.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { describeLine } from './history'
  import type { Stat } from '../shared/hud/stat'
  import { versusStats } from '../shared/hud/versus.svelte'

  /**
   * How long the computer "thinks" before each line, so a chain it takes
   * appears box by box rather than all at once.
   */
  const COMPUTER_DELAY_MS = 350

  let flow = $state<Flow>({ setup: { ...EMPTY_SETUP }, size: null })
  let sizeChoice = $state<BoardSize>(DEFAULT_SIZE)
  let game = $state<Game>(emptyGame())
  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** The one line in the Tab order; the board's arrows move it. */
  let focusLine = $state(0)

  const setup = $derived(flow.setup)
  const stage = $derived(stageFor(flow))
  const geometry = $derived(geometryOf(game.size))
  const result = $derived(status(game))
  const over = $derived(result.kind !== 'in-progress')
  const score = $derived(scores(game))
  const awaitingComputer = $derived(
    stage === 'play' && !over && isComputer(setup, game.turn),
  )

  /** "You", "The computer", or "Player 1"/"Player 2" in hot-seat play. */
  function nameOf(mark: Player): string {
    const role = roleOf(setup, mark)
    if (setup.mode === 'pvc') return role === 'first' ? 'You' : 'The computer'
    return roleLabel(setup.mode, role)
  }

  const statusText = $derived.by(() => {
    if (result.kind === 'draw') {
      return `It's a draw, ${score.X} boxes each.`
    }
    if (result.kind === 'won') {
      const winner = result.winner
      const hi = score[winner]
      const lo = score[other(winner)]
      const who = nameOf(winner)
      return who === 'You'
        ? `You win, ${hi} boxes to ${lo}!`
        : `${who} wins (${winner}), ${hi} boxes to ${lo}.`
    }
    const who = nameOf(game.turn)
    const mark = game.turn
    if (game.lastClaimed > 0) {
      // Kept to one line at the 400px minimum: the status has no room to grow
      // there without pushing the board down, and the board must not move
      // mid-chain. The tiles already say how many boxes were taken.
      const what = game.lastClaimed === 2 ? '2 boxes!' : 'Box!'
      const verb = who === 'You' ? 'draw' : 'draws'
      return `${what} ${who} ${verb} again (${mark})`
    }
    return who === 'You' ? `Your turn (${mark})` : `${who}'s turn (${mark})`
  })

  /** Whose turn it is and nothing more, which the tiles already show. */
  const plainTurn = $derived(!over && game.lastClaimed === 0)

  const stats = $derived<Stat[]>([
    ...versusStats(
      setup,
      (mark) => mark,
      (mark) => ({
        value: score[mark],
        unit: score[mark] === 1 ? 'box' : 'boxes',
        pulse: true,
      }),
      over ? null : game.turn,
    ),
    {
      label: 'Last line',
      value: game.last === null ? '–' : geometry.lines[game.last].name,
    },
  ])

  function canDraw(index: number): boolean {
    return !over && !awaitingComputer && !game.drawn[index]
  }

  function choose(mode: Mode) {
    flow = { ...flow, setup: { ...setup, mode } }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    flow = { ...flow, setup: { ...setup, difficulty } }
  }

  function chooseSize() {
    flow = { ...flow, size: sizeChoice }
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin() }
  }

  function startGame(mark: Player) {
    game = emptyGame(flow.size ?? DEFAULT_SIZE, mark)
    focusLine = 0
    history.start()
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer picks its own mark, so that screen is skipped for it.
    const next = withToss(setup, c, flip, randomMark)

    flow = { ...flow, setup: next }
    pendingToss = null
    startGame(next.startingMark ?? 'X')
  }

  function chooseMark(mark: Player) {
    flow = { ...flow, setup: { ...setup, startingMark: mark } }
    startGame(mark)
  }

  function goBack() {
    // Clear any un-acknowledged toss first, so Back from the result panel
    // returns to the call rather than skipping the screen entirely.
    if (pendingToss) {
      pendingToss = null
      return
    }
    const previous = backFrom(flow)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    if (stage === 'size') sizeChoice = DEFAULT_SIZE
    flow = previous
  }

  function take(index: number) {
    if (over || isComputer(setup, game.turn)) return
    commit(index)
  }

  /** Draws a line for either player and writes it in the log. */
  function commit(index: number) {
    const mark = game.turn
    const next = draw(game, index)
    if (next === game) return // already drawn
    game = next
    const role = roleOf(setup, mark)
    history.add('move', describeLine(next), {
      name: `${roleLabel(setup.mode, role)} (${mark})`,
      side: role === 'first' ? 'left' : 'right',
    })
    if (status(next).kind !== 'in-progress') {
      history.add('result', statusText.replace(/[.!]$/, ''))
    }
  }

  function playAgain() {
    // Same mode, difficulty, board size and first mark — only the board clears.
    startGame(setup.startingMark ?? 'X')
  }

  // Drive the computer's turn one line at a time. A completed box leaves the
  // turn with it, which re-runs this effect for the next line of the chain.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      commit(chooseLine(snapshot, difficulty))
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
  {#if stage === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => choose('pvp')}
        ><ModeIcon mode="pvp" />Player vs Player</button
      >
      <button onclick={() => choose('pvc')}
        ><ModeIcon mode="pvc" />Player vs Computer</button
      >
    </div>
  {:else if stage === 'difficulty'}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby="blurb-{level.id}"
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id="blurb-{level.id}">{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if stage === 'size'}
    <h2>Choose a board size</h2>
    <div class="choices" role="radiogroup" aria-label="Board size">
      {#each BOARD_SIZES as option (option.size)}
        <label class="size-option" class:chosen={sizeChoice === option.size}>
          <input
            type="radio"
            name="board-size"
            value={option.size}
            checked={sizeChoice === option.size}
            aria-describedby="size-{option.size}"
            onchange={() => (sizeChoice = option.size)}
          />
          <span class="level">{option.label}</span>
          <span class="blurb" id="size-{option.size}">{option.blurb}</span>
        </label>
      {/each}
      <button onclick={chooseSize}>Continue</button>
    </div>
  {:else if stage === 'toss'}
    <CoinToss
      toss={pendingToss}
      outcome={`${tossWinnerLabel} won the toss.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
  {:else if stage === 'mark'}
    <h2>{markChooserLabel}, pick your mark</h2>
    <!-- No claim that drawing first is an advantage: here it isn't, clearly. -->
    <p class="note">The mark you pick draws the first line.</p>
    <div class="choices">
      <button class="mark" onclick={() => chooseMark('X')}>X</button>
      <button class="mark" onclick={() => chooseMark('O')}>O</button>
    </div>
  {:else}
    <HudLayout {stats} {history}>
      {#snippet above()}
        <p class="status" aria-live="polite">
          <span class:sr-only={plainTurn}>{statusText}</span>
        </p>
      {/snippet}
      {#snippet surface()}
        <Board {game} {canDraw} ontake={take} bind:focusLine />
      {/snippet}
      {#snippet below()}
        <!-- Always rendered, only hidden, so the row keeps its space in the column.
         `inert` keeps the hidden buttons out of the focus order and the
         accessibility tree. -->
        <div class="choices row endgame" class:hidden={!over} inert={!over}>
          <button onclick={playAgain}>Play Again</button>
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}

  {#if stage !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe games' screen: pre-game screens on the shell
     tokens, the board on the --game-* set. */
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

  .note {
    margin: 0;
    color: var(--text-muted);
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

  .choices button,
  .size-option {
    box-sizing: border-box;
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

  .choices button:hover,
  .size-option:hover {
    background: var(--btn-hover);
  }

  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .wide,
  .size-option {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    text-align: center;
  }

  /* The preselected size is marked by a heavier border as well as the radio
     dot, so the choice reads at a glance. */
  .size-option.chosen {
    border: 2px solid var(--focus-ring);
  }

  .size-option:has(input:focus-visible) {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .size-option input {
    position: absolute;
    opacity: 0;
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
    .choices button,
    .size-option {
      transition: none;
    }
  }
</style>
