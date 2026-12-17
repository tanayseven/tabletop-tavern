<!--
  The host's invites. With no server to introduce devices, each guest gets
  their own single-use link, and their device answers with a reply code that
  the host pastes back here.
-->
<script lang="ts">
  import {
    acceptReply,
    cancelInvite,
    canInvite,
    newInvite,
    online,
    type ReplyResult,
  } from '../../lib/net/session.svelte'

  const canShare = typeof navigator !== 'undefined' && 'share' in navigator

  let making = $state(false)
  let copied = $state<string | null>(null)
  let reply = $state('')
  let result = $state<ReplyResult | null>(null)

  const invites = $derived(online.invites)
  // canInvite reads the room's reactive state, so this follows it.
  const allowed = $derived(canInvite())

  const RESULTS: Record<ReplyResult, string> = {
    connecting: 'Connecting…',
    'not-a-reply':
      'That isn’t a reply code. Check it was copied in full and try again.',
    'no-invite':
      'That reply is for an invite that’s already used or cancelled. Make a new invite for them.',
    version:
      'They’re on a different version of Tabletop Tavern. You both need the same one.',
  }

  async function make() {
    making = true
    try {
      await newInvite()
    } finally {
      making = false
    }
  }

  async function copy(id: string, link: string) {
    try {
      await navigator.clipboard.writeText(link)
      copied = id
      setTimeout(() => {
        if (copied === id) copied = null
      }, 2000)
    } catch {
      // The link is on screen to copy by hand if the clipboard is refused.
    }
  }

  function share(link: string) {
    void navigator
      .share({ title: 'Tabletop Tavern', text: 'Join my game', url: link })
      .catch(() => {})
  }

  async function connect(event: SubmitEvent) {
    event.preventDefault()
    if (!reply.trim()) return
    result = await acceptReply(reply)
    if (result === 'connecting') reply = ''
  }

  const STATES = {
    waiting: 'Waiting for their reply code.',
    connecting: 'Connecting…',
    failed: 'Couldn’t connect. Cancel this one and make a new invite.',
  }
</script>

<div class="invites">
  <p class="note">
    Each person needs their own invite link, and each link works once. Send it
    to them however you like. Opening it gives them a reply code to send back to
    you; paste it below to let them in.
  </p>

  <button class="new" disabled={!allowed || making} onclick={make}>
    {making ? 'Making an invite…' : 'New invite link'}
  </button>
  {#if !allowed && !making}
    <p class="note">The room is full: it holds 10 people.</p>
  {/if}

  {#if invites.length > 0}
    <ol class="list">
      {#each invites as invite, index (invite.id)}
        <li>
          <div class="row">
            <input
              readonly
              value={invite.link}
              aria-label={`Invite link ${index + 1}`}
              onfocus={(e) => e.currentTarget.select()}
            />
            <button onclick={() => copy(invite.id, invite.link)}>
              {copied === invite.id ? 'Copied' : 'Copy'}
            </button>
            {#if canShare}
              <button onclick={() => share(invite.link)}>Share</button>
            {/if}
            <button onclick={() => cancelInvite(invite.id)}>Cancel</button>
          </div>
          <p class="note" class:bad={invite.state === 'failed'}>
            {STATES[invite.state]}
          </p>
        </li>
      {/each}
    </ol>

    <form class="reply" onsubmit={connect}>
      <label>
        Reply code
        <textarea
          bind:value={reply}
          rows="3"
          autocomplete="off"
          spellcheck="false"
          placeholder="Paste the reply code they sent you"></textarea>
      </label>
      <button class="primary" type="submit">Let them in</button>
      {#if result && result !== 'connecting'}
        <p class="note bad" role="alert">{RESULTS[result]}</p>
      {/if}
    </form>
  {/if}
</div>

<style>
  .invites {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .note {
    margin: 0;
    color: var(--text-muted);
  }

  .note.bad {
    color: var(--text);
  }

  .list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .row input {
    flex: 1 1 200px;
    min-width: 0;
  }

  .reply {
    display: flex;
    flex-direction: column;
    gap: 8px;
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
    font-size: 1rem;
  }

  textarea {
    resize: vertical;
    font-family: inherit;
    word-break: break-all;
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

  .new {
    align-self: flex-start;
  }

  button.primary {
    align-self: flex-start;
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  input:focus-visible,
  textarea:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
</style>
