<script lang="ts">
  import {
    columnOf,
    isOver,
    LEVELS,
    levelOf,
    minesRemaining,
    newGame,
    rowOf,
    tap,
    timerSeconds,
    toggleFlag,
    viewOf,
    type CellView,
    type Game,
    type Level,
    type TapMode,
  } from './game'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'

  /**
   * Injectable so tests can know where the mines will land. The host never
   * passes it.
   */
  let { rng = Math.random }: { rng?: Rng } = $props()

  /** How long a finger must rest on a cell before it counts as a flag. */
  const LONG_PRESS_MS = 500
  /** A finger that drifts further than this is no longer a long-press. */
  const LONG_PRESS_SLOP_PX = 10

  // This game has no opponent, so none of the shared setup flow (mode, toss,
  // mark) applies: the only pre-game screen is the board size.
  let level = $state<Level | null>(null)
  let game = $state<Game>(newGame(LEVELS[0]))
  let mode = $state<TapMode>('reveal')

  let startedAt = $state<number | null>(null)
  let endedAt = $state<number | null>(null)
  let now = $state(0)

  /** The board's one Tab stop: the cell the arrow keys move from. */
  let focusIndex = $state(0)
  let boardEl = $state<HTMLElement | null>(null)

  const over = $derived(isOver(game))
  const cells = $derived(Array.from(game.revealed, (_, index) => index))
  const remaining = $derived(minesRemaining(game))
  const seconds = $derived(
    startedAt === null ? 0 : timerSeconds((endedAt ?? now) - startedAt),
  )

  const statusText = $derived.by(() => {
    if (game.status === 'won') return `Cleared in ${seconds} seconds — you win!`
    if (game.status === 'lost') return 'A mine went off. Game over.'
    if (game.status === 'ready') {
      return mode === 'flag'
        ? 'Flag mode: tapping a cell flags it. Your first reveal is safe.'
        : 'Reveal any cell to start — the first one is always safe.'
    }
    return mode === 'flag'
      ? 'Flag mode: tapping a hidden cell flags it.'
      : 'Reveal mode: tapping a hidden cell reveals it.'
  })

  function start(id: Level) {
    level = id
    deal()
  }

  /** A fresh board on the same difficulty: Restart and Play Again both. */
  function deal() {
    game = newGame(levelOf(level ?? 'beginner'))
    startedAt = null
    endedAt = null
    focusIndex = 0
  }

  /** Every change to the board goes through here, so the timer follows it. */
  function commit(next: Game) {
    if (next === game) return
    const stamp = Date.now()
    if (game.status === 'ready' && next.status !== 'ready') {
      startedAt = stamp
      now = stamp
    }
    if (isOver(next)) endedAt = stamp
    game = next
  }

  // Tick while a game is running. Only the displayed second matters, so a
  // quarter-second poll is plenty and never drifts a whole second behind.
  $effect(() => {
    if (startedAt === null || over) return
    const timer = setInterval(() => (now = Date.now()), 250)
    return () => clearInterval(timer)
  })

  function act(index: number) {
    commit(tap(game, index, mode, rng))
  }

  function flag(index: number) {
    commit(toggleFlag(game, index))
  }

  // --- Long-press -----------------------------------------------------------
  // Plain variables rather than state: none of this is ever drawn.
  let pressTimer: ReturnType<typeof setTimeout> | null = null
  let pressOrigin = { x: 0, y: 0 }
  /** The cell whose next click belongs to a long-press and must not reveal. */
  let swallowClickOn = -1
  let lastPointerType = ''

  function cancelPress() {
    if (pressTimer !== null) clearTimeout(pressTimer)
    pressTimer = null
  }

  function pointerDown(event: PointerEvent, index: number) {
    lastPointerType = event.pointerType
    // A new gesture: whatever the last long-press was guarding is over, even
    // if the browser never sent the click it was waiting to swallow.
    swallowClickOn = -1
    if (event.pointerType !== 'touch') return
    cancelPress()
    pressOrigin = { x: event.clientX, y: event.clientY }
    pressTimer = setTimeout(() => {
      pressTimer = null
      swallowClickOn = index
      flag(index)
    }, LONG_PRESS_MS)
  }

  function pointerMove(event: PointerEvent) {
    if (pressTimer === null) return
    const dx = event.clientX - pressOrigin.x
    const dy = event.clientY - pressOrigin.y
    if (Math.hypot(dx, dy) > LONG_PRESS_SLOP_PX) cancelPress()
  }

  function click(index: number) {
    focusIndex = index
    if (swallowClickOn === index) {
      // Lifting the finger after a long-press must not also reveal.
      swallowClickOn = -1
      return
    }
    act(index)
  }

  function contextMenu(event: MouseEvent, index: number) {
    // Never the browser's own menu, in either mode.
    event.preventDefault()
    // Android also raises a context menu on a long-press; the timer has that
    // gesture in hand already, and acting here too would flag it twice.
    if (lastPointerType === 'touch') return
    focusIndex = index
    flag(index)
  }

  // --- Keyboard -------------------------------------------------------------
  function moveFocus(index: number) {
    focusIndex = index
    boardEl?.querySelectorAll<HTMLButtonElement>('.cell')[index]?.focus()
  }

  function keyDown(event: KeyboardEvent) {
    swallowClickOn = -1
    const row = rowOf(game, focusIndex)
    const column = columnOf(game, focusIndex)
    const steps: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    }
    const step = steps[event.key]
    if (step) {
      event.preventDefault()
      const r = row + step[0]
      const c = column + step[1]
      if (r >= 0 && r < game.height && c >= 0 && c < game.width) {
        moveFocus(r * game.width + c)
      }
      return
    }
    // Enter and Space need no handler: they click the focused button.
    // Ctrl/Cmd+F is the browser's find, not a flag.
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'f' || event.key === 'F') {
      event.preventDefault()
      flag(focusIndex)
    }
  }

  // --- Drawing --------------------------------------------------------------
  const GLYPH = {
    flag: '⚑',
    mine: '✹',
    exploded: '✸',
    'wrong-flag': '✕',
  } as const

  function glyph(view: CellView): string {
    if (view.kind === 'hidden') return ''
    if (view.kind === 'number') return view.count === 0 ? '' : `${view.count}`
    return GLYPH[view.kind]
  }

  function describe(view: CellView): string {
    switch (view.kind) {
      case 'hidden':
        return 'hidden'
      case 'flag':
        return 'flagged'
      case 'number':
        if (view.count === 0) return 'empty'
        return `${view.count} ${view.count === 1 ? 'mine' : 'mines'} nearby`
      case 'mine':
        return 'mine'
      case 'exploded':
        return 'mine, the one that went off'
      case 'wrong-flag':
        return 'flagged, but no mine'
    }
  }

  function cellLabel(index: number, view: CellView): string {
    const row = rowOf(game, index) + 1
    const column = columnOf(game, index) + 1
    return `Row ${row}, column ${column}: ${describe(view)}`
  }

  /** Hidden-looking cells: unrevealed, or flagged, whatever the outcome. */
  function looksHidden(view: CellView): boolean {
    return (
      view.kind === 'hidden' ||
      view.kind === 'flag' ||
      view.kind === 'wrong-flag'
    )
  }
