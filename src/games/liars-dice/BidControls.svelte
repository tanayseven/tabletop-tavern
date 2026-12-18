<!--
  The bid controls: a quantity stepper, the six faces, and Bid / Liar! buttons,
  with an optional third action (the local screen's Next round). Shared by the
  local screen and the online one. The selection is the caller's, so it can
  move it onto a legal bid whenever the turn comes round.
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import DieFace from '../shared/dice/Die.svelte'
  import { FACES, type Bid, type Face } from './game'
  import { bidText, facePlural } from './text'

  let {
    selection = $bindable(),
    diceInPlay,
    enabled,
    problem,
    canLiar,
    hint,
    onbid,
    onliar,
    extra,
  }: {
    selection: Bid
    diceInPlay: number
    /** Your turn to bid. */
    enabled: boolean
    /** Why the selection can't be bid, or `null`. */
    problem: string | null
    canLiar: boolean
    hint: string
    onbid: () => void
    onliar: () => void
    extra?: Snippet
  } = $props()

  function changeQuantity(by: number) {
    const quantity = Math.max(1, Math.min(diceInPlay, selection.quantity + by))
    selection = { ...selection, quantity }
  }

  function chooseFace(face: Face) {
    selection = { ...selection, face }
  }
</script>

<div class="controls" role="group" aria-label="Your bid">
  <div class="quantity">
    <button
      class="step"
      aria-label="Fewer dice"
      disabled={!enabled || selection.quantity <= 1}
      onclick={() => changeQuantity(-1)}>−</button
    >
    <output class="amount" aria-label="Quantity">{selection.quantity}</output>
    <button
      class="step"
      aria-label="More dice"
      disabled={!enabled || selection.quantity >= diceInPlay}
      onclick={() => changeQuantity(1)}>+</button
    >
  </div>

  <div class="faces">
    {#each FACES as face (face)}
      <button
        class="face"
        class:selected={selection.face === face}
        aria-label={`Face ${face}, ${facePlural(face)}${face === 1 ? ' (wild)' : ''}`}
        aria-pressed={selection.face === face}
        disabled={!enabled}
        onclick={() => chooseFace(face)}
      >
        <DieFace
          value={face}
          showNumber={false}
          tone={selection.face === face ? 'selected' : 'plain'}
        />
        {#if face === 1}<small aria-hidden="true">wild</small>{/if}
      </button>
    {/each}
  </div>

  <div class="actions" class:three={extra !== undefined}>
    <button
      class="action"
      disabled={!enabled || problem !== null}
      onclick={onbid}>Bid {bidText(selection)}</button
    >
    <button class="action" disabled={!enabled || !canLiar} onclick={onliar}
      >Liar!</button
    >
    {@render extra?.()}
  </div>

  <p class="hint" aria-live="polite">{hint}</p>
</div>

<style>
  .controls {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .action,
  .step,
  .face,
  .actions :global(button) {
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .actions :global(button:active:not(:disabled)),
  .step:active:not(:disabled),
  .face:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  @media (hover: hover) and (pointer: fine) {
    .actions :global(button:hover:not(:disabled)),
    .step:hover:not(:disabled),
    .face:hover:not(:disabled) {
      background: var(--btn-hover);
    }
  }

  button:disabled,
  .actions :global(button:disabled) {
    cursor: default;
    color: var(--text-muted);
  }

  .quantity {
    display: grid;
    grid-template-columns: 56px 64px 56px;
    grid-template-rows: 44px;
    justify-content: center;
    align-items: center;
    gap: 8px;
  }

  .step {
    height: 44px;
    font-size: 1.4rem;
  }

  .amount {
    text-align: center;
    font-size: 1.4rem;
    font-weight: 700;
  }

  .faces {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    grid-template-rows: minmax(44px, auto);
    gap: 6px;
  }

  .face {
    --die-size: 30px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    min-width: 0;
    min-height: 44px;
    padding: 2px;
    font-size: 1.2rem;
    font-weight: 600;
    line-height: 1.1;
  }

  .face small {
    font-size: 0.65rem;
    font-weight: 400;
  }

  /* Heavier outline and an underline as well as colour, so the selected face
     reads without relying on hue. */
  .face.selected {
    border: 3px solid var(--game-win-highlight);
    background: color-mix(in srgb, var(--game-win-highlight) 22%, var(--btn));
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .actions {
    display: grid;
    grid-template-columns: 2fr 1fr;
    grid-template-rows: 44px;
    gap: 6px;
  }

  .actions.three {
    grid-template-columns: 2fr 1fr 1.4fr;
  }

  .actions :global(button) {
    min-width: 0;
    min-height: 0;
    padding: 0 4px;
    font-size: 0.95rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .hint {
    margin: 0;
    min-height: 1.3em;
    font-size: 0.85rem;
    color: var(--text-muted);
    text-align: center;
  }

  @media (prefers-reduced-motion: reduce) {
    .action,
    .step,
    .face,
    .actions :global(button) {
      transition: none;
    }
  }
</style>
