<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import type { Player } from '../shared/grid3'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    roleLabel,
    roleOf,
    stepFor,
    tossWinner,
    withToss,
    type Coin,
    type Mode,
    type Role,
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
    CENTRE,
    emptyGame,
    play,
    pointName,
    type Game,
    type Stone,
  } from './game'
  import GomokuBoard from './GomokuBoard.svelte'

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  /**
   * The shared setup flow speaks in X and O. Here X is Black and O is White,
   * and `startingMark` holds the colour the toss winner *chose* -- not who
   * moves first, which in Gomoku is always Black whoever picked it.
   */
  const MARK: Record<Stone, Player> = { black: 'X', white: 'O' }
  const COLOUR_NAME: Record<Stone, string> = { black: 'Black', white: 'White' }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  const tally = createTally()
  // Raw, not deeply proxied: a game is immutable and replaced whole, and the
  // computer reads its cells many thousands of times per move.
  let game = $state.raw<Game>(emptyGame())

  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** The board's one tab stop; the arrow keys move it. */
  let cursor = $state(CENTRE)

  const step = $derived(stepFor(setup))
  const result = $derived(game.status)
  const over = $derived(result.kind !== 'in-progress')

  function roleFor(stone: Stone): Role {
    return roleOf(setup, MARK[stone])
  }

  function computerPlays(stone: Stone): boolean {
    return setup.mode === 'pvc' && roleFor(stone) === 'second'
  }

  /** "You", "Computer (White)", "Player 2 (Black)". */
  function sideName(stone: Stone): string {
    if (setup.mode === 'pvc' && roleFor(stone) === 'first') return 'You'
    return `${roleLabel(setup.mode, roleFor(stone))} (${COLOUR_NAME[stone]})`
  }

  const awaitingComputer = $derived(
    step === 'play' && !over && computerPlays(game.turn),
  )

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      const who = sideName(result.winner)
      return who === 'You'
        ? 'You win with five in a row!'
        : `${who} wins with five in a row.`
    }
    if (result.kind === 'draw') return "The board is full — it's a draw."

    const last =
      game.lastMove === null
        ? ''
        : `${COLOUR_NAME[game.cells[game.lastMove]!]} played ${pointName(game.lastMove)} — `
    if (awaitingComputer) return `${last}${sideName(game.turn)} is thinking…`
    const who = sideName(game.turn)
    return who === 'You'
      ? `${last}Your move (${COLOUR_NAME[game.turn]}).`
      : `${last}${who} to move.`
  })

  /** Whose turn it is and nothing more, which the tiles already show. */
  const plainTurn = $derived(!over && game.lastMove === null)

  const stats = $derived<Stat[]>([
    ...versusStats(
      setup,
      (mark) => (mark === MARK.black ? COLOUR_NAME.black : COLOUR_NAME.white),
      (_, role) => ({ value: tally.won[role], unit: 'won', pulse: true }),
      over ? null : MARK[game.turn],
    ),
    { label: 'Played', value: tally.played },
  ])

  /** Every change within a game goes through here, so the log follows it. */
  function advance(next: Game) {
    const changes = changesBetween(game, next)
    game = next
    for (const { side, kind, text } of changes) {
      if (side === null) history.add(kind, text)
      else {
        const role = roleOf(setup, MARK[side])
        const name = `${roleLabel(setup.mode, role)} (${COLOUR_NAME[side]})`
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

  function startGame() {
    game = emptyGame()
    history.start()
    cursor = CENTRE
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer always takes Black -- the stronger side -- so the colour
    // screen is skipped for it.
    const next = withToss(setup, c, flip, () => MARK.black)

    setup = next
    pendingToss = null
    startGame()
  }

  function chooseColour(stone: Stone) {
    setup = { ...setup, startingMark: MARK[stone] }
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

  function place(index: number) {
    cursor = index
    // Clicks while the computer is thinking are ignored, not queued.
    if (over || awaitingComputer) return
    advance(play(game, index)) // the same game back on an occupied point
  }

  function playAgain() {
    // Same mode, difficulty and colours -- only the board is cleared, and
    // Black moves first again.
    startGame()
  }

  // Tally each game exactly once, the moment it ends. A plain variable, not
  // state: it is only a guard.
  let recordedFor: Game | null = null
  $effect(() => {
    if (!over || recordedFor === game) return
    recordedFor = game
    tally.record(
      result.kind === 'won' ? roleOf(setup, MARK[result.winner]) : null,
    )
  })

  // Drive the computer's turn.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      advance(play(snapshot, chooseMove(snapshot, snapshot.turn, difficulty)))
    }, COMPUTER_DELAY_MS)

    return () => clearTimeout(timer)
  })

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const colourChooserLabel = $derived(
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
          aria-describedby="blurb-{level.id}"
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id="blurb-{level.id}">{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'toss'}
    <CoinToss
      toss={pendingToss}
      outcome={`${tossWinnerLabel} wins the toss${
        setup.mode === 'pvc' &&
        pendingToss &&
        tossWinner(pendingToss.call, pendingToss.flip) === 'second'
          ? ' and plays Black'
          : ''
      }.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
  {:else if step === 'mark'}
    <h2>{colourChooserLabel}, choose your colour</h2>
    <p class="note">Black moves first and has the advantage.</p>
    <div class="choices row">
      <button class="colour" onclick={() => chooseColour('black')}>
        <span class="swatch black" aria-hidden="true"></span>Black
      </button>
      <button class="colour" onclick={() => chooseColour('white')}>
        <span class="swatch white" aria-hidden="true"></span>White
      </button>
    </div>
  {:else}
    <HudLayout
      {stats}
      {history}
      boardWidth="min(90vw, 55vh, 420px, calc(100vh - 236px - var(--hud-row)))"
    >
      {#snippet above()}
        <p class="status" aria-live="polite">
          <span class:sr-only={plainTurn}>{statusText}</span>
        </p>
      {/snippet}

      {#snippet surface()}
        <GomokuBoard
          --gomoku-board-size="var(--hud-board)"
          {game}
          locked={over || awaitingComputer}
          onplace={place}
          bind:cursor
        />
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
  /* Same shape as Tic Tac Toe's screen: the pre-game screens stay on the shell
     tokens while the board takes the --game-* set. */
  .game {
    --hud-gap: var(--gap-grid);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);

    /* Stones keep their own lightness in both palettes, so "Black" and "White"
       never swap meaning with the theme. In the light palette --game-text is
       the dark end and --game-bg the light end; the dark palette flips them,
       so the blocks below flip them back. */
    --stone-black: var(--game-text);
    --stone-white: var(--game-bg);
    /* A mid-tone wood for the board, so the dark stone shows on it in the
       dark palette (where --game-bg is nearly as dark as the stone) and the
       light stone shows on it in the light one. */
    --board-surface: color-mix(
      in srgb,
      var(--game-win-highlight) 35%,
      var(--game-bg)
    );
  }

  /* Above the board, the tiles share their row with the History button. The
     last one needs little width, and the players' names need the rest. */
  .game :global(.layout:not(.beside) .hud > :last-child) {
    flex: 0 0 50px;
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .game {
      --stone-black: var(--game-bg);
      --stone-white: var(--game-text);
    }
  }

  :global(:root[data-theme='dark']) .game {
    --stone-black: var(--game-bg);
    --stone-white: var(--game-text);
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

  .colour {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
  }

  .swatch {
    width: 1.1em;
    height: 1.1em;
    border-radius: 50%;
    border: 2px solid var(--stone-black);
  }

  .swatch.black {
    background: var(--stone-black);
  }

  .swatch.white {
    background: var(--stone-white);
  }

  /* Two lines reserved: "White played H8 — Computer (Black) is thinking…"
     wraps at the narrowest window, and a status line that grew would push
     the board down mid-game. */
  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 2.6em;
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
      --hud-gap: 6px;
    }

    .status {
      font-size: 0.9375rem;
    }

    .endgame button {
      padding: 8px 12px;
      font-size: 1rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
