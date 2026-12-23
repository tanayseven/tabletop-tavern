<script lang="ts">
  import PlayersIcon from '../shared/PlayersIcon.svelte'
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    roleLabel,
    stepFor,
    tossWinner,
    type Coin,
    type Setup,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { describePair } from './history'
  import type { Stat } from '../shared/hud/stat'
  import CardGrid, { type GridCard } from './CardGrid.svelte'
  import { chooseCard, DIFFICULTIES, type Rng } from './ai'
  import {
    badge,
    canTurn,
    cardLabel,
    deal,
    faceOf,
    isOver,
    newGame,
    pairCount,
    resolve,
    statusText,
    turnCard,
    type Game,
    type Mode,
    type Seat,
    type Size,
  } from './game'

  // Injectable so the component test knows the deal it is given. The game
  // host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  /** How long a mismatch stays face up before turning back on its own. */
  const PAUSE_MS = 1500
  /** The gap before each of the computer's cards, so they can be watched. */
  const COMPUTER_DELAY_MS = 600

  const SIZES: readonly { size: Size; label: string; blurb: string }[] = [
    { size: 4, label: 'Small', blurb: '4×4 grid, 8 pairs' },
    { size: 6, label: 'Large', blurb: '6×6 grid, 18 pairs' },
  ]

  // The board size comes first, then the shared flow. Solo leaves the shared
  // flow at its first step, and two-player games leave it after the toss: both
  // seats are identical, so there is no mark to choose.
  let size = $state<Size | null>(null)
  let solo = $state(false)
  let setup = $state<Setup>({ ...EMPTY_SETUP })
  let game = $state<Game | null>(null)
  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  type Step = 'board' | 'mode' | 'difficulty' | 'toss' | 'play'
  const step = $derived<Step>(
    size === null
      ? 'board'
      : solo
        ? 'play'
        : (stepFor(setup) as Exclude<Step, 'board'>),
  )

  const mode = $derived<Mode>(solo ? 'solo' : (setup.mode ?? 'pvp'))
  const over = $derived(game !== null && isOver(game))
  const computerTurn = $derived(
    game !== null && mode === 'pvc' && game.turn === 1 && !over,
  )

  /** Whose turn it is and nothing more, which the tiles already show. */
  const plainTurn = $derived(
    game !== null &&
      !over &&
      game.players === 2 &&
      !game.pending &&
      !(game.up.length === 0 && game.last?.match),
  )

  function tileLabel(seat: Seat): string {
    return mode === 'pvc' && seat === 0
      ? 'You'
      : roleLabel(setup.mode, seat === 0 ? 'first' : 'second')
  }

  const stats = $derived.by<Stat[]>(() => {
    const g = game
    if (g === null) return []
    if (g.players === 1) {
      return [
        {
          label: 'Pairs',
          value: g.scores[0],
          unit: `of ${pairCount(g)}`,
          pulse: true,
        },
        { label: 'Turns', value: g.turns },
      ]
    }
    return ([0, 1] as const).map((seat) => ({
      label: tileLabel(seat),
      value: g.scores[seat],
      unit: g.scores[seat] === 1 ? 'pair' : 'pairs',
      active: !over && g.turn === seat,
      pulse: true,
    }))
  })

  /**
   * Seat 0 is always Player 1 (or "You"), which the shared setup calls the
   * "first" role and here always holds X; seat 1 holds O. So the mark the toss
   * winner "picks" is just a record of who starts.
   */
  const starter = $derived<Seat>(setup.startingMark === 'O' ? 1 : 0)

  function chooseSize(chosen: Size) {
    size = chosen
  }

  function chooseSolo() {
    solo = true
    dealFresh()
  }

  function chooseMode(chosen: 'pvp' | 'pvc') {
    setup = { ...setup, mode: chosen }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin(rng) }
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    const winner = tossWinner(c, flip)
    setup = {
      ...setup,
      call: c,
      flip,
      startingMark: winner === 'first' ? 'X' : 'O',
    }
    pendingToss = null
    dealFresh()
  }

  /** A freshly shuffled grid of the chosen size; the same player starts. */
  function dealFresh() {
    if (size === null) return
    game = newGame(deal(size, rng), solo ? 1 : 2, solo ? 0 : starter)
    history.start()
  }

  function goBack() {
    // Clear any un-acknowledged toss first, so Back from the result panel
    // returns to the call rather than skipping the screen entirely.
    if (pendingToss) {
      pendingToss = null
      return
    }
    if (step === 'board') {
      router.navigate('/menu')
      return
    }
    if (step === 'mode') {
      size = null
      return
    }
    setup = back(setup) ?? { ...EMPTY_SETUP }
  }

  function onCard(index: number) {
    if (!game) return
    // A click anywhere on the board cuts the mismatch pause short, and does
    // nothing else -- not even turn the card that was clicked.
    if (game.pending) {
      game = resolve(game)
      return
    }
    if (computerTurn) return
    turn(index)
  }

  /** Turns a card for either player; the second of a pair goes in the log. */
  function turn(index: number) {
    if (!game) return
    const { turns } = game
    const next = turnCard(game, index)
    game = next
    if (next.turns === turns || !next.last) return
    const { by } = next.last
    history.add(
      'move',
      describePair(next),
      solo
        ? undefined
        : { name: tileLabel(by), side: by === 0 ? 'left' : 'right' },
    )
    if (isOver(next)) {
      history.add('result', statusText(next, mode).replace(/\.$/, ''))
    }
  }

  /** A click on the board itself, between the cards. */
  function onBoard() {
    if (game?.pending) game = resolve(game)
  }

  function gridCards(g: Game): GridCard[] {
    return g.owner.map((owner, index) => {
      const up = g.up.includes(index)
      return {
        glyph: owner !== null || up ? faceOf(g, index).glyph : null,
        label: cardLabel(g, index, mode),
        up,
        claimed: owner !== null,
        seat: owner === 1 ? 1 : owner === 0 && mode !== 'solo' ? 0 : null,
        badge: owner !== null ? badge(mode, owner) : null,
        disabled: !canTurn(g, index) || computerTurn,
      }
    })
  }

  // Turn a mismatch back once the pause is up.
  $effect(() => {
    if (!game?.pending) return
    const snapshot = game
    const timer = setTimeout(() => {
      if (game === snapshot) game = resolve(snapshot)
    }, PAUSE_MS)
    return () => clearTimeout(timer)
  })

  // Drive the computer, one card per tick, until it misses or the game ends.
  $effect(() => {
    if (!computerTurn || !game || game.pending || !setup.difficulty) return
    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (Play Again, navigation) while
      // the timer was pending.
      if (game !== snapshot) return
      turn(chooseCard(snapshot, difficulty, rng))
    }, COMPUTER_DELAY_MS)
    return () => clearTimeout(timer)
  })

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )
</script>

