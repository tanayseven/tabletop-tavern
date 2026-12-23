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
  import { changesFor } from './history'
  import CheckersBoard from './CheckersBoard.svelte'
  import {
    legalMoves,
    newGame,
    play,
    status,
    type Game,
    type Move,
    type Side,
  } from './game'
  import { DRAW_TEXT, winText } from './text'

  interface Props {
    /**
     * The position each game starts from. Only the component test passes one,
     * so it can reach a multi-jump or an ending without playing up to it; the
     * app always starts from the opening position.
     */
    startPosition?: Game
  }

  let { startPosition }: Props = $props()

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  // The shared setup flow speaks in X and O. Checkers keeps that vocabulary
  // at arm's length: Dark stands in for X and Light for O, here and nowhere
  // else, so the toss and the side choice run through the shared code
  // unchanged.
  const MARK: Record<Side, Player> = { dark: 'X', light: 'O' }
  const SIDE_NAME: Record<Side, string> = { dark: 'Dark', light: 'Light' }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole, so a deep
  // proxy only adds cost to every rules call that walks the board.
  let game = $state.raw<Game>(newGame())
  const tally = createTally()

  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** True while a multi-jump is part-played on the board. */
  let midChain = $state(false)
  /** A one-off explanation, e.g. why a piece won't select. */
  let notice = $state<string | null>(null)

  let boardRef = $state<ReturnType<typeof CheckersBoard> | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(status(game))
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.turn)
  const moves = $derived(legalMoves(game))
  const capturing = $derived(moves.length > 0 && moves[0].captures.length > 0)

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, MARK[turn]),
  )

  /**
   * Player 1's pieces start at the bottom. Light starts on ranks 1-3, so when
   * Player 1 plays Dark the board is turned round. It doesn't turn between
   * moves in hot-seat play.
   */
  const bottom = $derived<Side>(
    roleOf(setup, MARK.dark) === 'first' ? 'dark' : 'light',
  )

  function sideLabel(side: Side): string {
    return `${roleLabel(setup.mode, roleOf(setup, MARK[side]))} (${SIDE_NAME[side]})`
  }

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      return `${sideLabel(result.winner)} wins — ${winText(result)}`
    }
    if (result.kind === 'draw') return DRAW_TEXT
    if (midChain) return 'Keep jumping — the capture must be completed'
    if (notice) return notice
    const who = `${sideLabel(turn)} to move`
    return capturing ? `${who} — a capture is compulsory` : who
  })

  /** Whose turn it is and nothing more, which the tiles already show. */
  const plainTurn = $derived(!over && !midChain && !notice && !capturing)

  const stats = $derived<Stat[]>([
    ...versusStats(
      setup,
      (mark) => (mark === MARK.dark ? SIDE_NAME.dark : SIDE_NAME.light),
      (_, role) => ({ value: tally.won[role], unit: 'won', pulse: true }),
      over ? null : MARK[turn],
    ),
    { label: 'Played', value: tally.played },
  ])

  function cancel() {
    boardRef?.reset()
  }

  function startGame() {
    game = startPosition ?? newGame()
    history.start()
    cancel()
    notice = null
  }

  /** Every change within a game goes through here, so the log follows it. */
  function advance(move: Move, next: Game) {
    const changes = changesFor(game, move, next)
    game = next
    for (const { side, kind, text } of changes) {
      if (side === null) history.add(kind, text)
      else {
        const role = roleOf(setup, MARK[side])
        const name = `${roleLabel(setup.mode, role)} (${SIDE_NAME[side]})`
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

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer picks its own side, so that screen is skipped for it.
    const next = withToss(setup, c, flip, randomMark)

    setup = next
    pendingToss = null
    startGame()
  }

  function chooseSide(side: Side) {
    // `startingMark` holds whichever side the toss winner picked. Unlike the
    // Tic Tac Toe games it doesn't decide who opens: Dark always does.
    setup = { ...setup, startingMark: MARK[side] }
    startGame()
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

  function commit(move: Move) {
    advance(move, play(game, move))
  }

  function playAgain() {
    // Same mode, difficulty and sides — only the board is reset.
    startGame()
  }

  // Tally each game exactly once, the moment it ends.
  // A plain variable, not state: it is only a guard, and as state it would
  // proxy the game and never compare equal to it again.
  let recordedFor: Game | null = null
  $effect(() => {
    if (!over || recordedFor === game) return
    recordedFor = game

    tally.record(
      result.kind === 'won' ? roleOf(setup, MARK[result.winner]) : null,
    )
  })

  // Drive the computer's turn. Its whole move, chain and all, lands at once.
  // Hard's search runs after the delay and is bounded by a node budget, so it
  // adds a few milliseconds rather than freezing the page.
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
          aria-describedby={`blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`blurb-${level.id}`}>{level.blurb}</span>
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
    <!-- Said in so many words, as in Chess: in Tic Tac Toe the toss winner
         moves first whatever they pick, and here they would not. -->
    <p class="note">
      Dark always moves first. Pick Dark to open the game, or Light to answer.
    </p>
    <div class="choices">
      <button
        class="wide"
        aria-label="Dark"
        aria-describedby="side-dark"
        onclick={() => chooseSide('dark')}
      >
        <span class="level">Dark</span>
        <span class="blurb" id="side-dark">Moves first</span>
      </button>
      <button
        class="wide"
        aria-label="Light"
        aria-describedby="side-light"
        onclick={() => chooseSide('light')}
      >
        <span class="level">Light</span>
        <span class="blurb" id="side-light">Moves second</span>
      </button>
    </div>
  {:else}
    <HudLayout {stats} {history}>
      {#snippet above()}
        <p class="status" aria-live="polite">
          <span class:sr-only={plainTurn}>{statusText}</span>
        </p>
      {/snippet}

      {#snippet surface()}
        <CheckersBoard
          bind:this={boardRef}
          {game}
          {bottom}
          locked={awaitingComputer}
          onmove={commit}
          onnotice={(text) => (notice = text)}
          onchaining={(chaining) => (midChain = chaining)}
        />
      {/snippet}

      {#snippet below()}
        <!-- Always rendered, only hidden, so the row keeps its space in the column.
         `inert` keeps the hidden buttons out of the focus order and the
         accessibility tree until the game ends. -->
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
  /* Same shape as the Tic Tac Toe screens; see that component for why the
     pre-game screens stay on the shell tokens while the board takes the
     --game-* set. */
  .game {
    --hud-gap: var(--gap-grid);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  /* Above the board, the tiles share their row with the History button. The
     last one needs little width, and the players' names need the rest. */
  .game :global(.layout:not(.beside) .hud > :last-child) {
    flex: 0 0 50px;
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

  /* Two lines reserved: "Player 2 (Light) to move — a capture is
     compulsory" and the multi-jump reminder wrap at the narrowest window, and
     a status line that grew by a line mid-game would push the board down. */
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

  /* Short windows put the stats above the board too: every row gives up a
     little, so the endgame buttons still fit. */
  @media (max-height: 700px) {
    .game {
      --hud-gap: 12px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
