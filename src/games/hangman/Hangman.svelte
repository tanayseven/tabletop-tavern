<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import { tick } from 'svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { describeGuess } from './history'
  import type { Stat } from '../shared/hud/stat'
  import Gallows from './Gallows.svelte'
  import LetterKeys from './LetterKeys.svelte'
  import WordSlots from './WordSlots.svelte'
  import {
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
  const history = createHistory()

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

  const stats = $derived<Stat[]>([
    ...(solo
      ? [
          {
            label: 'Solved',
            value: tally.solved,
            unit: `of ${tally.played}`,
            pulse: true,
          },
        ]
      : (['p1', 'p2'] as const).map((seat) => ({
          label: SEAT_NAMES[seat],
          value: tally[seat],
          unit: tally[seat] === 1 ? 'point' : 'points',
          active: !over && guesser === seat,
          pulse: true,
        }))),
    { label: 'Wrong', value: missed.length, unit: `of ${MAX_MISSES}` },
  ])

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
    history.start()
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
    history.start()
    if (setter) history.add('note', `${SEAT_NAMES[setter]} set the word`)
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
    history.add(
      'move',
      describeGuess(next, key),
      guesser
        ? {
            name: SEAT_NAMES[guesser],
            side: guesser === 'p1' ? 'left' : 'right',
          }
        : undefined,
    )
    // Count the round the moment it ends, exactly once: `guess` refuses every
    // key after that.
    const ended = outcome(next)
    if (!ended) return
    tally = score(tally, ended, setter)
    // The status line gives the word away at this point, and not before.
    history.add('result', statusText(next, setter).replace(/\.$/, ''))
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
</script>

<svelte:window onkeydown={onKeydown} />

<div class="game">
  {#if step === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => choose('pvp')}
        ><ModeIcon mode="pvp" />Player vs Player</button
      >
      <button onclick={() => choose('pvc')}
        ><ModeIcon mode="pvc" />Player vs Computer</button
      >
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
    <CoinToss
      toss={pendingToss}
      prompt="Player 1, call the coin"
      outcome={`${tossWinnerLabel} chooses who sets the first word.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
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
    {@const current = round}
    <HudLayout {stats} {history} boardWidth="min(90vw, 420px)">
      {#snippet above()}
        <p class="status" aria-live="polite">{statusText(current, setter)}</p>
        <p class="category">
          {current.category ? `Category: ${current.category}` : 'No category'}
        </p>
      {/snippet}
      {#snippet surface()}
        <div class="play">
          <Gallows misses={missed.length} />

          <p class="misses">
            {missed.length
              ? `Wrong guesses: ${missed.join(', ')}`
              : 'Wrong guesses: none yet'}
          </p>
          <WordSlots slots={slots(current)} label={spokenWord(current)} />

          <LetterKeys
            stateOf={(letter) => keyState(current, letter)}
            locked={over}
            onpress={press}
            bind:keyboard
          />
        </div>
      {/snippet}
      {#snippet below()}
        <!-- Always rendered, only hidden, so the row keeps its space and the
           keyboard never jumps as the player reads the result. `inert` keeps
           the hidden buttons out of the focus order and the accessibility
           tree. -->
        <div class="choices row endgame" class:hidden={!over} inert={!over}>
          <button onclick={playAgain}>Play Again</button>
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}

  {#if step !== 'play' || phase !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* The playing surface draws from the --game-* set; the pre-game screens are
     chrome, so their buttons stay on the shell tokens. */
  .game {
    --hud-gap: 5px;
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

  .category,
  .misses {
    font-size: 0.9375rem;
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

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
