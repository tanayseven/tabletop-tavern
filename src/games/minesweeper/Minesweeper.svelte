<script lang="ts">
  import BoardGrid from './BoardGrid.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { changeText } from './history'
  import {
    isOver,
    LEVELS,
    levelOf,
    minesRemaining,
    newGame,
    tap,
    timerSeconds,
    toggleFlag,
    viewOf,
    type Game,
    type Level,
    type TapMode,
  } from './game'
  import { plural } from '../shared/text'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'

  /**
   * Injectable so tests can know where the mines will land. The host never
   * passes it.
   */
  let { rng = Math.random }: { rng?: Rng } = $props()

  // This game has no opponent, so none of the shared setup flow (mode, toss,
  // mark) applies: the only pre-game screen is the board size.
  let level = $state<Level | null>(null)
  let game = $state<Game>(newGame(LEVELS[0]))
  let mode = $state<TapMode>('reveal')
  const history = createHistory()

  let startedAt = $state<number | null>(null)
  let endedAt = $state<number | null>(null)
  let now = $state(0)

  /** The board's one Tab stop: the cell the arrow keys move from. */
  let focusIndex = $state(0)

  const over = $derived(isOver(game))
  const views = $derived(
    Array.from(game.revealed, (_, index) => viewOf(game, index)),
  )
  const remaining = $derived(minesRemaining(game))
  const seconds = $derived(
    startedAt === null ? 0 : timerSeconds((endedAt ?? now) - startedAt),
  )

  const stats = $derived([
    { label: 'Mines', value: remaining },
    { label: 'Time', value: seconds },
  ])

  const statusText = $derived.by(() => {
    if (game.status === 'won') return `Cleared in ${seconds} seconds — you win!`
    if (game.status === 'lost') return 'A mine went off. Game over.'
    if (game.status === 'ready') {
      return mode === 'flag'
        ? 'Flag mode: tapping a cell flags it. Your first reveal is safe.'
        : 'Reveal any cell to start — the first one is always safe.'
    }
    return mode === 'flag'
      ? 'Flag mode: tapping a hidden cell flags it.'
      : 'Reveal mode: tapping a hidden cell reveals it.'
  })

  function start(id: Level) {
    level = id
    deal()
  }

  /** A fresh board on the same difficulty: Restart and Play Again both. */
  function deal() {
    game = newGame(levelOf(level ?? 'beginner'))
    startedAt = null
    endedAt = null
    focusIndex = 0
    history.start()
  }

  /** Every change to the board goes through here, so the timer follows it. */
  function commit(next: Game, index: number) {
    if (next === game) return
    const stamp = Date.now()
    if (game.status === 'ready' && next.status !== 'ready') {
      startedAt = stamp
      now = stamp
    }
    if (isOver(next)) endedAt = stamp
    history.add('move', changeText(game, next, index))
    game = next
    if (next.status === 'won') {
      history.add('result', `Cleared in ${plural(seconds, 'second')}`)
    } else if (next.status === 'lost') {
      history.add('result', 'Game over')
    }
  }

  // Tick while a game is running. Only the displayed second matters, so a
  // quarter-second poll is plenty and never drifts a whole second behind.
  $effect(() => {
    if (startedAt === null || over) return
    const timer = setInterval(() => (now = Date.now()), 250)
    return () => clearInterval(timer)
  })

  function act(index: number) {
    commit(tap(game, index, mode, rng), index)
  }

  function flag(index: number) {
    commit(toggleFlag(game, index), index)
  }
</script>

<div class="game">
  {#if level === null}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each LEVELS as option (option.id)}
        <button
          class="wide"
          aria-label={option.label}
          aria-describedby={`minesweeper-${option.id}-blurb`}
          onclick={() => start(option.id)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id={`minesweeper-${option.id}-blurb`}
            >{option.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <HudLayout {stats} {history}>
      {#snippet above()}
        <p class="status" aria-live="polite">{statusText}</p>
      {/snippet}
      {#snippet actions()}
        <button
          class="tool mode"
          aria-pressed={mode === 'flag'}
          onclick={() => (mode = mode === 'flag' ? 'reveal' : 'flag')}
          >⚑ Flag mode</button
        >
        <button class="tool" onclick={deal}>Restart</button>
      {/snippet}
      {#snippet surface()}
        <BoardGrid
          width={game.width}
          height={game.height}
          {views}
          bind:focusIndex
          ontap={act}
          onflag={flag}
        />
      {/snippet}
      {#snippet below()}
        <!-- Always rendered, only hidden, so the row keeps its space in the column
         and the board doesn't move when the game ends. `inert` keeps the hidden
         buttons out of the focus order and the accessibility tree. -->
        <div class="choices row endgame" class:hidden={!over} inert={!over}>
          <button onclick={deal}>Play Again</button>
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe screens; see TicTacToe.svelte for why the
     pre-game screen stays on the shell tokens while the board takes the
     --game-* set. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    /* A step tighter than the Tic Tac Toe screens: this column has a toolbar
       row theirs doesn't, and at the 400x600 minimum the full gap would push
       the endgame row off the bottom. */
    gap: var(--pad-btn);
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

  .choices.row {
    flex-direction: row;
    justify-content: center;
    flex-wrap: wrap;
  }

  .choices button,
  .tool {
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button {
    width: 100%;
    padding: var(--pad-btn);
    font-size: var(--fs-button);
  }

  .choices.row button {
    width: auto;
    min-width: 160px;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover,
  .tool:hover {
    background: var(--btn-hover);
  }

  .choices button:active,
  .tool:active {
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

  .status {
    margin: 0;
    font-size: var(--fs-button);
    /* Two lines reserved: the longest messages wrap at the smallest window,
       and a status that grew a line mid-game would push the board down. */
    min-height: 2.6em;
    max-width: min(90vw, 55vh, 420px);
    text-align: center;
  }

  .tool {
    padding: 6px;
    font-size: 0.875rem;
  }

  /* The pressed state carries a ring as well as a fill, so "on" doesn't rest
     on colour alone. The status line says it in words too. */
  .mode[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
    box-shadow: inset 0 0 0 2px var(--text);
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
    .tool,
    .choices button {
      transition: none;
    }
  }
</style>
