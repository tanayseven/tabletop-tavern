<!--
  The five dice, shared by the local and online screens. Each is a button
  that holds or releases it; the caller decides when that is allowed. Sized
  by the --die and --die-gap custom properties the caller sets.
-->
<script lang="ts">
  import { dieLabel } from './text'

  let {
    dice,
    held,
    disabled,
    onhold,
  }: {
    dice: readonly number[]
    held: readonly boolean[]
    disabled: boolean
    onhold: (die: number) => void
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
      <span class="face">{face === 0 ? '–' : face}</span>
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
  }

  .die {
    position: relative;
    display: grid;
    place-items: center;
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

  /* Absolutely positioned so the word never takes part in sizing the die. */
  .tag {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 6%;
    font-size: calc(var(--die) * 0.17);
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
