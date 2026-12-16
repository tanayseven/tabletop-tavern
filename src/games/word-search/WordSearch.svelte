<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import {
    cancel,
    commandForKey,
    describeCell,
    foundCells,
    isSolved,
    move,
    newGame,
    progressText,
    select,
    statusText,
    tap,
    type Game,
  } from './game'
  import {
    DIFFICULTIES,
    generate,
    type PuzzleDifficulty,
    type Rng,
    type ThemeChoice,
  } from './puzzle'
  import { THEME_NAMES } from './words'

  // Injectable so the component test can know the puzzle it is given. The
  // game host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. Difficulty, then theme, then play.
  let difficulty = $state<PuzzleDifficulty | null>(null)
  let choice = $state<ThemeChoice | null>(null)
  let game = $state<Game | null>(null)
  /** The focused letter: the grid's single tab stop. */
  let focused = $state(0)

  const cellEls: HTMLButtonElement[] = []
  let gridEl = $state<HTMLElement>()
  let newPuzzleButton = $state<HTMLButtonElement>()

  const size = $derived(game?.puzzle.size ?? 0)
  const solved = $derived(game !== null && isSolved(game))
  const status = $derived(game ? statusText(game) : '')
  const marked = $derived(game ? foundCells(game) : new Set<number>())

  function chooseDifficulty(level: PuzzleDifficulty) {
    difficulty = level
  }

  function chooseTheme(theme: ThemeChoice) {
    choice = theme
    start()
  }

  /** A fresh puzzle at the chosen difficulty and theme. */
  function start() {
    if (!difficulty || !choice) return
    // "Surprise me" picks again each time, since `generate` does the picking.
    game = newGame(generate(difficulty, choice, rng))
    focused = 0
  }

  function goBack() {
    if (difficulty === null) router.navigate('/menu')
    else difficulty = null
  }

  async function newPuzzle() {
    start()
    // New Puzzle is about to go inert under the focus, which would drop it on
    // the page. Land on the grid's tab stop instead.
    await tick()
    cellEls[focused]?.focus()
  }

  function onTap(cell: number) {
    if (!game) return
    focused = cell
    game = tap(game, cell)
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
    if (!game || solved || event.button > 0) return
    dragFrom = cellIndex(event.target as Element)
  }

  function onpointerup(event: PointerEvent) {
    const from = dragFrom
    dragFrom = null
    if (from === null || !game) return
    // A touch keeps reporting the element it started on, so ask what is
    // under the finger. jsdom has no layout and no `elementFromPoint`.
    const under = document.elementFromPoint?.(event.clientX, event.clientY)
    const to = cellIndex(under ?? (event.target as Element))
    // Released outside the grid: the drag is cancelled, and nothing changes.
    if (to === null || to === from) return
    swallowClick = true
    focused = to
    game = select(game, from, to)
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
    if (!game || solved || event.ctrlKey || event.metaKey || event.altKey)
      return
    const command = commandForKey(event.key)
    if (!command) return
    event.preventDefault()
    if (command.kind === 'move') {
      focused = move(focused, command.direction, size)
      cellEls[focused]?.focus()
    } else if (command.kind === 'mark') {
      onTap(focused)
    } else {
      game = cancel(game)
    }
  }

  // Hand focus to New Puzzle the moment the puzzle is solved: the grid no
  // longer takes taps.
  $effect(() => {
    if (!solved) return
    tick().then(() => newPuzzleButton?.focus())
  })
</script>

<svelte:window {onpointerup} onpointercancel={() => (dragFrom = null)} />

