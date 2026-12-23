<script lang="ts">
  import { reducedMotion } from '../motion'
  import { describeStat, type Stat } from './stat'

  let { stat }: { stat: Stat } = $props()

  let valueEl = $state<HTMLElement | null>(null)

  // A plain variable, not state: it only remembers what was last drawn, so
  // the tile doesn't pop when it first appears or when a new game resets it.
  let previous: number | string | null = null
  $effect(() => {
    const value = stat.value
    const rose =
      typeof value === 'number' &&
      typeof previous === 'number' &&
      value > previous
    previous = value
    if (!rose || !stat.pulse || reducedMotion()) return
    valueEl?.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.25)' },
        { transform: 'scale(1)' },
      ],
      { duration: 150, easing: 'ease-out' },
    )
  })
</script>

<!-- One labelled group, its parts hidden, so a screen reader hears "Light: 167 pips, 0 pts"
     rather than four loose fragments. -->
<div
  class="tile"
  class:active={stat.active}
  role="group"
  aria-label={describeStat(stat)}
>
  <span class="figures" aria-hidden="true">
    <span class="value" bind:this={valueEl}>{stat.value}</span>
    {#if stat.unit}<span class="small">{stat.unit}</span>{/if}
    {#if stat.detail}<span class="small">{stat.detail}</span>{/if}
  </span>
  <span class="label" aria-hidden="true">{stat.label}</span>
</div>

<style>
  .tile {
    position: relative;
    flex: 1 1 0;
    min-width: 0;
    max-width: 180px;
    padding: 4px;
    display: flex;
    flex-direction: column;
    align-items: center;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--btn);
    color: var(--text);
    text-align: center;
    white-space: nowrap;
  }

  .figures {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: center;
    column-gap: 4px;
  }

  .value {
    display: inline-block;
    font-size: 1.375rem;
    font-weight: 700;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
  }

  .small,
  .label {
    font-size: 0.75rem;
    line-height: 1.25;
    color: var(--text-muted);
  }

  .label {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* The turn is a ring and a pointer, never colour alone. Neither takes part
     in sizing, so the tiles don't move as the turn passes. */
  .active {
    border-color: var(--text);
    box-shadow: inset 0 0 0 1px var(--text);
  }

  .active .label {
    color: var(--text);
    font-weight: 600;
  }

  .active::before {
    content: '';
    position: absolute;
    top: 5px;
    left: var(--pointer-left, 5px);
    width: var(--pointer-width, 7px);
    height: 10px;
    background: var(--text);
    clip-path: polygon(0 0, 100% 50%, 0 100%);
  }

  @media (max-height: 700px) {
    .tile {
      padding: 0 4px 1px;
    }

    .value {
      font-size: 1.125rem;
      line-height: 1;
    }

    .small,
    .label {
      font-size: 0.6875rem;
      line-height: 1.15;
    }
  }
</style>
