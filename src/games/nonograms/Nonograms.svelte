<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import {
    commandForKey,
    describeCell,
    describeClue,
    guideAfter,
    isSolved,
    lineStates,
    mark,
    move,
    newGame,
    statusText,
    type Action,
    type Game,
    type Tool,
  } from './game'
  import {
    DIFFICULTIES,
    generate,
    type PuzzleDifficulty,
    type Rng,
  } from './puzzle'

  // Injectable so the component test can know the puzzle it is given. The
  // game host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  /**
   * Clue digits as a share of the whole square, per grid size: each is the
   * largest that still fits that size's longest possible clue (three, four
   * and five numbers, plus the over-full "!") in the band, which works out at about 12px for Hard at
   * the 400x600 minimum -- the smallest the doc accepts.
   */
  const CLUE_SCALE: Record<number, number> = { 5: 0.055, 8: 0.045, 10: 0.036 }

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. Difficulty is the whole setup.
  let difficulty = $state<PuzzleDifficulty | null>(null)
  let game = $state<Game | null>(null)
  let tool = $state<Tool>('shade')
  /** The selected cell: the grid's single tab stop, and the tinted cross. */
  let selected = $state(0)

  const cellEls: HTMLButtonElement[] = []
  let newPuzzleButton = $state<HTMLButtonElement>()

  const size = $derived(game?.puzzle.size ?? 0)
  const lines = $derived(game ? lineStates(game) : { rows: [], columns: [] })
  const solved = $derived(game !== null && isSolved(game))
  const status = $derived(game ? statusText(game) : '')
  const selectedRow = $derived(size ? Math.floor(selected / size) : -1)
  const selectedColumn = $derived(size ? selected % size : -1)

  function start(level: PuzzleDifficulty) {
    difficulty = level
    // Pass the last puzzle along so New Puzzle never deals the same one.
    game = newGame(generate(level, rng, game?.puzzle))
    tool = 'shade'
    selected = 0
  }

  async function newPuzzle() {
    if (!difficulty) return
    start(difficulty)
    // New Puzzle is about to go inert under the focus, which would drop it on
    // the page. Land on the grid's tab stop instead.
    await tick()
    cellEls[selected]?.focus()
  }

  function apply(cell: number, action: Action) {
    if (!game) return
    selected = cell
    game = mark(game, cell, action)
  }

  function onkeydown(event: KeyboardEvent) {
    if (!game || solved || event.ctrlKey || event.metaKey || event.altKey)
      return
    const command = commandForKey(event.key)
    if (!command) return
    event.preventDefault()
    if (command.kind === 'move') {
      selected = move(selected, command.direction, size)
      cellEls[selected]?.focus()
    } else {
      apply(selected, command.action)
    }
  }

  // Hand focus to New Puzzle the moment the puzzle is solved: the tool switch
  // has just become inert, and the grid no longer takes marks.
  $effect(() => {
    if (!solved) return
    tick().then(() => newPuzzleButton?.focus())
  })
</script>

