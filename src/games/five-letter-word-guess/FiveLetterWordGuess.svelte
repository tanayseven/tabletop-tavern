<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import {
    backspace,
    describeTile,
    isOver,
    keyMarks,
    letterForKey,
    MARK_SYMBOLS,
    MARK_WORDS,
    MAX_GUESSES,
    newGame,
    pickAnswer,
    RULES,
    statusText,
    submit,
    tileAt,
    typeLetter,
    WORD_LENGTH,
    type Game,
    type Mark,
    type Rng,
    type Rules,
  } from './game'

  // Injectable so the component test can know the answer it is given. The
  // game host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  const ROWS = Array.from({ length: MAX_GUESSES }, (_, i) => i)
  const COLUMNS = Array.from({ length: WORD_LENGTH }, (_, i) => i)

  /**
   * The on-screen keyboard, row by row. `null` is a half-key spacer: the
   * keyboard is one grid of twenty half-key columns, so the middle row sits
   * indented by half a key and Enter and Back are a key and a half wide.
   */
  const KEY_ROWS: readonly (readonly (string | null)[])[] = [
    [...'qwertyuiop'],
    [null, ...'asdfghjkl', null],
    ['enter', ...'zxcvbnm', 'back'],
  ]

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. The rules choice is the whole
  // setup, and it cannot change mid-puzzle -- there is no control for it here.
  let game = $state<Game | null>(null)

  let gridEl = $state<HTMLElement>()
  let playAgainButton = $state<HTMLButtonElement>()

  const over = $derived(game !== null && isOver(game))
  const status = $derived(game ? statusText(game) : '')
  const marks = $derived(game ? keyMarks(game) : new Map<string, Mark>())

  function start(rules: Rules) {
    game = newGame(pickAnswer(rng), rules)
  }

  function playAgain() {
    if (!game) return
    // Same rules; a new answer, never the one just played.
    game = newGame(pickAnswer(rng, game.answer), game.rules)
    // Play Again is about to go inert under the focus, which would drop it on
    // the page. Park it on the grid instead.
    gridEl?.focus()
  }

  /**
   * Set for a moment when Enter brings back the refusal already showing. Any
   * keystroke clears a refusal, so this only happens on two Enters in a row;
   * without it the live region's text would not change and a screen reader
   * would stay silent, as if the second Enter had done nothing.
   */
  let hush = $state(false)
  let hushTimer: ReturnType<typeof setTimeout> | undefined

  function reannounce() {
    clearTimeout(hushTimer)
    hush = true
    hushTimer = setTimeout(() => (hush = false), 100)
  }

  $effect(() => () => clearTimeout(hushTimer))

  /** One key press, from either keyboard. The rules ignore it once over. */
  function press(key: string) {
    if (!game) return
    if (key === 'enter') {
      const before = game.refusal
      game = submit(game)
      if (game.refusal !== null && game.refusal === before) reannounce()
    } else if (key === 'back') game = backspace(game)
    else game = typeLetter(game, key)
  }

  function onkeydown(event: KeyboardEvent) {
    if (!game || event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target as HTMLElement | null
    const tag = target?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

    if (event.key === 'Enter') {
      // Enter on a focused button is that button's own activation -- Play
      // Again, or an on-screen key reached with Tab -- not a submission.
      if (tag === 'BUTTON' || tag === 'A') return
      event.preventDefault()
      press('enter')
      return
    }
    if (event.key === 'Backspace') {
      event.preventDefault()
      press('back')
      return
    }
    const letter = letterForKey(event.key)
    if (letter) {
      event.preventDefault()
      press(letter)
    }
  }

  /**
   * Keeps a mouse or touch press from focusing the on-screen key, so a
   * physical Enter afterwards submits the row rather than re-pressing that
   * key. Keyboard users still reach the keys with Tab.
   */
  function keepFocus(event: MouseEvent) {
    event.preventDefault()
  }

  function keyLabel(key: string): string {
    if (key === 'enter') return 'Enter'
    if (key === 'back') return 'Back'
    const mark = marks.get(key)
    return mark
      ? `${key.toUpperCase()}, ${MARK_WORDS[mark]}`
      : key.toUpperCase()
  }

  // Hand focus to Play Again the moment the puzzle ends: the row being typed
  // has just stopped accepting anything.
  $effect(() => {
    if (!over) return
    tick().then(() => playAgainButton?.focus())
  })
</script>

<svelte:window {onkeydown} />

<div class="game">
  {#if game === null}
    <h2>Choose the rules</h2>
    <div class="choices">
      {#each RULES as option (option.id)}
        <!-- Labelled with the name alone; the blurb is the description, so a
             screen reader announces the two separately. -->
        <button
          class="wide"
          aria-label={option.label}
          aria-describedby={`word-guess-blurb-${option.id}`}
          onclick={() => start(option.id)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id={`word-guess-blurb-${option.id}`}
            >{option.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <!-- The only live region: each result is heard here once, and the tiles
         and keys carry their own labels for anyone exploring them. -->
    <p class="status" aria-live="polite">{hush ? '' : status}</p>

    <!-- tabindex -1 lets Play Again park focus here. -->
    <div
      class="grid"
      role="group"
      aria-label="Guesses"
      tabindex="-1"
      bind:this={gridEl}
    >
      {#each ROWS as row (row)}
        {#each COLUMNS as column (column)}
          {@const tile = tileAt(game, row, column)}
          <div
            class="tile {tile.mark ?? ''}"
            class:typed={tile.letter !== '' && tile.mark === null}
            role="img"
            aria-label={describeTile(game, row, column)}
          >
            <span aria-hidden="true">{tile.letter.toUpperCase()}</span>
            {#if tile.mark}
              <!-- In the corner and absolutely positioned, so the symbol
                   never takes part in sizing the tile. -->
              <span class="symbol" aria-hidden="true"
                >{MARK_SYMBOLS[tile.mark]}</span
              >
            {/if}
          </div>
        {/each}
      {/each}
    </div>

    <div class="keyboard" role="group" aria-label="Keyboard">
      {#each KEY_ROWS as keys, r (r)}
        {#each keys as key, k (k)}
          {#if key === null}
            <span class="spacer" aria-hidden="true"></span>
          {:else}
            {@const mark = marks.get(key)}
            <!-- Every key stays pressable whatever its mark. -->
            <button
              class="key {mark ?? ''}"
              class:wide-key={key.length > 1}
              aria-label={keyLabel(key)}
              onmousedown={keepFocus}
              onclick={() => press(key)}
            >
              <span aria-hidden="true"
                >{key.length > 1 ? keyLabel(key) : key.toUpperCase()}</span
              >
              {#if mark}
                <span class="symbol" aria-hidden="true"
                  >{MARK_SYMBOLS[mark]}</span
                >
              {/if}
            </button>
          {/if}
        {/each}
      {/each}
    </div>

    <!-- Always rendered, only hidden, so the row keeps its space in the
         column and nothing shifts when the puzzle ends. `inert` keeps the
         hidden buttons out of the focus order and the accessibility tree. -->
    <div class="endgame" class:hidden={!over} inert={!over}>
      <button bind:this={playAgainButton} onclick={playAgain}>Play Again</button
      >
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
  {/if}
</div>

<style>
  /* Same shape as the other games' screens. The grid and keyboard take the
     --game-* set; the buttons around them stay on the shell roles. */
  .game {
    /* This game departs from the shared square-board rule, as its design doc
       says: the screen is two stacked parts, and the keyboard needs height of
       its own. The guess grid takes at most 40% of the window height, and
       never more than the shared 420px cap across. The `100vh - 400px` term
       only bites near the 400x600 minimum, where it keeps the header, status,
       grid, keyboard and end-game row on one screen without scrolling. */
    --tile-gap: 5px;
    --grid-height: min(40vh, 100vh - 400px, 504px, 108vw);
    --tile: calc((var(--grid-height) - 5 * var(--tile-gap)) / 6);
    /* The keyboard takes the full shared board width. */
    --keyboard-width: min(90vw, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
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

  .choices button:hover,
  .endgame button:hover {
    background: var(--btn-hover);
  }

  .choices button:active,
  .endgame button:active {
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

  .back:hover {
    color: var(--text);
  }

  /* A guess read out letter by letter is long, so the line is smaller than
     the other games' and reserves three lines: the column must not grow when
     a long readout replaces a short prompt. */
  .status {
    margin: 0;
    width: var(--keyboard-width);
    font-size: 0.875rem;
    line-height: 1.3;
    min-height: calc(3 * 1.3em);
    text-align: center;
  }

  .grid {
    display: grid;
    /* Both axes, so a row never grows when its letters arrive. */
    grid-template-columns: repeat(5, 1fr);
    grid-template-rows: repeat(6, 1fr);
    gap: var(--tile-gap);
    height: var(--grid-height);
    width: calc(5 * var(--tile) + 4 * var(--tile-gap));
  }

  /* Focus is only parked here by Play Again; nothing in it is focusable. */
  .grid:focus {
    outline: none;
  }

  .tile,
  .key {
    position: relative;
    /* A grid item won't shrink below its content by default. */
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    font-weight: 700;
    transition: background-color 120ms ease;
  }

  .tile {
    background: var(--game-bg);
    color: var(--game-text);
    box-shadow: inset 0 0 0 2px
      color-mix(in srgb, var(--game-grid) 30%, var(--game-bg));
    /* Sized with the tile, not the window, so the letter tracks its square. */
    font-size: calc(var(--tile) * 0.55);
  }

  .tile.typed {
    box-shadow: inset 0 0 0 2px var(--game-grid);
  }

  /* The three results. Each is a fill of the element's own colour -- never an
     opacity fade -- so it reads the same over either palette. Letters sit in
     --game-bg on all three, which is light on dark in the light palette and
     dark on light in the dark one; the symbol carries the result again for
     anyone who cannot separate the fills. */
  .right {
    background: var(--game-o);
    color: var(--game-bg);
  }

  .elsewhere {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 80%,
      var(--game-grid)
    );
    color: var(--game-bg);
  }

  .absent {
    background: color-mix(in srgb, var(--game-grid) 70%, var(--game-bg));
    color: var(--game-bg);
  }

  .tile.right,
  .tile.elsewhere,
  .tile.absent {
    box-shadow: none;
  }

  .symbol {
    position: absolute;
    top: 2px;
    right: 3px;
    font-size: max(9px, calc(var(--tile) * 0.22));
    font-weight: 400;
    line-height: 1;
    pointer-events: none;
  }

  .keyboard {
    display: grid;
    /* Twenty half-key columns and three fixed rows: both axes set, so a key
       never resizes when its mark arrives. */
    grid-template-columns: repeat(20, 1fr);
    grid-template-rows: repeat(3, 42px);
    gap: 6px 4px;
    width: var(--keyboard-width);
  }

  .spacer {
    grid-column: span 1;
  }

  .key {
    grid-column: span 2;
    padding: 0;
    border: none;
    border-radius: 4px;
    background: color-mix(in srgb, var(--game-grid) 15%, var(--game-bg));
    color: var(--game-text);
    font-size: 1rem;
    cursor: pointer;
  }

  .key.wide-key {
    grid-column: span 3;
    font-size: 0.75rem;
  }

  .key.right,
  .key.elsewhere,
  .key.absent {
    color: var(--game-bg);
  }

  .key.right {
    background: var(--game-o);
  }

  .key.elsewhere {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 80%,
      var(--game-grid)
    );
  }

  .key.absent {
    background: color-mix(in srgb, var(--game-grid) 70%, var(--game-bg));
  }

  .key .symbol {
    font-size: 9px;
  }

  .key:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  /* Decoration only, and only where hover exists. */
  @media (hover: hover) and (pointer: fine) {
    .key:hover {
      box-shadow: inset 0 0 0 2px var(--game-grid);
    }
  }

  .endgame {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 12px;
    width: var(--keyboard-width);
  }

  .endgame button {
    width: auto;
    min-width: 160px;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .tile,
    .key,
    .choices button,
    .endgame button {
      transition: none;
    }
  }
</style>
