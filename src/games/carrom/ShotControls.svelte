<!--
  The striker's sliders (position, aim, power) and the Strike button, shared
  by the local and online screens. `extra` goes after the button, which is
  where the local screen keeps its "Instant result" switch.
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import {
    MAX_AIM,
    MAX_POWER,
    MIN_POWER,
    X_MAX,
    X_MIN,
    type Shot,
  } from './game'
  import { aimWords } from './text'

  let {
    shot = $bindable(),
    canAct,
    placeOk,
    onstrike,
    extra,
  }: {
    shot: Shot
    canAct: boolean
    placeOk: boolean
    onstrike: () => void
    extra?: Snippet
  } = $props()
</script>

<div class="row">
  <label>
    <span>Position</span>
    <input
      type="range"
      min={X_MIN}
      max={X_MAX}
      step="1"
      bind:value={shot.x}
      disabled={!canAct}
    />
  </label>
  <label>
    <span>Aim</span>
    <input
      type="range"
      min={-MAX_AIM}
      max={MAX_AIM}
      step="0.1"
      bind:value={shot.angle}
      aria-valuetext={aimWords(shot.angle)}
      disabled={!canAct}
    />
  </label>
</div>
<div class="row">
  <label>
    <span>Power</span>
    <input
      type="range"
      min={MIN_POWER}
      max={MAX_POWER}
      step="1"
      bind:value={shot.power}
      disabled={!canAct}
    />
  </label>
  <button class="strike" disabled={!canAct || !placeOk} onclick={onstrike}
    >Strike</button
  >
  {@render extra?.()}
</div>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 28px;
  }

  .row label {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    font-size: 0.875rem;
  }

  .row label input[type='range'] {
    flex: 1;
    min-width: 0;
    accent-color: var(--game-win-highlight);
  }

  .strike {
    flex: none;
    padding: 4px 16px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1rem;
    cursor: pointer;
  }

  .strike:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .strike:disabled {
    cursor: default;
    color: var(--text-muted);
  }
</style>
