<script lang="ts">
  import { tick } from 'svelte'
  import {
    ALPHABET,
    CATEGORIES,
    checkWord,
    deal,
    DICTIONARY,
    DIFFICULTIES,
    EMPTY_TALLY,
    guess,
    keyState,
    MAX_MISSES,
    misses,
    newRound,
    otherSeat,
    outcome,
    score,
    SEAT_NAMES,
    slots,
    spokenWord,
    statusText,
    tallyText,
    toLetter,
    type Difficulty,
    type Rng,
    type Round,
    type Seat,
    type Tally,
  } from './game'
  import {
    back,
    chooseSide,
    EMPTY_SETUP,
    seatOf,
    stepFor,
    tossWinnerSeat,
    type HangmanSetup,
  } from './flow'
  import { flipCoin, tossWinner, type Coin, type Mode } from '../shared/setup'
  import { router } from '../../lib/router.svelte'

  /** Injectable so tests can fix the toss and the dealt words. */
  let { rng = Math.random }: { rng?: Rng } = $props()

  let setup = $state<HangmanSetup>({ ...EMPTY_SETUP })
  let tally = $state<Tally>(EMPTY_TALLY)

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** Words not yet dealt this pass, per level; kept for the whole visit. */
  let bags: Partial<Record<Difficulty, string[]>> = {}

  let round = $state<Round | null>(null)

  /** Two players only: who set the current word. `null` in a solo round. */
  let setter = $state<Seat | null>(null)

  /**
   * Two players only: the word entry and pass-the-device screens come between
   * rounds. A solo round goes straight to `play`.
   */
  let phase = $state<'enter' | 'pass' | 'play'>('play')

  let draft = $state('')
  let draftCategory = $state('')
  let entryError = $state('')

  let keyboard = $state<HTMLElement | null>(null)

  const step = $derived(stepFor(setup))
  const solo = $derived(setup.mode === 'pvc')
  const playing = $derived(
    step === 'play' && phase === 'play' && round !== null,
  )
  const result = $derived(round ? outcome(round) : null)
  const over = $derived(result !== null)
  const missed = $derived(round ? misses(round) : [])
  const guesser = $derived(setter ? otherSeat(setter) : null)

  const tossWinnerLabel = $derived(
    pendingToss
      ? SEAT_NAMES[seatOf(tossWinner(pendingToss.call, pendingToss.flip))]
      : '',
  )

  const sideChooser = $derived.by(() => {
    const seat = tossWinnerSeat(setup)
    return seat ? SEAT_NAMES[seat] : ''
  })

  function choose(mode: Mode) {
    setup = { ...setup, mode }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
    tally = EMPTY_TALLY
    dealSolo(difficulty)
  }

  function dealSolo(level: Difficulty) {
    const { entry, bag } = deal(bags[level] ?? [], level, rng)
    bags[level] = bag
    setter = null
    phase = 'play'
    round = newRound(entry.word, entry.category)
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin(rng) }
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    setup = { ...setup, call: pendingToss.call, flip: pendingToss.flip }
    pendingToss = null
  }

  function pickSide(choice: 'set' | 'guess') {
    setup = chooseSide(setup, choice)
    tally = EMPTY_TALLY
    startEntry(setup.firstSetter ?? 'p1')
  }

  function startEntry(seat: Seat) {
    setter = seat
    round = null
    phase = 'enter'
    draft = ''
    draftCategory = ''
    entryError = ''
  }

  function submitWord(event: SubmitEvent) {
    event.preventDefault()
    const check = checkWord(draft)
    if (!check.ok) {
      entryError = check.error
      return
    }
    round = newRound(check.word, draftCategory || null)
    // Cleared at once, so the word is never on screen again once accepted.
    draft = ''
    entryError = ''
    phase = 'pass'
  }

  async function ready() {
    phase = 'play'
    await tick()
    keyboard?.querySelector('button')?.focus()
  }

  function goBack() {
    // Clear any un-acknowledged toss first, so Back from the result panel
    // returns to the call rather than skipping the screen entirely.
    if (pendingToss) {
      pendingToss = null
      return
    }
    // From the pass screen, back to an empty word entry -- never to the
    // accepted word.
    if (step === 'play' && phase === 'pass') {
      startEntry(setter ?? 'p1')
      return
    }
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    // Changing the setup starts the tally afresh.
    setup = previous
    round = null
    setter = null
    phase = 'play'
    tally = EMPTY_TALLY
  }

  function press(key: string) {
    if (!round || !playing) return
    const next = guess(round, key)
    if (next === round) return // not a fresh letter, or the round is over
    round = next
    // Count the round the moment it ends, exactly once: `guess` refuses every
    // key after that.
    const ended = outcome(next)
    if (ended) tally = score(tally, ended, setter)
  }

  function onKeydown(event: KeyboardEvent) {
    if (!playing || event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target as HTMLElement | null
    if (target?.closest('input, select, textarea')) return
    const letter = toLetter(event.key)
    if (letter === null) return
    event.preventDefault()
    press(letter)
  }

  function playAgain() {
    if (!over) return
    if (solo && setup.difficulty) dealSolo(setup.difficulty)
    // Taking turns to set is the point of playing as two: the last guesser
    // sets the next word.
    else startEntry(guesser ?? 'p1')
  }

  function keyLabel(letter: string): string {
    if (!round) return letter
    const state = keyState(round, letter)
    if (state === 'right') return `${letter}, in the word`
    if (state === 'wrong') return `${letter}, not in the word`
    return letter
  }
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
        <!-- Named by the level alone; the blurb is its description, so a
             screen reader announces the two separately. -->
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby={`hangman-blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`hangman-blurb-${level.id}`}
            >{level.blurb}</span
          >
        </button>
      {/each}
    </div>
  {:else if step === 'toss'}
    {#if pendingToss}
      <h2>Coin toss</h2>
      <p class="toss-result" aria-live="polite">
        You called {pendingToss.call}. It was
        <strong>{pendingToss.flip}</strong>.<br />
        {tossWinnerLabel} chooses who sets the first word.
      </p>
      <div class="choices">
        <button onclick={acknowledgeToss}>Continue</button>
      </div>
    {:else}
      <h2>Player 1, call the coin</h2>
      <div class="choices">
        <button onclick={() => call('heads')}>Heads</button>
        <button onclick={() => call('tails')}>Tails</button>
      </div>
    {/if}
  {:else if step === 'side'}
    <h2>{sideChooser}, set the first word or guess it?</h2>
    <div class="choices">
      <button onclick={() => pickSide('set')}>Set the first word</button>
      <button onclick={() => pickSide('guess')}>Guess the first word</button>
    </div>
  {:else if phase === 'enter' && setter}
    <h2>
      {SEAT_NAMES[setter]}, choose a secret word for {SEAT_NAMES[
        otherSeat(setter)
      ]}
    </h2>
    <p class="note">{SEAT_NAMES[otherSeat(setter)]}, look away!</p>
    <form class="entry" onsubmit={submitWord}>
      <label>
        <span>Secret word</span>
        <input
          type="password"
          bind:value={draft}
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          maxlength="40"
        />
      </label>
      <label>
        <span>Category</span>
        <select bind:value={draftCategory}>
          <option value="">No category</option>
          {#each CATEGORIES as category (category)}
            <option value={category}>{category}</option>
          {/each}
        </select>
      </label>
      <p class="error" role="alert">{entryError}</p>
      <div class="choices">
        <button type="submit">Set Word</button>
      </div>
    </form>
    <p class="note">
      3 to 12 letters, A to Z, from the game's word list of {DICTIONARY.size} words.
    </p>
  {:else if phase === 'pass' && guesser}
    <h2>Hand the device to {SEAT_NAMES[guesser]}</h2>
    <p class="note">The word stays hidden. Press Ready to start guessing.</p>
    <div class="choices">
      <button onclick={ready}>Ready</button>
    </div>
  {:else if round}
    <div class="play">
      <p class="status" aria-live="polite">{statusText(round, setter)}</p>
      <p class="tally">{tallyText(tally, solo)}</p>
      <p class="category">
        {round.category ? `Category: ${round.category}` : 'No category'}
      </p>

      <svg
        class="figure"
        viewBox="0 0 120 140"
        role="img"
        aria-label={`Drawing: ${missed.length} of ${MAX_MISSES} parts`}
      >
        <!-- The frame is there from the start; it is not one of the parts. -->
        <g class="frame">
          <line x1="8" y1="132" x2="70" y2="132" />
          <line x1="28" y1="132" x2="28" y2="8" />
          <line x1="28" y1="8" x2="84" y2="8" />
          <line x1="84" y1="8" x2="84" y2="26" />
        </g>
        <g class="parts">
          {#if missed.length > 0}<circle cx="84" cy="38" r="12" />{/if}
          {#if missed.length > 1}<line x1="84" y1="50" x2="84" y2="90" />{/if}
          {#if missed.length > 2}<line x1="84" y1="60" x2="68" y2="78" />{/if}
          {#if missed.length > 3}<line x1="84" y1="60" x2="100" y2="78" />{/if}
          {#if missed.length > 4}<line x1="84" y1="90" x2="70" y2="116" />{/if}
          {#if missed.length > 5}<line x1="84" y1="90" x2="98" y2="116" />{/if}
        </g>
      </svg>

      <p class="misses">
        {missed.length
          ? `Wrong guesses (${missed.length} of ${MAX_MISSES}): ${missed.join(', ')}`
          : `Wrong guesses: none yet (0 of ${MAX_MISSES})`}
      </p>

      <!-- One row of equal slots, never wrapped: a wrapped word would hide its
           own length. Both grid axes are explicit so a slot doesn't grow the
           moment its letter lands. -->
      <div
        class="word"
        role="img"
        aria-label={spokenWord(round)}
        style:--letters={round.word.length}
      >
        {#each slots(round) as slot, index (index)}
          <span
            class="slot"
            class:missed={slot.kind === 'missed'}
            aria-hidden="true">{slot.kind === 'blank' ? '' : slot.letter}</span
          >
        {/each}
      </div>

      <div class="keys" role="group" aria-label="Letters" bind:this={keyboard}>
        {#each ALPHABET as letter (letter)}
          {@const state = keyState(round, letter)}
          <button
            class="key"
            class:right={state === 'right'}
            class:wrong={state === 'wrong'}
            aria-label={keyLabel(letter)}
            aria-disabled={state !== 'unused' || over}
            onclick={() => press(letter)}
          >
            {letter}{#if state === 'right'}<span class="tick" aria-hidden="true"
                >✓</span
              >{/if}
          </button>
        {/each}
      </div>

      <!-- Always rendered, only hidden, so the row keeps its space and the
           keyboard never jumps as the player reads the result. `inert` keeps
           the hidden buttons out of the focus order and the accessibility
           tree. -->
      <div class="choices row endgame" class:hidden={!over} inert={!over}>
        <button onclick={playAgain}>Play Again</button>
        <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
      </div>
    </div>
  {/if}

  {#if step !== 'play' || phase !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* The playing surface draws from the --game-* set; the pre-game screens are
     chrome, so their buttons stay on the shell tokens. */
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
    text-align: center;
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

  .entry {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
    width: min(90vw, 420px);
  }

  .entry label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--text);
  }

  .entry input,
  .entry select {
    padding: 8px;
    border: 1px solid var(--border);
    background: var(--game-bg);
    color: var(--game-text);
    font-size: 1.125rem;
  }

  .error {
    margin: 0;
    min-height: 1.3em;
    color: var(--game-x);
  }

  /* The playing column, shared by the drawing, the word and the keyboard.
     There is no square board, so the shared rule's height term is left out:
     every height in the column is set on its own (the drawing gives way
     first), and capping the width by the height as well would only narrow the
     keys -- at 400x600 it made the column 330px, too narrow for the two
     160px end-of-round buttons, which wrapped onto a second row and pushed the
     screen into scrolling. This gives the doc's 360px column (keys about 46px
     wide) at the minimum, and the 420px cap from about 470px wide up. */
  .play {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
    width: min(90vw, 420px);
  }

  .status,
  .tally,
  .category,
  .misses {
    margin: 0;
    text-align: center;
  }

  /* Two lines reserved, so a status that wraps doesn't push the keyboard. */
  .status {
    font-size: 1rem;
    min-height: 2.6em;
  }

  .tally,
  .category,
  .misses {
    font-size: 0.9375rem;
    color: var(--text-muted);
  }

  /* The one thing that gives way first: whatever height is left after the
     fixed parts, between a small but legible figure and 200px. The 500px is
     everything else on the screen at the 400x600 minimum -- header, status,
     tally, category, count, word, four key rows, the end-of-round row and the
     gaps -- so the figure is 100px there and 200px in the default window. */
  .figure {
    display: block;
    align-self: center;
    height: clamp(80px, calc(100vh - 500px), 200px);
    aspect-ratio: 120 / 140;
  }

  .figure line,
  .figure circle {
    fill: none;
    stroke-width: 4;
    stroke-linecap: round;
  }

  .frame {
    stroke: var(--game-grid);
  }

  .parts {
    stroke: var(--game-x);
  }

  .word {
    display: grid;
    grid-template-columns: repeat(var(--letters), minmax(0, 1fr));
    grid-template-rows: 2.25rem;
    gap: 4px;
    align-self: center;
    /* Shorter words get wider slots, up to a cap, so a 3-letter word doesn't
       stretch across the screen. */
    width: min(100%, calc(var(--letters) * 44px));
  }

  .slot {
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border-bottom: 3px solid var(--game-grid);
    font-size: 1.25rem;
    font-weight: 600;
    line-height: 1;
  }

  /* Letters the guesser never found, set apart by shape as well as colour. */
  .slot.missed {
    font-style: italic;
    color: var(--game-x);
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }

  /* 7 x 4, alphabetical, every row and column fixed and equal. */
  .keys {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-template-rows: repeat(4, clamp(36px, 5.5vh, 48px));
    gap: 4px;
  }

  .key {
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 1px;
    padding: 0;
    border: 1px solid var(--game-grid);
    background: var(--game-bg);
    color: var(--game-text);
    font-size: 1.125rem;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .key:hover:not([aria-disabled='true']) {
      background: color-mix(in srgb, var(--game-grid) 12%, var(--game-bg));
    }
  }

  .key[aria-disabled='true'] {
    cursor: default;
  }

  /* Right letters carry a tick as well as a tint; wrong ones are struck
     through. Both tints are the key's own colour mixed, never a fade, so they
     read the same over either palette. */
  .key.right {
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    border-color: var(--game-o);
  }

  .key.wrong {
    background: color-mix(in srgb, var(--game-grid) 18%, var(--game-bg));
    color: color-mix(in srgb, var(--game-text) 65%, var(--game-bg));
    text-decoration: line-through;
    text-decoration-thickness: 2px;
  }

  .tick {
    font-size: 0.75em;
    color: var(--game-o);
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
    .key,
    .choices button {
      transition: none;
    }
  }
</style>
