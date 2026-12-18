<!--
  The letter grid, shared by the local and online screens: taps, drags and the
  keyboard, and the marks on each letter. It keeps only the focused letter and
  a drag under way; the selection itself belongs to whoever owns the game.
-->
<script lang="ts">
  import {
    commandForKey,
    describeCell,
    foundCells,
    move,
    type Game,
  } from './game'

  let {
    game,
    disabled,
    ontap,
    onselect,
    oncancel,
  }: {
    /** What to draw, including the selection's start letter. */
    game: Game
    /** No drags or keys, and the letters say so (a solved or locked board). */
    disabled: boolean
    /** A tap on a letter, by pointer or by Enter or Space. */
    ontap: (cell: number) => void
    /** A drag from one letter to another. */
    onselect: (from: number, to: number) => void
    /** Escape. */
    oncancel: () => void
  } = $props()

  /** The focused letter: the grid's single tab stop. */
  let focused = $state(0)

  const cellEls: HTMLButtonElement[] = []
  let gridEl = $state<HTMLElement>()

  const size = $derived(game.puzzle.size)
  const marked = $derived(foundCells(game))

  /** Puts focus back on the grid's tab stop. */
  export function focusCell() {
    cellEls[focused]?.focus()
  }

  function onTap(cell: number) {
    focused = cell
    ontap(cell)
  }

  // --- Dragging ---------------------------------------------------------------
  // A press and release on two different letters is a selection between them.
  // A press and release on the same letter is left to the click that follows,
  // which is what makes it count as an ordinary tap.

  /** The letter a press started on, while the pointer is down. */
  let dragFrom: number | null = null
  /** Set when a drag finished a selection, so its trailing click is dropped. */
  let swallowClick = false

  function cellIndex(el: Element | null): number | null {
    const cell = el?.closest<HTMLElement>('[data-cell]')
    if (!cell || !gridEl?.contains(cell)) return null
    return Number(cell.dataset.cell)
  }

  function onpointerdown(event: PointerEvent) {
    swallowClick = false
    if (disabled || event.button > 0) return
    dragFrom = cellIndex(event.target as Element)
  }

  function onpointerup(event: PointerEvent) {
    const from = dragFrom
    dragFrom = null
    if (from === null) return
    // A touch keeps reporting the element it started on, so ask what is
    // under the finger. jsdom has no layout and no `elementFromPoint`.
    const under = document.elementFromPoint?.(event.clientX, event.clientY)
    const to = cellIndex(under ?? (event.target as Element))
    // Released outside the grid: the drag is cancelled, and nothing changes.
    if (to === null || to === from) return
    swallowClick = true
    focused = to
    onselect(from, to)
  }

  function onclick(cell: number) {
    if (swallowClick) {
      swallowClick = false
      return
    }
    onTap(cell)
  }

  // --- Keyboard ---------------------------------------------------------------

  function onkeydown(event: KeyboardEvent) {
    if (disabled || event.ctrlKey || event.metaKey || event.altKey) return
    const command = commandForKey(event.key)
    if (!command) return
    event.preventDefault()
    if (command.kind === 'move') {
      focused = move(focused, command.direction, size)
      cellEls[focused]?.focus()
    } else if (command.kind === 'mark') {
      onTap(focused)
    } else {
      oncancel()
    }
  }
</script>

<svelte:window {onpointerup} onpointercancel={() => (dragFrom = null)} />

<!-- `group`, not `grid`: ARIA's grid wants row elements this layout has
     no use for. Each letter names its own row and column instead. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  bind:this={gridEl}
  class="letters"
  class:solved={disabled}
  style:--n={size}
  role="group"
  aria-label="Word Search grid"
  {onkeydown}
  {onpointerdown}
>
  {#each game.puzzle.letters as letter, cell (cell)}
    <button
      bind:this={cellEls[cell]}
      class="cell"
      class:found={marked.has(cell)}
      class:start={game.start === cell}
      data-cell={cell}
      tabindex={cell === focused ? 0 : -1}
      aria-label={describeCell(game, cell)}
      aria-pressed={game.start === cell}
      aria-disabled={disabled}
      onfocus={() => (focused = cell)}
      onclick={() => onclick(cell)}>{letter}</button
    >
  {/each}
</div>

<style>
  .letters {
    display: grid;
    /* Both axes explicit, so no track is content-sized. */
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    grid-template-rows: repeat(var(--n), minmax(0, 1fr));
    /* The grid lines are the container showing through the gaps. */
    gap: 1px;
    padding: 1px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
    /* A drag inside the grid must not scroll the page. */
    touch-action: none;
    user-select: none;
  }

  .cell {
    /* A grid item won't shrink below its content by default. */
    min-width: 0;
    min-height: 0;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    /* Sized from the square, not the window, so the letter tracks its cell. */
    font-size: calc(var(--board-size) * 0.55 / var(--n));
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  /* Shaded and underlined, so the mark never rests on colour alone. Mixed
     rather than faded, so it reads the same over both palettes. */
  .cell.found {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 35%,
      var(--game-bg)
    );
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 0.15em;
  }

  /* A heavy outline and a dot. Both sit inside the cell's own box, so the
     cell keeps its size. */
  .cell.start {
    box-shadow: inset 0 0 0 3px var(--game-o);
  }

  .cell.start::after {
    content: '';
    position: absolute;
    top: 12%;
    right: 12%;
    width: 18%;
    height: 18%;
    border-radius: 50%;
    background: var(--game-o);
  }

  .cell:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  .solved .cell {
    cursor: default;
  }

  @media (prefers-reduced-motion: reduce) {
    .cell {
      transition: none;
    }
  }
</style>
