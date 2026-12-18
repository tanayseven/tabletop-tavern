<!--
  The Shade / Cross switch under the grid, shared by the local puzzle and the
  online one. The screen decides where it sits and when it is hidden.
-->
<script lang="ts">
  import type { Tool } from './game'

  let {
    tool = $bindable('shade'),
    hidden = false,
  }: {
    tool?: Tool
    /** Hidden with visibility and `inert`, so its space stays reserved. */
    hidden?: boolean
  } = $props()
</script>

<div class="tools" class:hidden inert={hidden} role="group" aria-label="Tool">
  <!-- The symbol is decoration; the label is the name alone. -->
  <button
    aria-label="Shade"
    aria-pressed={tool === 'shade'}
    onclick={() => (tool = 'shade')}
    >Shade <span aria-hidden="true">■</span></button
  >
  <button
    aria-label="Cross"
    aria-pressed={tool === 'cross'}
    onclick={() => (tool = 'cross')}
    >Cross <span aria-hidden="true">×</span></button
  >
</div>

<style>
  .tools {
    grid-area: 1 / 1;
    min-width: 0;
    display: flex;
    gap: 12px;
  }

  .tools button {
    flex: 1;
    min-width: 0;
    padding: 8px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1.125rem;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .tools button:active,
  .tools button[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .hidden {
    visibility: hidden;
  }

  @media (hover: hover) and (pointer: fine) {
    .tools button:hover:not([aria-pressed='true']) {
      background: var(--btn-hover);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tools button {
      transition: none;
    }
  }
</style>
