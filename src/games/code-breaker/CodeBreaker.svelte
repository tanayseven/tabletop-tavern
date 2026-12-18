<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import CodeBoard from './CodeBoard.svelte'
  import {
    DIFFICULTIES,
    type Colour,
    type PuzzleDifficulty,
    type Rng,
  } from './code'
  import {
    colourForKey,
    deleteLast,
    describeRow,
    emptySlot,
    isOver,
    newGame,
    press,
    statusText,
    submit,
    type Game,
  } from './game'

  // Injectable so the component test can know the code it is given. The game
  // host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. Difficulty is the whole setup.
  let game = $state<Game | null>(null)

  let boardEl = $state<HTMLElement>()
  let playAgainButton = $state<HTMLButtonElement>()

  const over = $derived(game !== null && isOver(game))
  const status = $derived(game ? statusText(game) : '')

  /** Read out once per submitted guess, separately from the status line. */
  const announcement = $derived.by(() => {
    const last = game?.rows.at(-1)
    return game && last ? describeRow(last, game.rows.length) : ''
  })

  function start(level: PuzzleDifficulty) {
    game = newGame(level, rng)
    // The difficulty button just unmounted under the focus; give it to the
    // board, where the number keys are meant to be pressed.
    tick().then(() => boardEl?.focus())
  }

  function playAgain() {
    if (!game) return
    start(game.difficulty)
  }

  function pick(colour: Colour) {
    if (game) game = press(game, colour)
  }

  function remove() {
    if (game) game = deleteLast(game)
  }

  function clearSlot(index: number) {
    if (game) game = emptySlot(game, index)
  }

  function send() {
    if (game) game = submit(game)
  }

  function onkeydown(event: KeyboardEvent) {
    if (!game || event.ctrlKey || event.metaKey || event.altKey) return

    const colour = colourForKey(game, event.key)
    if (colour !== null) {
      pick(colour)
      return
    }

    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      remove()
      return
    }

    if (event.key === 'Enter') {
      // A focused button already turns Enter into its own click; submitting
      // as well would press two things at once.
      if (event.target instanceof HTMLButtonElement) return
      event.preventDefault()
      send()
    }
  }

  // Hand focus to Play Again the moment the game ends: the palette the player
  // was using has just become inert, which would otherwise drop focus to the
  // page.
  $effect(() => {
    if (!over) return
    tick().then(() => playAgainButton?.focus())
  })
</script>

<svelte:window {onkeydown} />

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
          aria-describedby={`code-breaker-blurb-${level.id}`}
          onclick={() => start(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`code-breaker-blurb-${level.id}`}
            >{level.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <p class="status" aria-live="polite">{status}</p>
    <p class="sr-only" aria-live="polite">{announcement}</p>

    <CodeBoard
      {game}
      bind:boardEl
      onpick={pick}
      onremove={remove}
      onclear={clearSlot}
      onsend={send}
    >
      {#snippet endgame()}
        <button
          class="endgame-button"
          bind:this={playAgainButton}
          onclick={playAgain}>Play Again</button
        >
        <button class="endgame-button" onclick={() => router.navigate('/menu')}
          >Back to Menu</button
        >
      {/snippet}
    </CodeBoard>
  {/if}
</div>

<style>
  /* Same shape as the other games' screens. The board (CodeBoard.svelte)
     takes the --game-* set; the buttons around it stay on the shell roles. */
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

  .choices {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
    max-width: 420px;
  }

  .choices button,
  .endgame-button {
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button {
    width: 100%;
  }

  .choices button:active,
  .endgame-button:active {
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
    font-size: var(--fs-button);
    min-height: 1.3em;
    text-align: center;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  .endgame-button {
    flex: 1;
    min-width: 0;
    padding: 8px;
    font-size: 1.125rem;
  }

  @media (hover: hover) and (pointer: fine) {
    .choices button:hover,
    .endgame-button:hover {
      background: var(--btn-hover);
    }

    .back:hover {
      color: var(--text);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .endgame-button {
      transition: none;
    }
  }
</style>
