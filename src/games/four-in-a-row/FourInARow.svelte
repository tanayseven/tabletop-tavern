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
  import Board from './Board.svelte'
  import { drop, emptyGame, ROWS, status, type Game, type Side } from './game'

  /**
   * How long the computer's reply takes in all, the same at every level, so
   * the player sees their own disc land first.
   */
  const COMPUTER_DELAY_MS = 450
  /**
   * The search starts this long into the pause rather than at its end: long
   * enough for the player's disc to paint before Hard briefly holds the
   * thread, and early enough that its thinking overlaps the pause instead of
   * adding to it.
   */
  const PAINT_MS = 40

  // The shared setup flow speaks in X and O. This game's sides are disc
  // styles, so they are mapped here rather than taught to the shared code.
  const SIDE_OF: Record<Player, Side> = { X: 'solid', O: 'ring' }
  const MARK_OF: Record<Side, Player> = { solid: 'X', ring: 'O' }
  const SIDE_NAME: Record<Side, string> = { solid: 'Solid', ring: 'Ring' }
  const SIDES: readonly Side[] = ['solid', 'ring']

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  const tally = createTally()
  // Raw, not deeply proxied: a game is immutable and replaced whole, and the
  // computer reads its cells many thousands of times per move.
  let game = $state.raw<Game>(emptyGame())

  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(status(game))
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.turn)

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, MARK_OF[turn]),
  )

  /** Who holds `side`: "You" and "The computer", or "Player 1" and "Player 2". */
  function nameOf(side: Side): string {
    const role = roleOf(setup, MARK_OF[side])
    if (setup.mode === 'pvc') return role === 'first' ? 'You' : 'The computer'
    return roleLabel(setup.mode, role)
  }

  const statusText = $derived.by(() => {
    if (result.kind === 'draw') {
      return "It's a draw — the board is full with no four in a row."
    }
    const side = result.kind === 'won' ? result.winner : turn
    const who = nameOf(side)
    const tag = `(${SIDE_NAME[side]})`
    if (result.kind === 'won') {
      return who === 'You'
        ? `You win ${tag} — four in a row!`
        : `${who} wins ${tag} — four in a row!`
    }
    return who === 'You' ? `Your turn ${tag}` : `${who}'s turn ${tag}`
  })

  function canDrop(column: number): boolean {
    return !over && !awaitingComputer && game.heights[column] < ROWS
  }

  /** Whose turn it is and nothing more, which the tiles already show. */
  const plainTurn = $derived(!over)

  const stats = $derived<Stat[]>([
    ...versusStats(
      setup,
      (mark) => SIDE_NAME[SIDE_OF[mark]],
      (_, role) => ({ value: tally.won[role], unit: 'won', pulse: true }),
      over ? null : MARK_OF[turn],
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
        const role = roleOf(setup, MARK_OF[side])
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

  function startGame(side: Side) {
    game = emptyGame(side)
    history.start()
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer picks its own side, so that screen is skipped for it.
    const next = withToss(setup, c, flip, randomMark)

    setup = next
    pendingToss = null
    startGame(SIDE_OF[next.startingMark ?? 'X'])
  }

  function chooseSide(side: Side) {
    setup = { ...setup, startingMark: MARK_OF[side] }
    startGame(side)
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

  function take(column: number) {
    // Clicks on the computer's turn, on a full column or after the end do
    // nothing, and the turn does not pass.
    if (!canDrop(column)) return
    advance(drop(game, column))
  }

  function playAgain() {
    // Same mode, difficulty and starting side — only the board is cleared,
    // and there is no new toss.
    startGame(SIDE_OF[setup.startingMark ?? 'X'])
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

  // Drive the computer's turn. The search runs early in the pause and the
  // drop lands at the end of it, so a slow search eats into the pause rather
  // than being added on top of it.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = game
    const side = turn
    const difficulty = setup.difficulty
    let landTimer: ReturnType<typeof setTimeout> | undefined
    const thinkTimer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      const started = performance.now()
      const column = chooseMove(snapshot, side, difficulty)
      const spent = performance.now() - started
      landTimer = setTimeout(
        () => {
          if (game !== snapshot) return
          advance(drop(snapshot, column))
        },
        Math.max(0, COMPUTER_DELAY_MS - PAINT_MS - spent),
      )
    }, PAINT_MS)

    return () => {
      clearTimeout(thinkTimer)
      clearTimeout(landTimer)
    }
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
      outcome={`${tossWinnerLabel} goes first.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
  {:else if step === 'mark'}
    <h2>{sideChooserLabel}, pick your side</h2>
    <div class="choices">
      {#each SIDES as side (side)}
        <button class="side" onclick={() => chooseSide(side)}>
          <span class="swatch {side}" aria-hidden="true"></span>
          {SIDE_NAME[side]}
        </button>
      {/each}
    </div>
  {:else}
    <HudLayout {stats} {history}>
      {#snippet above()}
        <p class="status" aria-live="polite">
          <span class:sr-only={plainTurn}>{statusText}</span>
        </p>
      {/snippet}

      {#snippet surface()}
        <Board {game} {canDrop} ontake={take} />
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
     tokens, and only the board takes the --game-* set. */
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

  .side {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    font-weight: 600;
  }

  /* The side screen shows each disc as it will look on the board, so the
     choice is made by shape as much as by name. */
  .swatch {
    width: 1.5em;
    height: 1.5em;
    border-radius: 50%;
  }

  .swatch.solid {
    background: var(--game-x);
  }

  .swatch.ring {
    border: 0.3em solid var(--game-o);
  }

  /* Two lines reserved: the winning and drawn messages wrap in a wide system
     font, and would push the board down. A single line sits next to the board,
     where it would be without the spare one. */
  .status {
    display: grid;
    align-content: end;
    margin: 0;
    font-size: var(--fs-button);
    min-height: 2.6em;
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
