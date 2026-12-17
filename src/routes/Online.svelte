<!--
  Online play: hosting or joining a room, its lobby, and the game in progress.
  `code` is null on the start screen and the room's code otherwise, which is
  also what an invite link opens.
-->
<script lang="ts">
  import ThemeToggle from '../components/ThemeToggle.svelte'
  import { webrtcAvailable } from '../lib/net/peer'
  import {
    host,
    join,
    leave,
    online,
    savedName,
    type Failure,
  } from '../lib/net/session.svelte'
  import { router } from '../lib/router.svelte'
  import Lobby from './online/Lobby.svelte'
  import Playing from './online/Playing.svelte'

  let { code }: { code: string | null } = $props()

  const supported = webrtcAvailable()

  let name = $state(savedName())
  let typedCode = $state('')

  const status = $derived(online.status)
  /** The room this page is showing, once we're in it. */
  const room = $derived(
    (status.kind === 'ready' || status.kind === 'reconnecting') &&
      online.view?.code === code
      ? online.view
      : null,
  )
  const inRoom = $derived(room !== null)
  const isHost = $derived(online.role === 'host')

  const FAILURES: Record<Failure, string> = {
    'no-room':
      'There’s no room with that code. Check it, or ask the host for a new link.',
    closed: 'The host closed this room.',
    full: 'This room is full: it holds 10 people.',
    busy: 'The online play server is busy. Try again in a minute.',
    version:
      'You and the host are on different versions of Tabletop Tavern. Update and try again.',
    offline:
      'Couldn’t reach the online play server. Check your connection and try again.',
    unreachable:
      'Couldn’t connect to the host. Some networks block direct connections between devices.',
  }

  async function startHosting(event: SubmitEvent) {
    event.preventDefault()
    const opened = await host(name)
    if (opened) router.navigate(`/online/${opened}`)
  }

  function joinByCode(event: SubmitEvent) {
    event.preventDefault()
    const cleaned = typedCode.trim().toUpperCase()
    if (!/^[A-Z]{6}$/.test(cleaned)) return
    router.navigate(`/online/${cleaned}`)
  }

  function joinThisRoom(event: SubmitEvent) {
    event.preventDefault()
    if (code) void join(code, name)
  }

  function exit() {
    leave()
    router.navigate('/menu')
  }

  function tryAgain() {
    leave()
  }
</script>

<div class="host">
  <header>
    <button class="back" onclick={exit}>
      {#if inRoom}
        {isHost ? 'Close room' : 'Leave room'}
      {:else}
        ← Menu
      {/if}
    </button>
    <h1>{room ? `Room ${room.code}` : 'Play online'}</h1>
    <ThemeToggle />
  </header>

  <div class="stage">
    {#if !supported}
      <div class="panel">
        <p class="message">
          Online play isn’t available here: this browser or app can’t make
          direct connections between devices. The web version at
          tabletoptavern.tanay.tech works in any up-to-date browser.
        </p>
      </div>
    {:else if room}
      {#if room.playing}
        <Playing {room} {isHost} />
      {:else}
        <Lobby {room} {isHost} signalLost={online.signalLost} />
      {/if}
      {#if status.kind === 'reconnecting'}
        <p class="banner" role="status">Connection lost. Reconnecting…</p>
      {/if}
    {:else if status.kind === 'connecting'}
      <p class="message" role="status">Connecting…</p>
    {:else if status.kind === 'failed'}
      <div class="panel">
        <p class="message" role="alert">{FAILURES[status.reason]}</p>
        <button class="primary" onclick={tryAgain}>Try again</button>
      </div>
    {:else if code}
      <form class="panel" onsubmit={joinThisRoom}>
        <h2>Join room {code}</h2>
        <label>
          Your name
          <input
            bind:value={name}
            maxlength="20"
            autocomplete="nickname"
            placeholder="Your name"
          />
        </label>
        <button class="primary" type="submit">Join</button>
      </form>
    {:else}
      <div class="panel">
        <label>
          Your name
          <input
            bind:value={name}
            maxlength="20"
            autocomplete="nickname"
            placeholder="Your name"
          />
        </label>

        <form class="option" onsubmit={startHosting}>
          <h2>Host a room</h2>
          <p class="note">
            You get a link to share. Your device runs the game for everyone.
          </p>
          <button class="primary" type="submit">Host</button>
        </form>

        <form class="option" onsubmit={joinByCode}>
          <h2>Join a room</h2>
          <label>
            Room code
            <input
              bind:value={typedCode}
              maxlength="6"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              placeholder="ABCDEF"
            />
          </label>
          <button type="submit">Join</button>
        </form>
      </div>
    {/if}
  </div>
</div>

<style>
  .host {
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--bg-page);
    color: var(--text);
    padding-top: env(safe-area-inset-top);
    padding-bottom: env(safe-area-inset-bottom);
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--gap-grid);
    padding: var(--pad-page);
    border-bottom: 1px solid var(--border);
  }

  h1 {
    margin: 0 auto 0 0;
    font-size: clamp(1.125rem, 5vw, 1.5rem);
    font-weight: 600;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .back {
    white-space: nowrap;
    padding: 8px 12px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
  }

  .back:hover {
    background: var(--btn-hover);
  }

  .stage {
    flex: 1;
    display: flex;
    flex-direction: column;
    padding: var(--pad-page);
    overflow: auto;
  }

  /* Auto margins rather than centring the flex box, so tall content can still
     be scrolled to (see CLAUDE.md's layout traps). */
  .stage > :global(*) {
    margin-inline: auto;
  }

  .stage > :global(:first-child) {
    margin-top: auto;
  }

  .stage > :global(:last-child) {
    margin-bottom: auto;
  }

  .panel {
    display: flex;
    flex-direction: column;
    gap: var(--gap-grid);
    width: 100%;
    max-width: 420px;
  }

  .option {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: var(--gap-grid);
    border-top: 1px solid var(--border);
  }

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--fs-note);
    color: var(--text-muted);
  }

  input {
    padding: 10px 12px;
    border: 1px solid var(--border);
    background: var(--bg-page);
    color: var(--text);
    font-size: 1.125rem;
  }

  input:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .panel button {
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
  }

  .panel button:hover {
    background: var(--btn-hover);
  }

  .panel button.primary {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .note,
  .message {
    margin: 0;
    color: var(--text-muted);
  }

  .message {
    font-size: var(--fs-button);
  }

  .banner {
    margin: var(--gap-grid) auto 0;
    padding: 8px 12px;
    border: 1px solid var(--border);
    background: var(--btn);
  }
</style>
