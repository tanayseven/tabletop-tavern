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
  import { chooseTurn, DIFFICULTIES } from './ai'
  import {
    act,
    COORDS,
    destinations,
    INACTIVITY_LIMIT,
    NAMES,
    newGame,
    onBoard,
    other,
    removable,
    task,
    type Game,
    type Side,
  } from './game'

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  // The shared setup flow speaks in X and O. This game's sides map onto them
  // here and nowhere else: the toss winner's "mark" is the side they chose.
  const MARK_OF: Record<Side, Player> = { light: 'X', dark: 'O' }
  const SIDE_LABEL: Record<Side, string> = { light: 'Light', dark: 'Dark' }

  const DRAW_TEXT = {
    repetition: 'Draw — the same position has come up three times.',
    inactivity: 'Draw — one hundred moves without a piece being removed.',
  } as const

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole, and the
  // rules return the same reference for an illegal action, which a proxy
  // would hide.
  let game = $state.raw<Game>(newGame())

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** The piece picked up in the moving phases, waiting for a destination. */
  let selected = $state<number | null>(null)

  /**
   * The removal the computer chose along with its step. It plays the step
   * first and the removal a beat later, so the player sees the mill close
   * before a piece vanishes -- but it is one decision, made once.
   */
  let plannedRemoval = $state.raw<{ after: Game; at: number } | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(game.result)
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.turn)
  const doing = $derived(task(game))

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, MARK_OF[turn]),
  )

  const targets = $derived(
    selected === null
      ? new Set<number>()
      : new Set(destinations(game, selected)),
  )
  const removals = $derived(new Set(removable(game)))

  function sideLabelOf(side: Side): string {
    const who = roleLabel(setup.mode, roleOf(setup, MARK_OF[side]))
    return `${who} (${SIDE_LABEL[side]})`
  }

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      const loser = SIDE_LABEL[other(result.winner)]
      return result.reason === 'reduced'
        ? `${sideLabelOf(result.winner)} wins — ${loser} has only two pieces left.`
        : `${sideLabelOf(result.winner)} wins — ${loser} has no legal move.`
    }
    if (result.kind === 'draw') return DRAW_TEXT[result.reason]

    const who = sideLabelOf(turn)
    switch (doing) {
      case 'remove':
        return `${who} closed a mill: remove a ${SIDE_LABEL[other(turn)]} piece`
      case 'place':
        return `${who} to place a piece`
      case 'fly':
        return `${who} is down to three pieces: fly a piece anywhere`
      case 'move':
        return selected === null
          ? `${who} to move: pick a piece`
          : `${who} to move: pick where it goes`
    }
  })

  function countsOf(side: Side): string {
    return (
      `${SIDE_LABEL[side]}: ${game.hand[side]} in hand, ` +
      `${onBoard(game, side)} on board`
    )
  }

  const countsText = $derived(
    `${countsOf('light')} · ${countsOf('dark')} · ` +
      `Moves without a removal: ${game.quietMoves} of ${INACTIVITY_LIMIT}`,
  )

  function isLast(point: number): boolean {
    return game.lastMove?.to === point
  }

  function pointLabel(point: number): string {
    const cell = game.board[point]
    let label = `${NAMES[point]}, ${cell ? `${SIDE_LABEL[cell]} piece` : 'empty'}`
    if (point === selected) label += ', selected'
    if (targets.has(point)) label += ', can move here'
    if (removals.has(point)) label += ', can be removed'
    if (isLast(point)) label += ', last move'
    return label
  }

  function clickPoint(point: number) {
    if (over || awaitingComputer) return

    if (doing === 'remove') {
      if (removals.has(point)) game = act(game, { kind: 'remove', at: point })
      return
    }

    if (doing === 'place') {
      game = act(game, { kind: 'place', to: point })
      return
    }

    // Moving or flying.
    if (selected !== null && targets.has(point)) {
      game = act(game, { kind: 'move', from: selected, to: point })
      selected = null
      return
    }
    if (game.board[point] !== turn) return
    if (point === selected) {
      selected = null
      return
    }
    // A piece with nowhere to go cannot be selected; the old one stays.
    if (destinations(game, point).length > 0) selected = point
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && selected !== null) selected = null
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

  function resetBoard() {
    game = newGame()
    selected = null
    plannedRemoval = null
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
    resetBoard()
  }

  function chooseSide(side: Side) {
    setup = { ...setup, startingMark: MARK_OF[side] }
    resetBoard()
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

  // Drive the computer's turn: its step, then a beat later any removal the
  // step earned. Light places first whoever won the toss, so this may be the
  // very first thing that happens on the board.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = game
    const difficulty = setup.difficulty
    const planned = plannedRemoval
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      if (planned && planned.after === snapshot) {
        plannedRemoval = null
        game = act(snapshot, { kind: 'remove', at: planned.at })
        return
      }
      const chosen = chooseTurn(snapshot, difficulty)
      const after = act(snapshot, chosen.action)
      plannedRemoval =
        chosen.removal === null ? null : { after, at: chosen.removal }
      game = after
    }, COMPUTER_DELAY_MS)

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

