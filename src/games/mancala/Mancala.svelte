<script lang="ts">
  import type { Player } from '../shared/grid3'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    roleLabel,
    stepFor,
    tossWinner,
    type Coin,
    type Mode,
    type Role,
    type Setup,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { chooseMove, DIFFICULTIES } from './ai'
  import {
    newGame,
    other,
    pitNumber,
    pitsOf,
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

  const statusText = $derived(
    last ? `${summary(last)} ${outcomeText}` : outcomeText,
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
    let next: Setup = { ...setup, call: c, flip }

    // The computer always chooses to go first, so that screen is skipped.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: MARK.top }
    }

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
    if (!canPlay(hole)) return
    const next = play(game, hole)
    if (next === game) return // illegal move
    game = next
  }

  function playAgain() {
    // Same mode, difficulty and first player, on a fresh board -- even after
    // a test's start position.
    game = newGame(firstSide(setup))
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
      game = play(snapshot, chooseMove(snapshot, difficulty))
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

  /** Screen order: the top row runs right to left, so pit 6 comes first. */
  const topRow = $derived([...pitsOf('top')].reverse())
  const bottomRow = pitsOf('bottom')
</script>

<div class="game">
  {#if step === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => choose('pvp')}>Player vs Player</button>
      <button onclick={() => choose('pvc')}>Player vs Computer</button>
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
    {#if pendingToss}
      <h2>Coin toss</h2>
      <p class="toss-result" aria-live="polite">
        You called {pendingToss.call}. It was
        <strong>{pendingToss.flip}</strong>.<br />
        {tossOutcome}
      </p>
      <div class="choices">
        <button onclick={acknowledgeToss}>Continue</button>
      </div>
    {:else}
      <h2>Call the coin</h2>
      <div class="choices">
        <button onclick={() => call('heads')}>Heads</button>
        <button onclick={() => call('tails')}>Tails</button>
      </div>
    {/if}
  {:else if step === 'mark'}
    <h2>{chooserLabel}, do you want to sow first or second?</h2>
    <div class="choices">
      <button onclick={() => chooseOrder(true)}>Go first</button>
      <button onclick={() => chooseOrder(false)}>Go second</button>
    </div>
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <div class="table">
      <p class="row-label">{rowLabel('top')}</p>

      <div class="board" role="group" aria-label="Mancala board">
        {#each [{ side: 'top' as Side, column: 1 }, { side: 'bottom' as Side, column: 8 }] as { side, column } (side)}
          <div
            class="hole store"
            class:top={side === 'top'}
            class:bottom={side === 'bottom'}
            class:last={last?.last === storeOf(side)}
            style:grid-column={column}
            role="img"
            aria-label={storeLabel(side)}
          >
            <span class="tag" aria-hidden="true">{storeName(side)}</span>
            <span class="count" aria-hidden="true">{store(game, side)}</span>
            {#if last?.last === storeOf(side)}
              <span class="marker" aria-hidden="true"></span>
            {/if}
          </div>
        {/each}

        {#each [{ row: 1, holes: topRow }, { row: 2, holes: bottomRow }] as { row, holes } (row)}
          {#each holes as hole, index (hole)}
            <button
              class="hole pit"
              class:top={row === 1}
              class:bottom={row === 2}
              class:playable={canPlay(hole)}
              class:last={last?.last === hole}
              style:grid-row={row}
              style:grid-column={index + 2}
              aria-disabled={!canPlay(hole)}
              aria-label={pitLabel(hole)}
              onclick={() => sow(hole)}
            >
              <span class="tag" aria-hidden="true">{pitNumber(hole)}</span>
              <span class="count" aria-hidden="true">{game.holes[hole]}</span>
              {#if last?.last === hole}
                <span class="marker" aria-hidden="true"></span>
              {/if}
            </button>
          {/each}
        {/each}
      </div>

      <p class="row-label">{rowLabel('bottom')}</p>
    </div>

    <!-- Always rendered, only hidden, so the row keeps its space in the column.
         Inserting it at game over grew the centred column and shunted the board
         upwards mid-game. `inert` keeps the hidden buttons out of the focus
         order and the accessibility tree. -->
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
  /* Same shape as Tic Tac Toe's screen: the pre-game screens stay on the shell
     tokens while the board takes the --game-* set. */
  .game {
    /* The shared sizing rule, set here so the status line can match it. */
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

  .toss-result {
    margin: 0;
    text-align: center;
    font-size: 1.125rem;
    line-height: 1.6;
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

  .table {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }

  .row-label {
    margin: 0;
    font-size: 0.875rem;
    color: var(--text-muted);
    text-align: center;
  }

  /* The shared sizing rule sets the width; the board is eight columns (store,
     six pits, store) by two rows, about three and a third times as wide as it
     is tall -- roughly 420x126 in the default window and 330x99 at 400x600. */
  .board {
    display: grid;
    /* Both axes, so a pit's track never depends on what it holds. */
    grid-template-columns: repeat(8, 1fr);
    grid-template-rows: repeat(2, 1fr);
    gap: 4px;
    padding: 6px;
    width: var(--board-size);
    aspect-ratio: 10 / 3;
    background: var(--game-grid);
    border-radius: 12px;
  }

  /* A grid item defaults to min-width/min-height: auto and refuses to shrink
     below its content; every hole opts out so a two-digit count never widens
     a track. */
  .hole {
    position: relative;
    min-width: 0;
    min-height: 0;
    display: grid;
    place-items: center;
    padding: 0;
    border: none;
    border-radius: 999px;
    background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
    color: var(--game-text);
    font: inherit;
    line-height: 1;
    transition: background-color 120ms ease;
  }

  .store {
    grid-row: 1 / span 2;
    border-radius: 999px;
    background: color-mix(in srgb, var(--game-grid) 22%, var(--game-bg));
  }

  /* Sized for two digits from the start (counts run 0-48), and derived from
     the board so it tracks the pit at every size. */
  .count {
    font-size: calc(var(--board-size) / 17);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  /* The pit number and the store's owner are laid over the hole rather than
     sized into it, so they never take part in sizing the tracks. */
  .tag {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    font-size: calc(var(--board-size) / 42);
    color: color-mix(in srgb, var(--game-text) 65%, var(--game-bg));
    pointer-events: none;
  }

  .pit.top .tag,
  .store .tag {
    top: 3px;
  }

  .pit.bottom .tag {
    bottom: 3px;
  }

  .pit {
    cursor: default;
    box-shadow: inset 0 0 0 1px
      color-mix(in srgb, var(--game-grid) 35%, var(--game-bg));
  }

  /* "Can be played" is carried by a thicker outline, not by colour alone, and
     by each pit's accessible name. */
  .pit.playable {
    cursor: pointer;
    box-shadow: inset 0 0 0 3px var(--game-text);
  }

  .pit.playable:hover {
    background: color-mix(in srgb, var(--game-grid) 20%, var(--game-bg));
  }

  .pit:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: 1px;
  }

  /* Where the last seed landed: a tint, and a diamond as well, so the signal
     does not rest on colour. Both are the element's own colour rather than an
     opacity fade, which would read differently in the two palettes. */
  .hole.last {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 30%,
      var(--game-bg)
    );
  }

  .marker {
    position: absolute;
    /* Small and tucked against the rim, so it clears a two-digit count at
       every size instead of sitting on top of it. */
    width: calc(var(--board-size) / 60);
    height: calc(var(--board-size) / 60);
    background: var(--game-win-highlight);
    box-shadow: 0 0 0 1px var(--game-grid);
    transform: rotate(45deg);
    pointer-events: none;
  }

  .pit.top .marker,
  .store .marker {
    bottom: 3px;
  }

  .pit.bottom .marker {
    top: 3px;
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
    .hole,
    .choices button {
      transition: none;
    }
  }
</style>