<div class="game">
  {#if game === null}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <!-- Labelled with the name alone; the blurb is the description, so a
             screen reader announces the two separately. -->
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby={`nonograms-blurb-${level.id}`}
          onclick={() => start(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`nonograms-blurb-${level.id}`}
            >{level.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <p class="status" aria-live="polite">{status}</p>

    <!-- Three grids inside one square: column clues across the top, row clues
         down the left, cells in the rest. Every one sets both axes, so no
         track is content-sized and nothing resizes when a mark lands. -->
    <div
      class="puzzle"
      class:solved
      style:--n={size}
      style:--clue-scale={CLUE_SCALE[size] ?? 0.036}
    >
      <div class="clues columns" role="group" aria-label="Column clues">
        {#each game.puzzle.columns as clue, c (c)}
          {@const state = lines.columns[c]}
          <div
            class="clue"
            class:matched={state === 'matched'}
            class:over={state === 'over'}
            class:tinted={!solved && c === selectedColumn}
            role="img"
            aria-label={describeClue('column', c, clue, state)}
          >
            {#if state === 'over'}<span class="warn">!</span>{/if}
            {#each clue as run, k (k)}<span>{run}</span>{/each}
          </div>
        {/each}
      </div>

      <div class="clues rows" role="group" aria-label="Row clues">
        {#each game.puzzle.rows as clue, r (r)}
          {@const state = lines.rows[r]}
          <div
            class="clue"
            class:matched={state === 'matched'}
            class:over={state === 'over'}
            class:tinted={!solved && r === selectedRow}
            role="img"
            aria-label={describeClue('row', r, clue, state)}
          >
            {#if state === 'over'}<span class="warn">!</span>{/if}
            {#each clue as run, k (k)}<span>{run}</span>{/each}
          </div>
        {/each}
      </div>

      <!-- `group`, not `grid`: ARIA's grid wants row elements this layout has
           no use for. Each cell names its own row and column instead. -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div class="cells" role="group" aria-label="Nonograms grid" {onkeydown}>
        {#each game.marks as cellMark, cell (cell)}
          {@const r = Math.floor(cell / size)}
          {@const c = cell % size}
          <button
            bind:this={cellEls[cell]}
            class="cell"
            class:shaded={cellMark === 'shaded'}
            class:tinted={!solved &&
              (r === selectedRow || c === selectedColumn)}
            class:selected={!solved && cell === selected}
            class:guide-right={guideAfter(size, c)}
            class:guide-below={guideAfter(size, r)}
            tabindex={cell === selected ? 0 : -1}
            aria-label={describeCell(game, cell)}
            aria-disabled={solved}
            onfocus={() => (selected = cell)}
            onclick={() => apply(cell, tool)}
          >
            {cellMark === 'crossed' ? '×' : ''}
          </button>
        {/each}
      </div>
    </div>

    <!-- The tool switch and the end-of-puzzle buttons share one space,
         reserved from the start, so the grid never moves when one gives way
         to the other. Each is hidden with visibility and `inert`. -->
    <div class="controls">
      <div
        class="tools"
        class:hidden={solved}
        inert={solved}
        role="group"
        aria-label="Tool"
      >
        <!-- The symbol is decoration; the label is the name alone. -->
        <button
          aria-label="Shade"
          aria-pressed={tool === 'shade'}
          onclick={() => (tool = 'shade')}
          >Shade <span aria-hidden="true">■</span></button
        >
        <button
          aria-label="Cross"
          aria-pressed={tool === 'cross'}
          onclick={() => (tool = 'cross')}
          >Cross <span aria-hidden="true">×</span></button
        >
      </div>

      <div class="endgame" class:hidden={!solved} inert={!solved}>
        <button bind:this={newPuzzleButton} onclick={newPuzzle}
          >New Puzzle</button
        >
        <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
      </div>
    </div>
  {/if}
</div>

<style>
  /* Same shape as the Sudoku screens. The puzzle takes the --game-* set; the
     buttons around it stay on the shell roles. */
  .game {
    /* The one sizing rule every square board in the app shares -- here it
       holds the clues as well as the cells. */
    --board-size: min(90vw, 55vh, 420px);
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

  .choices button,
  .endgame button,
  .tools button {
    width: 100%;
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button:active,
  .endgame button:active,
  .tools button:active,
  .tools button[aria-pressed='true'] {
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
    font-size: 1rem;
    line-height: 1.3;
    /* Three lines reserved: the over-full warning lengthens the text to that
       at the minimum window, and the grid below must not move when it
       appears. */
    min-height: 3.9em;
    max-width: var(--board-size);
    text-align: center;
  }

  /* --- The puzzle square ------------------------------------------------- */

  .puzzle {
    display: grid;
    /* The clue band takes three-tenths of each side at every size. */
    grid-template-columns: 3fr 7fr;
    grid-template-rows: 3fr 7fr;
    gap: 2px;
    width: var(--board-size);
    aspect-ratio: 1;
    --clue-font: calc(var(--board-size) * var(--clue-scale));
  }

  /* A grid item won't shrink below its content by default. */
  .puzzle > *,
  .clue,
  .cell {
    min-width: 0;
    min-height: 0;
  }

  .clues {
    display: grid;
    gap: 1px;
  }

  .columns {
    grid-area: 1 / 2;
    grid-template-columns: repeat(var(--n), 1fr);
    grid-template-rows: 1fr;
    padding-inline: 1px;
  }

  .rows {
    grid-area: 2 / 1;
    grid-template-columns: 1fr;
    grid-template-rows: repeat(var(--n), 1fr);
    padding-block: 1px;
  }

  .clue {
    display: flex;
    gap: 0.15em 0.35em;
    overflow: hidden;
    color: var(--game-text);
    font-size: var(--clue-font);
    font-weight: 600;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
    transition: background-color 120ms ease;
  }

  .columns .clue {
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
    padding-bottom: 0.2em;
  }

  .rows .clue {
    flex-direction: row;
    justify-content: flex-end;
    align-items: center;
    padding-right: 0.35em;
  }

  /* Mixed rather than faded with opacity, so the tint reads the same over the
     light and dark --game-bg. */
  .clue.tinted {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
  }

  /* Struck through as well as faded, so it never rests on colour alone. */
  .clue.matched {
    color: color-mix(in srgb, var(--game-text) 45%, var(--game-bg));
    text-decoration: line-through;
    text-decoration-thickness: 2px;
  }

  /* The warning colour plus a "!" and a wavy underline. */
  .clue.over {
    color: var(--game-x);
    text-decoration: underline wavy;
    text-decoration-thickness: 1px;
    text-underline-offset: 0.15em;
  }

  .warn {
    font-weight: 800;
  }

  .cells {
    grid-area: 2 / 2;
    display: grid;
    grid-template-columns: repeat(var(--n), 1fr);
    grid-template-rows: repeat(var(--n), 1fr);
    /* The grid lines are the container showing through the gaps. */
    gap: 1px;
    padding: 1px;
    background: var(--game-grid);
  }

  .cell {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: var(--game-bg);
    color: color-mix(in srgb, var(--game-text) 70%, var(--game-bg));
    /* Sized from the square, not the window, so the cross tracks its cell. */
    font-size: calc(var(--board-size) * 0.45 / var(--n));
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  /* The heavier guide lines. Borders sit inside the border-box, so the
     tracks stay equal. */
  .cell.guide-right {
    border-right: 2px solid var(--game-grid);
  }

  .cell.guide-below {
    border-bottom: 2px solid var(--game-grid);
  }

  .cell.tinted {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
  }

  /* A solid block, a touch away from the grid lines so neighbours still read
     as separate cells. Listed after the tint, which it outranks. */
  .cell.shaded {
    background: color-mix(in srgb, var(--game-grid) 92%, var(--game-text));
  }

  .cell.selected {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  .cell:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
  }

  .solved .cell {
    cursor: default;
  }

  /* --- Under the grid ---------------------------------------------------- */

  .controls {
    display: grid;
    width: var(--board-size);
  }

  /* Both children occupy the same cell, so the space is the larger of the
     two from the start. */
  .tools,
  .endgame {
    grid-area: 1 / 1;
    min-width: 0;
    display: flex;
    gap: 12px;
  }

  .tools button,
  .endgame button {
    flex: 1;
    min-width: 0;
    padding: 8px;
    font-size: 1.125rem;
  }

  .hidden {
    visibility: hidden;
  }

  @media (hover: hover) and (pointer: fine) {
    .choices button:hover,
    .endgame button:hover,
    .tools button:hover:not([aria-pressed='true']) {
      background: var(--btn-hover);
    }

    .back:hover {
      color: var(--text);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .cell,
    .clue,
    .choices button,
    .tools button,
    .endgame button {
      transition: none;
    }
  }
</style>
