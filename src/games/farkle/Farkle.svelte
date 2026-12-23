<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import { createRoller } from '../shared/dice/roll.svelte'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    isComputer,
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
  import type { Player } from '../shared/grid3'
  import { router } from '../../lib/router.svelte'
  import { decide, DIFFICULTIES } from './ai'
  import {
    bank,
    canContinue,
    choose,
    diceToRoll,
    newGame,
    roll,
    toggle,
    type Die,
    type Game,
    type Seat,
  } from './game'
  import {
    choiceLine,
    points,
    statusLine,
    turnPoints,
    type Names,
  } from './text'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory, type Speaker } from '../shared/hud/history.svelte'
  import { changesBetween } from './history'
  import type { Stat } from '../shared/hud/stat'
  import DiceTray from './DiceTray.svelte'

  /** How long the computer "thinks" between its actions. */
  const COMPUTER_DELAY_MS = 650

  // The shared setup speaks in marks, because its first two games had them.
  // Farkle has none, so it maps them locally: X is the seat that rolls first.
  // The toss winner choosing "roll first" takes X, "roll second" takes O.
  const SEAT_MARK: readonly Player[] = ['X', 'O']

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply reactive: the rules never mutate a game, and the computer
  // driver compares games by reference, which a proxy would break.
  let game = $state.raw<Game>(newGame())
  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /**
   * The computer's second half of a decision: having shown the dice it keeps,
   * what it does next. Tied to the game it was made for, so a stale plan is
   * never applied to a different position.
   */
  let plan = $state.raw<{ for: Game; action: 'roll' | 'bank' } | null>(null)

  /**
   * Holds each roll back until the dice have tumbled. `landing` is the game
   * the roll will produce, kept only to know which dice are in the air: the
   * ones it doesn't set aside.
   */
  const roller = createRoller()
  let landing = $state.raw<Game | null>(null)

  /** Every roll and every bank lands here, whoever made it. */
  function commit(next: Game) {
    const changes = changesBetween(game, next, names)
    game = next
    for (const { seat, kind, text } of changes) {
      history.add(kind, text, seat === null ? undefined : speaker(seat))
    }
  }

  /** Player 1 stays on the left, whoever rolls first. */
  function speaker(seat: Seat): Speaker {
    const first = roleOf(setup, SEAT_MARK[seat]) === 'first'
    return { name: names[seat], side: first ? 'left' : 'right' }
  }

  function throwDice(next: Game) {
    landing = next
    roller.roll(() => {
      landing = null
      commit(next)
    })
  }

  function inAir(index: number): boolean {
    return roller.rolling && landing?.dice[index].state !== 'aside'
  }

  const step = $derived(stepFor(setup))
  const over = $derived(game.phase === 'over')

  const names = $derived<Names>([
    roleLabel(setup.mode, roleOf(setup, SEAT_MARK[0])),
    roleLabel(setup.mode, roleOf(setup, SEAT_MARK[1])),
  ])

  function computerSeat(seat: Seat): boolean {
    return isComputer(setup, SEAT_MARK[seat])
  }

  const awaitingComputer = $derived(
    step === 'play' && !over && computerSeat(game.turn),
  )
  // Nothing to do while the dice are in the air: the result isn't in yet.
  const humanCanAct = $derived(
    step === 'play' && !over && !awaitingComputer && !roller.rolling,
  )

  const statusText = $derived(statusLine(game, names))
  const choiceText = $derived(choiceLine(game))
  /** Before the first roll the line would only say whose turn it is. */
  const plainTurn = $derived(game.last.kind === 'start')

  // Grouped digits, as everywhere else on this screen: scores reach 10,000.
  const stats = $derived<Stat[]>([
    ...([0, 1] as const).map((seat) => ({
      label: names[seat],
      value: points(game.scores[seat]),
      active: !over && game.turn === seat,
    })),
    { label: 'This turn', value: points(turnPoints(game)) },
  ])

  function canTap(die: Die): boolean {
    return humanCanAct && game.phase === 'choose' && die.state !== 'aside'
  }

  function chooseMode(mode: Mode) {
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
    // The computer always chooses to roll first, so that screen is skipped.
    const next = withToss(setup, c, flip, () => SEAT_MARK[0])

    setup = next
    pendingToss = null
    startGame()
  }

  function chooseOrder(seat: Seat) {
    setup = { ...setup, startingMark: SEAT_MARK[seat] }
    startGame()
  }

  function startGame() {
    plan = null
    roller.cancel()
    landing = null
    game = newGame()
    history.start()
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

  function tap(index: number) {
    if (!canTap(game.dice[index])) return
    game = toggle(game, index)
  }

  function rollOn() {
    if (!humanCanAct) return
    throwDice(roll(game, Math.random))
  }

  function bankTurn() {
    if (!humanCanAct) return
    commit(bank(game))
  }

  // Drive the computer's turn, one visible action per tick: roll, show the
  // dice it keeps, then roll on or bank. Each decision looks at no more than
  // 63 sets of dice, so nothing here can hold up the screen.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty || roller.rolling) return

    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return

      if (snapshot.phase === 'roll') {
        throwDice(roll(snapshot, Math.random))
        return
      }
      if (plan?.for === snapshot) {
        const action = plan.action
        plan = null
        if (action === 'bank') commit(bank(snapshot))
        else throwDice(roll(snapshot, Math.random))
        return
      }
      const decision = decide(snapshot, difficulty)
      const chosen = choose(snapshot, decision.keep)
      plan = { for: chosen, action: decision.action }
      game = chosen
    }, COMPUTER_DELAY_MS)

    return () => clearTimeout(timer)
  })

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const orderChooserLabel = $derived(
    setup.call && setup.flip
      ? roleLabel(setup.mode, tossWinner(setup.call, setup.flip))
      : '',
  )
