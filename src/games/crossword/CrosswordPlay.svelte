<!--
  A crossword in play: status, clue bar, grid, letter keys and clue lists,
  shared by the local and online screens. It draws `game` and hands every
  action to its owner; the owner decides what it does.
-->
<script lang="ts">
  import { tick, type Snippet } from 'svelte'
  import {
    actionForKey,
    answerName,
    currentIndex,
    isAnswerFilled,
    squareLabel,
    statusKind,
    type Action,
    type Game,
  } from './game'
  import type { Direction } from './grid'
  import type { History } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import type { Stat } from '../shared/hud/stat'

  let {
    game,
    status,
    solved,
    locked = false,
    onaction,
    onclick,
    onclue,
    endgame,
    stats,
    history,
  }: {
    game: Game
    status: string
    solved: boolean
    /** Not solved, but taking no input: watching, or a board out of play. */
    locked?: boolean
    onaction: (action: Action) => void
    onclick: (cell: number) => void
    onclue: (index: number) => void
    /** Shares the letter keys' space, shown once they are hidden. */
    endgame?: Snippet
    /** Drawn as tiles by the grid, where the screen has a HUD. */
    stats?: Stat[]
    /** Listed beside or over the grid, along with the tiles. */
    history?: History
  } = $props()

  /** Typewriter order, as on a phone: players already know where keys are. */
  const KEY_ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']

  const DIRECTIONS: readonly { id: Direction; label: string }[] = [
    { id: 'across', label: 'Across' },
    { id: 'down', label: 'Down' },
  ]

  /** While squares are empty the status is only their count. */
  const counting = $derived(statusKind(game) === 'filling')

  const squareEls: HTMLButtonElement[] = []
  let boardEl = $state<HTMLElement>()

  /** The answer being typed into; none once solved, so nothing is lit. */
  const current = $derived(!solved && !locked ? currentIndex(game) : null)
  const currentCells = $derived(
    new Set(current !== null ? game.puzzle.answers[current].cells : []),
  )
  const clueText = $derived.by(() => {
    if (current === null) return solved ? 'All answers complete.' : ''
    const answer = game.puzzle.answers[current]
    return `${answerName(answer)}: ${answer.clue}`
  })

  /** Focuses the selected square, the grid's one tab stop. */
  export function focusSelected() {
    squareEls[game.selected]?.focus()
  }

  /** Applies an action, then keeps focus on the selected square if it was in the grid. */
  async function act(action: Action, focusGrid = false) {
    onaction(action)
    if (!focusGrid) return
    await tick()
    if (!solved && !locked) focusSelected()
  }

  function click(cell: number) {
    onclick(cell)
    // Safari and WebKit webviews (Tauri on macOS) don't focus a button on
    // click, and the arrows, Space and Enter only act on a focused grid.
    squareEls[cell]?.focus()
  }

  function onkeydown(event: KeyboardEvent) {
    if (locked || event.ctrlKey || event.metaKey || event.altKey) return
    const action = actionForKey(event.key, event.shiftKey)
    if (!action) return // Tab among them: the grid never traps the keyboard.

    const target = event.target as Node | null
    const inGrid = !!target && !!boardEl?.contains(target)
    // Arrows, Space and Enter only drive the grid when it has focus, so they
    // never steal scrolling or a focused button's own Space and Enter.
    // Letters and erasing work from anywhere on the screen.
    const gridOnly =
      action.kind === 'arrow' ||
      action.kind === 'toggle' ||
      action.kind === 'clue'
    if (gridOnly && !inGrid) return

    event.preventDefault()
    void act(action, inGrid)
  }
</script>

<svelte:window {onkeydown} />

