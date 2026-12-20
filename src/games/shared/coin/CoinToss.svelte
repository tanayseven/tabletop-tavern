<!--
  The pre-game coin toss, shared by every game whose setup flow has one.

  The game keeps the toss itself (its own `pendingToss`, `call` and
  `acknowledgeToss`); this draws it: call heads or tails, watch the coin fly,
  then read the result and continue. Every row is always rendered and only
  hidden, so the panel keeps one height through all three phases and nothing
  around it moves.
-->
<script lang="ts">
  import { reducedMotion } from '../motion'
  import type { Coin as CoinFace } from '../setup'
  import Coin from './Coin.svelte'
  import { coinSound } from './sound'
  import { TOSS_MS } from './timing'

  let {
    toss,
    prompt = 'Call the coin',
    outcome,
    oncall,
    oncontinue,
  }: {
    /** The call and how the coin fell, once someone has called. */
    toss: { call: CoinFace; flip: CoinFace } | null
    /** The heading while waiting for a call. */
    prompt?: string
    /** What the toss decided, e.g. "Player 1 goes first." */
    outcome: string
    oncall: (call: CoinFace) => void
    oncontinue: () => void
  } = $props()

  /** The coin has come down, so the result can be read. */
  let landed = $state(false)

  $effect(() => {
    if (!toss) {
      landed = false
      return
    }
    const reduced = reducedMotion()
    // The sound follows the flight, and stops if the player leaves mid-toss.
    const stopSound = coinSound.play(reduced)
    if (reduced) {
      landed = true
      return stopSound
    }
    landed = false
    const timer = setTimeout(() => (landed = true), TOSS_MS)
    return () => {
      clearTimeout(timer)
      stopSound()
    }
  })

  function call(face: CoinFace) {
    // Inside the press, so the browser lets the toss make a sound.
    coinSound.wake()
    oncall(face)
  }

  const calling = $derived(toss === null)
  const tossing = $derived(toss !== null && !landed)
</script>

<h2>{calling ? prompt : 'Coin toss'}</h2>

<div class="stage">
  <Coin face={toss?.flip ?? 'heads'} {tossing} />
</div>

<p class="toss-result" aria-live="polite">
  {#if toss && landed}
    You called {toss.call}. It was <strong>{toss.flip}</strong>.<br />
    {outcome}
  {/if}
</p>

<div class="choices">
  {#if calling || tossing}
    <!-- Kept on screen, inert, while the coin is in the air: swapping the row
         mid-flight would only flicker. -->
    <button onclick={() => call('heads')} disabled={tossing}>Heads</button>
    <button onclick={() => call('tails')} disabled={tossing}>Tails</button>
  {:else}
    <button onclick={oncontinue}>Continue</button>
    <!-- Holds the second button's room, so the panel keeps its height. -->
    <button class="spacer" tabindex="-1" aria-hidden="true" inert>&nbsp;</button
    >
  {/if}
</div>

<style>
  /* Matches the setup screens' own headings and button columns, so the toss
     looks like the steps either side of it. */
  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  /* Headroom for the flight above the resting coin, and room under it for
     its shadow. Fixed, so the toss moves nothing else. */
  .stage {
    display: flex;
    justify-content: center;
    padding-top: 40px;
    padding-bottom: 20px;
  }

  .toss-result {
    margin: 0;
    font-size: var(--fs-button);
    text-align: center;
    /* Exactly two lines, reserved before the result arrives. */
    line-height: 1.3;
    height: 2.6em;
  }

  .choices {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
    max-width: 420px;
    /* Two buttons' height, so swapping to the one Continue button doesn't
       shorten the panel. */
    min-height: calc(
      2 * (var(--fs-button) * 1.2 + 2 * var(--pad-btn) + 2px) + 12px
    );
  }

  button {
    width: 100%;
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  button:disabled {
    cursor: default;
  }

  button:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
</style>
