<script lang="ts">
  import { tick } from 'svelte'
  import type { Player } from '../shared/grid3'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    roleLabel,
    roleOf,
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
    CENTRE,
    columnOf,
    emptyGame,
    GUIDE_POINTS,
    play,
    pointName,
    rowOf,
    SIZE,
    type Game,
    type Stone,
  } from './game'

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  /**
   * The shared setup flow speaks in X and O. Here X is Black and O is White,
   * and `startingMark` holds the colour the toss winner *chose* -- not who
   * moves first, which in Gomoku is always Black whoever picked it.
   */
  const MARK: Record<Stone, Player> = { black: 'X', white: 'O' }
  const COLOUR_NAME: Record<Stone, string> = { black: 'Black', white: 'White' }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole, and the
  // computer reads its cells many thousands of times per move.
  let game = $state.raw<Game>(emptyGame())

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** The board's one tab stop; the arrow keys move it. */
  let cursor = $state(CENTRE)
  let boardEl = $state<HTMLElement | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(game.status)
  const over = $derived(result.kind !== 'in-progress')
  const winning = $derived(
    new Set(result.kind === 'won' ? result.line : ([] as number[])),
  )
  const guides = new Set(GUIDE_POINTS)

  function roleFor(stone: Stone): Role {
    return roleOf(setup, MARK[stone])
  }

  function computerPlays(stone: Stone): boolean {
    return setup.mode === 'pvc' && roleFor(stone) === 'second'
  }

  /** "You", "Computer (White)", "Player 2 (Black)". */
  function sideName(stone: Stone): string {
    if (setup.mode === 'pvc' && roleFor(stone) === 'first') return 'You'
    return `${roleLabel(setup.mode, roleFor(stone))} (${COLOUR_NAME[stone]})`
  }

  const awaitingComputer = $derived(
    step === 'play' && !over && computerPlays(game.turn),
  )

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      const who = sideName(result.winner)
      return who === 'You'
        ? 'You win with five in a row!'
        : `${who} wins with five in a row.`
    }
    if (result.kind === 'draw') return "The board is full — it's a draw."

    const last =
      game.lastMove === null
        ? ''
        : `${COLOUR_NAME[game.cells[game.lastMove]!]} played ${pointName(game.lastMove)} — `
    if (awaitingComputer) return `${last}${sideName(game.turn)} is thinking…`
    const who = sideName(game.turn)
    return who === 'You'
      ? `${last}Your move (${COLOUR_NAME[game.turn]}).`
      : `${last}${who} to move.`
  })

  function pointLabel(index: number): string {
    const stone = game.cells[index]
    let label = `${pointName(index)}, ${stone ? `${COLOUR_NAME[stone]} stone` : 'empty'}`
    if (index === game.lastMove) label += ', last move'
    if (winning.has(index)) label += ', part of the winning line'
    return label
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

  function startGame() {
    game = emptyGame()
    cursor = CENTRE
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    let next: Setup = { ...setup, call: c, flip }

    // The computer always takes Black -- the stronger side -- so the colour
    // screen is skipped for it.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: MARK.black }
    }

    setup = next
    pendingToss = null
    startGame()
  }

  function chooseColour(stone: Stone) {
    setup = { ...setup, startingMark: MARK[stone] }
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

  function place(index: number) {
    cursor = index
    // Clicks while the computer is thinking are ignored, not queued.
    if (over || awaitingComputer) return
    game = play(game, index) // the same game back on an occupied point
  }

  async function moveCursor(event: KeyboardEvent) {
    const deltas: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    }
    const delta = deltas[event.key]
    if (!delta) return
    event.preventDefault()
    // Stops at the edges rather than wrapping.
    const row = Math.min(SIZE - 1, Math.max(0, rowOf(cursor) + delta[0]))
    const column = Math.min(SIZE - 1, Math.max(0, columnOf(cursor) + delta[1]))
    cursor = row * SIZE + column
    await tick()
    boardEl?.querySelector<HTMLElement>(`[data-point="${cursor}"]`)?.focus()
  }

  function playAgain() {
    // Same mode, difficulty and colours -- only the board is cleared, and
    // Black moves first again.
    startGame()
  }

  // Drive the computer's turn.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      game = play(snapshot, chooseMove(snapshot, snapshot.turn, difficulty))
    }, COMPUTER_DELAY_MS)

    return () => clearTimeout(timer)
  })

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const colourChooserLabel = $derived(
    setup.call && setup.flip
      ? roleLabel(setup.mode, tossWinner(setup.call, setup.flip))
      : '',
  )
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
          aria-describedby="blurb-{level.id}"
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id="blurb-{level.id}">{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'toss'}
    {#if pendingToss}
      <h2>Coin toss</h2>
      <p class="toss-result" aria-live="polite">
        You called {pendingToss.call}. It was
        <strong>{pendingToss.flip}</strong>.<br />
        {tossWinnerLabel} wins the toss{setup.mode === 'pvc' &&
        tossWinner(pendingToss.call, pendingToss.flip) === 'second'
          ? ' and plays Black'
          : ''}.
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
    <h2>{colourChooserLabel}, choose your colour</h2>
    <p class="note">Black moves first and has the advantage.</p>
    <div class="choices row">
      <button class="colour" onclick={() => chooseColour('black')}>
        <span class="swatch black" aria-hidden="true"></span>Black
      </button>
      <button class="colour" onclick={() => chooseColour('white')}>
        <span class="swatch white" aria-hidden="true"></span>White
      </button>
    </div>
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <!-- `group` rather than `grid`, as in the other board games: one flat run
         of buttons without the row elements ARIA's grid needs. It is still a
         single tab stop -- only the cursor point has tabindex 0, and the arrow
         keys move it. Buttons are never `disabled`, which would take them out
         of the arrow-key path; a click on a taken point simply does nothing. -->
    <div
      class="board"
      role="group"
      aria-label="Gomoku board"
      bind:this={boardEl}
    >
      {#each game.cells as stone, index (index)}
        <button
          class="point"
          class:guide={guides.has(index)}
          class:black={stone === 'black'}
          class:white={stone === 'white'}
          class:last={index === game.lastMove}
          class:win={winning.has(index)}
          data-point={index}
          tabindex={index === cursor ? 0 : -1}
          aria-disabled={stone !== null || over || awaitingComputer}
          aria-label={pointLabel(index)}
          onclick={() => place(index)}
          onfocus={() => (cursor = index)}
          onkeydown={moveCursor}
        >
          {#if stone}
            <!-- Laid over the square, never sized into it, so a stone landing
                 can't nudge a track. -->
            <span class="stone" aria-hidden="true"></span>
          {/if}
          {#if index === game.lastMove}
            <span class="dot" aria-hidden="true"></span>
          {/if}
        </button>
      {/each}
    </div>

    <p class="legend">
      Solid stone: Black. Outlined stone: White. Square dot: last move. Framed
      squares: the winning line.
    </p>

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
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);

    /* Stones keep their own lightness in both palettes, so "Black" and "White"
       never swap meaning with the theme. In the light palette --game-text is
       the dark end and --game-bg the light end; the dark palette flips them,
       so the blocks below flip them back. */
    --stone-black: var(--game-text);
    --stone-white: var(--game-bg);
    /* A mid-tone wood for the board, so the dark stone shows on it in the
       dark palette (where --game-bg is nearly as dark as the stone) and the
       light stone shows on it in the light one. */
    --board-surface: color-mix(
      in srgb,
      var(--game-win-highlight) 35%,
      var(--game-bg)
    );
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .game {
      --stone-black: var(--game-bg);
      --stone-white: var(--game-text);
    }
  }

  :global(:root[data-theme='dark']) .game {
    --stone-black: var(--game-bg);
    --stone-white: var(--game-text);
  }

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  .note {
    margin: 0;
    color: var(--text-muted);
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

  .colour {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
  }

  .swatch {
    width: 1.1em;
    height: 1.1em;
    border-radius: 50%;
    border: 2px solid var(--stone-black);
  }

  .swatch.black {
    background: var(--stone-black);
  }

  .swatch.white {
    background: var(--stone-white);
  }

  .toss-result {
    margin: 0;
    text-align: center;
    font-size: 1.125rem;
    line-height: 1.6;
  }

  /* Two lines reserved: "White played H8 — Computer (Black) is thinking…"
     wraps at the narrowest window, and a status line that grew would push
     the board down mid-game. */
  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 2.6em;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }

  /* The shared sizing rule, so one number governs every board. Fifteen squares
     across it is about 27px each in the default window and 21px at the 400x600
     minimum -- the smallest target in the app, accepted rather than solved by
     breaking the rule. */
  .board {
    --board-size: min(90vw, 55vh, 420px);
    display: grid;
    /* Both axes: implicit rows are content-sized, so a square's row would grow
       the moment a stone landed in it. */
    grid-template-columns: repeat(15, 1fr);
    grid-template-rows: repeat(15, 1fr);
    gap: 1px;
    padding: 1px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
  }

  .point {
    position: relative;
    /* Allowed to shrink below its contents, so nothing in a square can blow
       out its track. */
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: none;
    background: var(--board-surface);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .point[aria-disabled='true'] {
    cursor: default;
  }

  /* The centre and star points: a slightly darker square, guidance only. */
  .point.guide {
    background: color-mix(in srgb, var(--game-grid) 22%, var(--board-surface));
  }

  .stone {
    position: absolute;
    inset: 10%;
    border-radius: 50%;
    pointer-events: none;
  }

  .black .stone {
    background: var(--stone-black);
  }

  /* Outlined as well as lighter, so the two differ in shape, not just tone. */
  .white .stone {
    background: var(--stone-white);
    border: 2px solid var(--stone-black);
  }

  /* The last stone played: a small square dot in the opposite colour. */
  .dot {
    position: absolute;
    inset: 38%;
    border-radius: 1px;
    pointer-events: none;
  }

  .black .dot {
    background: var(--stone-white);
  }

  .white .dot {
    background: var(--stone-black);
  }

  /* The winning line: a tinted square and a heavy frame, not colour alone. */
  .point.win {
    background: var(--game-win-highlight);
    box-shadow: inset 0 0 0 3px var(--game-text);
  }

  .point:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -1px;
    z-index: 1;
  }

  @media (hover: hover) and (pointer: fine) {
    .point:hover:not([aria-disabled='true']) {
      background: color-mix(
        in srgb,
        var(--game-grid) 15%,
        var(--board-surface)
      );
    }
  }

  .legend {
    margin: 0;
    font-size: 14px;
    color: var(--text-muted);
    text-align: center;
    max-width: 420px;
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
    .point,
    .choices button {
      transition: none;
    }
  }
</style>
