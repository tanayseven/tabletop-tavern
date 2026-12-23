<script lang="ts">
  import { tick } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import {
    CONNECT_OPTIONS,
    dealGame,
    isValidDeal,
    MAX_DEAL,
    nextDeal,
    play,
    turnStock,
    type Game,
    type Outcome,
  } from './game'
  import { rememberedOptions, rememberOptions } from './session'
  import { describeOutcome, statsOf, statusText } from './text'
  import { createHistory } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { endText, moveText } from './history'
  import TriPeaksTable from './TriPeaksTable.svelte'

  /**
   * Both props exist for tests only; the game host passes neither. `rng`
   * picks the first deal number of a visit, and `start` skips the options
   * screen and opens on a prepared table.
   */
  let { rng = Math.random, start }: { rng?: Rng; start?: Game } = $props()

  // Read once: the options screen starts from them, then owns its own copy.
  // svelte-ignore state_referenced_locally
  const initial = rememberedOptions(rng)
  let connect = $state(initial.connect)
  let dealInput = $state(String(initial.deal))

  // `null` on the options screen. Raw state: every game is a fresh immutable
  // value, replaced whole on each move.
  // svelte-ignore state_referenced_locally
  let game = $state.raw<Game | null>(start ?? null)
  /** What the last action did, shown ahead of the pile hint. */
  let note = $state('')

  const history = createHistory()
  history.start()

  const dealNumber = $derived(Number(dealInput.trim()))
  const dealOk = $derived(dealInput.trim() !== '' && isValidDeal(dealNumber))
  const over = $derived(game !== null && game.result !== 'playing')
  const status = $derived(game ? statusText(game, note) : '')

  function begin(deal: number, withConnect: boolean) {
    game = dealGame(deal, withConnect)
    note = ''
    history.start()
    connect = withConnect
    dealInput = String(nextDeal(deal))
    rememberOptions({ connect: withConnect, deal: nextDeal(deal) })
  }

  function dealFromOptions(event: SubmitEvent) {
    event.preventDefault()
    if (dealOk) begin(dealNumber, connect)
  }

  /** "New Deal" and "Deal Again": the next number, the same option. */
  function redeal() {
    if (game) begin(nextDeal(game.deal), game.connect)
  }

  function playCard(place: number, event: Event) {
    if (game) apply(play(game, place), event)
  }

  function turn(event: Event) {
    if (game) apply(turnStock(game), event)
  }

  function apply(outcome: Outcome, event: Event) {
    const button = event.currentTarget
    const hadFocus =
      button instanceof HTMLElement && button === document.activeElement
    game = outcome.game
    note = describeOutcome(outcome)
    const move = moveText(outcome)
    if (move) {
      history.add('move', move)
      const end = endText(outcome.game)
      if (end) history.add('result', end)
    }
    if (hadFocus) void keepFocus(button)
  }

  /**
   * A played card's button leaves the table, and with it the keyboard
   * player's place. Focus moves to the next playable button in reading order
   * instead of falling back to the top of the page -- or to "Deal Again" once
   * the game is over.
   */
  async function keepFocus(button: HTMLElement) {
    const table = button.closest('.table')
    await tick()
    if (over) {
      document.querySelector<HTMLButtonElement>('.endgame button')?.focus()
      return
    }
    const stillUsable =
      button.isConnected &&
      !(button instanceof HTMLButtonElement && button.disabled)
    if (stillUsable || !table) return
    const index = Number(button.dataset.place ?? -1)
    const buttons = [
      ...table.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
    ]
    const after = buttons.find((b) => Number(b.dataset.place ?? 99) > index)
    ;(after ?? buttons[0])?.focus()
  }
</script>

