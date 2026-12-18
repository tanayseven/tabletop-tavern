<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import DieFace from '../shared/dice/Die.svelte'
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
    isFinalTurn,
    newGame,
    roll,
    toggle,
    type Die,
    type Game,
    type Seat,
  } from './game'
  import { points, statusLine, turnLine, type Names } from './text'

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

  function throwDice(next: Game) {
    landing = next
    roller.roll(() => {
      landing = null
      game = next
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
  const turnText = $derived(turnLine(game))

  function dieLabel(die: Die, index: number): string {
    const where = `Die ${index + 1}`
    if (die.face === null) return `${where}: not rolled yet`
    if (die.state === 'chosen') return `${where}: ${die.face}, kept`
    if (die.state === 'aside') return `${where}: ${die.face}, set aside`
    return `${where}: ${die.face}`
  }

  function choiceLabel(die: Die): string {
    if (die.state === 'chosen') return 'kept'
    if (die.state === 'aside') return 'aside'
    return ''
  }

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
    let next: Setup = { ...setup, call: c, flip }

    // The computer always chooses to roll first, so that screen is skipped.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: SEAT_MARK[0] }
    }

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
    game = bank(game)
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
        if (action === 'bank') game = bank(snapshot)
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
    <div class="play">
      <div class="panels">
        {#each names as name, seat (seat)}
          {@const active = !over && game.turn === seat}
          <div
            class="panel"
            class:active
            role="group"
            aria-label={`${name}: ${points(game.scores[seat])} points${active ? ', to roll' : ''}`}
          >
            <span class="name">{name}</span>
            <span class="points">{points(game.scores[seat])}</span>
            <!-- Always rendered, so the panel's height never changes as the
                 turn passes. -->
            <span class="tag" class:hidden={!active}>
              {active && isFinalTurn(game) ? 'final turn' : 'to roll'}
            </span>
          </div>
        {/each}
      </div>

      <p class="status" aria-live="polite">{statusText}</p>
      <p class="turn-line">{turnText}</p>

      <div class="tray" role="group" aria-label="Dice">
        {#each game.dice as die, index (index)}
          <button
            class="die"
            class:chosen={die.state === 'chosen'}
            class:aside={die.state === 'aside'}
            class:blank={die.face === null}
            disabled={!canTap(die)}
            aria-pressed={die.state === 'chosen'}
            aria-label={dieLabel(die, index)}
            onclick={() => tap(index)}
          >
            <DieFace
              value={die.face}
              rolling={inAir(index)}
              tone={die.state === 'chosen'
                ? 'selected'
                : die.state === 'aside'
                  ? 'muted'
                  : 'plain'}
            />
            <span class="word" aria-hidden="true">{choiceLabel(die)}</span>
          </button>
        {/each}
      </div>

      <div class="actions">
        <button
          disabled={!humanCanAct || diceToRoll(game) === 0}
          onclick={rollOn}>Roll</button
        >
        <button disabled={!humanCanAct || !canContinue(game)} onclick={bankTurn}
          >Bank</button
        >
      </div>
    </div>

    <!-- Always rendered, only hidden, so the row keeps its space in the column.
         Inserting it at game over would grow the centred column and shunt the
         dice upwards just as the player looks at the result. `inert` keeps the
         hidden buttons out of the focus order and the accessibility tree. -->
    <div class="choices row endgame" class:hidden={!over} inert={!over}>
      <button onclick={startGame}>Play Again</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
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

  .panels {
    display: grid;
    /* Both axes explicit, so neither panel sizes the other. */
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto;
    gap: var(--die-gap);
  }

  .panel {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    min-height: 0;
    padding: 6px 4px;
    border: 2px solid color-mix(in srgb, var(--game-grid) 30%, var(--game-bg));
    background: var(--game-bg);
  }

  /* The highlight never stands alone: the panel also reads "to roll". */
  .panel.active {
    border-color: var(--game-win-highlight);
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 16%,
      var(--game-bg)
    );
  }

  .name {
    font-size: 0.95rem;
    max-width: 100%;
    overflow-wrap: anywhere;
    text-align: center;
  }

  .points {
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.2;
  }

  .tag {
    font-size: 0.8rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .tag.hidden {
    visibility: hidden;
  }

  /* Three lines reserved, so a long roll report or the final-turn message
     never pushes the dice down mid-turn. */
  .status {
    margin: 0;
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
    min-height: calc(2 * 1.3em);
    color: var(--text-muted);
    text-align: center;
  }

  .tray {
    display: grid;
    /* Both axes are fixed: six equal columns and one row exactly a die tall,
       so no die changes size when it is chosen, set aside or rolled, and an
       empty slot is the same size as a full one. */
    grid-template-columns: repeat(6, 1fr);
    grid-template-rows: var(--die);
    gap: var(--die-gap);
    /* Room for the choice words, which hang just below their tiles. */
    padding-bottom: calc(var(--die) * 0.16 + 4px);
  }

  /* The 3D die fills about 70% of its tile, its number beneath. */
  .die {
    --die-size: calc(var(--die) * 0.68);
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 2px solid color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
    border-radius: 14%;
    background: var(--game-bg);
    color: var(--game-text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .die:disabled {
    cursor: default;
  }

  /* Hover is a nicety for a mouse, never the only sign a die can be tapped;
     gated so a touch screen doesn't leave a die looking stuck. */
  @media (hover: hover) and (pointer: fine) {
    .die:hover:not(:disabled, .chosen, .aside) {
      background: color-mix(in srgb, var(--game-grid) 12%, var(--game-bg));
    }
  }

  /* Chosen: a stronger border (drawn inside, so the box never changes) and
     the word "kept", never colour alone. */
  .die.chosen {
    border-color: var(--game-win-highlight);
    box-shadow: inset 0 0 0 2px var(--game-win-highlight);
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
  }

  /* Set aside earlier: dashed, with the word "aside". The die itself is
     dimmed by mixing its own colours (its muted tone), not by opacity, which
     would blend it into a surface that is dark in one palette and light in
     the other. */
  .die.aside {
    border-style: dashed;
    border-color: var(--game-grid);
    background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
    color: color-mix(in srgb, var(--game-text) 60%, var(--game-bg));
  }

  /* Hangs just below the tile, in space the tray reserves, so the die can fill
     the tile and choosing it never moves anything. Positioned absolutely, so
     it never takes part in sizing the tile either. */
  .word {
    position: absolute;
    top: calc(100% + 3px);
    left: 0;
    right: 0;
    font-size: calc(var(--die) * 0.16);
    font-weight: 600;
    line-height: 1;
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
    .die,
    .choices button,
    .actions button {
      transition: none;
    }
  }
</style>
