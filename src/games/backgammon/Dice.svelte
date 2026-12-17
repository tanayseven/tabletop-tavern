<!--
  The dice of the current (or last) roll, spent ones struck through. Shared
  by the local screen and the online one.
-->
<script lang="ts">
  import { diceFor, type Game } from './game'

  let { game }: { game: Pick<Game, 'roll' | 'phase' | 'dice'> } = $props()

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
</script>

<div class="dice" role="group" aria-label="Dice">
  {#each shown as d, i (i)}
    <span
      class="die"
      role="img"
      class:used={d.used}
      aria-label={d.used ? `${d.value}, used` : `${d.value}`}>{d.value}</span
    >
  {/each}
</div>

<style>
  .dice {
    display: flex;
    gap: 4px;
    width: calc(4 * 28px + 3 * 4px);
  }

  .die {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border: 2px solid var(--game-grid);
    border-radius: 4px;
    background: var(--game-bg);
    font-weight: 700;
  }

  /* Used dice are struck through and dashed, not just dimmed. */
  .die.used {
    border-style: dashed;
    text-decoration: line-through;
    color: var(--text-muted);
  }
</style>