<div class="game">
  {#if difficulty === null}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <!-- Labelled with the name alone; the blurb is the description, so a
             screen reader announces the two separately. -->
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby={`word-search-blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`word-search-blurb-${level.id}`}
            >{level.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={goBack}>Back</button>
  {:else if game === null}
    <h2>Choose a theme</h2>
    <div class="choices themes">
      <button class="surprise" onclick={() => chooseTheme('surprise')}
        >Surprise me</button
      >
      {#each THEME_NAMES as theme (theme)}
        <button onclick={() => chooseTheme(theme)}>{theme}</button>
      {/each}
    </div>
    <button class="back" onclick={goBack}>Back</button>
  {:else}
    <!-- Keyed on the game, which is a new object after every action that
         changes anything: the text is re-inserted even when it repeats (the
         same rejected selection twice), so it is announced again. -->
    <p class="status" aria-live="polite">
      {#key game}<span>{status}</span>{/key}
    </p>

    <!-- `group`, not `grid`: ARIA's grid wants row elements this layout has
         no use for. Each letter names its own row and column instead. -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      bind:this={gridEl}
      class="letters"
      class:solved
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
          aria-disabled={solved}
          onfocus={() => (focused = cell)}
          onclick={() => onclick(cell)}>{letter}</button
        >
      {/each}
    </div>

    <section class="list" aria-label="Words to find">
      <h3 class="theme">{progressText(game)}</h3>
      <ul class="words">
        {#each game.puzzle.placements as { word } (word)}
          {@const done = game.found.includes(word)}
          <!-- The whole word is in the text even when the column cuts it
               short, so a screen reader always hears it in full. The tick is
               decoration; the hidden suffix says the same in words. -->
          <li class:done>
            {#if done}<span aria-hidden="true">✓&nbsp;</span>{/if}{word}<span
              class="visually-hidden"
              >{done ? ', found' : ', not found yet'}</span
            >
          </li>
        {/each}
      </ul>
    </section>

    <!-- Always rendered, only hidden, so the row keeps its space in the column
         and the grid never moves when the last word is found. `inert` keeps
         the hidden buttons out of the focus order and the accessibility tree. -->
    <div class="endgame" class:hidden={!solved} inert={!solved}>
      <button bind:this={newPuzzleButton} onclick={newPuzzle}>New Puzzle</button
      >
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
  {/if}
</div>

<style>
  /* Same shape as the other solo puzzles. The grid and word list take the
     --game-* set; the buttons around them stay on the shell roles. */
  .game {
    /* The one sizing rule every square board in the app shares. */
    --board-size: min(90vw, 55vh, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Tighter than the other games, and every row under the grid is kept
       short: at 400x600 on Hard the stage has about 500px, the grid takes 330
       of them, and the status, word list and end buttons share the rest. */
    gap: 6px;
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

  /* Twelve choices: two columns keep them on one screen at the minimum
     window. Surprise me spans both, at the top. */
  .choices.themes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .themes .surprise {
    grid-column: 1 / -1;
  }

  .choices button,
  .endgame button {
    width: 100%;
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .themes button {
    padding: 10px 8px;
    font-size: 1rem;
  }

  .choices button:active,
  .endgame button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  @media (hover: hover) and (pointer: fine) {
    .choices button:hover,
    .endgame button:hover {
      background: var(--btn-hover);
    }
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

  .back {
    padding: 8px 16px;
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 1rem;
    cursor: pointer;
    text-decoration: underline;
  }

  .status {
    margin: 0;
    font-size: 0.85rem;
    line-height: 1.25;
    /* Two lines reserved: the longest message wraps to that at the minimum
       window, and the grid below must not move when it does. Wider than the
       grid, so the longest never needs a third. */
    min-height: 2.5em;
    max-width: 440px;
    text-align: center;
  }

  /* --- The grid ---------------------------------------------------------- */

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

  /* --- The word list ----------------------------------------------------- */

  .list {
    width: var(--board-size);
  }

  .theme {
    margin: 0 0 2px;
    font-size: 0.9rem;
    line-height: 1.2;
    font-weight: 600;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Four columns at every width; at ten words that is three short rows,
     which is what fits Hard at 400x600. */
  .words {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    grid-auto-rows: 1.3em;
    gap: 0 8px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 0.85rem;
  }

  /* Never wraps onto a second line; a word too long for its column is cut
     with an ellipsis, and its label still gives it in full. */
  .words li {
    position: relative;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: 1.3em;
  }

  .words li.done {
    color: color-mix(in srgb, var(--game-text) 55%, var(--game-bg));
    text-decoration: line-through;
    text-decoration-thickness: 2px;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* --- Under the list ---------------------------------------------------- */

  .endgame {
    display: flex;
    justify-content: center;
    gap: 12px;
    width: var(--board-size);
  }

  .endgame button {
    flex: 1;
    min-width: 0;
    padding: 6px 8px;
    font-size: 1rem;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .cell,
    .choices button,
    .endgame button {
      transition: none;
    }
  }
</style>
