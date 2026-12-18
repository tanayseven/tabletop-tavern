<!--
  One seat at the Liar's Dice table: a name column beside five dice slots.
  Shared by the local screen and the online one, which differ only in who the
  seats are and which cups may be shown.
-->
<script lang="ts" module>
  import type { Face } from './game'

  export interface DieSlot {
    /** `null` is a lost die, which leaves an empty slot behind. */
    value: Face | null
    shown: boolean
    /** Counts toward the bid just challenged. */
    counts: boolean
  }
</script>

<script lang="ts">
  import { dieLabel } from './text'

  let {
    name,
    note,
    label,
    diceLabel,
    turn,
    out,
    slots,
  }: {
    name: string
    note: string
    /** The whole row, read aloud. */
    label: string
    diceLabel: string
    turn: boolean
    out: boolean
    slots: readonly DieSlot[]
  } = $props()
</script>

<div class="seat" class:turn class:out role="group" aria-label={label}>
  <div class="who" aria-hidden="true">
    <span class="name">{turn ? '▶ ' : ''}{name}</span>
    <span class="seat-note">{note}</span>
  </div>
  <div class="dice" role="group" aria-label={diceLabel}>
    {#each slots as slot, i (i)}
      <span
        class="die"
        class:empty={slot.value === null}
        class:hidden-die={slot.value !== null && !slot.shown}
        class:counts={slot.counts}
        role="img"
        aria-label={dieLabel(slot.value, slot.shown, slot.counts)}
      >
        {#if slot.value !== null}
          {slot.shown ? slot.value : '?'}
          {#if slot.counts}
            <span class="tick" aria-hidden="true">✓</span>
          {/if}
        {/if}
      </span>
    {/each}
  </div>
</div>

<style>
  /* A fixed name column beside five dice slots. Both axes are explicit, and
     lost dice leave empty slots, so no row ever changes size. */
  .seat {
    display: grid;
    grid-template-columns: 104px minmax(0, 1fr);
    grid-template-rows: auto;
    align-items: center;
    gap: 6px;
    padding: 4px;
    border: 2px solid transparent;
  }

  .seat > * {
    min-width: 0;
    min-height: 0;
  }

  .seat.turn {
    border-color: var(--game-win-highlight);
  }

  .seat.out .who {
    color: var(--text-muted);
  }

  .who {
    display: flex;
    flex-direction: column;
    line-height: 1.2;
    overflow: hidden;
  }

  .name {
    font-weight: 600;
    font-size: 0.9rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .seat-note {
    font-size: 0.8rem;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-height: 1.2em;
  }

  .dice {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    grid-template-rows: minmax(0, 1fr);
    gap: 4px;
  }

  /* Sized from the column the parent screen sets with --column. */
  .die {
    position: relative;
    display: grid;
    place-items: center;
    min-width: 0;
    min-height: 0;
    aspect-ratio: 1;
    border: 2px solid var(--game-grid);
    border-radius: 6px;
    background: var(--game-bg);
    color: var(--game-text);
    font-size: calc(var(--column) / 18);
    font-weight: 700;
    line-height: 1;
  }

  .die.hidden-die {
    background: color-mix(in srgb, var(--game-grid) 30%, var(--game-bg));
    color: var(--text-muted);
  }

  .die.empty {
    border-style: dashed;
    border-color: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    background: transparent;
  }

  /* Dice that count after a challenge: a tick and an underline as well as the
     ring, so nothing relies on colour alone. */
  .die.counts {
    border-color: var(--game-win-highlight);
    box-shadow: inset 0 0 0 2px var(--game-win-highlight);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .tick {
    position: absolute;
    top: 1px;
    right: 3px;
    font-size: 0.65rem;
    color: var(--game-win-highlight);
    text-decoration: none;
  }
</style>
