<script module lang="ts">
  import type { Decks } from './library'

  /**
   * Which puzzles this session has dealt, per level. Module scope rather than
   * component state, because the component is unmounted whenever the player
   * leaves -- and a puzzle abandoned that way still counts as seen, so coming
   * straight back must offer a different one. A reload starts a new session.
   */
  let decks: Decks = {}

  /** For tests: forget what this session has seen. */
  export function resetSession() {
    decks = {}
  }
</script>

<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import type { Rng } from '../shared/difficulty'
  import { createHistory } from '../shared/hud/history.svelte'
  import CrosswordPlay from './CrosswordPlay.svelte'
  import {
    apply,
    clickSquare,
    emptyCount,
    isSolved,
    newGame,
    selectAnswer,
    statusText,
    type Action,
    type Game,
  } from './game'
  import { analyse, DIFFICULTIES, type Level } from './grid'
  import { filledIn } from './history'
  import { deal } from './library'

  // Injectable so the component test can know the puzzle it is given. The
  // game host renders this with no props, which is the real game.
  let { rng = Math.random }: { rng?: Rng } = $props()

  const history = createHistory()

  // No mode, toss or mark: a solo puzzle has nobody to toss against, so this
  // game does not use the shared setup flow. Difficulty is the whole setup.
  let level = $state<Level | null>(null)
  let game = $state<Game | null>(null)

  let play = $state<ReturnType<typeof CrosswordPlay>>()
  let newPuzzleButton = $state<HTMLButtonElement>()

  const solved = $derived(game !== null && isSolved(game))
  const status = $derived(game ? statusText(game) : '')

  function start(chosen: Level) {
    level = chosen
    const dealt = deal(decks, chosen, rng)
    decks = dealt.decks
    game = newGame(analyse(dealt.spec))
    history.start()
  }

  function act(action: Action) {
    if (!game) return
    const next = apply(game, action)
    for (const text of filledIn(game, next)) history.add('move', text)
    if (isSolved(next) && !solved) history.add('result', statusText(next))
    game = next
  }

  async function newPuzzle() {
    if (!level) return
    start(level)
    // New Puzzle is about to go inert under the focus, which would drop it on
    // the page. Put it on the square the new puzzle starts on instead.
    await tick()
    play?.focusSelected()
  }

  // Hand focus to New Puzzle the moment the puzzle is solved: the keys the
  // player was using have just become inert, which would otherwise drop focus
  // to the page.
  $effect(() => {
    if (!solved) return
    tick().then(() => newPuzzleButton?.focus())
  })
</script>

<div class="game">
  {#if game === null}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as option (option.id)}
        <!-- Labelled with the name alone; the blurb is the description, so a
             screen reader announces the two separately. -->
        <button
          class="wide"
          aria-label={option.label}
          aria-describedby={`crossword-blurb-${option.id}`}
          onclick={() => start(option.id)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id={`crossword-blurb-${option.id}`}
            >{option.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <CrosswordPlay
      bind:this={play}
      {game}
      {status}
      {solved}
      stats={[{ label: 'Squares left', value: emptyCount(game) }]}
      {history}
      onaction={act}
      onclick={(cell) => game && (game = clickSquare(game, cell))}
      onclue={(index) => game && (game = selectAnswer(game, index))}
    >
      {#snippet endgame()}
        <div class="endgame" class:hidden={!solved} inert={!solved}>
          <button bind:this={newPuzzleButton} onclick={newPuzzle}
            >New Puzzle</button
          >
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </CrosswordPlay>
  {/if}
</div>

<style>
  /* Same shape as the other puzzle screens. The grid takes the --game-* set;
     the buttons around it stay on the shell roles. */
  .game {
    /* The one sizing rule every square board in the app shares: 420px in the
       default window, about 330px at the 400x600 minimum. Squares come out at
       84, 60 and 46px there (66, 47 and 36px at the minimum). */
    --hud-gap: 4px;
    --board-size: min(90vw, 55vh, 420px);
    /* A little wider than the grid, as the doc asks: keys about 33px wide at
       the minimum window and about 40px in the default one. */
    --keys-width: min(100%, calc(var(--board-size) + 24px));
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Tighter than the other games: status, clue bar, grid and keys must all
       fit a 600px-tall window before anything scrolls. At 400x600 the stage
       has 496px for them; the grid alone takes 330. */
    gap: 4px;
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

  .endgame {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .endgame button {
    flex: 1;
    min-width: 0;
    padding: 12px 8px;
    font-size: 1.125rem;
  }

  .hidden {
    visibility: hidden;
  }

  @media (hover: hover) and (pointer: fine) {
    .choices button:hover,
    .endgame button:hover {
      background: var(--btn-hover);
    }

    .back:hover {
      color: var(--text);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .endgame button {
      transition: none;
    }
  }
</style>
