<script lang="ts">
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
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { chooseMove, DIFFICULTIES } from './ai'
  import {
    CENTRE_ORDER,
    COLUMNS,
    drop,
    emptyGame,
    indexOf,
    ROWS,
    status,
    type Game,
    type Side,
  } from './game'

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

  /** Top row first, because that is the order a column is drawn in. */
  const ROWS_TOP_DOWN = Array.from({ length: ROWS }, (_, i) => ROWS - 1 - i)
  const COLUMN_LIST = Array.from({ length: COLUMNS }, (_, c) => c)

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole, and the
  // computer reads its cells many thousands of times per move.
  let game = $state.raw<Game>(emptyGame())

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** The one column in the tab order; the arrow keys move it. */
  let focusColumn = $state(CENTRE_ORDER[0])
  const columnButtons: HTMLButtonElement[] = []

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

  function columnLabel(column: number): string {
    const height = game.heights[column]
    const free = ROWS - height
    const discs = Array.from(
      { length: height },
      (_, row) => game.cells[indexOf(column, row)],
    )
    const solid = discs.filter((disc) => disc === 'solid').length
    const top = discs[height - 1]
    const winning = discs.some((_, row) =>
      game.winningCells.includes(indexOf(column, row)),
    )
    return (
      `Column ${column + 1}, ` +
      (free === 0
        ? 'full'
        : `${free} ${free === 1 ? 'space' : 'spaces'} free`) +
      (top
        ? `; ${solid} Solid, ${height - solid} Ring, top disc ${SIDE_NAME[top]}`
        : '; empty') +
      (winning ? '; part of the winning line' : '')
    )
  }

  function canDrop(column: number): boolean {
    return !over && !awaitingComputer && game.heights[column] < ROWS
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

    // The computer picks its own side, so that screen is skipped for it.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: Math.random() < 0.5 ? 'X' : 'O' }
    }

    setup = next
    pendingToss = null
    game = emptyGame(SIDE_OF[next.startingMark ?? 'X'])
  }

  function chooseSide(side: Side) {
    setup = { ...setup, startingMark: MARK_OF[side] }
    game = emptyGame(side)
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
    focusColumn = column
    // Clicks on the computer's turn, on a full column or after the end do
    // nothing, and the turn does not pass.
    if (!canDrop(column)) return
    game = drop(game, column)
  }

  function onColumnKey(event: KeyboardEvent, column: number) {
    let next: number
    if (event.key === 'ArrowRight') next = (column + 1) % COLUMNS
    else if (event.key === 'ArrowLeft') next = (column - 1 + COLUMNS) % COLUMNS
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = COLUMNS - 1
    else return // Enter and Space are the button's own click.
    event.preventDefault()
    focusColumn = next
    columnButtons[next]?.focus()
  }

  function playAgain() {
    // Same mode, difficulty and starting side — only the board is cleared,
    // and there is no new toss.
    game = emptyGame(SIDE_OF[setup.startingMark ?? 'X'])
  }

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
          game = drop(snapshot, column)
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
          aria-describedby={`blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`blurb-${level.id}`}>{level.blurb}</span>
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
    <p class="status" aria-live="polite">{statusText}</p>

    <!-- `group` rather than `grid`: the whole column is the control, not the
         space, so there is nothing for a grid's row/cell model to describe. -->
    <div class="board" role="group" aria-label="Four in a Row board">
      {#each COLUMN_LIST as column (column)}
        <button
          bind:this={columnButtons[column]}
          class="column"
          tabindex={column === focusColumn ? 0 : -1}
          aria-disabled={!canDrop(column)}
          aria-label={columnLabel(column)}
          onclick={() => take(column)}
          onkeydown={(event) => onColumnKey(event, column)}
        >
          {#each ROWS_TOP_DOWN as row (row)}
            {@const index = indexOf(column, row)}
            {@const disc = game.cells[index]}
            {@const winning = game.winningCells.includes(index)}
            <span
              class="slot"
              class:winning
              class:last={game.lastMove === index}
              aria-hidden="true"
            >
              {#if disc}
                <span class="disc {disc}">
                  {#if winning}<span class="star">★</span>{/if}
                </span>
              {/if}
            </span>
          {/each}
        </button>
      {/each}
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
     tokens, and only the board takes the --game-* set. */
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

  .toss-result {
    margin: 0;
    text-align: center;
    font-size: 1.125rem;
    line-height: 1.6;
  }

  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 1.3em;
    text-align: center;
  }

  /* The app's one board-sizing rule, applied to the *width* because this
     board is wider than it is tall; the height follows at six-sevenths. That
     is 420 x 360 in the 600x900 window and about 330 x 283 at 400x600. */
  .board {
    --board-width: min(90vw, 55vh, 420px);
    display: grid;
    /* Both axes, at both levels: seven equal columns here and six equal rows
       inside each, so the board never changes shape as discs land. */
    grid-template-columns: repeat(7, 1fr);
    grid-template-rows: 1fr;
    gap: 4px;
    padding: 4px;
    background: var(--game-grid);
    width: var(--board-width);
    aspect-ratio: 7 / 6;
  }

  /* The whole column is the tap target -- about 42px wide and the full board
     tall even at the minimum window. */
  .column {
    display: grid;
    grid-template-columns: 1fr;
    grid-template-rows: repeat(6, 1fr);
    gap: 4px;
    /* A grid item won't shrink below its content by default; opting out keeps
       a disc or star from blowing out a track. */
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: none;
    background: var(--game-grid);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .column[aria-disabled='true'] {
    cursor: default;
  }

  .column:focus-visible {
    outline: 3px solid var(--game-win-highlight);
    outline-offset: 2px;
    position: relative;
    z-index: 1;
  }

  .slot {
    position: relative;
    min-width: 0;
    min-height: 0;
    background: var(--game-bg);
    transition: background-color 120ms ease;
  }

  /* Gated, because hover is not universal; nothing depends on it. */
  @media (hover: hover) and (pointer: fine) {
    .column:hover:not([aria-disabled='true']) .slot {
      background: color-mix(in srgb, var(--game-grid) 12%, var(--game-bg));
    }
  }

  /* The last disc is easy to lose on a busy board. */
  .slot.last {
    box-shadow: inset 0 0 0 2px
      color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
  }

  /* A changed background *and* a star, so the line never rests on colour
     alone. The background is mixed from the space's own colour rather than
     faded with opacity, so it reads the same in both palettes. */
  .slot.winning {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 60%,
      var(--game-bg)
    );
  }

  /* Absolutely placed, so a disc never takes part in sizing the tracks. */
  .disc {
    position: absolute;
    inset: 10%;
    display: grid;
    place-items: center;
    border-radius: 50%;
    font-size: calc(var(--board-width) / 16);
    line-height: 1;
  }

  /* Solid is filled; Ring is hollow with a thick rim. Shape tells them apart
     as well as colour. */
  .disc.solid {
    background: var(--game-x);
    color: var(--game-bg);
  }

  .disc.ring {
    border: calc(var(--board-width) / 48) solid var(--game-o);
    color: var(--game-o);
  }

  .star {
    font-weight: 700;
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
    .slot,
    .choices button {
      transition: none;
    }
  }
</style>
