<!--
  Online play: hosting or joining a room, its lobby, and the game in progress.
  `code` is null on the start screen and the room's code otherwise, which is
  also what a room link opens. An invite link (the fallback when the
  signalling server can't be reached) adds `invite`, the host's half of the
  connection for one guest.
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import ThemeToggle from '../components/ThemeToggle.svelte'
  import { findGame } from '../lib/games'
  import { inviteFromLink } from '../lib/net/invite'
  import { webrtcAvailable } from '../lib/net/peer'
  import {
    host,
    joinByCode,
    joinByInvite,
    leave,
    online,
    savedName,
    send,
    type Failure,
  } from '../lib/net/session.svelte'
  import { router } from '../lib/router.svelte'
  import Lobby from './online/Lobby.svelte'
  import Playing from './online/Playing.svelte'

  let {
    code,
    invite,
    game = null,
  }: {
    code: string | null
    invite: string | null
    game?: string | null
  } = $props()

  /** The game this page was opened from, if it can be played online. */
  const fromGame = $derived.by(() => {
    const found = game ? findGame(game) : undefined
    return found?.online ? found : undefined
  })

  const supported = webrtcAvailable()
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator

  let name = $state(savedName())
  let joinText = $state('')
  let badLink = $state(false)
  let copied = $state(false)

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

  // Once in, drop the used invite from the address, so reloading or sharing
  // the page doesn't hand out a link that no longer works.
  $effect(() => {
    if (room && invite) router.replace(`/online/${room.code}`)
  })

  // Opening another link in the same tab starts afresh rather than showing
  // the last one's failure.
  let shown: string | null = null
  $effect(() => {
    const route = `${code}/${invite}`
    if (shown !== null && route !== shown) {
      untrack(() => {
        if (online.status.kind === 'failed') leave()
      })
    }
    shown = route
  })

  const FAILURES: Record<Failure, string> = {
    'no-room':
      'There’s no room with that code. Check it, or ask the host for a new link.',
    busy: 'The online play server is busy. Try again in a minute, or ask the host for an invite link.',
    offline:
      'Couldn’t reach the online play server. Ask the host to send you an invite link instead: they can make one in the room.',
    'bad-invite':
      'This invite link doesn’t work. It may have been cut short when it was copied: ask the host for a new one.',
    closed: 'The host closed this room.',
    full: 'This room is full: it holds 10 people.',
    version:
      'You and the host are on different versions of Tabletop Tavern. Update and try again.',
    unreachable:
      'Couldn’t connect to the host. Some networks block direct connections between devices.',
    expired:
      'The host didn’t let you in in time. Ask them for a new invite link.',
    lost: 'Lost the connection to the host. Ask them for a new invite link to get back in; if a game is under way, your seat is kept.',
  }

  async function startHosting(event: SubmitEvent) {
    event.preventDefault()
    const opened = await host(name)
    // Opened from a game's screen: the room starts with that game chosen.
    // The host can still change it in the lobby.
    if (fromGame) send({ k: 'pick', gameId: fromGame.id })
    router.navigate(`/online/${opened}`)
  }

  /** A room code, a room link or an invite link, however it was pasted. */
  function openJoin(event: SubmitEvent) {
    event.preventDefault()
    const found = inviteFromLink(joinText)
    if (found) {
      badLink = false
      router.navigate(`/online/${found.room}/${found.invite}`)
      return
    }
    const text = joinText.trim()
    const room =
      /#\/online\/([A-Za-z]{6})\/?$/.exec(text)?.[1] ??
      /^([A-Za-z]{6})$/.exec(text)?.[1]
    badLink = !room
    if (room) router.navigate(`/online/${room.toUpperCase()}`)
  }

  function joinThisRoom(event: SubmitEvent) {
    event.preventDefault()
    if (invite) void joinByInvite(invite, name)
    else if (code) void joinByCode(code, name)
  }

  async function copyReply(reply: string) {
    try {
      await navigator.clipboard.writeText(reply)
      copied = true
      setTimeout(() => (copied = false), 2000)
    } catch {
      // The code is on screen to copy by hand if the clipboard is refused.
    }
  }

  function shareReply(reply: string) {
    void navigator.share({ text: reply }).catch(() => {})
  }

  function exit() {
    leave()
    // Back to the game it was opened from, if any, before a room exists.
    router.navigate(fromGame && !inRoom ? `/game/${fromGame.id}` : '/menu')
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
      {:else if fromGame}
        ← <span class="wide-only">Back</span>
      {:else}
        ← <span class="wide-only">Menu</span>
      {/if}
    </button>
    <h1>
      {room
        ? `Room ${room.code}`
        : fromGame
          ? `${fromGame.title} online`
          : 'Play online'}
    </h1>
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
        <Lobby {room} {isHost} />
      {/if}
      {#if status.kind === 'reconnecting'}
        <p class="banner" role="status">Connection lost. Reconnecting…</p>
      {/if}
    {:else if status.kind === 'connecting'}
      <p class="message" role="status">Connecting…</p>
    {:else if status.kind === 'answering'}
      <p class="message" role="status">Making your reply code…</p>
    {:else if status.kind === 'replied'}
      <div class="panel">
        <h2>Send this reply code to the host</h2>
        <p class="note">
          Send it back the same way the invite reached you. You’re in as soon as
          they paste it. Keep this page open until then.
        </p>
        <textarea
          readonly
          rows="5"
          aria-label="Reply code"
          value={status.reply}
          onfocus={(e) => e.currentTarget.select()}></textarea>
        <div class="buttons">
          <button class="primary" onclick={() => copyReply(status.reply)}>
            {copied ? 'Copied' : 'Copy reply code'}
          </button>
          {#if canShare}
            <button onclick={() => shareReply(status.reply)}>Share</button>
          {/if}
        </div>
        <p class="note" role="status">Waiting for the host…</p>
      </div>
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
            {#if fromGame}
              You get a link to share, and the room starts with {fromGame.title}.
              Your device runs the game for everyone.
            {:else}
              You get a link to share. Your device runs the game for everyone.
            {/if}
          </p>
          <button class="primary" type="submit">Host</button>
        </form>

        <form class="option" onsubmit={openJoin}>
          <h2>Join a room</h2>
          <p class="note">
            Open the link the host sent you, or paste it or the room code here.
          </p>
          <label>
            Room code or link
            <input
              bind:value={joinText}
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              placeholder="ABCDEF"
            />
          </label>
          {#if badLink}
            <p class="note" role="alert">
              That isn’t a room code or link. Check it was copied in full.
            </p>
          {/if}
          <button type="submit">Join</button>
        </form>

        <p class="note">
          Players in a room see your name and your device’s network address.
          <a href="#/privacy">What online play shares</a>
        </p>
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

  input,
  textarea {
    padding: 10px 12px;
    border: 1px solid var(--border);
    background: var(--bg-page);
    color: var(--text);
    font-size: 1.125rem;
  }

  textarea {
    font-family: inherit;
    font-size: 1rem;
    resize: vertical;
    word-break: break-all;
  }

  .banner {
    margin: var(--gap-grid) auto 0;
    padding: 8px 12px;
    border: 1px solid var(--border);
    background: var(--btn);
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  input:focus-visible,
  textarea:focus-visible,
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

  .note a {
    color: var(--text);
  }

  .message {
    font-size: var(--fs-button);
  }
</style>
