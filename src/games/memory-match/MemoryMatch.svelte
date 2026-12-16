<script lang="ts">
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
  import { chooseCard, DIFFICULTIES, type Rng } from './ai'
  import {
    badge,
    canTurn,
    cardLabel,
    deal,
    faceOf,
    isOver,
    newGame,
    resolve,
    scoreText,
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
    game = turnCard(game, index)
  }

  /** A click on the board itself, between the cards. */
  function onBoard(event: MouseEvent) {
    if (event.target !== event.currentTarget) return
    if (game?.pending) game = resolve(game)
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
      game = turnCard(snapshot, chooseCard(snapshot, difficulty, rng))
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
      <button onclick={chooseSolo}>Solo</button>
      <button onclick={() => chooseMode('pvp')}>Player vs Player</button>
      <button onclick={() => chooseMode('pvc')}>Player vs Computer</button>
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
    {#if pendingToss}
      <h2>Coin toss</h2>
      <p class="toss-result" aria-live="polite">
        You called {pendingToss.call}. It was
        <strong>{pendingToss.flip}</strong>.<br />
        {tossWinnerLabel} goes first.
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
  {:else if game}
    <p class="status" aria-live="polite">{statusText(game, mode)}</p>
    <p class="score">{scoreText(game, mode)}</p>

    <!-- The gaps and frame between cards also end a mismatch pause, so "a
         tap on the board" works anywhere on it. Keyboard players already
         have every card as a button, so the board itself needs no key
         handler. -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <div
      class="board"
      role="group"
      aria-label="Memory Match board"
      style:--n={game.size}
      onclick={onBoard}
    >
      {#each game.owner as owner, index (index)}
        {@const up = game.up.includes(index)}
        {@const shown = owner !== null || up}
        <!-- Never `disabled`: a disabled card would drop out of the Tab order
             as the game goes on, and a click on any card has to be able to
             cut a mismatch pause short. -->
        <button
          class="card"
          class:down={!shown}
          class:up
          class:claimed={owner !== null}
          class:seat0={owner === 0 && mode !== 'solo'}
          class:seat1={owner === 1}
          aria-label={cardLabel(game, index, mode)}
          aria-disabled={!canTurn(game, index) || computerTurn}
          onclick={() => onCard(index)}
        >
          {#if shown}
            <span class="face" aria-hidden="true"
              >{faceOf(game, index).glyph}</span
            >
          {:else}
            <span class="back" aria-hidden="true">✦</span>
          {/if}
          {#if owner !== null}
            <span class="badge" aria-hidden="true">{badge(mode, owner)}</span>
          {/if}
        </button>
      {/each}
    </div>

    <!-- Always rendered, only hidden, so the row keeps its space in the column.
         `inert` keeps the hidden buttons out of the focus order and the
         accessibility tree until the game ends. -->
    <div class="choices row endgame" class:hidden={!over} inert={!over}>
      <button onclick={dealFresh}>Play Again</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
  {/if}

  {#if step !== 'play'}
    <button class="back-link" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Setup screens are chrome and stay on the shell's tokens; the board is the
     playing surface and uses the --game-* set, as in Tic Tac Toe. */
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

  .score {
    margin: 0;
    font-size: 18px;
    min-height: 1.3em;
    color: var(--text-muted);
    text-align: center;
  }

  .board {
    /* The one sizing rule every board in the app shares. */
    --board: min(90vw, 55vh, 420px);
    --card: calc(var(--board) / var(--n));
    display: grid;
    /* Both axes explicit, so a card's content can never resize a track. */
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    grid-template-rows: repeat(var(--n), minmax(0, 1fr));
    gap: 6px;
    padding: 6px;
    background: var(--game-grid);
    width: var(--board);
    aspect-ratio: 1;
  }

  .card {
    position: relative;
    /* Items won't shrink below their content by default, and a large glyph
       would otherwise un-square the grid. */
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    font-size: calc(var(--card) * 0.45);
    line-height: 1;
    cursor: pointer;
    overflow: hidden;
    transition: background-color 120ms ease;
  }

  .card[aria-disabled='true'] {
    cursor: default;
  }

  .card:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  /* The card back: a solid tone with a small ornament and an inner frame, and
     no symbol -- told apart from a face by its content, not only its colour.
     The mix moves towards the grid colour, so it reads as "the other side" in
     both palettes. */
  .card.down {
    background: color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
    color: var(--game-bg);
    box-shadow: inset 0 0 0 3px
      color-mix(in srgb, var(--game-grid) 80%, var(--game-bg));
  }

  .back {
    font-size: 0.6em;
  }

  /* Face up this turn: the symbol, inside a highlighted ring. */
  .card.up {
    box-shadow: inset 0 0 0 4px var(--game-win-highlight);
  }

  /* Claimed: the symbol, quieter, with the claimer's name in a corner. */
  .card.claimed .face {
    color: color-mix(in srgb, var(--game-text) 70%, var(--game-bg));
  }

  .card.seat0 .face,
  .card.seat0 .badge {
    color: var(--game-x);
  }

  .card.seat1 .face,
  .card.seat1 .badge {
    color: var(--game-o);
  }

  /* Overlaid, so it never takes part in sizing the card or its track. */
  .badge {
    position: absolute;
    right: 3px;
    bottom: 2px;
    font-size: max(10px, calc(var(--card) * 0.18));
    font-weight: 600;
    line-height: 1;
    color: var(--text-muted);
  }

  @media (hover: hover) and (pointer: fine) {
    .card.down:hover:not([aria-disabled='true']) {
      background: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    }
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
    .card,
    .choices button {
      transition: none;
    }
  }
</style>
