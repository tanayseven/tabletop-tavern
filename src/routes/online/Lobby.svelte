<script lang="ts">
  import { findGame, GAMES } from '../../lib/games'
  import {
    MAX_MEMBERS,
    type OnlineModule,
    type RoomView,
  } from '../../lib/net/protocol'
  import { roomLink } from '../../lib/net/config'
  import { online, send } from '../../lib/net/session.svelte'
  import Invites from './Invites.svelte'
  import PlayersIcon from '../../games/shared/PlayersIcon.svelte'
  import type { Difficulty } from '../../games/shared/difficulty'

  let { room, isHost }: { room: RoomView; isHost: boolean } = $props()

  const onlineGames = GAMES.filter((game) => game.online)

  /** The room link works only while the server that introduces people does. */
  const linkWorks = $derived(online.mode === 'link' && !online.signalLost)
  const link = $derived(roomLink(room.code))
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator
  let copied = $state(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      copied = true
      setTimeout(() => (copied = false), 2000)
    } catch {
      // The link is on screen to copy by hand if the clipboard is refused.
    }
  }

  function share() {
    void navigator
      .share({
        title: 'Tabletop Tavern',
        text: `Join my room ${room.code}`,
        url: link,
      })
      .catch(() => {})
  }

  const members = $derived(new Map(room.members.map((m) => [m.id, m])))
  const mySeat = $derived(
    room.seats.findIndex((s) => s.kind === 'member' && s.id === room.you),
  )
  const game = $derived(room.gameId ? findGame(room.gameId) : undefined)

  /** The chosen game's online module: its seat limits and computer levels. */
  let loaded = $state<OnlineModule | null>(null)
  $effect(() => {
    const load = game?.online
    loaded = null
    if (!load) return
    let current = true
    void load().then((module) => {
      if (current) loaded = module
    })
    return () => {
      current = false
    }
  })
  const minPlayers = $derived(loaded?.game.seats.min ?? Infinity)
  const computer = $derived(loaded?.game.computer ?? null)

  const filled = $derived(room.seats.filter((s) => s.kind !== 'empty').length)
  const watchers = $derived(
    room.members.filter(
      (m) => !room.seats.some((s) => s.kind === 'member' && s.id === m.id),
    ),
  )

  function pick(event: Event) {
    const gameId = (event.currentTarget as HTMLSelectElement).value
    if (gameId) send({ k: 'pick', gameId })
  }

  function addComputer(seat: number, event: Event) {
    const select = event.currentTarget as HTMLSelectElement
    const difficulty = select.value as Difficulty
    select.value = ''
    if (difficulty) send({ k: 'computer', seat, difficulty })
  }

  function nameOf(id: string): string {
    const member = members.get(id)
    if (!member) return 'Player'
    return id === room.you ? `${member.name} (you)` : member.name
  }
</script>

