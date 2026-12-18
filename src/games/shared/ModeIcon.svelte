<!--
  A picture of who plays, for the mode buttons: two people for Player vs
  Player, a person and a computer for Player vs Computer. A thin name over
  PlayersIcon, which draws any mix of people and computers.
-->
<script lang="ts">
  import PlayersIcon from './PlayersIcon.svelte'
  import type { Mode } from './setup'

  let { mode }: { mode: Mode } = $props()
</script>

{#if mode === 'pvp'}
  <PlayersIcon people={2} />
{:else}
  <PlayersIcon people={1} computers={1} />
{/if}