</script>

<div class="game">
  {#if step === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => chooseMode('pvp')}
        ><ModeIcon mode="pvp" />Player vs Player</button
      >
      <button onclick={() => chooseMode('pvc')}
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
          aria-describedby="farkle-blurb-{level.id}"
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id="farkle-blurb-{level.id}">{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'toss'}
    <CoinToss
      toss={pendingToss}
      outcome={setup.mode === 'pvc' && tossWinnerLabel === 'Computer'
        ? 'Computer rolls first.'
        : `${tossWinnerLabel} chooses the order.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
  {:else if step === 'mark'}
    <h2>{orderChooserLabel}, roll first or second?</h2>
    <div class="choices">
      <button onclick={() => chooseOrder(0)}>Roll first</button>
      <button onclick={() => chooseOrder(1)}>Roll second</button>
    </div>
  {:else}
    <HudLayout {stats} {history} shortBoard>
      {#snippet above()}
        <p class="status" aria-live="polite">
          <span class:sr-only={plainTurn}>{statusText}</span>
        </p>
        <p class="turn-line">{choiceText}</p>
      {/snippet}

      {#snippet surface()}
        <div class="play">
          <DiceTray
            dice={game.dice}
            canTap={(die) => canTap(die)}
            ontap={tap}
            {inAir}
          />

          <div class="actions">
            <button
              disabled={!humanCanAct || diceToRoll(game) === 0}
              onclick={rollOn}>Roll</button
            >
            <button
              disabled={!humanCanAct || !canContinue(game)}
              onclick={bankTurn}>Bank</button
            >
          </div>
        </div>
      {/snippet}

      {#snippet below()}
        <!-- Always rendered, only hidden, so the row keeps its space in the column.
         Inserting it at game over would grow the centred column and shunt the
         dice upwards just as the player looks at the result. `inert` keeps the
         hidden buttons out of the focus order and the accessibility tree. -->
        <div class="choices row endgame" class:hidden={!over} inert={!over}>
          <button onclick={startGame}>Play Again</button>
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
     screens stay on the shell tokens while the playing surface takes the
     --game-* set. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  /* Three tiles and the smallest log are a little taller than the dice and
     the row under them. Let the log hang into the empty space below rather
     than lengthen the column, which would move the dice. */
  .game :global(.side) {
    margin-bottom: -48px;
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

  .choices button,
  .actions button {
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
  .actions button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .actions button:active:not(:disabled) {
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

  /* No board, so the column itself takes the shared sizing rule: the same
     width as both Tic Tac Toe boards, which puts a die at about 60px in the
     default window and about 45px at the 400x600 minimum. */
  .play {
    --play: min(90vw, 55vh, 420px);
    --die-gap: 8px;
    --die: calc((var(--play) - 5 * var(--die-gap)) / 6);
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: var(--play);
  }

  /* Three lines reserved, so a long roll report or the final-turn message
     never pushes the dice down mid-turn. */
  .status {
    margin: 0;
    max-width: 420px;
    font-size: 1rem;
    line-height: 1.3;
    min-height: calc(3 * 1.3em);
    text-align: center;
  }

  /* Muted caption text, so it takes the shell's secondary rather than a game
     token, as Tic Tac Toe's score line does. */
  .turn-line {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.3;
    min-height: 1.3em;
    color: var(--text-muted);
    text-align: center;
  }

  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto;
    gap: 12px;
  }

  .actions button:disabled {
    color: var(--text-muted);
    cursor: default;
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
    .actions button {
      transition: none;
    }
  }
</style>