<div class="lobby">
  {#if isHost}
    <section aria-labelledby="invite">
      <h2 id="invite">Invite people</h2>
      {#if linkWorks}
        <p class="note">
          Share this link. Anyone who opens it can join, up to {MAX_MEMBERS} people.
        </p>
        <div class="link">
          <input
            readonly
            value={link}
            aria-label="Room link"
            onfocus={(e) => e.currentTarget.select()}
          />
          <button onclick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
          {#if canShare}
            <button onclick={share}>Share</button>
          {/if}
        </div>
        <p class="note">
          Or join from the app with the code <strong>{room.code}</strong>.
        </p>
        <details class="fallback">
          <summary>Someone can’t get in with the link?</summary>
          <Invites />
        </details>
      {:else}
        <p class="warning" role="status">
          {online.signalLost
            ? 'Lost touch with the online play server, so the room link has stopped working. Everyone here can keep playing; invite anyone else one at a time.'
            : 'Couldn’t reach the online play server, so invite people one at a time.'}
        </p>
        <Invites />
      {/if}
    </section>
  {/if}

  <section aria-labelledby="people">
    <h2 id="people">People ({room.members.length}/{MAX_MEMBERS})</h2>
    <ul class="people">
      {#each room.members as member (member.id)}
        <li>
          <span class="dot" class:off={!member.connected} aria-hidden="true"
          ></span>
          {nameOf(member.id)}
          {#if member.id === 'host'}<span class="tag">host</span>{/if}
          {#if !member.connected}<span class="tag">reconnecting</span>{/if}
        </li>
      {/each}
    </ul>
  </section>

  <section aria-labelledby="game">
    <h2 id="game">Game</h2>
    {#if isHost}
      <select aria-label="Game" value={room.gameId ?? ''} onchange={pick}>
        <option value="" disabled>Choose a game…</option>
        {#each onlineGames as option (option.id)}
          <option value={option.id}>{option.title}</option>
        {/each}
      </select>
    {:else}
      <p class="choice">
        {game?.title ?? 'The host hasn’t chosen a game yet.'}
      </p>
    {/if}

    <!-- The chosen game's own choices (race or co-op, board size, …). The
         host sets them; everyone else sees what was chosen. -->
    {#each loaded?.game.options ?? [] as option (option.id)}
      {@const value = room.options[option.id] ?? option.choices[0].id}
      <div class="option">
        {#if isHost}
          <label>
            {option.label}
            <select
              {value}
              onchange={(event) =>
                send({
                  k: 'option',
                  id: option.id,
                  value: event.currentTarget.value,
                })}
            >
              {#each option.choices as choice (choice.id)}
                <option value={choice.id}>{choice.label}</option>
              {/each}
            </select>
          </label>
        {:else}
          <p class="choice">
            {option.label}: {option.choices.find((c) => c.id === value)
              ?.label ?? value}
          </p>
        {/if}
      </div>
    {/each}
  </section>

  {#if room.gameId}
    <section aria-labelledby="seats">
      <h2 id="seats">Seats</h2>
      <ol class="seats">
        {#each room.seats as seat, index (index)}
          <li>
            <span class="seat-label">Seat {index + 1}</span>
            {#if seat.kind === 'member'}
              <span class="who">{nameOf(seat.id)}</span>
              {#if seat.id === room.you}
                <button onclick={() => send({ k: 'sit', seat: null })}
                  ><PlayersIcon people={1} />Stand up</button
                >
              {/if}
            {:else if seat.kind === 'computer'}
              <span class="who"
                >Computer ({seat.difficulty.replace('-', ' ')})</span
              >
              {#if isHost}
                <button
                  onclick={() =>
                    send({ k: 'computer', seat: index, difficulty: null })}
                  ><PlayersIcon computers={1} />Remove</button
                >
              {/if}
            {:else}
              <span class="who empty">Empty</span>
              <button onclick={() => send({ k: 'sit', seat: index })}>
                <PlayersIcon people={1} />{mySeat === -1
                  ? 'Sit here'
                  : 'Move here'}
              </button>
              {#if isHost && computer}
                <!-- A select can't hold a picture, so it stands beside it. -->
                <span class="add-computer">
                  <PlayersIcon computers={1} />
                  <select
                    aria-label={`Add a computer player to seat ${index + 1}`}
                    onchange={(event) => addComputer(index, event)}
                  >
                    <option value="">Add computer…</option>
                    {#each computer.difficulties as level (level.id)}
                      <option value={level.id}>{level.label}</option>
                    {/each}
                  </select>
                </span>
              {/if}
            {/if}
          </li>
        {/each}
      </ol>
      {#if watchers.length > 0}
        <p class="note">
          Watching: {watchers.map((m) => nameOf(m.id)).join(', ')}
        </p>
      {/if}
    </section>
  {/if}

  <div class="start">
    {#if isHost}
      <button
        class="primary"
        disabled={filled < minPlayers}
        onclick={() => send({ k: 'start' })}>Start game</button
      >
      <p class="note">
        {#if !room.gameId}
          Choose a game first.
        {:else if filled < minPlayers}
          {minPlayers === Infinity
            ? 'Loading the game…'
            : `Needs ${minPlayers} players. Fill the seats with people or computers.`}
        {:else}
          Ready when you are.
        {/if}
      </p>
    {:else}
      <p class="note" role="status">Waiting for the host to start the game.</p>
    {/if}
  </div>
</div>

<style>
  .option label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--text-muted);
  }

  .lobby {
    display: flex;
    flex-direction: column;
    gap: var(--gap-page);
    width: 100%;
    max-width: 560px;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
  }

  .note,
  .choice,
  .warning {
    margin: 0;
    color: var(--text-muted);
  }

  .warning {
    padding: 8px 12px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
  }

  .link {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .link input {
    flex: 1 1 240px;
    min-width: 0;
  }

  .fallback summary {
    cursor: pointer;
    color: var(--text-muted);
    margin-bottom: 8px;
  }

  input,
  select {
    padding: 10px 12px;
    border: 1px solid var(--border);
    background: var(--bg-page);
    color: var(--text);
    font-size: 1rem;
  }

  button {
    padding: 8px 14px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1rem;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  button:disabled {
    cursor: default;
    opacity: 0.6;
  }

  button.primary {
    padding: var(--pad-btn);
    font-size: var(--fs-button);
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  input:focus-visible,
  select:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  ul,
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .people li {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--btn-active);
  }

  .dot.off {
    background: var(--text-muted);
  }

  .tag {
    padding: 0 6px;
    border: 1px solid var(--border);
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .seats li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 8px;
    border: 1px solid var(--border);
  }

  .seat-label {
    color: var(--text-muted);
    min-width: 4.5em;
  }

  .who {
    flex: 1;
    min-width: 0;
  }

  .who.empty {
    color: var(--text-muted);
  }

  .add-computer {
    display: inline-flex;
    align-items: center;
  }

  .start {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
</style>