<div class="game">
  {#if step === 'board'}
    <h2>Choose a board</h2>
    <div class="choices">
      {#each SIZES as option (option.size)}
        <button
          class="wide"
          aria-label={`${option.label} (${option.size}×${option.size})`}
          onclick={() => chooseSize(option.size)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb">{option.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={chooseSolo}><PlayersIcon people={1} />Solo</button>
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
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb">{level.blurb}</span>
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
  {:else if game}
    {@const current = game}
    <HudLayout {stats} {history}>
      {#snippet above()}
        <p class="status" aria-live="polite">
          <span class:sr-only={plainTurn}>{statusText(current, mode)}</span>
        </p>
      {/snippet}
      {#snippet surface()}
        <CardGrid
          size={current.size}
          cards={gridCards(current)}
          onpick={onCard}
          onboard={onBoard}
        />
      {/snippet}
      {#snippet below()}
        <!-- Always rendered, only hidden, so the row keeps its space in the column.
         `inert` keeps the hidden buttons out of the focus order and the
         accessibility tree until the game ends. -->
        <div class="choices row endgame" class:hidden={!over} inert={!over}>
          <button onclick={dealFresh}>Play Again</button>
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}

  {#if step !== 'play'}
    <button class="back-link" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Setup screens are chrome and stay on the shell's tokens; the board is the
     playing surface and uses the --game-* set, as in Tic Tac Toe. */
  .game {
    /* A step tighter than the setup screens, so the tiles fit 400x600. */
    --hud-gap: 13px;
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

  /* Both lines hold their height whatever they say, so the board never moves.
     The status can run to two lines on a narrow window ("Star and Moon don't
     match. Next: The computer."), so it reserves two. */
  .status {
    margin: 0;
    font-size: var(--fs-button);
    line-height: 1.3;
    min-height: 2.6em;
    display: flex;
    align-items: center;
    text-align: center;
  }

  .back-link {
    padding: 8px 16px;
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 1rem;
    cursor: pointer;
    text-decoration: underline;
  }

  .back-link:hover {
    color: var(--text);
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
