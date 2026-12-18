<!--
  The score sheet, shared by the local and online screens: one column per
  seat, the current seat's column tinted, and the open boxes of the seat to
  play offered as buttons previewing their score while `canTake` holds.
  Sized by the --row and --players custom properties the caller sets.
-->
<script lang="ts">
  import { BOXES, leaders, score, total, type Box, type Game } from './game'
  import { scoreButtonLabel } from './text'

  let {
    game,
    over,
    nameOf,
    shortName,
    canTake,
    ontake,
  }: {
    game: Game
    over: boolean
    nameOf: (seat: number) => string
    shortName: (seat: number) => string
    canTake: boolean
    ontake: (box: Box) => void
  } = $props()

  const winners = $derived(over && game.sheets.length > 1 ? leaders(game) : [])
</script>

<!-- Rows are `display: contents`, so every cell sits directly on the one grid
     and keeps a fixed track, while the table still reads row by row: a box's
     name, then each player's entry. -->
<div class="sheet" role="table" aria-label="Score sheet">
  <div class="row" role="row">
    <span class="cell head name" role="columnheader">Box</span>
    {#each game.sheets.keys() as seat (seat)}
      {@const now = !over && seat === game.turn}
      <span
        class="cell head"
        class:now
        role="columnheader"
        aria-label={nameOf(seat) + (now ? ', playing now' : '')}
        >{now ? '▶ ' : ''}{shortName(seat)}</span
      >
    {/each}
  </div>
  {#each BOXES as box (box.id)}
    <div class="row" role="row">
      <span class="cell name" role="rowheader" aria-label={box.name}>
        <span class="long" aria-hidden="true">{box.name}</span>
        <span class="short" aria-hidden="true">{box.short}</span>
      </span>
      {#each game.sheets as sheet, seat (seat)}
        {@const now = !over && seat === game.turn}
        {@const value = sheet[box.id]}
        <span class="cell" class:now role="cell">
          {#if value !== null}
            {value}
          {:else if now && canTake}
            {@const points = score(box.id, game.dice)}
            <button
              class="preview"
              aria-label={scoreButtonLabel(box.name, points)}
              onclick={() => ontake(box.id)}>({points})</button
            >
          {/if}
        </span>
      {/each}
    </div>
  {/each}
  <div class="row" role="row">
    <span class="cell name total" role="rowheader">Total</span>
    {#each game.sheets as sheet, seat (seat)}
      {@const win = winners.includes(seat)}
      <span
        class="cell total"
        class:now={!over && seat === game.turn}
        class:win
        role="cell"
        aria-label={win ? `${total(sheet)}, highest total` : undefined}
        >{win ? '★ ' : ''}{total(sheet)}</span
      >
    {/each}
  </div>
</div>

<style>
  .sheet {
    --now: color-mix(in srgb, var(--game-win-highlight) 18%, var(--game-bg));
    --held: color-mix(in srgb, var(--game-win-highlight) 40%, var(--game-bg));
    display: grid;
    /* Both axes fixed: a box never grows when a number lands in it. */
    grid-template-columns: minmax(0, 2fr) repeat(
        var(--players),
        minmax(0, 1fr)
      );
    grid-template-rows: repeat(14, var(--row));
    gap: 1px;
    width: 100%;
    border: 2px solid var(--game-grid);
    background: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    container-type: inline-size;
    font-size: 0.9375rem;
  }

  .row {
    display: contents;
  }

  .cell {
    display: grid;
    place-items: center;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: var(--game-bg);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .cell.name {
    justify-items: start;
    padding-inline: 6px;
  }

  .head {
    font-weight: 700;
  }

  /* The current player's column: a tint, plus the pointer in its header. */
  .cell.now {
    background: var(--now);
  }

  .total {
    font-weight: 700;
  }

  .win {
    background: var(--held);
  }

  .long,
  .short {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .short {
    display: none;
  }

  /* Narrow sheets shorten the long names rather than wrapping them. */
  @container (max-width: 380px) {
    .long {
      display: none;
    }

    .short {
      display: inline;
    }
  }

  /* A preview is in brackets and italics, unlike a filled score. */
  .preview {
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 1px dashed var(--game-grid);
    background: transparent;
    color: var(--game-text);
    font: inherit;
    font-style: italic;
    cursor: pointer;
  }

  .preview:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  @media (hover: hover) and (pointer: fine) {
    .preview:hover {
      background: var(--btn-hover);
    }
  }
</style>
