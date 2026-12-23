<!--
  The star of holes on its own: shared by the hot-seat/computer game and the
  online one, which differ only in who decides what a click does. The star is a
  single Tab stop; the arrow keys move between holes.
-->
<script lang="ts">
  import { COLOUR_NAME, type Colour } from './colours'
  import { holeTowards, isArrow } from './focus'
  import { HOLES, HOME, type Game, type Side } from './game'

  let {
    game,
    colourOf,
    selected,
    offered,
    onpick,
    focused = $bindable(null),
  }: {
    game: Game
    colourOf: (side: Side) => Colour
    selected: number | null
    /** The holes the selected peg can move to. */
    offered: ReadonlySet<number>
    onpick: (index: number) => void
    /** The hole last focused or clicked; `null` until the player does so. */
    focused?: number | null
  } = $props()

  let buttons = $state<HTMLButtonElement[]>([])

  function isLast(index: number): boolean {
    const move = game.lastMove
    return move !== null && (move.from === index || move.to === index)
  }

  /** Which home point a hole belongs to, for the tint while it is empty. */
  function homeOf(index: number): Side | null {
    if (HOME.bottom.includes(index)) return 'bottom'
    if (HOME.top.includes(index)) return 'top'
    return null
  }

  function holeLabel(index: number): string {
    const peg = game.pegs[index]
    const { row, hole } = HOLES[index]
    let text = `Row ${row}, hole ${hole}: `
    text += peg === null ? 'empty' : `${COLOUR_NAME[colourOf(peg)]} peg`
    if (index === selected) text += ', selected'
    if (offered.has(index)) text += ', legal move'
    if (isLast(index)) text += ', last move'
    return text
  }

  /** The star's single tab stop: the hole last used, else the first one. */
  const tabStop = $derived(focused ?? 0)

  function pick(index: number) {
    focused = index
    onpick(index)
  }

  function onKeydown(event: KeyboardEvent, index: number) {
    if (!isArrow(event.key)) return
    event.preventDefault()
    const next = holeTowards(index, event.key)
    focused = next
    buttons[next]?.focus()
  }
</script>

<!-- `group` rather than `grid`: the star's rows are different lengths and
     offset by half a hole, which ARIA's grid/row/gridcell model can't
     express. The holes are in reading order, top row first. -->
<div class="star" role="group" aria-label="Chinese Checkers board">
  {#each HOLES as h, index (index)}
    {@const peg = game.pegs[index]}
    {@const home = homeOf(index)}
    <button
      bind:this={buttons[index]}
      class="hole"
      class:tint-ruby={peg === null && home && colourOf(home) === 'X'}
      class:tint-jade={peg === null && home && colourOf(home) === 'O'}
      style:grid-column="{h.column} / span 2"
      style:grid-row={h.row}
      tabindex={index === tabStop ? 0 : -1}
      aria-label={holeLabel(index)}
      onclick={() => pick(index)}
      onkeydown={(event) => onKeydown(event, index)}
      onfocus={() => (focused = index)}
    >
      <!-- Every marker is absolutely positioned over the hole, so nothing
           that appears here can ever resize a track. -->
      {#if isLast(index)}
        <span class="marker last" aria-hidden="true"></span>
      {/if}
      {#if peg !== null}
        <span
          class="peg"
          class:ruby={colourOf(peg) === 'X'}
          class:jade={colourOf(peg) === 'O'}
          aria-hidden="true"
        ></span>
      {/if}
      {#if index === selected}
        <span class="marker selected" aria-hidden="true"></span>
      {/if}
      {#if offered.has(index)}
        <span class="marker offered" aria-hidden="true"></span>
      {/if}
    </button>
  {/each}
</div>

<style>
  /* The shared sizing rule: the star fits the same square as every other
     board. A star with points at top and bottom is taller than it is wide --
     13 holes across against 17 rows at sqrt(3)/2 of a hole each -- so the
     height fills the square and the width is 13 / (17 * 0.866) of it. */
  .star {
    /* A screen with more rows around the star sets its own size. */
    --board-size: var(--star-size, min(90vw, 55vh, 420px));
    --star-width: calc(var(--board-size) * 0.883);
    /* Centre-to-centre distance between neighbouring holes. */
    --hole: calc(var(--star-width) / 13);
    display: grid;
    /* Both axes fixed: equal rows, and half-hole columns so each row can sit
       offset by half a hole from the next. Each hole spans two columns. */
    grid-template-columns: repeat(26, 1fr);
    grid-template-rows: repeat(17, 1fr);
    width: var(--star-width);
    height: var(--board-size);
  }

  /* The tap area is the hole's whole share of the star, with no dead space.
     min-width/min-height 0 so a peg never blows out a track. */
  .hole {
    position: relative;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
  }

  .hole:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -2px;
    border-radius: 50%;
  }

  /* The empty hole itself: a small dot, drawn under any peg. */
  .hole::before,
  .peg,
  .marker {
    content: '';
    position: absolute;
    left: 50%;
    top: 50%;
    border-radius: 50%;
    box-sizing: border-box;
    transform: translate(-50%, -50%);
    pointer-events: none;
  }

  .hole::before {
    width: calc(var(--hole) * 0.3);
    height: calc(var(--hole) * 0.3);
    background: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
  }

  /* Home points are tinted in their owner's colour while they stand empty. */
  .hole.tint-ruby::before {
    width: calc(var(--hole) * 0.5);
    height: calc(var(--hole) * 0.5);
    background: color-mix(in srgb, var(--game-x) 35%, var(--game-bg));
  }

  .hole.tint-jade::before {
    width: calc(var(--hole) * 0.5);
    height: calc(var(--hole) * 0.5);
    background: color-mix(in srgb, var(--game-o) 35%, var(--game-bg));
  }

  .peg {
    width: calc(var(--hole) * 0.76);
    height: calc(var(--hole) * 0.76);
  }

  /* Ruby is a solid disc and Jade a ring, so the two sides are told apart by
     shape as well as by colour. */
  .peg.ruby {
    background: var(--game-x);
  }

  .peg.jade {
    background: var(--game-bg);
    border: calc(var(--hole) * 0.2) solid var(--game-o);
  }

  /* Selection, legal moves and the last move differ by outline style --
     solid, dashed and a double ring -- not just by colour. */
  .marker.selected {
    width: var(--hole);
    height: var(--hole);
    border: 3px solid var(--game-win-highlight);
  }

  .marker.offered {
    width: calc(var(--hole) * 0.8);
    height: calc(var(--hole) * 0.8);
    border: 2px dashed var(--game-win-highlight);
  }

  .marker.last {
    width: var(--hole);
    height: var(--hole);
    border: 4px double color-mix(in srgb, var(--game-grid) 65%, var(--game-bg));
  }
</style>
