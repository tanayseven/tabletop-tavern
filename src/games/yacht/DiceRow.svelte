<!--
  The five dice, shared by the local and online screens. Each is a button
  that holds or releases it; the caller decides when that is allowed. Sized
  by the --die and --die-gap custom properties the caller sets.

  While `rolling`, the dice not held tumble: the local screen holds a roll
  back until they land. The online screen leaves it off; its rolls arrive
  settled.
-->
<script lang="ts">
  import Die from '../shared/dice/Die.svelte'
  import { dieLabel } from './text'

  let {
    dice,
    held,
    disabled,
    onhold,
    rolling = false,
  }: {
    dice: readonly number[]
    held: readonly boolean[]
    disabled: boolean
    onhold: (die: number) => void
    rolling?: boolean
  } = $props()
</script>

<div class="dice" role="group" aria-label="Dice">
  {#each dice as face, i (i)}
    <button
      class="die"
      class:held={held[i]}
      aria-pressed={held[i]}
      aria-label={dieLabel(i, face, held[i])}
      {disabled}
      onclick={() => onhold(i)}
    >
      <Die
        value={face === 0 ? null : face}
        rolling={rolling && !held[i]}
        tone={held[i] ? 'selected' : 'plain'}
      />
      <span class="tag" aria-hidden="true">{held[i] ? 'Held' : ''}</span>
    </button>
  {/each}
</div>

<style>
  .dice {
    --held: color-mix(in srgb, var(--game-win-highlight) 40%, var(--game-bg));
    display: grid;
    /* Both axes fixed, so no die is ever sized by the number on it. */
    grid-template-columns: repeat(5, minmax(0, 1fr));
    grid-template-rows: var(--die);
    gap: var(--die-gap);
    width: 100%;
    /* Room for the Held tags, which hang just below their tiles. */
    padding-bottom: calc(var(--die) * 0.13 + 4px);
  }

  .die {
    /* The 3D die fills about 70% of its tile, its number beneath. */
    --die-size: calc(var(--die) * 0.7);
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 2px solid var(--game-grid);
    border-radius: 12%;
    background: var(--game-bg);
    /* Set explicitly: a disabled button would otherwise take the browser's
       greyed-out text. */
    color: var(--game-text);
    font-size: calc(var(--die) * 0.45);
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .die:disabled {
    cursor: default;
  }

  /* Held is a tint, a dashed edge *and* the word, never colour alone. */
  .die.held {
    border-style: dashed;
    background: var(--held);
  }

  /* Hangs just below the tile, in space the row reserves, so the die can fill
     the tile and holding it never moves anything. Positioned absolutely, so
     it never takes part in sizing the tile either. */
  .tag {
    position: absolute;
    top: calc(100% + 3px);
    left: 0;
    right: 0;
    line-height: 1;
    font-size: calc(var(--die) * 0.13);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  @media (hover: hover) and (pointer: fine) {
    .die:hover:not(:disabled, .held) {
      background: var(--btn-hover);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .die {
      transition: none;
    }
  }
</style>
