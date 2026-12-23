<script lang="ts">
  import { untrack } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import type { DealType } from './deal'
  import {
    canHint,
    canShuffle,
    canUndo,
    clickTile,
    dealAgain,
    hint,
    hinted,
    newGame,
    pairsAvailable,
    phase,
    shuffle,
    tilesLeft,
    undo,
    type Game,
  } from './game'
  import { geometryOf, LAYOUTS, layoutOf, type LayoutId } from './layout'
  import { createHistory } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { changeOf, endText } from './history'
  import MahjongTable from './MahjongTable.svelte'

  /**
   * Both props exist for tests only; the game host passes neither. `rng`
   * drives the deal and every shuffle, and `start` skips the two setup screens
   * and opens on a prepared game.
   */
  let { rng = Math.random, start }: { rng?: Rng; start?: Game } = $props()

  const DEAL_TYPES: readonly { id: DealType; label: string; blurb: string }[] =
    [
      {
        id: 'winnable',
        label: 'Winnable',
        blurb: 'Every deal can be cleared -- if you find the way.',
      },
      {
        id: 'random',
        label: 'Random',
        blurb: 'A plain shuffle. Some deals cannot be cleared at all.',
      },
    ]

  // Opening the game from the menu always starts at the layout choice. The
  // test-only `start` is read once, on purpose: it seeds the game, it doesn't
  // follow it.
  let layout = $state<LayoutId | null>(untrack(() => start?.layout ?? null))

  // `null` until a deal type is chosen. Raw state: every game is a fresh
  // immutable value.
  let game = $state.raw<Game | null>(untrack(() => start ?? null))

  const history = createHistory()
  history.start()

  const result = $derived(game ? phase(game) : 'playing')
  const ended = $derived(result !== 'playing')
  const hintedPair = $derived(game ? hinted(game) : [])

  // The shuffles left are on the Shuffle button.
  const stats = $derived(
    game
      ? [
          { label: 'Tiles left', value: tilesLeft(game) },
          {
            label: 'Free pairs',
            value: result === 'won' ? 0 : pairsAvailable(game).length,
          },
        ]
      : [],
  )

  /**
   * The table's height: the usual 55vh, less in a short window when the tiles
   * sit above it, since they are taller than the line of text they replaced.
   */
  const TABLE_HEIGHT = 'min(55vh, calc(100vh - 160px - 3 * var(--hud-row)))'

  /** The frame's width: the height decides it, as in MahjongTable. */
  const boardWidth = $derived.by(() => {
    if (!game) return undefined
    const g = geometryOf(game.layout)
    const ratio = (g.width * 3) / (g.height * 4)
    const edges = 3 * (g.layers - 1) + 12
    return `min(90vw, 420px, calc(${TABLE_HEIGHT} * ${ratio} + ${edges}px))`
  })

  function chooseLayout(id: LayoutId) {
    layout = id
  }

  function chooseDealType(type: DealType) {
    if (!layout) return
    begin(newGame(layout, type, rng))
  }

  function begin(dealt: Game) {
    game = dealt
    history.start()
  }

  /** Every change to a deal goes through here, so the log misses none. */
  function commit(from: Game, to: Game) {
    game = to
    const change = changeOf(from, to)
    if (change === null) return
    history.add(change.kind, change.text)
    const end = endText(to)
    if (end) history.add('result', end)
  }

  function goBack() {
    if (layout === null) {
      router.navigate('/menu')
      return
    }
    layout = null
  }

  function take(i: number) {
    if (game) commit(game, clickTile(game, i))
  }

  /** A small outline of a layout for its setup button: one rect per place. */
  function outline(id: LayoutId) {
    const g = geometryOf(id)
    return {
      width: g.width * 1.5 + g.layers,
      height: g.height * 2 + g.layers,
      tiles: g.positions.map((p) => ({
        x: p.x * 1.5 + (g.layers - 1 - p.z) + 0.5,
        y: p.y * 2 + (g.layers - 1 - p.z) + 0.5,
      })),
    }
  }
</script>

