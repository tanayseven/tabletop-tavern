<script module lang="ts">
  import type { Labels } from './XiangqiBoard.svelte'

  /**
   * The piece-label choice outlives the component, so it is remembered for
   * the rest of the session -- leaving for the menu and coming back keeps it.
   */
  let rememberedLabels: Labels = 'characters'
</script>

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
  import XiangqiBoard from './XiangqiBoard.svelte'
  import { DRAW_TEXT } from './text'
  import { newGame, other, play, type Game, type Move, type Side } from './game'

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  // The shared setup flow speaks in X and O. Xiangqi's sides map onto them
  // here and nowhere else: the toss winner's "mark" is the side they chose.
  const MARK_OF: Record<Side, Player> = { red: 'X', black: 'O' }
  const SIDE_LABEL: Record<Side, string> = { red: 'Red', black: 'Black' }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  const tally = createTally()
  // Raw, not deeply proxied: a game is immutable and replaced whole.
  let game = $state.raw<Game>(newGame())

  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** Why the last click did nothing, shown in place of the status line. */
  let notice = $state<string | null>(null)
  let labels = $state<Labels>(rememberedLabels)

  let boardRef = $state<ReturnType<typeof XiangqiBoard> | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(game.status)
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.turn)

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, MARK_OF[turn]),
  )

  /** Player 1's side, which is drawn at the bottom and never turns round. */
  const bottom = $derived<Side>(
    roleOf(setup, 'X') === 'first' ? 'red' : 'black',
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

  /** Whose turn it is and nothing more, which the tiles already show. */
  const plainTurn = $derived(
    result.kind === 'in-progress' && !result.check && !notice,
  )

  const stats = $derived<Stat[]>([
    ...versusStats(
      setup,
      (mark) => (mark === MARK_OF.red ? SIDE_LABEL.red : SIDE_LABEL.black),
      (_, role) => ({ value: tally.won[role], unit: 'won', pulse: true }),
      over ? null : MARK_OF[turn],
    ),
    { label: 'Played', value: tally.played },
  ])

  /** Every change within a game goes through here, so the log follows it. */
  function advance(move: Move, next: Game) {
    const changes = changesFor(game, move, next)
    game = next
    for (const { side, kind, text } of changes) {
      if (side === null) history.add(kind, text)
      else {
        const role = roleOf(setup, MARK_OF[side])
        const name = `${roleLabel(setup.mode, role)} (${SIDE_LABEL[side]})`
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

  function resetBoard() {
    game = newGame()
    history.start()
    notice = null
    boardRef?.reset()
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer picks its own side, so that screen is skipped for it.
    const next = withToss(setup, c, flip, randomMark)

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

  function commit(move: Move) {
    advance(move, play(game, move))
  }

  function toggleLabels() {
    labels = labels === 'letters' ? 'characters' : 'letters'
    rememberedLabels = labels
  }

  function playAgain() {
    // Same mode, difficulty and sides — only the board is reset.
    resetBoard()
  }

  // Tally each game exactly once, the moment it ends. A plain variable, not
  // state: it is only a guard.
  let recordedFor: Game | null = null
  $effect(() => {
    if (!over || recordedFor === game) return
    recordedFor = game
    tally.record(
      result.kind === 'won' ? roleOf(setup, MARK_OF[result.winner]) : null,
    )
  })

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
    <HudLayout
      {stats}
      {history}
      boardWidth="calc(min(90vw, 55vh, 420px) * 0.9 + 14px)"
    >
      {#snippet above()}
        <div class="status-row">
          <p class="status" aria-live="polite">
            <span class:sr-only={plainTurn}>{statusText}</span>
          </p>
          <!-- On the Play screen rather than in setup: a player may want to flip
           it mid-game to check which piece is which. -->
          <button
            class="labels-switch"
            role="switch"
            aria-checked={labels === 'letters'}
            onclick={toggleLabels}>Letters</button
          >
        </div>
      {/snippet}

      {#snippet surface()}
        <XiangqiBoard
          bind:this={boardRef}
          {game}
          {bottom}
          {labels}
          locked={over || awaitingComputer}
          onmove={commit}
          onnotice={(text) => (notice = text)}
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
      --hud-gap: 8px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
