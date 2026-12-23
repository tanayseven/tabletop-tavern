<!--
  The Mahjong Solitaire table: every tile on the board, placed by position.
  It owns no state; the local game and the online screen each say which tile
  is selected or hinted and what a click on a tile does.
-->
<script lang="ts">
  import type { Game } from './game'
  import { nameAt } from './game'
  import { geometryOf, isFree } from './layout'
  import { faceInfo } from './tiles'

  let {
    game,
    hinted = [],
    locked = false,
    ontake,
  }: {
    game: Game
    /** The places of a hinted pair, if a hint is showing. */
    hinted?: readonly number[]
    /** No tile takes clicks: the game is over, or this player is watching. */
    locked?: boolean
    ontake: (i: number) => void
  } = $props()

  /**
   * How far each layer is drawn up and to the left of the one beneath, in
   * pixels. Fixed rather than scaled, and absorbed by the frame's padding, so
   * a raised layer never changes the board's size.
   */
  const LAYER_PX = 3

  const geometry = $derived(geometryOf(game.layout))

  /** Tile width over height is 3:4, and positions are in half tiles. */
  const ratio = $derived((geometry.width * 3) / (geometry.height * 4))

  function label(i: number): string {
    const z = geometry.positions[i].z
    const free = isFree(geometry, game.faces, i)
    return (
      `${nameAt(game, i)}, layer ${z + 1}, ${free ? 'free' : 'blocked'}` +
      (hinted.includes(i) ? ', hinted' : '')
    )
  }
</script>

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
          class:hint={hinted.includes(i)}
          style:left={`${(p.x / geometry.width) * 100}%`}
          style:top={`${(p.y / geometry.height) * 100}%`}
          style:width={`${(2 / geometry.width) * 100}%`}
          style:height={`${(2 / geometry.height) * 100}%`}
          style:z-index={p.z + 1}
          style:--z={p.z}
          aria-pressed={game.selected === i}
          aria-label={label(i)}
          disabled={locked}
          onclick={() => ontake(i)}
        >
          <span class="top">{info.top}</span>
          <span class="sub">{info.sub}</span>
        </button>
      {/if}
    {/each}
  </div>
</div>

<style>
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
      calc(var(--mahjong-height, 55vh) * var(--ratio))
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

  @media (prefers-reduced-motion: reduce) {
    .tile {
      transition: none;
    }
  }
</style>