<div class="game">
  {#if !game}
    {#if layout === null}
      <h2>Choose a layout</h2>
      <div class="choices">
        {#each LAYOUTS as option (option.id)}
          {@const shape = outline(option.id)}
          {@const count = geometryOf(option.id).size}
          <button
            class="wide"
            aria-label={`${option.name}, ${count} tiles`}
            aria-describedby={`layout-${option.id}`}
            onclick={() => chooseLayout(option.id)}
          >
            <svg
              class="outline"
              viewBox={`0 0 ${shape.width} ${shape.height}`}
              aria-hidden="true"
            >
              {#each shape.tiles as tile, k (k)}
                <rect x={tile.x} y={tile.y} width="2.6" height="3.6" rx="0.4" />
              {/each}
            </svg>
            <span class="text">
              <span class="level">{option.name} ({count})</span>
              <span class="blurb" id={`layout-${option.id}`}
                >{option.blurb}</span
              >
            </span>
          </button>
        {/each}
      </div>
    {:else}
      <h2>{layoutOf(layout).name}: choose a deal</h2>
      <div class="choices">
        {#each DEAL_TYPES as type (type.id)}
          <button
            class="wide stacked"
            aria-label={type.label}
            aria-describedby={`deal-${type.id}`}
            onclick={() => chooseDealType(type.id)}
          >
            <span class="level">{type.label}</span>
            <span class="blurb" id={`deal-${type.id}`}>{type.blurb}</span>
          </button>
        {/each}
      </div>
    {/if}
    <button class="back" onclick={goBack}>Back</button>
  {:else}
    <!-- Snippets are closures, so the null check above has to be kept in a
         constant to reach inside them. -->
    {@const current = game}
    <HudLayout {stats} {boardWidth} {history}>
      {#snippet above()}
        <p class="status" role="status">{current.message}</p>
      {/snippet}
      {#snippet surface()}
        <MahjongTable
          game={current}
          hinted={hintedPair}
          locked={ended}
          ontake={take}
          --mahjong-height={TABLE_HEIGHT}
        />
      {/snippet}
      {#snippet below()}
        <div class="choices row tools">
          <button
            disabled={!canHint(current)}
            onclick={() => commit(current, hint(current))}
          >
            Hint
          </button>
          <button
            disabled={!canUndo(current)}
            onclick={() => commit(current, undo(current))}
          >
            Undo
          </button>
          <button
            aria-label={`Shuffle, ${current.shufflesLeft} left`}
            disabled={!canShuffle(current)}
            onclick={() => commit(current, shuffle(current, rng))}
          >
            Shuffle ({current.shufflesLeft})
          </button>
        </div>

        <!-- Always rendered, only hidden, so the row keeps its space in the column.
         Inserting it at the end would grow the centred column and shunt the
         board upwards. `inert` keeps the hidden buttons out of the focus order
         and the accessibility tree. -->
        <div class="choices row endgame" class:hidden={!ended} inert={!ended}>
          <button onclick={() => begin(dealAgain(current, rng))}
            >Deal Again</button
          >
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}
</div>

<style>
  /* Same shape as the other games' screens: the setup screens stay on the
     shell tokens, the table takes the --game-* set. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    --hud-gap: 10px;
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
    gap: 8px;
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

  /* The play screen carries two rows of buttons under a tall board, so these
     are smaller than the setup buttons to keep the 400x600 window unscrolled. */
  .choices.row button {
    width: auto;
    min-width: 110px;
    padding: 6px 12px;
    font-size: 1rem;
  }

  .choices.endgame button {
    min-width: 150px;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  /* Near the 400x600 minimum a 144-tile table takes the full 55vh, and the
     ordinary spacing would push the reserved end-of-game row ~24px past the
     bottom of the window. Tighter spacing keeps the whole screen in view. */
  @media (max-height: 680px) {
    .game {
      gap: 4px;
      --hud-gap: 4px;
    }

    .choices.row button {
      padding: 4px 12px;
    }
  }

  .choices button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .choices button:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .wide {
    display: flex;
    align-items: center;
    gap: 12px;
    text-align: left;
  }

  .wide.stacked {
    flex-direction: column;
    gap: 4px;
    text-align: center;
  }

  .text {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .level {
    font-size: var(--fs-button);
  }

  .blurb {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .outline {
    flex: none;
    width: 40px;
    height: 48px;
  }

  .outline rect {
    fill: var(--game-bg);
    stroke: var(--game-grid);
    stroke-width: 0.35;
  }

  .status {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    /* Two lines reserved: the longer messages wrap, and the board under them
       must not jump when they do. */
    min-height: 2.6em;
    line-height: 1.3;
    max-width: 420px;
    text-align: center;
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
