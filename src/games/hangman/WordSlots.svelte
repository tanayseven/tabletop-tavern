<!--
  The word as a row of slots: blanks, found letters, and after a loss the
  letters never found. Shared by the local and online screens; it is given
  the slots, never the word, so a guesser's screen can't hold it.
-->
<script lang="ts">
  import type { Slot } from './game'

  let { slots, label }: { slots: readonly Slot[]; label: string } = $props()
</script>

<!-- One row of equal slots, never wrapped: a wrapped word would hide its
     own length. Both grid axes are explicit so a slot doesn't grow the
     moment its letter lands. -->
<div class="word" role="img" aria-label={label} style:--letters={slots.length}>
  {#each slots as slot, index (index)}
    <span class="slot" class:missed={slot.kind === 'missed'} aria-hidden="true"
      >{slot.kind === 'blank' ? '' : slot.letter}</span
    >
  {/each}
</div>

<style>
  .word {
    display: grid;
    grid-template-columns: repeat(var(--letters), minmax(0, 1fr));
    grid-template-rows: 2.25rem;
    gap: 4px;
    align-self: center;
    /* Shorter words get wider slots, up to a cap, so a 3-letter word doesn't
       stretch across the screen. */
    width: min(100%, calc(var(--letters) * 44px));
  }

  .slot {
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border-bottom: 3px solid var(--game-grid);
    font-size: 1.25rem;
    font-weight: 600;
    line-height: 1;
  }

  /* Letters the guesser never found, set apart by shape as well as colour. */
  .slot.missed {
    font-style: italic;
    color: var(--game-x);
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }
</style>
