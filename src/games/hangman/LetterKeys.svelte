<!--
  The on-screen keyboard, A to Z. Shared by the local and online screens.
-->
<script lang="ts">
  import { ALPHABET, type KeyState } from './game'

  let {
    stateOf,
    locked,
    onpress,
    keyboard = $bindable(null),
  }: {
    stateOf: (letter: string) => KeyState
    /** No key can be pressed: the round is over, or it isn't your turn. */
    locked: boolean
    onpress: (letter: string) => void
    keyboard?: HTMLElement | null
  } = $props()

  function keyLabel(letter: string): string {
    const state = stateOf(letter)
    if (state === 'right') return `${letter}, in the word`
    if (state === 'wrong') return `${letter}, not in the word`
    return letter
  }
</script>

<div class="keys" role="group" aria-label="Letters" bind:this={keyboard}>
  {#each ALPHABET as letter (letter)}
    {@const state = stateOf(letter)}
    <button
      class="key"
      class:right={state === 'right'}
      class:wrong={state === 'wrong'}
      aria-label={keyLabel(letter)}
      aria-disabled={state !== 'unused' || locked}
      onclick={() => onpress(letter)}
    >
      {letter}{#if state === 'right'}<span class="tick" aria-hidden="true"
          >✓</span
        >{/if}
    </button>
  {/each}
</div>

<style>
  /* 7 x 4, alphabetical, every row and column fixed and equal. */
  .keys {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-template-rows: repeat(4, clamp(36px, 5.5vh, 48px));
    gap: 4px;
  }

  .key {
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 1px;
    padding: 0;
    border: 1px solid var(--game-grid);
    background: var(--game-bg);
    color: var(--game-text);
    font-size: 1.125rem;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .key:hover:not([aria-disabled='true']) {
      background: color-mix(in srgb, var(--game-grid) 12%, var(--game-bg));
    }
  }

  .key[aria-disabled='true'] {
    cursor: default;
  }

  /* Right letters carry a tick as well as a tint; wrong ones are struck
     through. Both tints are the key's own colour mixed, never a fade, so they
     read the same over either palette. */
  .key.right {
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    border-color: var(--game-o);
  }

  .key.wrong {
    background: color-mix(in srgb, var(--game-grid) 18%, var(--game-bg));
    color: color-mix(in srgb, var(--game-text) 65%, var(--game-bg));
    text-decoration: line-through;
    text-decoration-thickness: 2px;
  }

  .tick {
    font-size: 0.75em;
    color: var(--game-o);
  }

  @media (prefers-reduced-motion: reduce) {
    .key {
      transition: none;
    }
  }
</style>
