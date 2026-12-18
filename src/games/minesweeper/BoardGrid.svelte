<!--
  The board on its own: shared by the local game and the online one. It draws
  the cells it is given and turns gestures into two requests -- a plain tap
  and a flag (right-click, long-press, or F) -- whose meaning is the screen's
  business, not the board's. Arrow keys move focus within it.

  Sized by the parent's `--board-size`, falling back to the shared rule.
-->
<script lang="ts">
  import type { CellView } from './game'

  let {
    width,
    height,
    views,
    focusIndex = $bindable(0),
    ontap,
    onflag,
  }: {
    width: number
    height: number
    /** What each cell shows, in reading order. */
    views: readonly CellView[]
    /** The board's one Tab stop: the cell the arrow keys move from. */
    focusIndex?: number
    ontap: (index: number) => void
    onflag: (index: number) => void
  } = $props()

  /** How long a finger must rest on a cell before it counts as a flag. */
  const LONG_PRESS_MS = 500
  /** A finger that drifts further than this is no longer a long-press. */
  const LONG_PRESS_SLOP_PX = 10

  let boardEl = $state<HTMLElement | null>(null)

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
      onflag(index)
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
    ontap(index)
  }

  function contextMenu(event: MouseEvent, index: number) {
    // Never the browser's own menu, in either mode.
    event.preventDefault()
    // Android also raises a context menu on a long-press; the timer has that
    // gesture in hand already, and acting here too would flag it twice.
    if (lastPointerType === 'touch') return
    focusIndex = index
    onflag(index)
  }

  // --- Keyboard -------------------------------------------------------------
  function moveFocus(index: number) {
    focusIndex = index
    boardEl?.querySelectorAll<HTMLButtonElement>('.cell')[index]?.focus()
  }

  function keyDown(event: KeyboardEvent) {
    swallowClickOn = -1
    const row = Math.floor(focusIndex / width)
    const column = focusIndex % width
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
      if (r >= 0 && r < height && c >= 0 && c < width) {
        moveFocus(r * width + c)
      }
      return
    }
    // Enter and Space need no handler: they click the focused button.
    // Ctrl/Cmd+F is the browser's find, not a flag.
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'f' || event.key === 'F') {
      event.preventDefault()
      onflag(focusIndex)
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
    const row = Math.floor(index / width) + 1
    const column = (index % width) + 1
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
  style:--cols={width}
  style:--rows={height}
  bind:this={boardEl}
  onkeydown={keyDown}
>
  {#each views as view, index (index)}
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

<style>
  /* The shared sizing rule unless the screen says otherwise. Sixteen columns
     in it makes Intermediate's cells the smallest in the app -- about 26px at
     the 420px cap, 21px at 400x600 -- which the design doc accepts rather
     than growing this board alone. */
  .board {
    --size: var(--board-size, min(90vw, 55vh, 420px));
    display: grid;
    /* Both axes, so an empty row can't be shorter than one holding a digit. */
    grid-template-columns: repeat(var(--cols), 1fr);
    grid-template-rows: repeat(var(--rows), 1fr);
    gap: 1px;
    padding: 2px;
    background: var(--game-grid);
    width: var(--size);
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
    font-size: calc(var(--size) / var(--cols) * 0.6);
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

  @media (prefers-reduced-motion: reduce) {
    .cell {
      transition: none;
    }
  }
</style>