</script>

<div class="game">
  {#if level === null}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each LEVELS as option (option.id)}
        <button
          class="wide"
          aria-label={option.label}
          aria-describedby={`minesweeper-${option.id}-blurb`}
          onclick={() => start(option.id)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id={`minesweeper-${option.id}-blurb`}
            >{option.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <div class="toolbar">
      <span class="readout">Mines: {remaining}</span>
      <button
        class="tool mode"
        aria-pressed={mode === 'flag'}
        onclick={() => (mode = mode === 'flag' ? 'reveal' : 'flag')}
        >⚑ Flag mode</button
      >
      <button class="tool" onclick={deal}>Restart</button>
      <span class="readout time">Time: {seconds}</span>
    </div>

    <!-- `group` rather than `grid`, as in Advanced Tic Tac Toe: the cells are
         plain buttons in one flat list, which ARIA's grid/row/gridcell model
         doesn't describe. The board is still a single Tab stop -- only the
         focused cell carries tabindex 0 -- and the arrow keys move within it.
         The keydown listener only catches what bubbles up from those cells. -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      class="board"
      role="group"
      aria-label="Minesweeper board"
      style:--cols={game.width}
      style:--rows={game.height}
      bind:this={boardEl}
      onkeydown={keyDown}
    >
      {#each cells as index (index)}
        {@const view = viewOf(game, index)}
        <button
          class="cell"
          class:hidden={looksHidden(view)}
          class:flag={view.kind === 'flag'}
          class:mine={view.kind === 'mine'}
          class:exploded={view.kind === 'exploded'}
          class:wrong={view.kind === 'wrong-flag'}
          data-count={view.kind === 'number' ? view.count : undefined}
          tabindex={index === focusIndex ? 0 : -1}
          aria-label={cellLabel(index, view)}
          onclick={() => click(index)}
          oncontextmenu={(event) => contextMenu(event, index)}
          onpointerdown={(event) => pointerDown(event, index)}
          onpointermove={pointerMove}
          onpointerup={cancelPress}
          onpointercancel={cancelPress}
          onpointerleave={cancelPress}
          onfocus={() => (focusIndex = index)}
        >
          {glyph(view)}
        </button>
      {/each}
    </div>

    <!-- Always rendered, only hidden, so the row keeps its space in the column
         and the board doesn't move when the game ends. `inert` keeps the hidden
         buttons out of the focus order and the accessibility tree. -->
    <div class="choices row endgame" class:hidden={!over} inert={!over}>
      <button onclick={deal}>Play Again</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe screens; see TicTacToe.svelte for why the
     pre-game screen stays on the shell tokens while the board takes the
     --game-* set. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    /* A step tighter than the Tic Tac Toe screens: this column has a toolbar
       row theirs doesn't, and at the 400x600 minimum the full gap would push
       the endgame row off the bottom. */
    gap: var(--pad-btn);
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
  .tool {
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button {
    width: 100%;
    padding: var(--pad-btn);
    font-size: var(--fs-button);
  }

  .choices.row button {
    width: auto;
    min-width: 160px;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover,
  .tool:hover {
    background: var(--btn-hover);
  }

  .choices button:active,
  .tool:active {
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

  .status {
    margin: 0;
    font-size: var(--fs-button);
    /* Two lines reserved: the longest messages wrap at the smallest window,
       and a status that grew a line mid-game would push the board down. */
    min-height: 2.6em;
    max-width: min(90vw, 55vh, 420px);
    text-align: center;
  }

  /* One row, never wrapping, at the 400x600 minimum: the four items fit in the
     board's width with the type a step down from the endgame buttons. */
  .toolbar {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: space-between;
    /* Tight on purpose: at the 330px minimum the row has only a few pixels to
       spare, and with a wider system font (Linux's DejaVu Sans) more generous
       gaps and padding pushed it past the board's edge. */
    gap: 4px;
    width: min(90vw, 55vh, 420px);
    font-size: 0.875rem;
    white-space: nowrap;
  }

  .readout {
    font-variant-numeric: tabular-nums;
    /* Room for "Mines: -10" and "Time: 999", so the row doesn't shuffle as
       the numbers change width. */
    min-width: 5.1em;
  }

  .readout.time {
    text-align: right;
  }

  .tool {
    padding: 6px;
    font-size: inherit;
  }

  /* The pressed state carries a ring as well as a fill, so "on" doesn't rest
     on colour alone. The status line says it in words too. */
  .mode[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
    box-shadow: inset 0 0 0 2px var(--text);
  }

  /* The shared sizing rule. Sixteen columns in it makes Intermediate's cells
     the smallest in the app -- about 26px at the 420px cap, 21px at 400x600 --
     which the design doc accepts rather than growing this board alone. */
  .board {
    --board-size: min(90vw, 55vh, 420px);
    display: grid;
    /* Both axes, so an empty row can't be shorter than one holding a digit. */
    grid-template-columns: repeat(var(--cols), 1fr);
    grid-template-rows: repeat(var(--rows), 1fr);
    gap: 1px;
    padding: 2px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: var(--cols) / var(--rows);
  }

  .cell {
    /* Grid items refuse to shrink below their content by default; a glyph
       would then blow out a track and un-square the board. */
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    font-size: calc(var(--board-size) / var(--cols) * 0.6);
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
    /* A long-press is a flag, so it must not select text or open the
       system's callout menu; `manipulation` drops the double-tap zoom delay. */
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    touch-action: manipulation;
  }

  .cell:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }

  /* Hidden and revealed cells differ by fill without a pointer near them.
     Mixed from the grid colour rather than faded with opacity, so the step
     reads the same in both palettes. */
  .cell.hidden {
    background: color-mix(in srgb, var(--game-grid) 28%, var(--game-bg));
  }

  /* Only a bonus for mouse users; nothing depends on it. */
  @media (hover: hover) and (pointer: fine) {
    .cell.hidden:hover {
      background: color-mix(in srgb, var(--game-grid) 40%, var(--game-bg));
    }
  }

  .cell.flag {
    color: var(--game-x);
  }

  .cell.wrong {
    color: var(--game-text);
  }

  /* The hit mine has its own glyph and a ring as well as a tint, so it stands
     out from the other mines in greyscale too. */
  .cell.exploded {
    background: color-mix(in srgb, var(--game-x) 35%, var(--game-bg));
    box-shadow: inset 0 0 0 2px var(--game-x);
  }

  /* The numbers are coloured to help scanning, but the digit carries the
     meaning. Every colour is an existing token or a mix of two. */
  .cell[data-count='1'] {
    color: var(--game-o);
  }

  .cell[data-count='2'] {
    color: color-mix(in srgb, var(--game-o) 45%, var(--game-text));
  }

  .cell[data-count='3'] {
    color: var(--game-x);
  }

  .cell[data-count='4'] {
    color: color-mix(in srgb, var(--game-x) 55%, var(--game-text));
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
    .cell,
    .tool,
    .choices button {
      transition: none;
    }
  }
</style>
