<!--
  The Go board on its own: shared by the hot-seat/computer game and the online
  one, which differ only in who may touch it and what a touched point means.
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import {
    centre,
    columnLetters,
    coordinate,
    starPoints,
    STONE_NAME,
    type Stone,
  } from './board'
  import { currentCount, type Game } from './game'

  let {
    game,
    idle,
    onpoint,
  }: {
    game: Game
    /** True when placing a stone isn't possible now. Marking ignores it. */
    idle: boolean
    onpoint: (index: number) => void
  } = $props()

  /** The board's single tab stop; the arrow keys move it. */
  let focusIndex = $state(untrack(() => centre(game.size)))
  let board = $state<HTMLElement>()

  /** Starts the keyboard afresh at the centre, as a new game does. */
  export function reset(size: number) {
    focusIndex = centre(size)
  }

  const marking = $derived(game.phase === 'marking')
  const counted = $derived(marking ? currentCount(game) : null)
  const stars = $derived(new Set(starPoints(game.size)))

  const boardLabel = $derived(
    `Go board, ${game.size} by ${game.size}, columns A to ` +
      `${columnLetters(game.size).slice(-1)} without I, rows from 1 at the bottom`,
  )

  function pointLabel(index: number): string {
    const stone = game.points[index]
    let label = `${coordinate(game.size, index)}, ${
      stone ? `${STONE_NAME[stone]} stone` : 'empty'
    }`
    if (isLast(index)) label += ', last move'
    if (marking && stone && game.dead.has(index)) label += ', marked dead'
    const owner = counted?.owner[index]
    if (marking && !stone && owner) label += `, ${STONE_NAME[owner]} territory`
    return label
  }

  function isLast(index: number): boolean {
    return (
      game.phase === 'play' &&
      game.last?.kind === 'place' &&
      game.last.point === index
    )
  }

  function territory(index: number): Stone | null {
    if (!counted || game.points[index] !== null) return null
    return counted.owner[index]
  }

  /** Board-edge classes, so the lines stop at the outermost crossings. */
  function edges(index: number): string {
    const n = game.size
    const row = Math.floor(index / n)
    const col = index % n
    return [
      row === 0 ? 'top' : '',
      row === n - 1 ? 'bottom' : '',
      col === 0 ? 'left' : '',
      col === n - 1 ? 'right' : '',
    ].join(' ')
  }

  function clicked(index: number) {
    focusIndex = index
    onpoint(index)
  }

  const ARROWS: Record<string, [number, number]> = {
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
  }

  function onKeydown(event: KeyboardEvent, index: number) {
    const delta = ARROWS[event.key]
    if (!delta) return
    event.preventDefault()
    const n = game.size
    const row = Math.floor(index / n) + delta[0]
    const col = (index % n) + delta[1]
    if (row < 0 || row >= n || col < 0 || col >= n) return
    focusIndex = row * n + col
    board?.querySelectorAll('button')[focusIndex]?.focus()
  }
</script>

<!-- One tab stop for the whole board (the arrow keys move it), so Tab
     reaches Pass and Resign without crossing 81 or 169 points. -->
<div
  class="board"
  class:large={game.size === 13}
  style:--n={game.size}
  role="group"
  aria-label={boardLabel}
  bind:this={board}
>
  {#each game.points as stone, index (index)}
    <button
      class={`point ${edges(index)}`}
      class:black={stone === 'black'}
      class:white={stone === 'white'}
      class:star={stars.has(index)}
      class:last={isLast(index)}
      class:dead={marking && stone !== null && game.dead.has(index)}
      class:territory-black={territory(index) === 'black'}
      class:territory-white={territory(index) === 'white'}
      tabindex={index === focusIndex ? 0 : -1}
      aria-label={pointLabel(index)}
      aria-disabled={marking ? stone === null : idle || stone !== null}
      onclick={() => clicked(index)}
      onfocus={() => (focusIndex = index)}
      onkeydown={(event) => onKeydown(event, index)}
    ></button>
  {/each}
</div>

<style>
  /* The shared sizing rule: square, and never taller than the space left. */
  .board {
    --line: 2px;
    display: grid;
    /* Both axes explicit, so a row never grows when a stone lands in it. */
    grid-template-columns: repeat(var(--n), 1fr);
    grid-template-rows: repeat(var(--n), 1fr);
    width: min(90vw, 55vh, 420px);
    aspect-ratio: 1;
    border: 1px solid color-mix(in srgb, var(--game-grid) 40%, var(--game-bg));
    background: var(--game-bg);
  }

  .board.large {
    --line: 1px;
  }

  /* Each point is the whole square around a crossing, so the tap target is
     the square, not the crossing. The lines are two background strokes
     through its middle, cut in half at the board's edge so they stop at the
     outermost crossings. */
  .point {
    --v-size: var(--line) 100%;
    --v-pos: center;
    --h-size: 100% var(--line);
    --h-pos: center;
    position: relative;
    /* Allowed to shrink below its contents, so nothing on a point ever
       resizes a track. */
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background-color: transparent;
    background-image:
      linear-gradient(var(--game-grid), var(--game-grid)),
      linear-gradient(var(--game-grid), var(--game-grid));
    background-repeat: no-repeat;
    background-size: var(--v-size), var(--h-size);
    background-position: var(--v-pos), var(--h-pos);
    cursor: pointer;
  }

  .point.top {
    --v-size: var(--line) 50%;
    --v-pos: center bottom;
  }

  .point.bottom {
    --v-size: var(--line) 50%;
    --v-pos: center top;
  }

  .point.left {
    --h-size: 50% var(--line);
    --h-pos: right center;
  }

  .point.right {
    --h-size: 50% var(--line);
    --h-pos: left center;
  }

  .point[aria-disabled='true'] {
    cursor: default;
  }

  /* Everything on a point is laid over it, never sized into it. */
  .point::before,
  .point::after {
    position: absolute;
    pointer-events: none;
  }

  /* Stones: Black solid, White outlined, so they differ in shape as well as
     lightness and keep their meaning in both palettes. */
  .point.black::after,
  .point.white::after {
    content: '';
    inset: 6%;
    border-radius: 50%;
  }

  .point.black::after {
    background: var(--game-text);
  }

  .point.white::after {
    background: var(--game-bg);
    border: 2px solid var(--game-text);
  }

  /* Marked dead: the stone shrinks to half size. */
  .point.dead::after {
    inset: 28%;
  }

  /* Territory while marking: a small square, solid for Black, outlined for
     White. */
  .point.territory-black::after,
  .point.territory-white::after {
    content: '';
    inset: 38%;
  }

  .point.territory-black::after {
    background: var(--game-text);
  }

  .point.territory-white::after {
    background: var(--game-bg);
    border: 2px solid var(--game-text);
  }

  /* Guide dots, on empty points only. */
  .point.star:not(.black, .white, .territory-black, .territory-white)::before {
    content: '';
    inset: 40%;
    border-radius: 50%;
    background: var(--game-grid);
  }

  /* The last stone played: a small square in the opposite colour. */
  .point.last::before {
    content: '';
    inset: 38%;
    border-radius: 1px;
    z-index: 1;
  }

  .point.black.last::before {
    background: var(--game-bg);
  }

  .point.white.last::before {
    background: var(--game-text);
  }

  .point:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
    z-index: 2;
  }
</style>
