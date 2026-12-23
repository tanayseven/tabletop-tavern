<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import { createRoller } from '../shared/dice/roll.svelte'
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
  import type { Difficulty, Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { choosePlay, DIFFICULTIES } from './ai'
  import Board from './Board.svelte'
  import Dice from './Dice.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { changesBetween } from './history'
  import type { Stat } from '../shared/hud/stat'
  import {
    BAR,
    currentSteps,
    move,
    newGame,
    OFF,
    openingRoll,
    pips,
    playSteps,
    rollDice,
    rollDie,
    undo,
    type Game,
    type GameEvent,
    type PlayedStep,
    type Side,
  } from './game'
  import { plural } from '../shared/text'

  /**
   * `rng` drives the coin, the dice and the computer, so a test can rig all
   * three; `delayMs` is how long the computer "thinks" before each roll and
   * each move. The app passes neither.
   */
  let { rng = Math.random, delayMs = 600 }: { rng?: Rng; delayMs?: number } =
    $props()

  /**
   * The shared setup flow speaks in X and O. Backgammon's sides are Light and
   * Dark, so they are mapped here and nowhere else: Light stands in for X.
   * Unlike Tic Tac Toe the mark carries no first move -- the opening roll
   * decides that -- so the mapping is only a colour.
   */
  const MARK: Record<Side, Player> = { light: 'X', dark: 'O' }
  const SIDE_NAME: Record<Side, string> = { light: 'Light', dark: 'Dark' }
  const RESULT_NAME = ['', 'a single game', 'a gammon', 'a backgammon']

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deep state: the rules treat the game as immutable, and a proxied
  // position would slow every search the computer runs over it.
  let game = $state.raw<Game>(newGame())
  const history = createHistory()
  let points = $state<Record<Side, number>>({ light: 0, dark: 0 })

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** Holds each roll back until the dice have tumbled. */
  const roller = createRoller()

  /** The selected checker's index in the mover's own numbering. */
  let selected = $state<number | null>(null)

  const step = $derived(stepFor(setup))

  /**
   * Player 1's side is drawn at the bottom and the board is numbered from
   * their side, whichever colour they chose. It never turns round.
   */
  const bottom = $derived<Side>(
    roleOf(setup, MARK.light) === 'first' ? 'light' : 'dark',
  )
  const over = $derived(game.phase === 'over')
  const computerTurn = $derived(
    game.turn !== null && isComputer(setup, MARK[game.turn]),
  )
  const humanToMove = $derived(game.phase === 'move' && !computerTurn)
  const steps = $derived(humanToMove ? currentSteps(game) : [])

  /** Destinations for the selected checker, with the die each would spend. */
  const targets = $derived.by(() => {
    const found: Partial<Record<number, number>> = {}
    if (selected === null) return found
    for (const s of steps) {
      if (s.from !== selected) continue
      const known = found[s.to]
      if (known === undefined || s.die < known) found[s.to] = s.die
    }
    return found
  })

  /** Point names on the status line use Player 1's numbers, as on the board. */
  function pointName(side: Side, index: number): string {
    if (index === BAR) return 'bar'
    if (index === OFF) return 'off'
    return String(side === bottom ? index : 25 - index)
  }

  function stepsText(side: Side, played: readonly PlayedStep[]): string {
    return played
      .map(
        (s) =>
          `${pointName(side, s.from)}/${pointName(side, s.to)}${s.hit ? '*' : ''}`,
      )
      .join(' ')
  }

  function who(side: Side): string {
    if (setup.mode === 'pvc') {
      return isComputer(setup, MARK[side]) ? 'computer' : 'you'
    }
    return roleOf(setup, MARK[side]) === 'first' ? 'Player 1' : 'Player 2'
  }

  function named(side: Side): string {
    return `${SIDE_NAME[side]} (${who(side)})`
  }

  function describe(event: GameEvent | null): string {
    if (event === null) return ''
    switch (event.kind) {
      case 'opening-tie':
        return `Opening roll: both sides rolled ${event.die} — roll again.`
      case 'opening': {
        const high = Math.max(event.light, event.dark)
        const low = Math.min(event.light, event.dark)
        return (
          `Opening roll: Light ${event.light}, Dark ${event.dark}. ` +
          `${named(event.first)} starts, playing ${high}-${low}.`
        )
      }
      case 'no-move':
        return `${named(event.side)} rolled ${event.roll.join('-')} and has no legal move.`
      case 'played': {
        const moves = stepsText(event.side, event.steps)
        const lost = event.unused.length
          ? ` (no move for the ${event.unused.join(' and ')})`
          : ''
        return isComputer(setup, MARK[event.side])
          ? `${named(event.side)} rolled ${event.roll.join('-')} and played ${moves}${lost}.`
          : `${named(event.side)} played ${moves}${lost}.`
      }
    }
  }

  /** Whose turn it is and nothing more, which the tiles already show. */
  const plainTurn = $derived(
    game.phase === 'roll' ||
      (game.phase === 'move' &&
        game.turn !== null &&
        (computerTurn || !game.position[game.turn][BAR])),
  )

  function prompt(): string {
    const side = game.turn
    if (game.phase === 'opening') {
      return 'Press "Opening roll": each side rolls one die and the higher number starts.'
    }
    if (side === null || game.phase === 'over') return ''
    if (game.phase === 'roll') {
      return computerTurn
        ? `${named(side)} is rolling…`
        : `${named(side)} to roll.`
    }
    if (computerTurn) return `${named(side)} is thinking…`
    if (game.position[side][BAR]) {
      return `${named(side)} to move — enter from the bar first.`
    }
    return `${named(side)} to move.`
  }

  const news = $derived.by(() => {
    if (game.result) {
      const { winner, points: won } = game.result
      return `${named(winner)} wins ${RESULT_NAME[won]} — ${plural(won, 'point')}.`
    }
    return describe(game.last)
  })

  /** Player 1's tile first, whichever colour they chose. */
  const stats = $derived<Stat[]>(
    [bottom, bottom === 'light' ? ('dark' as const) : ('light' as const)].map(
      (side) => ({
        label: named(side),
        value: pips(game.position, side),
        unit: 'pips',
        detail: `${points[side]} pts`,
        active: !over && game.turn === side,
      }),
    ),
  )

  /** Every change within a game goes through here, so the log follows it. */
  function commit(next: Game) {
    const changes = changesBetween(game, next, stepsText)
    game = next
    for (const { side, kind, text } of changes) {
      history.add(
        kind,
        text,
        side === null
          ? undefined
          : { name: named(side), side: side === bottom ? 'left' : 'right' },
      )
    }
  }

  const canRoll = $derived(
    !roller.rolling &&
      (game.phase === 'opening' || (game.phase === 'roll' && !computerTurn)),
  )
  const canUndo = $derived(humanToMove && game.history.length > 0)

  function press(index: number) {
    if (!humanToMove || game.turn === null) return

    if (selected !== null) {
      const next = move(game, selected, index)
      if (next !== game) {
        commit(next)
        selected = null
        return
      }
    }
    // Picking (or un-picking) a checker that has somewhere to go. Anything
    // else -- an opposing checker, a blocked point -- is simply ignored.
    if (index !== OFF && steps.some((s) => s.from === index)) {
      selected = selected === index ? null : index
    }
  }

  function pressRoll() {
    if (!canRoll) return
    selected = null
    const next =
      game.phase === 'opening'
        ? openingRoll(game, rollDie(rng), rollDie(rng))
        : rollDice(game, [rollDie(rng), rollDie(rng)])
    roller.roll(() => commit(next))
  }

  function pressUndo() {
    if (!canUndo) return
    commit(undo(game))
    selected = null
  }

  function choose(mode: Mode) {
    setup = { ...setup, mode }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin(rng) }
  }

  function startGame() {
    roller.cancel()
    game = newGame()
    history.start()
    selected = null
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer picks its own side, so that screen is skipped for it.
    const next = withToss(setup, c, flip, () => randomMark(rng))

    setup = next
    pendingToss = null
    startGame()
  }

  function chooseSide(side: Side) {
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

  function playAgain() {
    // Same mode, difficulty and sides; the points stay too.
    startGame()
  }

  // Add each game's points exactly once, the moment it ends. A plain variable,
  // not state: it is only a guard.
  let recordedFor: Game | null = null
  $effect(() => {
    if (!game.result || recordedFor === game) return
    recordedFor = game
    points[game.result.winner] += game.result.points
  })

  // Drive the computer: it rolls for itself, then plays its whole move at
  // once. Hard's search runs after the delay, on top of it, which is why it is
  // bounded by a node budget rather than left to run.
  $effect(() => {
    if (step !== 'play' || !computerTurn || !setup.difficulty) return
    if (roller.rolling) return
    if (game.phase !== 'roll' && game.phase !== 'move') return

    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // The game may have moved on (Play Again, navigation) meanwhile.
      if (game !== snapshot || snapshot.turn === null) return
      if (snapshot.phase === 'roll') {
        const next = rollDice(snapshot, [rollDie(rng), rollDie(rng)])
        roller.roll(() => commit(next))
        return
      }
      const play = choosePlay(
        snapshot.position,
        snapshot.turn,
        snapshot.dice,
        difficulty,
        rng,
      )
      if (play) commit(playSteps(snapshot, play.steps))
    }, delayMs)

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
      outcome={`${tossWinnerLabel} chooses a side.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
  {:else if step === 'mark'}
    <h2>{sideChooserLabel}, choose a side</h2>
    <!-- Said in so many words: in the other games the toss decides who moves
         first, and here it decides only the colours. -->
    <p class="note">Who moves first is decided by the opening roll.</p>
    <div class="choices">
      <button onclick={() => chooseSide('light')}>Light</button>
      <button onclick={() => chooseSide('dark')}>Dark</button>
    </div>
  {:else}
    <HudLayout
      {stats}
      {history}
      boardWidth="min(90vw, 55vh, 420px, calc(100vh - 276px - var(--hud-row)))"
    >
      {#snippet above()}
        <p class="status" aria-live="polite">
          {news}
          {#if prompt()}<span class:sr-only={plainTurn}>{prompt()}</span>{/if}
        </p>
      {/snippet}
      {#snippet surface()}
        <Board
          --backgammon-board-size="var(--hud-board)"
          position={game.position}
          {bottom}
          mover={game.turn}
          {selected}
          {targets}
          onpress={press}
          oncancel={() => (selected = null)}
        />
      {/snippet}
      {#snippet below()}
        <div class="dice-row">
          <Dice {game} rolling={roller.rolling} />
          <button class="action" disabled={!canRoll} onclick={pressRoll}
            >{game.phase === 'opening' ? 'Opening roll' : 'Roll'}</button
          >
          <button class="action" disabled={!canUndo} onclick={pressUndo}
            >Undo</button
          >
        </div>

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

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  .game {
    --hud-gap: 6px;
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Tighter than the other games: this screen stacks five rows under the
       header and has under 100px to spare at the 400x600 minimum. Measured
       there, every row below is sized to fit with no vertical scroll. */
    gap: 6px;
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

  .choices button,
  .action {
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button {
    width: 100%;
  }

  /* Compact, like the rest of the play screen: at 400x600 a full-size row
     would push the screen into scrolling. */
  .choices.row button {
    width: 160px;
    padding: 4px 8px;
    font-size: clamp(0.875rem, 2.6vh, 1.125rem);
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover,
  .action:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .action:active:not(:disabled) {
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

  /* Three lines reserved, so a long move list never pushes the board down. */
  .status {
    margin: 0;
    max-width: 420px;
    font-size: clamp(0.8125rem, 2.3vh, 1rem);
    line-height: 1.3;
    min-height: 3.9em;
    text-align: center;
  }

  /* A fixed height, so the row stays put whether it shows no dice or four:
     a 3D die with its number beneath. */
  .dice-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 42px;
  }

  .action {
    padding: 4px 14px;
    font-size: clamp(0.875rem, 2.6vh, 1rem);
  }

  .action:disabled {
    cursor: default;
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

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .action {
      transition: none;
    }
  }
</style>
