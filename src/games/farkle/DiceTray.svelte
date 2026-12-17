<!--
  The six dice, shared by the local and online screens. Each die is a button
  that chooses it or puts it back; which ones can be tapped is the caller's
  call. Sized by the --die and --die-gap custom properties the caller sets.
-->
<script lang="ts">
  import type { Die } from './game'

  let {
    dice,
    canTap,
    ontap,
  }: {
    dice: readonly Die[]
    canTap: (die: Die, index: number) => boolean
    ontap: (index: number) => void
  } = $props()

  /**
   * Where the pips sit on a 3x3 grid, cells numbered left to right, top to
   * bottom, for each face.
   */
  const PIPS: Record<number, readonly number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  }
  const NINE = [0, 1, 2, 3, 4, 5, 6, 7, 8]

  function dieLabel(die: Die, index: number): string {
    const where = `Die ${index + 1}`
    if (die.face === null) return `${where}: not rolled yet`
    if (die.state === 'chosen') return `${where}: ${die.face}, kept`
    if (die.state === 'aside') return `${where}: ${die.face}, set aside`
    return `${where}: ${die.face}`
  }

  function choiceLabel(die: Die): string {
    if (die.state === 'chosen') return 'kept'
    if (die.state === 'aside') return 'aside'
    return ''
  }
</script>

<div class="tray" role="group" aria-label="Dice">
  {#each dice as die, index (index)}
    <button
      class="die"
      class:chosen={die.state === 'chosen'}
      class:aside={die.state === 'aside'}
      class:blank={die.face === null}
      disabled={!canTap(die, index)}
      aria-pressed={die.state === 'chosen'}
      aria-label={dieLabel(die, index)}
      onclick={() => ontap(index)}
    >
      <span class="pips" aria-hidden="true">
        {#each NINE as cell (cell)}
          <span
            class="pip"
            class:on={die.face !== null && PIPS[die.face].includes(cell)}
          ></span>
        {/each}
      </span>
      <span class="word" aria-hidden="true">{choiceLabel(die)}</span>
    </button>
  {/each}
</div>

<style>
  .tray {
    display: grid;
    /* Both axes are fixed: six equal columns and one row exactly a die tall,
       so no die changes size when it is chosen, set aside or rolled, and an
       empty slot is the same size as a full one. */
    grid-template-columns: repeat(6, 1fr);
    grid-template-rows: var(--die);
    gap: var(--die-gap);
  }

  .die {
    position: relative;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 2px solid color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));
    border-radius: 14%;
    background: var(--game-bg);
    color: var(--game-text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .die:disabled {
    cursor: default;
  }

  /* Hover is a nicety for a mouse, never the only sign a die can be tapped;
     gated so a touch screen doesn't leave a die looking stuck. */
  @media (hover: hover) and (pointer: fine) {
    .die:hover:not(:disabled, .chosen, .aside) {
      background: color-mix(in srgb, var(--game-grid) 12%, var(--game-bg));
    }
  }

  /* Chosen: a stronger border (drawn inside, so the box never changes) and
     the word "kept", never colour alone. */
  .die.chosen {
    border-color: var(--game-win-highlight);
    box-shadow: inset 0 0 0 2px var(--game-win-highlight);
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
  }

  /* Set aside earlier: dashed, with the word "aside". The pips are dimmed by
     mixing their own colour, not by opacity, which would blend them into a
     surface that is dark in one palette and light in the other. */
  .die.aside {
    border-style: dashed;
    border-color: var(--game-grid);
    background: color-mix(in srgb, var(--game-grid) 10%, var(--game-bg));
    color: color-mix(in srgb, var(--game-text) 60%, var(--game-bg));
  }

  .pips {
    position: absolute;
    inset: 12% 14% 26%;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    place-items: center;
  }

  .pip {
    width: 70%;
    aspect-ratio: 1;
    min-width: 0;
    min-height: 0;
    border-radius: 50%;
  }

  .pip.on {
    background: currentColor;
  }

  .word {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 4%;
    font-size: calc(var(--die) * 0.19);
    font-weight: 600;
    line-height: 1;
    text-align: center;
  }

  @media (prefers-reduced-motion: reduce) {
    .die {
      transition: none;
    }
  }
</style>