{#snippet above()}
  <p class="status" aria-live="polite">
    {#if stats && counting}<span class="sr-only">{status}</span
      >{:else}{status}{/if}
  </p>

  <!-- A fixed two-line height, so a long clue never pushes the grid down. -->
  <div class="clue-bar">
    <button
      class="step"
      aria-label="Previous clue"
      disabled={solved || locked}
      onclick={() => act({ kind: 'clue', step: -1 })}>‹</button
    >
    <button
      class="clue-text"
      aria-label={solved || locked ? clueText : `${clueText}. Switch direction`}
      disabled={solved || locked}
      onclick={() => act({ kind: 'toggle' })}>{clueText}</button
    >
    <button
      class="step"
      aria-label="Next clue"
      disabled={solved || locked}
      onclick={() => act({ kind: 'clue', step: 1 })}>›</button
    >
  </div>
{/snippet}

{#snippet surface()}
  <div class="fit" class:sized={stats !== undefined}>
    <!-- `group` rather than `grid`: black squares are not cells a player can
       reach, and each white square names its own row and column. One tab
       stop, on the selected square; the arrows move between squares. -->
    <div
      class="board"
      role="group"
      aria-label="Crossword grid"
      style:--n={game.puzzle.size}
      bind:this={boardEl}
    >
      {#each game.puzzle.solution as letter, cell (cell)}
        {#if letter === null}
          <div class="square block" aria-hidden="true"></div>
        {:else}
          {@const isSelected = !solved && !locked && cell === game.selected}
          <button
            bind:this={squareEls[cell]}
            class="square"
            class:selected={isSelected}
            class:word={!isSelected && currentCells.has(cell)}
            aria-current={isSelected ? 'true' : undefined}
            aria-label={squareLabel(game, cell)}
            tabindex={cell === game.selected ? 0 : -1}
            onclick={() => click(cell)}
          >
            <span class="number" aria-hidden="true"
              >{game.puzzle.numbers[cell] ?? ''}</span
            >
            <span class="letter" aria-hidden="true">{game.entries[cell]}</span>
          </button>
        {/if}
      {/each}
    </div>
  </div>
{/snippet}

{#snippet below()}
  <!-- The keys and the end-of-puzzle buttons share one space, reserved from
       the start, so the grid never moves when one gives way to the other.
       Each is hidden with visibility and `inert` rather than removed. -->
  <div class="controls">
    <div
      class="keyboard"
      class:hidden={solved || locked}
      inert={solved || locked}
      role="group"
      aria-label="Letter keys"
    >
      {#each KEY_ROWS as row, r (row)}
        <div class="key-row">
          {#each row as ch (ch)}
            <button
              class="key"
              aria-label={`Letter ${ch}`}
              onclick={() => act({ kind: 'letter', letter: ch })}>{ch}</button
            >
          {/each}
          {#if r === KEY_ROWS.length - 1}
            <!-- A symbol, because the word does not fit at the minimum
                 window; the name lives in the label and the tooltip. -->
            <button
              class="key erase"
              aria-label="Erase"
              title="Erase"
              onclick={() => act({ kind: 'erase' })}>⌫</button
            >
          {/if}
        </div>
      {/each}
    </div>

    {@render endgame?.()}
  </div>

  <!-- Below the keys and reached by scrolling: the clue bar always shows the
       clue that matters, and the full lists are for browsing. -->
  <div class="lists">
    {#each DIRECTIONS as direction (direction.id)}
      <section aria-label={`${direction.label} clues`}>
        <h3>{direction.label}</h3>
        <ol>
          {#each game.puzzle.answers as answer, index (index)}
            {#if answer.direction === direction.id}
              {@const filled = isAnswerFilled(game, answer)}
              <li>
                <button
                  class="clue"
                  class:current={index === current}
                  class:filled
                  aria-current={index === current ? 'true' : undefined}
                  aria-label={`${answerName(answer)}: ${answer.clue}` +
                    (filled ? ', filled' : '')}
                  onclick={() => !locked && onclue(index)}
                >
                  <span class="clue-number">{answer.number}</span>
                  <span class="clue-words">{answer.clue}</span>
                </button>
              </li>
            {/if}
          {/each}
        </ol>
      </section>
    {/each}
  </div>
{/snippet}

{#if stats}
  <HudLayout
    {stats}
    {history}
    boardWidth="min(90vw, 55vh, 420px, calc(100vh - 268px - var(--hud-row)))"
    {above}
    {surface}
    {below}
  />
{:else}
  {@render above()}
  {@render surface()}
  {@render below()}
{/if}

<style>
  /* In a short window with the tile above the board, the board gives up the
     height the tile takes. */
  .sized {
    --board-size: var(--hud-board);
  }

  .fit {
    display: contents;
  }

  .status {
    margin: 0;
    font-size: 0.9375rem;
    line-height: 1.25;
    min-height: 1.25em;
    text-align: center;
  }

  .clue-bar {
    display: grid;
    grid-template-columns: 36px 1fr 36px;
    gap: 4px;
    width: var(--keys-width);
  }

  .clue-bar button {
    min-width: 0;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
  }

  .clue-bar button:disabled {
    cursor: default;
  }

  .step {
    padding: 0;
    font-size: 1.25rem;
  }

  /* Exactly two lines tall whatever the clue, so the grid below never moves.
     Clues are written to fit; one that doesn't is clipped rather than
     allowed to push the layout. */
  .clue-text {
    --line: 1.2em;
    height: calc(var(--line) * 2 + 8px);
    padding: 4px 8px;
    font-size: 0.875rem;
    line-height: var(--line);
    text-align: left;
    overflow: hidden;
  }

  .board {
    display: grid;
    /* Both axes: implicit rows are content-sized, so an empty square's row
       would be short and grow the moment a letter lands in it. */
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    grid-template-rows: repeat(var(--n), minmax(0, 1fr));
    gap: 1px;
    padding: 2px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
  }

  .square {
    /* A grid item won't shrink below its content by default; at 9x9 the
       letter would otherwise blow out a track. */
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
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .square.block {
    background: var(--game-grid);
    cursor: default;
  }

  /* Sized with the square, not the window, so it tracks the grid at every
     level and size. */
  .letter {
    font-size: calc(var(--board-size) / var(--n) * 0.55);
    font-weight: 600;
    line-height: 1;
  }

  /* Absolutely positioned, so the number never takes part in sizing the
     square -- it is small text that does not need to be tapped. */
  .number {
    position: absolute;
    top: 2px;
    left: 3px;
    font-size: calc(var(--board-size) / var(--n) * 0.26);
    line-height: 1;
    pointer-events: none;
  }

  /* Highlights are mixed from the palette rather than faded with opacity, so
     they read the same over the light and dark --game-bg. Neither rests on
     colour alone: the selected square has a heavy outline, the rest of its
     answer an underline. */
  .square.word {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
    box-shadow: inset 0 -3px 0 var(--game-win-highlight);
  }

  .square.selected {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 50%,
      var(--game-bg)
    );
    box-shadow: inset 0 0 0 3px var(--game-grid);
  }

  .square:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }

  .controls {
    display: grid;
    width: var(--keys-width);
  }

  /* Both children occupy the same cell, so the space is the larger of the
     two from the start. */
  .controls > :global(*) {
    grid-area: 1 / 1;
    min-width: 0;
  }

  .keyboard {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .key-row {
    display: flex;
    justify-content: center;
    gap: 3px;
  }

  /* Ten to a full row. 28px tall at the 400x600 minimum -- the doc's 36px
     does not leave room for the grid above it, measured: three rows at 36px
     overflowed that window by 28px -- and 44px in the default window. */
  .key {
    flex: 0 0 calc((100% - 27px) / 10);
    min-width: 0;
    height: clamp(28px, 6vh - 8px, 44px);
    padding: 0;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1.125rem;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .key.erase {
    flex-basis: calc((100% - 27px) / 10 * 1.6);
  }

  .key:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .hidden {
    visibility: hidden;
  }

  /* Side by side where there is room, one above the other where there is not. */
  .lists {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    width: var(--keys-width);
    margin-top: 6px;
  }

  .lists section {
    flex: 1 1 180px;
    min-width: 0;
  }

  h3 {
    margin: 0 0 4px;
    font-size: 1rem;
    font-weight: 600;
  }

  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .clue {
    display: flex;
    gap: 6px;
    width: 100%;
    padding: 4px 6px;
    border: none;
    border-left: 3px solid transparent;
    background: transparent;
    color: var(--text);
    font-size: 0.9375rem;
    text-align: left;
    cursor: pointer;
  }

  .clue-number {
    flex: none;
    min-width: 1.5em;
    font-weight: 600;
  }

  /* The current clue: tinted and ruled at the side, not tint alone. */
  .clue.current {
    border-left-color: var(--game-win-highlight);
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
  }

  /* Every square filled -- not necessarily right. */
  .clue.filled .clue-words {
    text-decoration: line-through;
    color: var(--text-muted);
  }

  @media (hover: hover) and (pointer: fine) {
    .key:hover,
    .clue-bar button:hover:not(:disabled) {
      background: var(--btn-hover);
    }

    .clue:hover {
      text-decoration: underline;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .square,
    .key {
      transition: none;
    }
  }
</style>
