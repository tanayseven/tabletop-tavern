<!--
  Who is where, for online puzzles and solitaires (see src/lib/net/solo.ts):
  in a race, each player's progress and finishing place; in co-op, the shared
  board's progress. Games put it beside or under their board.
-->
<script lang="ts">
  import type { PlayerView } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'

  let {
    view,
    players,
    you,
  }: {
    view: SoloView<unknown>
    players: PlayerView[]
    you: number | null
  } = $props()

  const percent = (progress: number) => `${Math.round(progress * 100)}%`

  function placeText(place: number): string {
    const suffix =
      place === 1 ? 'st' : place === 2 ? 'nd' : place === 3 ? 'rd' : 'th'
    return `${place}${suffix}`
  }
</script>

<section class="standings" aria-label="Standings">
  {#if view.mode === 'coop'}
    <p class="coop">
      Together: {percent(view.standings[0]?.progress ?? 0)}
      {#if view.standings[0]?.result === 'won'}· Solved!{/if}
      {#if view.standings[0]?.result === 'lost'}· Over{/if}
    </p>
  {:else}
    {#if you === null && view.boardOf !== null}
      <p class="following">
        Watching {players[view.boardOf]?.name ?? 'the leader'}
      </p>
    {/if}
    <ol>
      {#each view.standings as standing (standing.player)}
        <li class:you={standing.player === you}>
          <span class="name"
            >{players[standing.player]?.name ??
              `Player ${standing.player + 1}`}{standing.player === you
              ? ' (you)'
              : ''}</span
          >
          <span class="bar" aria-hidden="true"
            ><span style={`width: ${percent(standing.progress)}`}></span></span
          >
          <span class="state">
            {#if standing.place !== null}
              {placeText(standing.place)}
            {:else if standing.result === 'lost'}
              Out
            {:else}
              {percent(standing.progress)}
            {/if}
          </span>
        </li>
      {/each}
    </ol>
  {/if}
</section>

<style>
  .standings {
    width: 100%;
    max-width: 420px;
    color: var(--text);
  }

  .coop,
  .following {
    margin: 0;
    text-align: center;
    color: var(--text-muted);
  }

  ol {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  li {
    display: grid;
    grid-template-columns: minmax(0, 8em) 1fr 3.5em;
    align-items: center;
    gap: 8px;
    font-size: 0.9375rem;
  }

  li.you .name {
    font-weight: 600;
  }

  .name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .bar {
    height: 8px;
    border: 1px solid var(--border);
    background: var(--btn);
  }

  .bar span {
    display: block;
    height: 100%;
    background: var(--btn-active);
  }

  .state {
    text-align: right;
    color: var(--text-muted);
  }
</style>
