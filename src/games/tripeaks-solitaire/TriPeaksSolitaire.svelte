<script lang="ts">
  import { tick } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { isRed, longName, shortName, type Card } from './cards'
  import {
    CONNECT_OPTIONS,
    dealGame,
    isFaceUp,
    isValidDeal,
    MAX_DEAL,
    nextDeal,
    play,
    PLACES,
    topOfPile,
    turnStock,
    type Game,
    type Outcome,
  } from './game'
  import { rememberedOptions, rememberOptions } from './session'
  import { describeOutcome, scoreText, statusText, stockLabel } from './text'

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

  const dealNumber = $derived(Number(dealInput.trim()))
  const dealOk = $derived(dealInput.trim() !== '' && isValidDeal(dealNumber))
  const over = $derived(game !== null && game.result !== 'playing')
  const status = $derived(game ? statusText(game, note) : '')

  function begin(deal: number, withConnect: boolean) {
    game = dealGame(deal, withConnect)
    note = ''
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

  /** Grid lines for a place: each card spans two half-card tracks each way. */
  function area(place: number): string {
    const { row, x } = PLACES[place]
    return `${row + 1} / ${x * 2 + 1} / span 2 / span 2`
  }
</script>

{#snippet face(card: Card)}
  <span aria-hidden="true">{shortName(card)}</span>
{/snippet}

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
    {@const top = topOfPile(game)}
    <p class="status" aria-live="polite">{status}</p>

    <div class="toolbar">
      <!-- No confirmation: a game of patience can stall, and making the
           player finish it would trap them. -->
      <button onclick={redeal}>New Deal</button>
      <span class="score">{scoreText(game)}</span>
    </div>

    <div class="table" role="group" aria-label="TriPeaks table">
      <!-- Every card has a fixed grid area, so cards leaving never move or
           resize the ones that remain. DOM order is reading order, top row
           first, and also paint order: each row lies over the one above. -->
      <div class="tableau">
        {#each game.tableau as card, place (place)}
          {#if card}
            {#if isFaceUp(game, place)}
              <button
                class="card"
                class:red={isRed(card)}
                style:grid-area={area(place)}
                data-place={place}
                disabled={over}
                aria-label={longName(card)}
                onclick={(event) => playCard(place, event)}
                >{@render face(card)}</button
              >
            {:else}
              <div
                class="card down"
                style:grid-area={area(place)}
                role="img"
                aria-label="Face-down card"
              ></div>
            {/if}
          {/if}
        {/each}
      </div>

      <div class="lower">
        <button
          class="card"
          class:down={game.stock.length > 0}
          class:slot={game.stock.length === 0}
          data-place={PLACES.length}
          disabled={over || game.stock.length === 0}
          aria-label={stockLabel(game)}
          onclick={turn}
          >{game.stock.length > 0 ? game.stock.length : 'Empty'}</button
        >
        <div
          class="card pile"
          class:red={isRed(top)}
          role="img"
          aria-label="Pile: {longName(top)}"
        >
          {@render face(top)}
        </div>
      </div>
    </div>

    <!-- Always rendered, only hidden, so the row keeps its space and the table
         doesn't jump at the end. `inert` keeps the hidden buttons out of the
         focus order and the accessibility tree. -->
    <div class="choices row endgame" class:hidden={!over} inert={!over}>
      <button onclick={redeal}>Deal Again</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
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
  .toolbar button,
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
  .toolbar button:hover,
  .option:hover {
    background: var(--btn-hover);
  }

  .choices button:active:not(:disabled),
  .toolbar button:active,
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

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 8px 12px;
  }

  .toolbar button {
    padding: 6px 14px;
    font-size: 1rem;
  }

  .score {
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

  /*
   * Not the shared min(90vw, 55vh, 420px) square: ten cards across is a
   * table, not a board, and at 420px a card would be needlessly small in the
   * 600px window. The table takes the width available, capped at 540px --
   * about 54px a card at 600x900 and 36px at the 400x600 minimum.
   */
  .table {
    width: min(100%, 540px);
    container-type: inline-size;
    padding: 8px;
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  /* Twenty half-card tracks across and five half-card tracks down, both axes
     set explicitly so the tracks stay equal however many cards are left. A
     card is 10% of the width and 1.4 times as tall as it is wide. */
  .tableau {
    display: grid;
    grid-template-columns: repeat(20, minmax(0, 1fr));
    grid-template-rows: repeat(5, minmax(0, 1fr));
    width: 100%;
    height: calc(100cqi * 0.35);
  }

  .lower {
    display: grid;
    grid-template-columns: repeat(2, 10cqi);
    grid-template-rows: 14cqi;
    column-gap: 6cqi;
    justify-content: center;
    margin-top: 10px;
  }

  /* Grid items opt out of min-size: auto, so a card's text can never blow
     out a track. */
  .card {
    min-width: 0;
    min-height: 0;
    margin: 1px;
    padding: 0;
    display: grid;
    place-items: center;
    border: 1px solid var(--game-grid);
    border-radius: 6px;
    background: var(--bg-page);
    color: var(--game-text);
    font: inherit;
    font-size: max(11px, 3.4cqi);
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
  }

  /* Red suits use the X mark's colour and black suits the ink; each suit also
     has its own symbol, and the rules never depend on colour. */
  .card.red {
    color: var(--game-x);
  }

  .card:disabled {
    cursor: default;
  }

  .card:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .card.down {
    color: var(--bg-page);
    font-size: max(10px, 2.6cqi);
    background: repeating-linear-gradient(
      45deg,
      var(--game-x) 0 4px,
      color-mix(in srgb, var(--game-x) 55%, var(--game-bg)) 4px 8px
    );
  }

  div.card.down {
    cursor: default;
  }

  .card.slot {
    border: 2px dashed color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    background: transparent;
    color: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    font-size: max(10px, 2.6cqi);
  }

  .card.pile {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 30%,
      var(--bg-page)
    );
    cursor: default;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .toolbar button,
    .option {
      transition: none;
    }
  }
</style>
