<!--
  The scorecard: par and every player's score on each hole, the player to
  play marked. Shared by the one-device screen and the online one.
-->
<script lang="ts">
  import { HOLES, parOf } from './course'
  import { totalOf, type Game } from './game'
  import { shortName } from './text'

  let {
    game,
    player,
    over,
    name,
  }: {
    game: Game
    /** Whose turn it is. */
    player: number
    over: boolean
    name: (player: number) => string
  } = $props()

  const roundPar = $derived(parOf(game.holes))
</script>

<table aria-label="Scorecard">
  <thead>
    <tr>
      <th scope="col">
        <span class="long">Hole</span><span class="short">H</span>
      </th>
      {#each game.holes as index, h (index)}
        <th scope="col">
          <span class="short">H</span>{h + 1}
        </th>
      {/each}
      <th scope="col">Total</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <th scope="row">Par</th>
      {#each game.holes as index, h (h)}
        <td>{HOLES[index].par}</td>
      {/each}
      <td>{roundPar}</td>
    </tr>
    {#each Array.from({ length: game.players }, (_, p) => p) as p (p)}
      {@const now = !over && player === p}
      <tr class:now aria-current={now ? 'true' : undefined}>
        <th scope="row">
          <span aria-hidden="true">{now ? '▶ ' : ''}</span><span class="long"
            >{name(p)}</span
          ><span class="short" aria-hidden="true">{shortName(p)}</span>
        </th>
        {#each game.scores[p] as score, h (h)}
          <td>{score ?? ''}</td>
        {/each}
        <td>{totalOf(game, p)}</td>
      </tr>
    {/each}
  </tbody>
</table>

<style>
  table {
    border-collapse: collapse;
    font-size: 14px;
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    padding: 2px 5px;
    border: 1px solid color-mix(in srgb, var(--game-grid) 35%, var(--game-bg));
    text-align: center;
  }

  tbody th {
    text-align: left;
    white-space: nowrap;
  }

  tr.now {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
    font-weight: 700;
  }

  .short {
    display: none;
  }

  @media (max-width: 440px) {
    .long {
      display: none;
    }

    .short {
      display: inline;
    }
  }
</style>
