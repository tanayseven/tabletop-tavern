<script lang="ts">
  import type { Player } from '../shared/grid3'
  import {
    EMPTY_SETUP,
    flipCoin,
    isComputer,
    roleLabel,
    roleOf,
    tossWinner,
    type Coin,
    type Mode,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { chooseLine, DIFFICULTIES } from './ai'
  import {
    BOARD_SIZES,
    DEFAULT_SIZE,
    backFrom,
    stageFor,
    type Flow,
  } from './flow'
  import {
    boxName,
    draw,
    emptyGame,
    geometryOf,
    LETTERS,
    other,
    scores,
    status,
    type BoardSize,
    type Game,
  } from './game'
  import { isArrow, neighbour } from './nav'

  /**
   * How long the computer "thinks" before each line, so a chain it takes
   * appears box by box rather than all at once.
   */
  const COMPUTER_DELAY_MS = 350

  /**
   * The board's tracks, as fr shares of its width: a label track for the
   * coordinates, then dots on narrow tracks and boxes on wide ones. Fixed for
   * both axes, so drawing a line or claiming a box never nudges a track.
   */
  const LABEL_FR = 1.5
  const DOT_FR = 1
  const BOX_FR = 6

  let flow = $state<Flow>({ setup: { ...EMPTY_SETUP }, size: null })
  let sizeChoice = $state<BoardSize>(DEFAULT_SIZE)
  let game = $state<Game>(emptyGame())

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** The one line in the Tab order; arrows move it. */
  let focusLine = $state(0)
  const lineEls: HTMLButtonElement[] = []

  const setup = $derived(flow.setup)
  const stage = $derived(stageFor(flow))
  const geometry = $derived(geometryOf(game.size))
  const result = $derived(status(game))
  const over = $derived(result.kind !== 'in-progress')
  const score = $derived(scores(game))
  const awaitingComputer = $derived(
    stage === 'play' && !over && isComputer(setup, game.turn),
  )

  const tracks = $derived(
    `minmax(0, ${LABEL_FR}fr) repeat(${game.size}, minmax(0, ${DOT_FR}fr) ` +
      `minmax(0, ${BOX_FR}fr)) minmax(0, ${DOT_FR}fr)`,
  )

  type Slot =
    | { kind: 'corner' | 'dot' }
    | { kind: 'label'; text: string }
    | { kind: 'line'; index: number; horizontal: boolean }
    | { kind: 'box'; index: number }

  /** Every grid item in row-major order: labels, dots, lines and boxes. */
  const slots = $derived.by(() => {
    const n = game.size
    const span = 2 * n + 1
    const out: Slot[] = [{ kind: 'corner' }]
    for (let j = 0; j < span; j++) {
      out.push({ kind: 'label', text: j % 2 ? '' : LETTERS[j / 2] })
    }
    for (let k = 0; k < span; k++) {
      out.push({ kind: 'label', text: k % 2 ? '' : String(k / 2 + 1) })
      for (let j = 0; j < span; j++) {
        const r = Math.floor(k / 2)
        const c = Math.floor(j / 2)
        if (k % 2 === 0 && j % 2 === 0) out.push({ kind: 'dot' })
        else if (k % 2 === 1 && j % 2 === 1) {
          out.push({ kind: 'box', index: r * n + c })
        } else if (k % 2 === 0) {
          out.push({ kind: 'line', index: r * n + c, horizontal: true })
        } else {
          out.push({
            kind: 'line',
            index: (n + 1) * n + r * (n + 1) + c,
            horizontal: false,
          })
        }
      }
    }
    return out
  })

  /** "You", "The computer", or "Player 1"/"Player 2" in hot-seat play. */
  function nameOf(mark: Player): string {
    const role = roleOf(setup, mark)
    if (setup.mode === 'pvc') return role === 'first' ? 'You' : 'The computer'
    return roleLabel(setup.mode, role)
  }

  const statusText = $derived.by(() => {
    if (result.kind === 'draw') {
      return `It's a draw, ${score.X} boxes each.`
    }
    if (result.kind === 'won') {
      const winner = result.winner
      const hi = score[winner]
      const lo = score[other(winner)]
      const who = nameOf(winner)
      return who === 'You'
        ? `You win, ${hi} boxes to ${lo}!`
        : `${who} wins (${winner}), ${hi} boxes to ${lo}.`
    }
    const who = nameOf(game.turn)
    const mark = game.turn
    if (game.lastClaimed > 0) {
      // Kept to one line at the 400px minimum: the status has no room to grow
      // there without pushing the board down, and the board must not move
      // mid-chain. The score line already says how many boxes were taken.
      const what = game.lastClaimed === 2 ? '2 boxes!' : 'Box!'
      const verb = who === 'You' ? 'draw' : 'draws'
      return `${what} ${who} ${verb} again (${mark})`
    }
    return who === 'You' ? `Your turn (${mark})` : `${who}'s turn (${mark})`
  })

  const scoreText = $derived.by(() => {
    // Kept short enough to stay on one line at the 400px minimum window.
    const boxes = `X ${score.X} · O ${score.O}`
    return game.last === null
      ? boxes
      : `${boxes} · last line ${geometry.lines[game.last].name}`
  })

  function lineLabel(index: number): string {
    const name = geometry.lines[index].name
    if (!game.drawn[index]) return `Line ${name}, open`
    return index === game.last
      ? `Line ${name}, drawn, last line`
      : `Line ${name}, drawn`
  }

  function boxLabel(index: number): string {
    const owner = game.owners[index]
    return `Box ${boxName(game.size, index)}, ${
      owner ? `claimed by ${owner}` : 'unclaimed'
    }`
  }

  function canDraw(index: number): boolean {
    return !over && !awaitingComputer && !game.drawn[index]
  }

  function choose(mode: Mode) {
    flow = { ...flow, setup: { ...setup, mode } }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    flow = { ...flow, setup: { ...setup, difficulty } }
  }

  function chooseSize() {
    flow = { ...flow, size: sizeChoice }
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin() }
  }

  function startGame(mark: Player) {
    game = emptyGame(flow.size ?? DEFAULT_SIZE, mark)
    focusLine = 0
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    let next = { ...setup, call: c, flip }

    // The computer picks its own mark, so that screen is skipped for it.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: Math.random() < 0.5 ? 'X' : 'O' }
    }

    flow = { ...flow, setup: next }
    pendingToss = null
    startGame(next.startingMark ?? 'X')
  }

  function chooseMark(mark: Player) {
    flow = { ...flow, setup: { ...setup, startingMark: mark } }
    startGame(mark)
  }

  function goBack() {
    // Clear any un-acknowledged toss first, so Back from the result panel
    // returns to the call rather than skipping the screen entirely.
    if (pendingToss) {
      pendingToss = null
      return
    }
    const previous = backFrom(flow)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    if (stage === 'size') sizeChoice = DEFAULT_SIZE
    flow = previous
  }

  function take(index: number) {
    focusLine = index
    if (over || isComputer(setup, game.turn)) return
    game = draw(game, index)
  }

  function onBoardKey(event: KeyboardEvent) {
    if (!isArrow(event.key)) return
    event.preventDefault()
    focusLine = neighbour(game.size, focusLine, event.key)
    lineEls[focusLine]?.focus()
  }

  function playAgain() {
    // Same mode, difficulty, board size and first mark — only the board clears.
    startGame(setup.startingMark ?? 'X')
  }

  // Drive the computer's turn one line at a time. A completed box leaves the
  // turn with it, which re-runs this effect for the next line of the chain.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      game = draw(snapshot, chooseLine(snapshot, difficulty))
    }, COMPUTER_DELAY_MS)

    return () => clearTimeout(timer)
  })

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const markChooserLabel = $derived(
    setup.call && setup.flip
      ? roleLabel(setup.mode, tossWinner(setup.call, setup.flip))
      : '',
  )
