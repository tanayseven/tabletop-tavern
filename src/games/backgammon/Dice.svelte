<!--
  The dice of the current (or last) roll, spent ones struck through. Shared
  by the local screen and the online one.

  While `rolling`, two dice tumble; doubles show four once they land. The
  online screen never rolls them: its rolls arrive already settled.
-->
<script lang="ts">
  import Die from '../shared/dice/Die.svelte'
  import { diceFor, type Game } from './game'

  let {
    game,
    rolling = false,
  }: { game: Pick<Game, 'roll' | 'phase' | 'dice'>; rolling?: boolean } =
    $props()

  /** Every die of the current (or last) roll, and whether it is spent. */
  const shown = $derived.by(() => {
    if (!game.roll || game.phase === 'opening') return []
    const left = game.phase === 'move' ? [...game.dice] : []
    return diceFor(game.roll).map((value) => {
      const at = left.indexOf(value)
      if (at >= 0) left.splice(at, 1)
      return { value, used: at < 0 }
    })
  })

  /** Two dice in the air while a roll tumbles; doubles show four on landing. */
  const drawn = $derived<{ value: number | null; used: boolean }[]>(
    rolling
      ? [
          { value: null, used: false },
          { value: null, used: false },
        ]
      : shown,
  )
</script>

<div class="dice" role="group" aria-label="Dice">
  {#each drawn as d, i (i)}
    <span
      class="die"
      role="img"
      aria-label={d.value === null
        ? 'rolling'
        : d.used
          ? `${d.value}, used`
          : `${d.value}`}
      ><Die value={d.value} {rolling} tone={d.used ? 'muted' : 'plain'} /></span
    >
  {/each}
</div>

<style>
  /* Used dice come out dashed with their number struck through (the die's
     muted tone), not just dimmed. */
  .dice {
    --die-size: 30px;
    display: flex;
    gap: 4px;
    width: calc(4 * 30px + 3 * 4px);
  }

  .die {
    display: flex;
  }
</style>
