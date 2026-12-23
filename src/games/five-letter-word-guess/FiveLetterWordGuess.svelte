<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import type { Stat } from '../shared/hud/stat'
  import Board from './Board.svelte'
  import {
    backspace,
    isOver,
    newGame,
    pickAnswer,
    RULES,
    statusParts,
    guessNumber,
    MAX_GUESSES,
    submit,
    typeLetter,
    type Game,
    type Rng,
    type Rules,
  } from './game'
  import { guessText } from './history'
  import { keyForEvent } from './keys'

  // Injectable so the component test can know the answer it is given. The
  // game host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  const history = createHistory()

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. The rules choice is the whole
  // setup, and it cannot change mid-puzzle -- there is no control for it here.
  let game = $state<Game | null>(null)

  let gridEl = $state<HTMLElement>()
  let playAgainButton = $state<HTMLButtonElement>()

  const over = $derived(game !== null && isOver(game))
  const parts = $derived(game && statusParts(game))
  const stats = $derived<Stat[]>(
    game
      ? [
          {
            label: 'Guess',
            // Once the puzzle is over, the guess that ended it.
            value: over ? game.guesses.length : guessNumber(game),
            unit: `of ${MAX_GUESSES}`,
          },
        ]
      : [],
  )

  function start(rules: Rules) {
    game = newGame(pickAnswer(rng), rules)
    history.start()
  }

  function playAgain() {
    if (!game) return
    // Same rules; a new answer, never the one just played.
    game = newGame(pickAnswer(rng, game.answer), game.rules)
    history.start()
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
      const next = submit(game)
      if (next.guesses.length > game.guesses.length) {
        history.add('move', guessText(next.guesses[next.guesses.length - 1]))
        // The answer is in this line, so not before the puzzle is over.
        if (isOver(next)) history.add('result', statusParts(next).note)
      }
      game = next
      if (game.refusal !== null && game.refusal === before) reannounce()
    } else if (key === 'back') game = backspace(game)
    else game = typeLetter(game, key)
  }

  function onkeydown(event: KeyboardEvent) {
    if (!game) return
    const key = keyForEvent(event)
    if (key) press(key)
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
    <Board
      {game}
      status={hush ? '' : (parts ?? '')}
      {stats}
      {history}
      onpress={press}
      bind:gridEl
    >
      {#snippet endgame()}
        <!-- Always rendered, only hidden, so the row keeps its space in the
         column and nothing shifts when the puzzle ends. `inert` keeps the
         hidden buttons out of the focus order and the accessibility tree. -->
        <div class="endgame" class:hidden={!over} inert={!over}>
          <button bind:this={playAgainButton} onclick={playAgain}
            >Play Again</button
          >
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </Board>
  {/if}
</div>

<style>
  /* Same shape as the other games' screens. The grid and keyboard take the
     --game-* set; the buttons around them stay on the shell roles. */
  .game {
    /* The keyboard's width, which the end-game row matches. */
    --keyboard-width: min(90vw, 420px);
    display: flex;
    flex-direction: column;
    align-items: center;
    --hud-gap: 8px;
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
    .choices button,
    .endgame button {
      transition: none;
    }
  }
</style>
