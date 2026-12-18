<!--
  Hangman's online screen. Everything comes from the host's view, and every
  key is a request the host may refuse. A guesser's view never carries the
  word, so this screen can't show it before the round ends.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import Gallows from './Gallows.svelte'
  import LetterKeys from './LetterKeys.svelte'
  import WordSlots from './WordSlots.svelte'
  import {
    CATEGORIES,
    checkWord,
    DICTIONARY,
    MAX_MISSES,
    toLetter,
    type KeyState,
  } from './game'
  import type { OnlineView } from './net'

  let { view, you, players, act }: OnlineProps<OnlineView> = $props()

  let draft = $state('')
  let draftCategory = $state('')
  let entryError = $state('')

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? 'Player')

  const setting = $derived(view.phase === 'set')
  const over = $derived(view.phase === 'over')
  const amSetter = $derived(you !== null && you === view.setter)
  const myTurn = $derived(
    you !== null && view.phase === 'guess' && view.guesser === you,
  )
  const left = $derived(MAX_MISSES - view.misses.length)
  const guessers = $derived(
    players.map((_, i) => i).filter((i) => i !== view.setter),
  )

  const statusText = $derived.by(() => {
    if (view.phase === 'set') {
      return amSetter
        ? 'Choose a secret word for the others to guess.'
        : `${nameOf(view.setter)} is choosing a word…`
    }
    const word = view.word ?? ''
    if (view.outcome === 'won') {
      const who = guessers.map(nameOf).join(' and ')
      return `${who} solved it! The word was ${word}.`
    }
    if (view.outcome === 'lost') {
      return `Out of guesses. The word was ${word}. Point to ${nameOf(view.setter)}.`
    }
    const tail = `${left} wrong ${left === 1 ? 'guess' : 'guesses'} left`
    if (myTurn) return `Your turn: guess a letter — ${tail}.`
    return `${nameOf(view.guesser ?? 0)} is guessing — ${tail}.`
  })

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived.by(() => {
    if (over) return null
    const player = setting ? view.setter : view.guesser
    const p = player === null ? undefined : players[player]
    return p && p.kind === 'member' && !p.connected ? p : null
  })

  const scoreText = $derived(
    players.map((_, i) => `${nameOf(i)}: ${view.scores[i] ?? 0}`).join(' · '),
  )

  function stateOf(letter: string): KeyState {
    return view.keys[letter] ?? 'unused'
  }

  function press(letter: string) {
    if (!myTurn || stateOf(letter) !== 'unused') return
    act({ type: 'guess', letter })
  }

  function submitWord(event: SubmitEvent) {
    event.preventDefault()
    const check = checkWord(draft)
    if (!check.ok) {
      entryError = check.error
      return
    }
    act({ type: 'word', word: check.word, category: draftCategory || null })
    draft = ''
    entryError = ''
  }

  function onKeydown(event: KeyboardEvent) {
    if (!myTurn || event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target as HTMLElement | null
    if (target?.closest('input, select, textarea')) return
    const letter = toLetter(event.key)
    if (letter === null) return
    event.preventDefault()
    press(letter)
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="game">
  <p class="status" aria-live="polite">{statusText}</p>
  <p class="tally">{scoreText}</p>

  {#if setting}
    {#if amSetter}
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
    {:else}
      <Gallows misses={0} />
    {/if}
  {:else if view.slots && view.spoken}
    <div class="play">
      <p class="category">
        {view.category ? `Category: ${view.category}` : 'No category'}
      </p>
      {#if amSetter && !over}
        <p class="category">Your word: {view.word}</p>
      {/if}

      <Gallows misses={view.misses.length} />

      <p class="misses">
        {view.misses.length
          ? `Wrong guesses (${view.misses.length} of ${MAX_MISSES}): ${view.misses.join(', ')}`
          : `Wrong guesses: none yet (0 of ${MAX_MISSES})`}
      </p>

      <WordSlots slots={view.slots} label={view.spoken} />

      <LetterKeys {stateOf} locked={!myTurn} onpress={press} />
    </div>
  {/if}

  <p class="note" class:hidden={!waitingOn} aria-live="polite">
    Waiting for {waitingOn?.name ?? 'them'} to reconnect…
  </p>

  <!-- Always rendered and only hidden, so finishing a round doesn't shift the
       keyboard (see CLAUDE.md's layout traps). -->
  <div
    class="choices row endgame"
    class:hidden={!over || you === null}
    inert={!over || you === null}
  >
    <button onclick={() => act({ type: 'again' })}>Play Again</button>
  </div>
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  .status,
  .tally,
  .category,
  .misses,
  .note {
    margin: 0;
    text-align: center;
  }

  /* Two lines reserved, so a status that wraps doesn't push the keyboard. */
  .status {
    font-size: 1rem;
    min-height: 2.6em;
    max-width: 420px;
  }

  .tally,
  .category,
  .misses,
  .note {
    font-size: 0.9375rem;
    color: var(--text-muted);
  }

  .play {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
    width: min(90vw, 420px);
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

  .choices button:hover {
    background: var(--btn-hover);
  }

  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