</script>

<div class="game">
  {#if stage === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => choose('pvp')}>Player vs Player</button>
      <button onclick={() => choose('pvc')}>Player vs Computer</button>
    </div>
  {:else if stage === 'difficulty'}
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
  {:else if stage === 'size'}
    <h2>Choose a board size</h2>
    <div class="choices" role="radiogroup" aria-label="Board size">
      {#each BOARD_SIZES as option (option.size)}
        <label class="size-option" class:chosen={sizeChoice === option.size}>
          <input
            type="radio"
            name="board-size"
            value={option.size}
            checked={sizeChoice === option.size}
            aria-describedby="size-{option.size}"
            onchange={() => (sizeChoice = option.size)}
          />
          <span class="level">{option.label}</span>
          <span class="blurb" id="size-{option.size}">{option.blurb}</span>
        </label>
      {/each}
      <button onclick={chooseSize}>Continue</button>
    </div>
  {:else if stage === 'toss'}
    {#if pendingToss}
      <h2>Coin toss</h2>
      <p class="toss-result" aria-live="polite">
        You called {pendingToss.call}. It was
        <strong>{pendingToss.flip}</strong>.<br />
        {tossWinnerLabel} won the toss.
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
  {:else if stage === 'mark'}
    <h2>{markChooserLabel}, pick your mark</h2>
    <!-- No claim that drawing first is an advantage: here it isn't, clearly. -->
    <p class="note">The mark you pick draws the first line.</p>
    <div class="choices">
      <button class="mark" onclick={() => chooseMark('X')}>X</button>
      <button class="mark" onclick={() => chooseMark('O')}>O</button>
    </div>
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>
    <p class="score">{scoreText}</p>

    <!-- One stop in the Tab order: only the focused line is tabbable, and the
         arrow keys move it. Lines stay focusable when drawn (aria-disabled
         rather than disabled) so moving through them never skips a slot. -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      class="board"
      role="group"
      aria-label="Dots and Boxes board"
      style:--n={game.size}
      style:grid-template-columns={tracks}
      style:grid-template-rows={tracks}
      onkeydown={onBoardKey}
    >
      {#each slots as slot, i (i)}
        {#if slot.kind === 'line'}
          <button
            bind:this={lineEls[slot.index]}
            class="item line"
            class:h={slot.horizontal}
            class:v={!slot.horizontal}
            class:drawn={game.drawn[slot.index]}
            class:last={game.last === slot.index}
            tabindex={focusLine === slot.index ? 0 : -1}
            aria-disabled={!canDraw(slot.index)}
            aria-label={lineLabel(slot.index)}
            onclick={() => take(slot.index)}
          ></button>
        {:else if slot.kind === 'box'}
          <div
            class="item box"
            class:x={game.owners[slot.index] === 'X'}
            class:o={game.owners[slot.index] === 'O'}
            role="img"
            aria-label={boxLabel(slot.index)}
          >
            {#if game.owners[slot.index]}
              <span class="owner" aria-hidden="true"
                >{game.owners[slot.index]}</span
              >
            {/if}
          </div>
        {:else if slot.kind === 'dot'}
          <div class="item dot" aria-hidden="true"></div>
        {:else if slot.kind === 'label'}
          <div class="item label" aria-hidden="true">{slot.text}</div>
        {:else}
          <div class="item" aria-hidden="true"></div>
        {/if}
      {/each}
    </div>

    <!-- Always rendered, only hidden, so the row keeps its space in the column.
         `inert` keeps the hidden buttons out of the focus order and the
         accessibility tree. -->
    <div class="choices row endgame" class:hidden={!over} inert={!over}>
      <button onclick={playAgain}>Play Again</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
  {/if}

  {#if stage !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe games' screen: pre-game screens on the shell
     tokens, the board on the --game-* set. */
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

  .choices button,
  .size-option {
    box-sizing: border-box;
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
  .size-option:hover {
    background: var(--btn-hover);
  }

  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .wide,
  .size-option {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    text-align: center;
  }

  /* The preselected size is marked by a heavier border as well as the radio
     dot, so the choice reads at a glance. */
  .size-option.chosen {
    border: 2px solid var(--focus-ring);
  }

  .size-option:has(input:focus-visible) {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .size-option input {
    position: absolute;
    opacity: 0;
  }

  .level {
    font-size: var(--fs-button);
  }

  .blurb {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .mark {
    font-size: 2rem !important;
    font-weight: 600;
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

  .score {
    margin: 0;
    font-size: 16px;
    color: var(--text-muted);
    text-align: center;
    /* One line at the 400px minimum, so it never wraps and nudges the board. */
    white-space: nowrap;
  }

  /* The same sizing rule as every other board game. Both axes' tracks are set
     inline from the board size: implicit rows would be content-sized, and a
     box would grow the moment a letter landed in it. */
  .board {
    --board-size: min(90vw, 55vh, 420px);
    display: grid;
    width: var(--board-size);
    height: var(--board-size);
    background: var(--game-bg);
  }

  /* Grid items default to min-width/min-height: auto and refuse to shrink
     below their content; every item here opts out. */
  .item {
    position: relative;
    min-width: 0;
    min-height: 0;
  }

  .label {
    display: grid;
    place-items: center;
    font-size: calc(var(--board-size) / 30);
    color: var(--text-muted);
    pointer-events: none;
  }

  /* The dot overflows its narrow track on purpose; it sits above the lines so
     a tap on a dot lands on the dot, which does nothing. */
  .dot {
    z-index: 2;
  }

  .dot::before {
    content: '';
    position: absolute;
    inset: -20%;
    border-radius: 50%;
    background: var(--game-text);
  }

  .line {
    z-index: 1;
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
  }

  .line[aria-disabled='true'] {
    cursor: default;
  }

  /* The visible stroke: thin and faint while open, the full track once drawn. */
  .line::before {
    content: '';
    position: absolute;
    background: color-mix(in srgb, var(--game-grid) 22%, var(--game-bg));
    transition: background-color 120ms ease;
  }

  .line.h::before {
    left: 0;
    right: 0;
    top: 35%;
    bottom: 35%;
  }

  .line.v::before {
    top: 0;
    bottom: 0;
    left: 35%;
    right: 35%;
  }

  .line.drawn::before {
    inset: 0;
    background: var(--game-grid);
  }

  .line.last::before {
    background: var(--game-win-highlight);
  }

  /* The hit target: the line's own band plus the nearest quarter of each box
     beside it, cut on the diagonals so neighbouring lines' targets meet
     without overlapping. A box is BOX_FR / DOT_FR = 6 line-thicknesses deep,
     so a quarter of it is 150% of the line's own thickness. The box's centre
     belongs to no line. */
  .line::after {
    content: '';
    position: absolute;
  }

  .line.h::after {
    left: 0;
    right: 0;
    top: -150%;
    bottom: -150%;
    clip-path: polygon(
      25% 0,
      75% 0,
      100% 37.5%,
      100% 62.5%,
      75% 100%,
      25% 100%,
      0 62.5%,
      0 37.5%
    );
  }

  .line.v::after {
    top: 0;
    bottom: 0;
    left: -150%;
    right: -150%;
    clip-path: polygon(
      0 25%,
      37.5% 0,
      62.5% 0,
      100% 25%,
      100% 75%,
      62.5% 100%,
      37.5% 100%,
      0 75%
    );
  }

  @media (hover: hover) and (pointer: fine) {
    .line:not([aria-disabled='true']):hover::before {
      background: color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
    }
  }

  .line:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  /* Claimed boxes carry their owner twice: the tint, and the letter for
     anyone who can't separate the two hues. */
  .box.x {
    background: color-mix(in srgb, var(--game-x) 22%, var(--game-bg));
    color: var(--game-x);
  }

  .box.o {
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    color: var(--game-o);
  }

  /* Absolutely positioned, so the letter never takes part in sizing tracks. */
  .owner {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-size: calc(var(--board-size) / var(--n) * 0.45);
    font-weight: 700;
    line-height: 1;
    pointer-events: none;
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
    .line::before,
    .choices button,
    .size-option {
      transition: none;
    }
  }
</style>
