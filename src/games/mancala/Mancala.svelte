<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import type { Player } from '../shared/grid3'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    roleLabel,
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
  import { chooseMove, DIFFICULTIES } from './ai'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { describeSowing, describeSweep } from './history'
  import type { Stat } from '../shared/hud/stat'
  import MancalaBoard from './MancalaBoard.svelte'
  import {
    newGame,
    other,
    pitNumber,
    play,
    sideOf,
    status,
    store,
    storeOf,
    type Game,
    type Side,
    type Sowing,
  } from './game'

  interface Props {
    /**
     * The position each game starts from. Only the component test passes one,
     * so it can reach a capture or an ending without playing up to it; the
     * app always starts from the opening position.
     */
    startPosition?: Game
  }

  let { startPosition }: Props = $props()

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  // The shared setup flow speaks in X and O, and assumes the toss winner moves
  // first. Mancala's rows never change hands -- Player 1 always has the bottom
  // row -- and the toss winner may choose to go *second*. So the mapping is
  // kept here and nowhere else: X stands for the bottom row and O for the top,
  // and `startingMark` holds the row that sows first. The shared `roleOf` and
  // `isComputer` would read that as "the toss winner's mark" and are not used.
  const MARK: Record<Side, Player> = { bottom: 'X', top: 'O' }
  const ROLE: Record<Side, Role> = { bottom: 'first', top: 'second' }
  const SIDE_OF_ROLE: Record<Role, Side> = { first: 'bottom', second: 'top' }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole.
  let game = $state.raw<Game>(newGame())
  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(status(game))
  const over = $derived(game.over)
  const last = $derived(game.lastMove)

  function isComputer(side: Side): boolean {
    return setup.mode === 'pvc' && side === 'top'
  }

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(game.turn),
  )

  /** The row that sows first, once the toss winner has chosen. */
  function firstSide(s: Setup): Side {
    return s.startingMark === MARK.top ? 'top' : 'bottom'
  }

  function name(side: Side): string {
    if (setup.mode === 'pvc') return side === 'bottom' ? 'you' : 'the computer'
    return roleLabel(setup.mode, ROLE[side])
  }

  function possessive(side: Side): string {
    if (setup.mode === 'pvc') {
      return side === 'bottom' ? 'your' : "the computer's"
    }
    return `${roleLabel(setup.mode, ROLE[side])}'s`
  }

  function capital(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1)
  }

  function seeds(n: number): string {
    return `${n} seed${n === 1 ? '' : 's'}`
  }

  /** "your own" or "their own", for the mover's own pits. */
  function own(side: Side): string {
    return name(side) === 'you' ? 'your own' : 'their own'
  }

  /** Where the last seed went, as the status line names it. */
  function placeName(hole: number, mover: Side): string {
    const owner = sideOf(hole)
    if (owner === null) return 'the store'
    const whose = owner === mover ? own(mover) : possessive(owner)
    return `${whose} pit ${pitNumber(hole)}`
  }

  function summary(move: Sowing): string {
    const who = name(move.side)
    let text =
      `${capital(who)} sowed ${seeds(move.sown)} from pit ` +
      `${pitNumber(move.hole)}`

    if (move.capture) {
      text +=
        `; the last landed in ${own(move.side)} empty pit ` +
        `${pitNumber(move.capture.hole)}, capturing ${seeds(move.capture.count)}.`
    } else if (move.extraTurn) {
      text += `; the last landed in the store, so ${
        who === 'you' ? 'you go' : `${who} goes`
      } again.`
    } else {
      text += `; the last landed in ${placeName(move.last, move.side)}.`
    }

    if (move.sweep) {
      const empty: Side = move.sweep.bottom === 0 ? 'bottom' : 'top'
      const keeper = other(empty)
      const left = move.sweep[keeper]
      text += ` ${capital(possessive(empty))} row is empty`
      if (left > 0) {
        text +=
          name(keeper) === 'you'
            ? `, so you add your last ${seeds(left)}.`
            : `, so ${name(keeper)} adds their last ${seeds(left)}.`
      } else {
        text += '.'
      }
    }
    return text
  }

  const outcomeText = $derived.by(() => {
    if (result.kind === 'draw') {
      return `A draw, ${result.stores.bottom} seeds each.`
    }
    if (result.kind === 'won') {
      const high = result.stores[result.winner]
      const low = result.stores[other(result.winner)]
      const who = name(result.winner)
      const verb = who === 'you' ? 'win' : 'wins'
      return `${capital(who)} ${verb}, ${high} to ${low}.`
    }
    if (awaitingComputer) return 'The computer is thinking…'
    if (setup.mode === 'pvc') return 'Your turn.'
    return `${capital(name(game.turn))}'s turn.`
  })

  function tileLabel(side: Side): string {
    return `${roleLabel(setup.mode, ROLE[side])} (${side})`
  }

  /** The bottom row's tile first: it belongs to Player 1 throughout. */
  const stats = $derived<Stat[]>(
    (['bottom', 'top'] as const).map((side) => ({
      label: tileLabel(side),
      value: store(game, side),
      unit: store(game, side) === 1 ? 'seed' : 'seeds',
      active: !over && game.turn === side,
      pulse: true,
    })),
  )

  function canPlay(hole: number): boolean {
    return (
      !over &&
      !awaitingComputer &&
      sideOf(hole) === game.turn &&
      game.holes[hole] > 0
    )
  }

  function pitLabel(hole: number): string {
    const owner = sideOf(hole) as Side
    let text =
      `${capital(possessive(owner))} pit ${pitNumber(hole)}, ` +
      seeds(game.holes[hole])
    if (last?.last === hole) text += ', last seed landed here'
    if (canPlay(hole)) text += ', can be played'
    return text
  }

  function storeLabel(side: Side): string {
    let text = `${capital(possessive(side))} store, ${seeds(store(game, side))}`
    if (last?.last === storeOf(side)) text += ', last seed landed here'
    return text
  }

  function rowLabel(side: Side): string {
    const who = capital(name(side))
    return side === 'top'
      ? `${who} — top row, sowing right to left`
      : `${who} — bottom row, sowing left to right`
  }

  function storeName(side: Side): string {
    if (setup.mode === 'pvc') return side === 'bottom' ? 'You' : 'CPU'
    return side === 'bottom' ? 'P1' : 'P2'
  }

  function startGame() {
    game = startPosition ?? newGame(firstSide(setup))
    history.start()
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
    // The computer always chooses to go first, so that screen is skipped.
    const next = withToss(setup, c, flip, () => MARK.top)

    setup = next
    pendingToss = null
    if (next.startingMark !== null) startGame()
  }

  /** The toss winner's choice: sow first, or let the other side. */
  function chooseOrder(goFirst: boolean) {
    if (!setup.call || !setup.flip) return
    const winner = SIDE_OF_ROLE[tossWinner(setup.call, setup.flip)]
    const first = goFirst ? winner : other(winner)
    setup = { ...setup, startingMark: MARK[first] }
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

  function sow(hole: number) {
    if (canPlay(hole)) commit(hole)
  }

  /** Sows for either side and writes it in the log. */
  function commit(hole: number) {
    const next = play(game, hole)
    if (next === game) return // illegal move
    game = next
    const move = next.lastMove!
    history.add('move', describeSowing(move), {
      name: tileLabel(move.side),
      side: move.side === 'bottom' ? 'left' : 'right',
    })
    const sweep = describeSweep(move)
    if (sweep) history.add('note', sweep)
    if (next.over) history.add('result', outcomeText.replace(/\.$/, ''))
  }

  function playAgain() {
    // Same mode, difficulty and first player, on a fresh board -- even after
    // a test's start position.
    game = newGame(firstSide(setup))
    history.start()
  }

  // Drive the computer's turn. It re-runs after every computer move, so a
  // chain of extra turns plays out one sowing at a time, each visible. The
  // search runs *after* the delay, so its cost is on top of it -- which is why
  // Hard is bounded by a node budget.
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

  const tossOutcome = $derived(
    pendingToss &&
      setup.mode === 'pvc' &&
      tossWinner(pendingToss.call, pendingToss.flip) === 'second'
      ? 'The computer wins the toss and will sow first.'
      : `${tossWinnerLabel} wins the toss.`,
  )

  const chooserLabel = $derived(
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
          aria-describedby={`mancala-blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`mancala-blurb-${level.id}`}
            >{level.blurb}</span
          >
        </button>
      {/each}
    </div>
  {:else if step === 'toss'}
    <CoinToss
      toss={pendingToss}
      outcome={tossOutcome}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
  {:else if step === 'mark'}
    <h2>{chooserLabel}, do you want to sow first or second?</h2>
    <div class="choices">
      <button onclick={() => chooseOrder(true)}>Go first</button>
      <button onclick={() => chooseOrder(false)}>Go second</button>
    </div>
  {:else}
    <HudLayout {stats} {history} shortBoard boardWidth="var(--board-size)">
      {#snippet above()}
        <p class="status" aria-live="polite">
          {last ? `${summary(last)} ` : ''}<span class:sr-only={!over}
            >{outcomeText}</span
          >
        </p>
      {/snippet}
      {#snippet surface()}
        <MancalaBoard
          {game}
          {canPlay}
          {pitLabel}
          {storeLabel}
          {storeName}
          {rowLabel}
          onsow={sow}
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
    /* The shared sizing rule, set here so the status line can match it. */
    --hud-gap: var(--gap-grid);
    --board-size: min(90vw, 55vh, 420px);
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

  /* The move summary and whose turn it is share one line of prose. The longest
     -- a capture that ends the game, the sweep and the result -- runs to five
     lines at the narrowest window, so room for five is reserved from the
     start and the board below never moves when it wraps. */
  .status {
    margin: 0;
    width: min(100%, 420px);
    font-size: 0.9375rem;
    line-height: 1.35;
    min-height: calc(5 * 1.35em);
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
