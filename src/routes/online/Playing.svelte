<!--
  The game in progress: the game's own online screen, fed from the host's view.
-->
<script lang="ts">
  import { findGame } from '../../lib/games'
  import type { RoomView } from '../../lib/net/protocol'
  import { online, send } from '../../lib/net/session.svelte'
  import Invites from './Invites.svelte'

  let { room, isHost }: { room: RoomView; isHost: boolean } = $props()

  const game = $derived(room.gameId ? findGame(room.gameId) : undefined)
  const loading = $derived(
    game?.online?.() ?? Promise.reject(new Error('no online version')),
  )
  const playing = $derived(room.playing!)
  /**
   * Someone dropped out and their seat is held. Through the room link they
   * find their own way back; otherwise it takes a new invite.
   */
  const away = $derived(room.members.filter((m) => !m.connected))
  const needsInvite = $derived(online.mode === 'invite' || online.signalLost)

  function act(action: unknown) {
    send({ k: 'act', action })
  }
</script>

<div class="playing">
  <p class="who">
    {game?.title ?? 'Game'} ·
    {playing.players.map((p) => p.name).join(' vs ')}
    {#if playing.you === null}<span class="tag">watching</span>{/if}
  </p>

  {#await loading}
    <p class="note">Loading…</p>
  {:then module}
    <module.component
      view={playing.view}
      you={playing.you}
      players={playing.players}
      {act}
    />
  {:catch}
    <p class="note">This game failed to load. Try leaving and joining again.</p>
  {/await}

  {#if isHost && needsInvite && away.length > 0}
    <details class="back-in">
      <summary>
        {away.map((m) => m.name).join(', ')} lost the connection. Invite them back
      </summary>
      <Invites />
    </details>
  {/if}

  {#if isHost}
    <button class="end" onclick={() => send({ k: 'end' })}>Back to lobby</button
    >
  {/if}
</div>

<style>
  .playing {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
  }

  .who,
  .note {
    margin: 0;
    color: var(--text-muted);
    text-align: center;
  }

  .tag {
    margin-left: 6px;
    padding: 0 6px;
    border: 1px solid var(--border);
    font-size: 0.875rem;
  }

  .back-in {
    width: 100%;
    max-width: 560px;
  }

  .back-in summary {
    cursor: pointer;
    margin-bottom: 8px;
  }

  .end {
    padding: 8px 16px;
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 1rem;
    cursor: pointer;
    text-decoration: underline;
  }

  .end:hover {
    color: var(--text);
  }
</style>