<svelte:window onkeydown={onKeydown} />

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
        {tossWinnerLabel} won the toss and chooses a side.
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
    <h2>{sideChooserLabel}, choose a side</h2>
    <!-- Said in so many words, because in Tic Tac Toe the toss winner moves
         first whatever they pick, and here they would not. -->
    <p class="note">
      Light always places first. Pick Light to place first, or Dark to place
      second.
    </p>
    <div class="choices">
      <button
        class="wide"
        aria-label="Light"
        onclick={() => chooseSide('light')}
      >
        <span class="level">Light</span>
        <span class="blurb">Places first</span>
      </button>
      <button class="wide" aria-label="Dark" onclick={() => chooseSide('dark')}>
        <span class="level">Dark</span>
        <span class="blurb">Places second</span>
      </button>
    </div>
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <!-- `group` rather than `grid`: the 24 points are scattered over a 7x7
         layout, not rows of cells, and each is a real button in reading
         order, so Tab walks them top-left to bottom-right. -->
    <div class="board" role="group" aria-label="Nine Men's Morris board">
      <!-- Absolutely positioned behind the points, so the lines never take
           part in sizing the tracks. -->
      <svg class="lines" viewBox="0 0 7 7" aria-hidden="true">
        {#each [0, 1, 2] as k (k)}
          <rect x={0.5 + k} y={0.5 + k} width={6 - 2 * k} height={6 - 2 * k} />
        {/each}
        <line x1="3.5" y1="0.5" x2="3.5" y2="2.5" />
        <line x1="3.5" y1="4.5" x2="3.5" y2="6.5" />
        <line x1="0.5" y1="3.5" x2="2.5" y2="3.5" />
        <line x1="4.5" y1="3.5" x2="6.5" y2="3.5" />
      </svg>

      {#each COORDS as [column, row], point (point)}
        {@const cell = game.board[point]}
        <button
          class="point"
          class:selected={point === selected}
          class:target={targets.has(point)}
          class:last={isLast(point)}
          style:grid-column={column + 1}
          style:grid-row={row + 1}
          aria-label={pointLabel(point)}
          onclick={() => clickPoint(point)}
        >
          <span
            class="piece"
            class:light={cell === 'light'}
            class:dark={cell === 'dark'}
            aria-hidden="true"
          ></span>
          {#if removals.has(point)}
            <span class="cross" aria-hidden="true"></span>
          {/if}
        </button>
      {/each}
    </div>

    <p class="counts">{countsText}</p>

    <!-- Always rendered, only hidden, so the row keeps its space in the column.
         Inserting it at game over grew the centred column and shunted the board
         upwards mid-game. `inert` keeps the hidden buttons out of the focus
         order and the accessibility tree. -->
    <div class="choices row endgame" class:hidden={!over} inert={!over}>
      <button onclick={resetBoard}>Play Again</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as Tic Tac Toe's screen; see that component for why the pre-game
     screens stay on the shell tokens while the board takes the --game-* set. */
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

  /* Two lines reserved: "Player 2 (Dark) is down to three pieces: fly a
     piece anywhere" wraps in a narrow window, and the board must not move
     when it does. */
  .status {
    margin: 0;
    max-width: 420px;
    font-size: var(--fs-button);
    line-height: 1.3;
    min-height: 2.6em;
    text-align: center;
  }

  /* Muted caption text, so it takes the shell's secondary rather than a game
     token. Two lines' height always, per the doc: the counts wrap at the
     minimum width, and the board never moves when they change. */
  .counts {
    margin: 0;
    max-width: 420px;
    font-size: 16px;
    line-height: 1.4;
    min-height: 2.8em;
    color: var(--text-muted);
    text-align: center;
  }

  /* The shared sizing rule, so every board game reasons about one number.
     Each point's button fills one seventh of it: 60px in the 600x900 window,
     about 47px at the 400x600 minimum. */
  .board {
    --board-size: min(90vw, 55vh, 420px);
    position: relative;
    display: grid;
    /* Both axes explicit, so no track is ever content-sized. */
    grid-template-columns: repeat(7, 1fr);
    grid-template-rows: repeat(7, 1fr);
    width: var(--board-size);
    aspect-ratio: 1;
    background: var(--game-bg);
    border-radius: 8px;
  }

  .lines {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .lines rect,
  .lines line {
    fill: none;
    stroke: var(--game-grid);
    stroke-width: 0.06;
  }

  .point {
    position: relative;
    /* A grid item won't shrink below its content by default; a piece, ring or
       cross appearing must never resize a track. */
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    display: grid;
    place-items: center;
    cursor: pointer;
  }

  .point:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  /* An empty point is a small dot where the lines meet. */
  .piece {
    width: 24%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: var(--game-grid);
    transition: background-color 120ms ease;
  }

  /* Light: a hollow ring. Dark: a solid disc. Shape as well as hue tells them
     apart, so the names hold in both palettes and in greyscale. */
  .piece.light {
    width: 70%;
    background: var(--game-bg);
    border: calc(var(--board-size) / 60) solid var(--game-o);
  }

  .piece.dark {
    width: 70%;
    background: var(--game-x);
  }

  /* The last placement or move: a thin outline. */
  .point.last .piece {
    box-shadow:
      0 0 0 2px var(--game-bg),
      0 0 0 4px var(--game-grid);
  }

  /* The selected piece: a thick one, in the highlight colour. */
  .point.selected .piece {
    box-shadow:
      0 0 0 3px var(--game-bg),
      0 0 0 7px var(--game-win-highlight);
  }

  /* A legal destination: a dashed ring round the empty point. */
  .point.target::after {
    content: '';
    position: absolute;
    width: 52%;
    aspect-ratio: 1;
    border-radius: 50%;
    border: 3px dashed var(--game-win-highlight);
  }

  /* A piece that may be removed: a cross over it, edged in the board colour
     so it reads on a Dark disc and a Light ring alike. */
  .cross {
    position: absolute;
    width: 56%;
    aspect-ratio: 1;
    pointer-events: none;
  }

  .cross::before,
  .cross::after {
    content: '';
    position: absolute;
    left: 50%;
    top: 50%;
    width: 100%;
    height: 18%;
    border-radius: 2px;
    background: var(--game-win-highlight);
    box-shadow: 0 0 0 2px var(--game-bg);
    transform: translate(-50%, -50%) rotate(45deg);
  }

  .cross::after {
    transform: translate(-50%, -50%) rotate(-45deg);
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
    .piece,
    .choices button {
      transition: none;
    }
  }
</style>
