<!--
  The two score panels above the dice, shared by the local and online
  screens. The active seat's panel is highlighted and reads "to roll" (or
  "final turn"), so the turn never rests on colour alone.
-->
<script lang="ts">
  import { isFinalTurn, type Game } from './game'
  import { points, type Names } from './text'

  let { game, names }: { game: Game; names: Names } = $props()

  const over = $derived(game.phase === 'over')
</script>

<div class="panels">
  {#each names as name, seat (seat)}
    {@const active = !over && game.turn === seat}
    <div
      class="panel"
      class:active
      role="group"
      aria-label={`${name}: ${points(game.scores[seat])} points${active ? ', to roll' : ''}`}
    >
      <span class="name">{name}</span>
      <span class="points">{points(game.scores[seat])}</span>
      <!-- Always rendered, so the panel's height never changes as the
           turn passes. -->
      <span class="tag" class:hidden={!active}>
        {active && isFinalTurn(game) ? 'final turn' : 'to roll'}
      </span>
    </div>
  {/each}
</div>

<style>
  .panels {
    display: grid;
    /* Both axes explicit, so neither panel sizes the other. */
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto;
    gap: var(--die-gap);
  }

  .panel {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    min-height: 0;
    padding: 6px 4px;
    border: 2px solid color-mix(in srgb, var(--game-grid) 30%, var(--game-bg));
    background: var(--game-bg);
  }

  /* The highlight never stands alone: the panel also reads "to roll". */
  .panel.active {
    border-color: var(--game-win-highlight);
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 16%,
      var(--game-bg)
    );
  }

  .name {
    font-size: 0.95rem;
    max-width: 100%;
    overflow-wrap: anywhere;
    text-align: center;
  }

  .points {
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.2;
  }

  .tag {
    font-size: 0.8rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .tag.hidden {
    visibility: hidden;
  }
</style>
