<!--
  The row of digit keys and Erase under the board, shared by the local puzzle
  and the online one. The screen decides where it sits and when it is hidden.
-->
<script lang="ts">
  import { DIGITS, type Digit } from './grid'

  let {
    onplace,
    onerase,
    hidden = false,
    building = false,
  }: {
    onplace: (digit: Digit) => void
    onerase: () => void
    /** Hidden with visibility and `inert`, so its space stays reserved. */
    hidden?: boolean
    /** Still shown, but `inert`, while a puzzle is being built. */
    building?: boolean
  } = $props()
</script>

<div
  class="pad"
  class:hidden
  inert={hidden || building}
  role="group"
  aria-label="Number pad"
>
  {#each DIGITS as digit (digit)}
    <button class="key" onclick={() => onplace(digit)}>{digit}</button>
  {/each}
  <!-- A symbol, because the word does not fit a key this narrow at the
       minimum window; the name lives in the label and the tooltip. -->
  <button class="key erase" aria-label="Erase" title="Erase" onclick={onerase}
    >⌫</button
  >
</div>

<style>
  /* One row of ten keys the board's width: about 29px each at the minimum
     window, and a full 44px tall, which is what a finger needs. */
  .pad {
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    grid-template-rows: 44px;
    gap: 4px;
    min-width: 0;
  }

  .key {
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1.25rem;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .key:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .hidden {
    visibility: hidden;
  }

  @media (hover: hover) and (pointer: fine) {
    .key:hover {
      background: var(--btn-hover);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .key {
      transition: none;
    }
  }
</style>
