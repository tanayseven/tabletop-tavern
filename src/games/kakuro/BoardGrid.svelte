<!--
  The Kakuro board on its own: shared by the local puzzle and the online one.
  Clicking or focusing a white square selects it, and the arrow keys move the
  selection while the board has focus. What a digit does to the selected
  square is the screen's business, not the board's.
-->
<script lang="ts">
  import {
    clueSquares,
    describeClue,
    describeSquare,
    directionForKey,
    highlight,
    move,
    repeats,
    runStates,
    type Game,
    type RunState,
  } from './game'

  let {
    game,
    selected = $bindable(null),
    boardEl = $bindable(),
  }: {
    game: Game
    selected?: number | null
    boardEl?: HTMLElement
  } = $props()

  const squareEls: HTMLButtonElement[] = []

  const repeating = $derived(repeats(game))
  const states = $derived<RunState[]>(runStates(game))
  const size = $derived(game.board.size)
  const squares = $derived(Array.from({ length: size * size }, (_, i) => i))

  /** For each clue square, the indices of the runs whose totals it shows. */
  const clues = $derived(clueSquares(game))

  /** The board's single tab stop: the selected square, or the first white one. */
  const tabStop = $derived(selected ?? game.board.white.findIndex((w) => w))

  function onkeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    // Arrows only drive the board when it has focus, so they never steal
    // scrolling or another control's keys.
    const direction = directionForKey(event.key)
    if (!direction || selected === null) return
    event.preventDefault()
    selected = move(game, selected, direction)
    squareEls[selected]?.focus()
  }

  /** The text of one total: the number, then a tick or an exclamation mark. */
  function totalText(index: number): string {
    const total = game.board.runs[index].total
    const state = states[index]
    return `${total}${state === 'done' ? '✓' : state === 'wrong' ? '!' : ''}`
  }
</script>

<!-- `group` rather than `grid`: the dark squares are not cells a player
     can move to, which ARIA's grid model would promise. Each white square
     names its own row and column instead. tabindex -1 lets New Puzzle
     park focus here without selecting a square. The arrow keys are
     handled on the board itself, as they bubble up from its squares. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="board"
  role="group"
  aria-label="Kakuro board"
  tabindex="-1"
  style:--n={size}
  bind:this={boardEl}
  {onkeydown}
>
  {#each squares as square (square)}
    {@const lit = highlight(game, selected, square)}
    {#if game.board.white[square]}
      {@const value = game.entries[square]}
      <button
        bind:this={squareEls[square]}
        class="square cell"
        class:selected={lit === 'selected'}
        class:run={lit === 'run'}
        class:repeat={repeating.has(square)}
        tabindex={square === tabStop ? 0 : -1}
        aria-label={describeSquare(game, square, repeating)}
        aria-current={square === selected ? 'true' : undefined}
        onfocus={() => (selected = square)}
        onclick={() => (selected = square)}
      >
        {value ?? ''}
      </button>
    {:else if clues.has(square)}
      {@const own = clues.get(square)!}
      <div
        class="square clue"
        class:active={lit === 'clue'}
        class:wrong={(own.across !== undefined &&
          states[own.across] === 'wrong') ||
          (own.down !== undefined && states[own.down] === 'wrong')}
        role="img"
        aria-label={describeClue(game, square, states)}
      >
        {#if own.across !== undefined}
          <span class="total across" class:bad={states[own.across] === 'wrong'}
            >{totalText(own.across)}</span
          >
        {/if}
        {#if own.down !== undefined}
          <span class="total down" class:bad={states[own.down] === 'wrong'}
            >{totalText(own.down)}</span
          >
        {/if}
      </div>
    {:else}
      <div class="square blank" aria-hidden="true"></div>
    {/if}
  {/each}
</div>

<style>
  .board {
    /* One square's side, so digits and totals size with the square rather
       than the window. */
    --square: calc(var(--board-size) / var(--n));
    display: grid;
    /* Both axes: implicit rows are content-sized, so an empty square's row
       would be short and grow when a digit lands in it. */
    grid-template-columns: repeat(var(--n), 1fr);
    grid-template-rows: repeat(var(--n), 1fr);
    gap: 1px;
    padding: 1px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
  }

  /* Focus is only parked here by New Puzzle; the squares draw their own ring. */
  .board:focus {
    outline: none;
  }

  /* A grid item won't shrink below its content by default, and a two-digit
     total with its mark would otherwise un-square the board at small sizes. */
  .square {
    min-width: 0;
    min-height: 0;
  }

  .cell {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: var(--game-text);
    font-size: calc(var(--square) * 0.55);
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  /* Highlights are mixed from the palette rather than faded with opacity, so
     they read the same over the light and dark --game-bg. */
  .cell.run {
    background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
  }

  .cell.selected {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 50%,
      var(--game-bg)
    );
    box-shadow: inset 0 0 0 2px var(--game-win-highlight);
  }

  .cell:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }

  /* A repeat is a warning colour plus a heavy underline, so it does not rest
     on colour alone; the square's label announces it too. */
  .cell.repeat {
    color: var(--game-x);
    text-decoration: underline;
    text-decoration-thickness: 3px;
    text-underline-offset: 0.12em;
  }

  .cell.repeat:not(.selected) {
    background: color-mix(in srgb, var(--game-x) 14%, var(--game-bg));
  }

  /* The dark squares are a step lighter than the lines between squares, so
     the grid still reads across a block of them. Their text takes the board
     colour, which contrasts in both palettes because the two swap places. */
  .clue,
  .blank {
    background: color-mix(in srgb, var(--game-grid) 88%, var(--game-bg));
  }

  .clue {
    position: relative;
    color: var(--game-bg);
    /* The diagonal that splits a clue square into its two halves. */
    background-image: linear-gradient(
      to top right,
      transparent calc(50% - 0.75px),
      color-mix(in srgb, var(--game-bg) 55%, var(--game-grid))
        calc(50% - 0.75px),
      color-mix(in srgb, var(--game-bg) 55%, var(--game-grid))
        calc(50% + 0.75px),
      transparent calc(50% + 0.75px)
    );
  }

  /* Absolutely positioned, so a total never takes part in sizing the tracks.
     A third of the square: about 11px tall at Hard's 33px minimum. */
  .total {
    position: absolute;
    font-size: calc(var(--square) * 0.32);
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
  }

  .total.across {
    top: 8%;
    right: 6%;
  }

  .total.down {
    bottom: 8%;
    left: 6%;
  }

  /* A total that cannot work: underlined, with an exclamation mark in the
     text, and a warning ring round the square. */
  .total.bad {
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 0.1em;
  }

  .clue.wrong {
    box-shadow: inset 0 0 0 3px
      color-mix(in srgb, var(--game-x) 65%, var(--game-bg));
  }

  /* The two clues of the selected square's runs. An outline, so it sits
     alongside the warning ring rather than replacing it. */
  .clue.active {
    outline: 3px solid var(--game-win-highlight);
    outline-offset: -3px;
  }

  @media (prefers-reduced-motion: reduce) {
    .cell {
      transition: none;
    }
  }
</style>
