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
    nameAt,
    newGame,
    pairsAvailable,
    phase,
    shuffle,
    tilesLeft,
    undo,
    type Game,
  } from './game'
  import {
    geometryOf,
    isFree,
    LAYOUTS,
    layoutOf,
    type LayoutId,
  } from './layout'
  import { faceInfo } from './tiles'

  /**
   * Both props exist for tests only; the game host passes neither. `rng`
   * drives the deal and every shuffle, and `start` skips the two setup screens
   * and opens on a prepared game.
   */
  let { rng = Math.random, start }: { rng?: Rng; start?: Game } = $props()

  /**
   * How far each layer is drawn up and to the left of the one beneath, in
   * pixels. Fixed rather than scaled, and absorbed by the frame's padding, so
   * a raised layer never changes the board's size.
   */
  const LAYER_PX = 3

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

  const geometry = $derived(game ? geometryOf(game.layout) : null)
  const result = $derived(game ? phase(game) : 'playing')
  const ended = $derived(result !== 'playing')
  const hintedPair = $derived(game ? hinted(game) : [])

  const infoText = $derived(
    game
      ? `Tiles left: ${tilesLeft(game)} · ` +
          `Free pairs: ${result === 'won' ? 0 : pairsAvailable(game).length} · ` +
          `Shuffles left: ${game.shufflesLeft}`
      : '',
  )

  /** Tile width over height is 3:4, and positions are in half tiles. */
  const ratio = $derived(
    geometry ? (geometry.width * 3) / (geometry.height * 4) : 1,
  )

  function chooseLayout(id: LayoutId) {
    layout = id
  }

  function chooseDealType(type: DealType) {
    if (!layout) return
    game = newGame(layout, type, rng)
  }

  function goBack() {
    if (layout === null) {
      router.navigate('/menu')
      return
    }
    layout = null
  }

  function take(i: number) {
    if (game) game = clickTile(game, i)
  }

  function tileLabel(g: Game, i: number): string {
    const z = geometry!.positions[i].z
    const free = isFree(geometry!, g.faces, i)
    return (
      `${nameAt(g, i)}, layer ${z + 1}, ${free ? 'free' : 'blocked'}` +
      (hintedPair.includes(i) ? ', hinted' : '')
    )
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
  {:else if geometry}
    <p class="status" role="status">{game.message}</p>

    <!-- Tiles are placed by position inside a box of fixed proportions rather
         than as grid tracks, so taking tiles off never resizes anything. -->
    <div
      class="frame"
      style:--ratio={ratio}
      style:--lift={`${LAYER_PX}px`}
      style:--layers={geometry.layers}
    >
      <div
        class="board"
        role="group"
        aria-label="Mahjong Solitaire table"
        style:aspect-ratio={`${geometry.width * 3} / ${geometry.height * 4}`}
      >
        {#each geometry.positions as p, i (i)}
          {@const face = game.faces[i]}
          {#if face}
            {@const info = faceInfo(face)}
            <button
              class={`tile ${info.kind}`}
              class:selected={game.selected === i}
              class:hint={hintedPair.includes(i)}
              style:left={`${(p.x / geometry.width) * 100}%`}
              style:top={`${(p.y / geometry.height) * 100}%`}
              style:width={`${(2 / geometry.width) * 100}%`}
              style:height={`${(2 / geometry.height) * 100}%`}
              style:z-index={p.z + 1}
              style:--z={p.z}
              aria-pressed={game.selected === i}
              aria-label={tileLabel(game, i)}
              disabled={ended}
              onclick={() => take(i)}
            >
              <span class="top">{info.top}</span>
              <span class="sub">{info.sub}</span>
            </button>
          {/if}
        {/each}
      </div>
    </div>

    <p class="info">{infoText}</p>

    <div class="choices row tools">
      <button disabled={!canHint(game)} onclick={() => (game = hint(game!))}>
        Hint
      </button>
      <button disabled={!canUndo(game)} onclick={() => (game = undo(game!))}>
        Undo
      </button>
      <button
        aria-label={`Shuffle, ${game.shufflesLeft} left`}
        disabled={!canShuffle(game)}
        onclick={() => (game = shuffle(game!, rng))}
      >
        Shuffle ({game.shufflesLeft})
      </button>
    </div>

    <!-- Always rendered, only hidden, so the row keeps its space in the column.
         Inserting it at the end would grow the centred column and shunt the
         board upwards. `inert` keeps the hidden buttons out of the focus order
         and the accessibility tree. -->
    <div class="choices row endgame" class:hidden={!ended} inert={!ended}>
      <button onclick={() => (game = dealAgain(game!, rng))}>Deal Again</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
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

  .info {
    margin: 0;
    font-size: 0.875rem;
    color: var(--text-muted);
    text-align: center;
  }

  /* The other games' square of min(90vw, 55vh, 420px), read as a box: no
     wider than 90vw or 420px, no taller than 55vh. A layout is taller than
     wide, so for the 144-tile ones the height decides. The padding is where
     the raised layers are drawn, inside the frame's own box. */
  .frame {
    --pad: calc(var(--lift) * (var(--layers) - 1) + 4px);
    padding: var(--pad) 4px 4px var(--pad);
    background: var(--game-bg);
    border: 2px solid var(--game-grid);
    border-radius: 8px;
  }

  .board {
    position: relative;
    width: min(
      calc(90vw - var(--pad) - 8px),
      calc(420px - var(--pad) - 8px),
      calc(55vh * var(--ratio))
    );
  }

  /* Placed absolutely, so a tile never takes part in sizing anything. Its
     own size is the query container its text scales against. */
  .tile {
    position: absolute;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    padding: 0;
    overflow: hidden;
    container-type: inline-size;
    transform: translate(
      calc(var(--z) * var(--lift) * -1),
      calc(var(--z) * var(--lift) * -1)
    );
    background: color-mix(in srgb, var(--game-bg) 55%, var(--bg-page));
    border: 1px solid color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
    border-radius: 4px;
    box-shadow: 2px 2px 0
      color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
    line-height: 1.05;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .tile:disabled {
    cursor: default;
  }

  .top {
    font-size: 42cqi;
    font-weight: 700;
  }

  .sub {
    max-width: 100%;
    overflow: hidden;
    font-size: 22cqi;
    white-space: nowrap;
  }

  /* At the smallest sizes the word goes and the number or letter stays. */
  @container (max-width: 30px) {
    .sub {
      display: none;
    }
  }

  /* Suit colours from the game palette. Every face also says its kind in
     words, so none of these is the only signal. */
  .tile.dots {
    color: var(--game-o);
  }

  .tile.bamboo {
    color: color-mix(in srgb, var(--game-o) 55%, var(--game-text));
  }

  .tile.chars {
    color: var(--game-x);
  }

  .tile.honour {
    color: var(--game-text);
  }

  .tile.bonus {
    color: color-mix(in srgb, var(--game-win-highlight) 70%, var(--game-text));
  }

  /* Selection and hints carry a mark as well as an outline, so neither rests
     on colour alone. */
  .tile.selected {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 45%,
      var(--bg-page)
    );
    outline: 3px solid var(--game-win-highlight);
    outline-offset: -1px;
  }

  .tile.hint {
    outline: 3px dashed var(--game-win-highlight);
    outline-offset: -1px;
  }

  .tile.selected::after,
  .tile.hint::after {
    position: absolute;
    top: 0;
    right: 2px;
    font-size: 10px;
    color: var(--game-text);
  }

  .tile.selected::after {
    content: '✓';
  }

  .tile.hint::after {
    content: '★';
  }

  .tile:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -1px;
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
    .tile,
    .choices button {
      transition: none;
    }
  }
</style>
