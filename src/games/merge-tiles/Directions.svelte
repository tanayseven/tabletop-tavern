<!--
  The four slide buttons under the Merge Tiles board, shared by the local and
  online screens.
-->
<script lang="ts">
  import type { Direction } from './game'

  let {
    disabled,
    onslide,
    el = $bindable(null),
  }: {
    disabled: boolean
    onslide: (direction: Direction) => void
    el?: HTMLElement | null
  } = $props()

  const BUTTONS: { direction: Direction; arrow: string; label: string }[] = [
    { direction: 'up', arrow: '↑', label: 'Up' },
    { direction: 'left', arrow: '←', label: 'Left' },
    { direction: 'down', arrow: '↓', label: 'Down' },
    { direction: 'right', arrow: '→', label: 'Right' },
  ]
</script>

<div class="directions" bind:this={el}>
  {#each BUTTONS as button (button.direction)}
    <button
      class="tool"
      aria-label={button.label}
      {disabled}
      onclick={() => onslide(button.direction)}
    >
      <span aria-hidden="true">{button.arrow}</span>
      {button.label}
    </button>
  {/each}
</div>

<style>
  /* Four buttons sharing the board's width, on one line at any size. */
  .directions {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    width: var(--board-size);
  }

  .tool {
    min-width: 0;
    padding: 8px 4px;
    font-size: 1rem;
    white-space: nowrap;
    overflow: hidden;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .tool:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .tool:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .tool:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .tool {
      transition: none;
    }
  }
</style>