<div class="game">
  {#if !game}
    <h2>Deal the cards</h2>
    <form class="options" onsubmit={dealFromOptions}>
      <fieldset class="choices">
        <legend>King and Ace</legend>
        <!-- Explicit label on each radio, so the blurb is its description
             rather than part of its name. -->
        {#each CONNECT_OPTIONS as option (option.connect)}
          <label class="option" class:chosen={connect === option.connect}>
            <input
              type="radio"
              name="connect"
              value={option.connect}
              checked={connect === option.connect}
              aria-label={option.label}
              aria-describedby="connect-blurb-{option.connect}"
              onchange={() => (connect = option.connect)}
            />
            <span class="wide">
              <span class="level">{option.label}</span>
              <span class="blurb" id="connect-blurb-{option.connect}"
                >{option.blurb}</span
              >
            </span>
          </label>
        {/each}
      </fieldset>

      <label class="deal-number">
        Deal number
        <input
          type="text"
          inputmode="numeric"
          autocomplete="off"
          bind:value={dealInput}
          aria-invalid={!dealOk}
          aria-describedby="deal-hint"
        />
      </label>
      <p class="hint" id="deal-hint">
        {dealOk
          ? 'The same number always deals the same cards.'
          : `Enter a whole number from 1 to ${MAX_DEAL.toLocaleString('en')}.`}
      </p>

      <div class="choices">
        <button type="submit" disabled={!dealOk}>Deal</button>
      </div>
    </form>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <!-- Snippets are closures, so the null check above has to be kept in a
         constant to reach inside them. -->
    {@const current = game}
    <HudLayout
      stats={statsOf(current)}
      {history}
      column={540}
      boardWidth="min(100%, 540px)"
    >
      {#snippet above()}
        <p class="status" aria-live="polite">{status}</p>
      {/snippet}
      {#snippet actions()}
        <span class="deal"><span>Deal</span> <span>{current.deal}</span></span>
        <!-- No confirmation: a game of patience can stall, and making the player
finish it would trap them. -->
        <button class="tool" onclick={redeal}>New Deal</button>
      {/snippet}
      {#snippet surface()}
        <TriPeaksTable
          game={current}
          locked={over}
          onplay={playCard}
          onturn={turn}
        />
      {/snippet}
      {#snippet below()}
        <!-- Always rendered, only hidden, so the row keeps its space and the table
         doesn't jump at the end. `inert` keeps the hidden buttons out of the
         focus order and the accessibility tree. -->
        <div class="choices row endgame" class:hidden={!over} inert={!over}>
          <button onclick={redeal}>Deal Again</button>
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}
</div>

<style>
  /* The options screen follows the other games' pre-game shape. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--pad-btn);
    width: 100%;
    color: var(--game-text);
  }

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  .options {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
    max-width: 420px;
  }

  .choices {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
    max-width: 420px;
    margin: 0;
    padding: 0;
    border: none;
  }

  legend {
    padding: 0;
    margin-bottom: 12px;
    color: var(--text-muted);
    text-align: center;
    width: 100%;
  }

  .choices.row {
    flex-direction: row;
    justify-content: center;
    flex-wrap: wrap;
  }

  .choices button,
  .tool,
  .option {
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button,
  .option {
    width: 100%;
  }

  .choices.row button {
    width: auto;
    min-width: 160px;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover:not(:disabled),
  .tool:hover,
  .option:hover {
    background: var(--btn-hover);
  }

  .choices button:active:not(:disabled),
  .tool:active,
  .option.chosen {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .choices button:disabled {
    color: var(--text-muted);
    cursor: default;
  }

  /* The radio itself stays in the accessibility tree and the focus order;
     the whole label is the target, and the chosen one is filled. */
  .option {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .option input {
    margin: 0;
    flex: none;
  }

  .option:has(input:focus-visible) {
    outline: 3px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .wide {
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex: 1;
    text-align: center;
  }

  .level {
    font-size: var(--fs-button);
  }

  .blurb,
  .hint {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .option.chosen .blurb {
    color: inherit;
  }

  .hint {
    margin: 0;
    text-align: center;
  }

  .deal-number {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 1rem;
  }

  .deal-number input {
    width: 8em;
    padding: 4px 8px;
    border: 1px solid var(--border);
    background: var(--bg-page);
    color: var(--text);
    font: inherit;
    font-variant-numeric: tabular-nums;
  }

  .deal-number input:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .back {
    padding: 8px 16px;
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 1rem;
    cursor: pointer;
    text-decoration: underline;
  }

  .back:hover {
    color: var(--text);
  }

  /* Four lines reserved: a refusal reason plus the pile hint is the longest
     thing said, and a status line that grew would push the table down
     mid-move. */
  .status {
    margin: 0;
    font-size: 1rem;
    line-height: 1.3;
    min-height: 5.2em;
    max-width: 540px;
    text-align: center;
  }

  .tool {
    padding: 6px 14px;
    font-size: 1rem;
  }

  /* Six things share this row: leave the tiles room for "0 of 3". */
  @media (max-width: 480px) {
    .tool {
      padding: 6px;
      font-size: 0.8125rem;
      /* As tall as at the full size, so the row and the table stay put. */
      min-height: 34.8px;
    }
  }

  /* Two short lines, so a six-digit number leaves the tiles their room. */
  .deal {
    display: flex;
    flex-direction: column;
    align-items: center;
    font-size: 0.75rem;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .tool,
    .option {
      transition: none;
    }
  }
</style>
