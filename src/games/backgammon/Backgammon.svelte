<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import Die from '../shared/dice/Die.svelte'
  import { createRoller } from '../shared/dice/roll.svelte'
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
  import type { Difficulty, Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { choosePlay, DIFFICULTIES } from './ai'
  import {
    BAR,
    CHECKERS,
    currentSteps,
    diceFor,
    move,
    newGame,
    OFF,
    openingRoll,
    other,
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

  /** Slots for the checkers drawn on one point. */
  const STACK = [0, 1, 2, 3, 4]

  /** Two rows of fourteen: twelve points, a bar and a tray in each. */
  const COLUMNS = 14

  type Cell =
    | { kind: 'point'; label: number }
    | { kind: 'bar'; side: Side }
    | { kind: 'tray'; side: Side }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deep state: the rules treat the game as immutable, and a proxied
  // position would slow every search the computer runs over it.
  let game = $state.raw<Game>(newGame())
  let points = $state<Record<Side, number>>({ light: 0, dark: 0 })

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** Holds each roll back until the dice have tumbled. */
  const roller = createRoller()

  /** The selected checker's index in the mover's own numbering. */
  let selected = $state<number | null>(null)

  /** The one cell in the tab order; the arrow keys move it. */
  let tabStop = $state(0)
  let buttons = $state<HTMLButtonElement[]>([])

  const step = $derived(stepFor(setup))

  /**
   * Player 1's side is drawn at the bottom and the board is numbered from
   * their side, whichever colour they chose. It never turns round.
   */
  const bottom = $derived<Side>(
    roleOf(setup, MARK.light) === 'first' ? 'light' : 'dark',
  )
  const top = $derived(other(bottom))

  const cells = $derived<Cell[]>([
    ...[13, 14, 15, 16, 17, 18].map(
      (label) => ({ kind: 'point', label }) as const,
    ),
    { kind: 'bar', side: bottom },
    ...[19, 20, 21, 22, 23, 24].map(
      (label) => ({ kind: 'point', label }) as const,
    ),
    { kind: 'tray', side: top },
    ...[12, 11, 10, 9, 8, 7].map(
      (label) => ({ kind: 'point', label }) as const,
    ),
    { kind: 'bar', side: top },
    ...[6, 5, 4, 3, 2, 1].map((label) => ({ kind: 'point', label }) as const),
    { kind: 'tray', side: bottom },
  ])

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

  /** A cell's index in `side`'s own numbering, or null if it isn't theirs. */
  function ownIndex(cell: Cell, side: Side): number | null {
    if (cell.kind === 'point') {
      return side === bottom ? cell.label : 25 - cell.label
    }
    if (cell.side !== side) return null
    return cell.kind === 'bar' ? BAR : OFF
  }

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

  function plural(n: number, word: string): string {
    return `${n} ${word}${n === 1 ? '' : 's'}`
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

  const statusText = $derived.by(() => {
    if (game.result) {
      const { winner, points: won } = game.result
      return `${named(winner)} wins ${RESULT_NAME[won]} — ${plural(won, 'point')}.`
    }
    return [describe(game.last), prompt()].filter(Boolean).join(' ')
  })

  const infoText = $derived(
    `Pips: Light ${pips(game.position, 'light')}, ` +
      `Dark ${pips(game.position, 'dark')} · ` +
      `Points: Light ${points.light}, Dark ${points.dark}`,
  )

  /** Every die of the current (or last) roll, and whether it is spent. */
  const diceShown = $derived.by(() => {
    if (!game.roll || game.phase === 'opening') return []
    const left = game.phase === 'move' ? [...game.dice] : []
    return diceFor(game.roll).map((value) => {
      const at = left.indexOf(value)
      if (at >= 0) left.splice(at, 1)
      return { value, used: at < 0 }
    })
  })

  /** Two dice in the air while a roll tumbles; doubles show four on landing. */
  const diceDrawn = $derived(
    roller.rolling
      ? [
          { value: null, used: false },
          { value: null, used: false },
        ]
      : diceShown,
  )

  const canRoll = $derived(
    !roller.rolling &&
      (game.phase === 'opening' || (game.phase === 'roll' && !computerTurn)),
  )
  const canUndo = $derived(humanToMove && game.history.length > 0)

  function checkersOn(cell: Cell): { side: Side | null; count: number } {
    if (cell.kind === 'point') {
      const own = game.position[bottom][cell.label]
      if (own) return { side: bottom, count: own }
      const theirs = game.position[top][25 - cell.label]
      return { side: theirs ? top : null, count: theirs }
    }
    if (cell.kind === 'bar') {
      return { side: cell.side, count: game.position[cell.side][BAR] }
    }
    return { side: cell.side, count: game.position[cell.side][OFF] }
  }

  function isSelected(cell: Cell): boolean {
    return (
      selected !== null &&
      game.turn !== null &&
      cell.kind !== 'tray' &&
      ownIndex(cell, game.turn) === selected
    )
  }

  function dieFor(cell: Cell): number | undefined {
    if (game.turn === null) return undefined
    const index = ownIndex(cell, game.turn)
    return index === null ? undefined : targets[index]
  }

  function cellLabel(cell: Cell): string {
    const { side, count } = checkersOn(cell)
    const die = dieFor(cell)
    if (cell.kind === 'tray') {
      return (
        `${SIDE_NAME[cell.side]} borne off: ${count} of ${CHECKERS}` +
        (die !== undefined ? `, bear off here with the ${die}` : '')
      )
    }
    const name =
      cell.kind === 'point'
        ? `Point ${cell.label}`
        : `Bar, ${SIDE_NAME[cell.side]}`
    return (
      `${name}: ` +
      (count && side ? plural(count, `${SIDE_NAME[side]} checker`) : 'empty') +
      (isSelected(cell) ? ', selected' : '') +
      (die !== undefined ? `, move here with the ${die}` : '')
    )
  }

  function press(cell: Cell) {
    const side = game.turn
    if (!humanToMove || side === null) return
    const index = ownIndex(cell, side)
    if (index === null) return

    if (selected !== null) {
      const next = move(game, selected, index)
      if (next !== game) {
        game = next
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

  function onKeydown(event: KeyboardEvent, index: number) {
    const row = Math.floor(index / COLUMNS)
    const column = index % COLUMNS
    let next: number
    switch (event.key) {
      case 'ArrowLeft':
        next = row * COLUMNS + Math.max(0, column - 1)
        break
      case 'ArrowRight':
        next = row * COLUMNS + Math.min(COLUMNS - 1, column + 1)
        break
      case 'ArrowUp':
      case 'ArrowDown':
        next = (1 - row) * COLUMNS + column
        break
      case 'Escape':
        selected = null
        return
      default:
        return
    }
    event.preventDefault()
    tabStop = next
    buttons[next]?.focus()
  }

  function pressRoll() {
    if (!canRoll) return
    selected = null
    const next =
      game.phase === 'opening'
        ? openingRoll(game, rollDie(rng), rollDie(rng))
        : rollDice(game, [rollDie(rng), rollDie(rng)])
    roller.roll(() => (game = next))
  }

  function pressUndo() {
    if (!canUndo) return
    game = undo(game)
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
    selected = null
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    let next: Setup = { ...setup, call: c, flip }

    // The computer picks its own side, so that screen is skipped for it.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: rng() < 0.5 ? 'X' : 'O' }
    }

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
        roller.roll(() => (game = next))
        return
      }
      const play = choosePlay(
        snapshot.position,
        snapshot.turn,
        snapshot.dice,
        difficulty,
        rng,
      )
      if (play) game = playSteps(snapshot, play.steps)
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
    <p class="status" aria-live="polite">{statusText}</p>

    <!-- `group` rather than `grid`, as in the other games: one flat run of
         buttons in board order. Only one is in the tab order at a time; the
         arrow keys move between the rest. -->
    <div class="board" role="group" aria-label="Backgammon board">
      {#each cells as cell, index (index)}
        {@const { side, count } = checkersOn(cell)}
        {@const die = dieFor(cell)}
        <button
          bind:this={buttons[index]}
          class="cell {cell.kind}"
          class:bottom={index >= COLUMNS}
          class:alt={cell.kind === 'point' && index % 2 === 1}
          class:selected={isSelected(cell)}
          class:target={die !== undefined}
          tabindex={index === tabStop ? 0 : -1}
          aria-label={cellLabel(cell)}
          onclick={() => press(cell)}
          onfocus={() => (tabStop = index)}
          onkeydown={(event) => onKeydown(event, index)}
        >
          <span class="num" aria-hidden="true"
            >{cell.kind === 'point'
              ? cell.label
              : cell.kind === 'bar'
                ? 'bar'
                : 'off'}</span
          >
          {#if cell.kind === 'tray'}
            <span class="tray-count" aria-hidden="true">{count}</span>
          {:else if side}
            <!-- At most five drawn; from the sixth on, the fifth carries the
                 count, so a tall stack never grows its point. -->
            {#each STACK.slice(0, Math.min(count, 5)) as i (i)}
              <span class="checker {side}" aria-hidden="true"
                >{i === 4 && count > 5 ? count : ''}</span
              >
            {/each}
          {/if}
        </button>
      {/each}
    </div>

    <div class="dice-row">
      <div class="dice" role="group" aria-label="Dice">
        {#each diceDrawn as d, i (i)}
          <span
            class="die"
            role="img"
            aria-label={d.value === null
              ? 'rolling'
              : d.used
                ? `${d.value}, used`
                : `${d.value}`}
            ><Die
              value={d.value}
              rolling={roller.rolling}
              tone={d.used ? 'muted' : 'plain'}
            /></span
          >
        {/each}
      </div>
      <button class="action" disabled={!canRoll} onclick={pressRoll}
        >{game.phase === 'opening' ? 'Opening roll' : 'Roll'}</button
      >
      <button class="action" disabled={!canUndo} onclick={pressUndo}
        >Undo</button
      >
    </div>

    <p class="info">{infoText}</p>

    <!-- Always rendered, only hidden, so the row keeps its space in the column.
         `inert` keeps the hidden buttons out of the focus order and the
         accessibility tree. -->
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
  .game {
    /* Checkers keep their lightness in both palettes, so "Light" and "Dark"
       never swap meaning: --game-bg and --game-text trade places between the
       palettes, so the dark-palette blocks below trade them back. */
    --piece-light: var(--game-bg);
    --piece-dark: var(--game-text);
    --tri-a: color-mix(in srgb, var(--game-x) 40%, var(--game-bg));
    --tri-b: color-mix(in srgb, var(--game-o) 40%, var(--game-bg));
    --strip: color-mix(in srgb, var(--game-bg) 70%, var(--game-grid));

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

  /* The same two routes to the dark palette as app.css: the system preference
     unless light is forced, or dark forced outright. */
  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .game {
      --piece-light: var(--game-text);
      --piece-dark: var(--game-bg);
    }
  }

  :global(:root[data-theme='dark']) .game {
    --piece-light: var(--game-text);
    --piece-dark: var(--game-bg);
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

  /* The shared sizing rule, also capped by the height left after the header,
     status, dice, info and endgame rows: with a wider system font (Linux's
     DejaVu Sans) the status wraps and the shared rule alone overflowed the
     400x600 window. Fourteen columns: six points, the bar, six points and the
     tray; two rows for the two halves of the board. */
  .board {
    --board-size: min(90vw, 55vh, 420px, calc(100vh - 298px));
    display: grid;
    /* Both axes set, so a point's size never depends on what stands on it. */
    grid-template-columns: repeat(6, 1fr) 0.9fr repeat(6, 1fr) 1fr;
    grid-template-rows: repeat(2, 1fr);
    column-gap: 2px;
    row-gap: 12px;
    padding: 4px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
  }

  /* The whole strip is the press target, never the individual checker. Grid
     items opt out of min-size auto so a stack can't blow out a track. */
  .cell {
    position: relative;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: 1px 1px 4px;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    font: inherit;
    font-size: 10px;
    cursor: pointer;
  }

  .cell.bottom {
    flex-direction: column-reverse;
    padding: 4px 1px 1px;
  }

  /* The triangle, drawn behind the checkers. */
  .cell.point::before {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--tri-a);
    clip-path: polygon(0 0, 100% 0, 50% 88%);
  }

  .cell.point.bottom::before {
    clip-path: polygon(0 100%, 100% 100%, 50% 12%);
  }

  .cell.point.alt::before {
    background: var(--tri-b);
  }

  .cell.bar,
  .cell.tray {
    background: var(--strip);
  }

  .cell > * {
    position: relative;
  }

  .num {
    flex: none;
    line-height: 1.1;
  }

  .checker {
    flex: none;
    width: 88%;
    aspect-ratio: 1;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    font-weight: 700;
    line-height: 1;
  }

  .checker.light {
    background: var(--piece-light);
    border: 2px solid var(--piece-dark);
    color: var(--piece-dark);
  }

  /* Dark checkers carry an inner ring, so the sides differ in shape as well
     as shade. */
  .checker.dark {
    background: var(--piece-dark);
    border: 2px solid var(--piece-light);
    box-shadow:
      inset 0 0 0 3px var(--piece-dark),
      inset 0 0 0 4px var(--piece-light);
    color: var(--piece-light);
  }

  .tray-count {
    flex: none;
    font-weight: 700;
    font-size: 12px;
  }

  /* Outlines, not borders: they take no space, so selecting a point or
     marking a destination never changes a track. Neither relies on colour --
     a thick solid line for the selection, a dashed one and a dot for a
     destination. */
  .cell.selected {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  .cell.target {
    outline: 2px dashed var(--game-win-highlight);
    outline-offset: -2px;
  }

  .cell.target::after {
    content: '●';
    position: absolute;
    left: 50%;
    bottom: 30%;
    transform: translateX(-50%);
    color: var(--game-win-highlight);
    font-size: 14px;
  }

  .cell.bottom.target::after {
    bottom: auto;
    top: 30%;
  }

  .cell:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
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

  /* Used dice come out dashed with their number struck through (the die's
     muted tone), not just dimmed. */
  .dice {
    --die-size: 30px;
    display: flex;
    gap: 4px;
    width: calc(4 * 30px + 3 * 4px);
  }

  .die {
    display: flex;
  }

  .action {
    padding: 4px 14px;
    font-size: clamp(0.875rem, 2.6vh, 1rem);
  }

  .action:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .info {
    margin: 0;
    font-size: clamp(0.75rem, 2.1vh, 0.9375rem);
    line-height: 1.25;
    color: var(--text-muted);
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
    .action {
      transition: none;
    }
  }
</style>
