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
  import { newGame, play, type Game, type Move, type Side } from './game'
  import ShogiTable from './ShogiTable.svelte'
  import { describeMove, endDetail, resultText, SIDE_LABEL } from './text'

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  // The shared setup flow speaks in X and O. Shogi's sides map onto them here
  // and nowhere else: the toss winner's "mark" is the side they chose.
  const MARK_OF: Record<Side, Player> = { sente: 'X', gote: 'O' }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  const tally = createTally()
  // Raw, not deeply proxied: a game is immutable and replaced whole, and the
  // rules compare pieces by reference, which a proxy would silently break.
  let game = $state.raw<Game>(newGame())

  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** Why the last click did nothing, shown in place of the last move. */
  let notice = $state<string | null>(null)
  /** The last move in words, written as it is played. */
  let lastText = $state('')

  let tableRef = $state<ReturnType<typeof ShogiTable> | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(game.status)
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.position.turn)

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, MARK_OF[turn]),
  )

  /** Player 1's side, which is drawn at the bottom and never turns round. */
  const bottom = $derived<Side>(
    roleOf(setup, 'X') === 'first' ? 'sente' : 'gote',
  )

  function sideLabelOf(side: Side): string {
    const who = roleLabel(setup.mode, roleOf(setup, MARK_OF[side]))
    return `${who} (${SIDE_LABEL[side]})`
  }

  const headline = $derived.by(() => {
    const ended = resultText(result, sideLabelOf)
    if (ended) return ended
    const mover = `${sideLabelOf(turn)} to move`
    return result.kind === 'in-progress' && result.check
      ? `${mover} — in check!`
      : mover
  })

  /** The second line: why a click was refused, how the game ended, or the last move. */
  const detail = $derived.by(() => {
    if (notice) return notice
    const why = endDetail(result)
    if (!why) return lastText
    // Only a loss for want of moves keeps the move that caused it.
    return result.kind === 'won' && result.reason === 'no-moves'
      ? `${why} ${lastText}`
      : why
  })

  /** Whose turn it is and nothing more, which the tiles already show. */
  const plainTurn = $derived(result.kind === 'in-progress' && !result.check)

  // No tile for games played: a third one leaves no room for "Player 2
  // (Sente)" above the board in the smallest window.
  const stats = $derived<Stat[]>(
    versusStats(
      setup,
      (mark) => (mark === MARK_OF.sente ? SIDE_LABEL.sente : SIDE_LABEL.gote),
      (_, role) => ({ value: tally.won[role], unit: 'won', pulse: true }),
      over ? null : MARK_OF[turn],
    ),
  )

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
    lastText = ''
    tableRef?.reset()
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

  /** Plays a move for either player, recording it in words first. */
  function commit(move: Move) {
    const text = describeMove(game.position, move)
    const next = play(game, move)
    notice = null
    if (next === game) return
    lastText = text
    advance(move, next)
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
</script>

<div class="game" class:playing={step === 'play'}>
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
    <HudLayout
      {stats}
      {history}
      boardWidth="min(90vw, 55vh, 420px, calc((100vh - 196px - var(--hud-row)) * 0.818))"
    >
      {#snippet above()}
        <p class="status" aria-live="polite">
          <span class="headline"
            ><span class:sr-only={plainTurn}>{headline}</span></span
          >
          <span class="detail">{detail}</span>
        </p>
      {/snippet}

      {#snippet surface()}
        <ShogiTable
          --shogi-board-size="var(--hud-board)"
          bind:this={tableRef}
          {game}
          {bottom}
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
  /* Same shape as the Chess screens; see Tic Tac Toe for why the pre-game
     screens stay on the shell tokens while the board takes the --game-* set. */
  .game {
    --hud-gap: 8px;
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
    .game.playing {
      --hud-gap: 6px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
