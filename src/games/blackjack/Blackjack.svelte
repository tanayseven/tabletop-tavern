<script lang="ts">
  import { tick } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { isRed, longName, shortName, type Card } from './cards'
  import {
    addChips,
    canAddChips,
    canDeal,
    canLeave,
    CHIP_STEPS,
    clearBet,
    deal,
    dealerStep,
    DECK_OPTIONS,
    DEFAULT_DECKS,
    double,
    hit,
    leave,
    legalActions,
    newGame,
    restart,
    split,
    stand,
    type Decks,
    type Game,
    type Hand,
  } from './game'
  import {
    chips,
    dealerTotalText,
    handName,
    handTotalText,
    notesText,
    resultText,
    shoeText,
    statusText,
  } from './status'

  /** Between the dealer's cards, so the player can follow each draw. */
  const DEALER_STEP_MS = 600

  /**
   * Every prop exists for tests only; the game host passes none. `rng` makes
   * the shoe reproducible, `start` skips the options screen and opens on a
   * prepared table, and `dealerDelay` lets a test watch the dealer without
   * waiting for the pause a player gets.
   */
  let {
    rng = Math.random,
    start,
    dealerDelay = DEALER_STEP_MS,
  }: { rng?: Rng; start?: Game; dealerDelay?: number } = $props()

  /** `null` while the options screen is up. Every game is a fresh value. */
  let game = $state.raw<Game | null>(initialGame())
  let decks = $state<Decks>(DEFAULT_DECKS)

  function initialGame(): Game | null {
    return start ?? null
  }

  const phase = $derived(game?.phase)
  const legal = $derived(game ? legalActions(game) : null)
  const status = $derived(game ? statusText(game) : '')
  const notes = $derived(game ? notesText(game) : '')
  const over = $derived(phase === 'over')
  const betting = $derived(phase === 'betting')
  // The play buttons stay up, disabled, through the dealer's turn: swapping to
  // the betting row only once the round settles keeps the layout still.
  const playing = $derived(phase === 'player' || phase === 'dealer')

  /** Three or four hands take narrower cards, so the columns fit side by side. */
  const narrow = $derived((game?.hands.length ?? 0) > 2)

  function begin() {
    game = newGame(decks, rng)
  }

  function act(next: (g: Game) => Game) {
    if (!game) return
    game = next(game)
    void refocus()
  }

  /**
   * The button just pressed can vanish -- Deal hides the betting row, the last
   * Stand hides the play row -- and an inert row drops its focus on the floor.
   * It can also just switch off: Double and Split disable themselves, and
   * "+100" does once the bet reaches the limit. When either happens, focus
   * moves to the first live button of whichever row is showing now, so a
   * keyboard player keeps their place.
   */
  async function refocus() {
    await tick()
    const active = document.activeElement
    // `.hidden` rather than `[inert]`: Svelte sets inert as a property.
    if (
      active &&
      active !== document.body &&
      !active.closest('.hidden') &&
      !(active instanceof HTMLButtonElement && active.disabled)
    ) {
      return
    }
    const target = document.querySelector<HTMLButtonElement>(
      '.blackjack .live button:not(:disabled)',
    )
    target?.focus()
  }

  // The dealer's turn, one card per pause. Re-runs on every new game value, and
  // a restart or navigation part-way through cancels the pending step.
  $effect(() => {
    if (!game || game.phase !== 'dealer') return
    const snapshot = game
    const timer = setTimeout(() => {
      if (game !== snapshot) return
      game = dealerStep(snapshot, rng)
      if (game.phase !== 'dealer') void refocus()
    }, dealerDelay)
    return () => clearTimeout(timer)
  })

  function cardLabel(card: Card, faceDown: boolean): string {
    return faceDown ? 'Face-down card' : longName(card)
  }

  function handLabel(g: Game, hand: Hand, index: number): string {
    const parts = [handName(g, index), handTotalText(hand), `bet ${hand.bet}`]
    if (g.phase === 'player' && g.active === index) parts.push('in play')
    const result = resultText(hand)
    if (result) parts.push(result)
    return parts.join(', ')
  }

  /** What sits under a hand: its result once settled, or that it is in play. */
  function handFooter(g: Game, hand: Hand, index: number): string {
    const result = resultText(hand)
    if (result) return result
    return g.phase === 'player' && g.active === index ? 'in play' : ''
  }
</script>

{#snippet fan(cards: readonly Card[], hideSecond: boolean)}
  <div class="fan" style:--n={cards.length}>
    {#each cards as card, i (i)}
      {@const down = hideSecond && i === 1}
      <span
        class="card"
        class:down
        class:red={!down && isRed(card)}
        style:--i={i}
        role="img"
        aria-label={cardLabel(card, down)}
      >
        {#if !down}<span class="index" aria-hidden="true"
            >{shortName(card)}</span
          >{/if}
      </span>
    {/each}
  </div>
{/snippet}

<div class="game blackjack">
  {#if !game}
    <h2>How many decks in the shoe?</h2>
    <div class="choices row decks" role="group" aria-label="Decks">
      {#each DECK_OPTIONS as option (option)}
        <button
          class="deck"
          aria-pressed={decks === option}
          onclick={() => (decks = option)}
          >{option} {option === 1 ? 'deck' : 'decks'}</button
        >
      {/each}
    </div>
    <div class="choices">
      <button onclick={begin}>Start</button>
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <p class="status" aria-live="polite">{status}</p>
    <p class="note" aria-live="polite">{notes}</p>

    <div
      class="table"
      class:narrow
      role="group"
      aria-label="Blackjack table"
      style:--hands={Math.max(1, game.hands.length)}
    >
      <section
        class="dealer"
        aria-label={game.dealer.length > 0
          ? `Dealer, ${dealerTotalText(game)}`
          : 'Dealer'}
      >
        <p class="line">
          {game.dealer.length > 0
            ? `Dealer · ${dealerTotalText(game)}`
            : 'Dealer'}
        </p>
        {@render fan(game.dealer, game.holeHidden)}
      </section>

      <div class="hands">
        {#if game.hands.length === 0}
          <!-- Before the first deal: an empty place for the hand, the same
               height as a dealt one, so the first Deal moves nothing. -->
          <section class="hand" aria-label="Your hand, no cards yet">
            <p class="line">Bet {game.bet}</p>
            {@render fan([], false)}
            <p class="line"></p>
            <p class="line"></p>
          </section>
        {:else}
          {#each game.hands as hand, index (index)}
            {@const inPlay = game.phase === 'player' && game.active === index}
            <section
              class="hand"
              class:in-play={inPlay}
              aria-label={handLabel(game, hand, index)}
            >
              <p class="line">Bet {hand.bet}</p>
              {@render fan(hand.cards, false)}
              <p class="line total">{handTotalText(hand)}</p>
              <p class="line result">{handFooter(game, hand, index)}</p>
            </section>
          {/each}
        {/if}
      </div>
    </div>

    <p class="purse">
      <span>Chips: {chips(game.chips)}</span>
      <span>Bet: {chips(game.bet)}</span>
    </p>
    <p class="shoe">{shoeText(game)}</p>

    <!-- Every row of buttons shares one grid cell, so the space is always that
         of the tallest and swapping between betting, playing and the end of
         the session never moves the table. A hidden row is inert, out of the
         focus order and the accessibility tree. -->
    <div class="controls">
      <div
        class="set betting"
        class:hidden={!betting}
        class:live={betting}
        inert={!betting}
      >
        {#each CHIP_STEPS as amount (amount)}
          <button
            disabled={!canAddChips(game, amount)}
            onclick={() => act((g) => addChips(g, amount))}>+{amount}</button
          >
        {/each}
        <button
          disabled={game.bet === 0}
          onclick={() => act((g) => clearBet(g))}>Clear</button
        >
        <button
          class="primary"
          disabled={!canDeal(game)}
          onclick={() => act((g) => deal(g, rng))}>Deal</button
        >
        <button disabled={!canLeave(game)} onclick={() => act(leave)}
          >Leave Table</button
        >
      </div>

      <div
        class="set play"
        class:hidden={!playing}
        class:live={playing}
        inert={!playing}
      >
        <button disabled={!legal?.hit} onclick={() => act((g) => hit(g, rng))}
          >Hit</button
        >
        <button
          disabled={!legal?.stand}
          onclick={() => act((g) => stand(g, rng))}>Stand</button
        >
        <button
          disabled={!legal?.double}
          onclick={() => act((g) => double(g, rng))}>Double</button
        >
        <button
          disabled={!legal?.split}
          onclick={() => act((g) => split(g, rng))}>Split</button
        >
      </div>

      <!-- The end-of-session buttons take the same cell: always rendered, only
           hidden until the session ends, so nothing jumps when it does. -->
      <div
        class="set endgame"
        class:hidden={!over}
        class:live={over}
        inert={!over}
      >
        <button onclick={() => act((g) => restart(g, rng))}>New Game</button>
        <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
      </div>
    </div>
  {/if}
</div>

<style>
  /* The options screen follows the other games' pre-game shape. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 100%;
    color: var(--game-text);
  }

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  .choices {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
    max-width: 420px;
  }

  .choices.row {
    flex-direction: row;
    justify-content: center;
    flex-wrap: wrap;
  }

  .choices button,
  .set button {
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button {
    width: 100%;
  }

  .choices.row button {
    width: auto;
    min-width: 160px;
  }

  .choices.decks button {
    min-width: 0;
    flex: 1;
  }

  /* The chosen deck count reads by its outline and weight as well as its
     shade, so the choice never rests on colour alone. */
  .deck[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
    font-weight: 700;
    outline: 3px solid var(--game-win-highlight);
    outline-offset: -3px;
  }

  .choices button:hover,
  .set button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .set button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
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

  /* Two lines reserved: the longest status ("Hand 2 of 3: Soft 17. Dealer
     shows an ace. Hit, stand, double or split?") wraps at the 400px minimum,
     and a status line that grew would push the table down mid-hand. */
  .status {
    margin: 0;
    font-size: 1rem;
    line-height: 1.3;
    min-height: 2.6em;
    text-align: center;
  }

  /* The note can carry two messages at once (a reshuffle and the dealer's
     check), so it reserves two lines too. */
  .note {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.25;
    min-height: 2.5em;
    color: var(--text-muted);
    text-align: center;
    width: 100%;
    max-width: 420px;
  }

  /*
   * The shared sizing rule, so one number governs every board in the app:
   * 420px in the 600x900 window, 330px at the 400x600 minimum. Its height is
   * set by the card size alone, never by how many cards have arrived.
   * Also capped by the height left for it: with a wider system font (Linux's
   * DejaVu Sans) the status and note wrap and the shared rule alone overflowed
   * the 400x600 window by a few pixels.
   */
  .game {
    --board-size: min(90vw, 55vh, 420px, calc(100vh - 285px));
  }

  .table {
    --card-w: calc(var(--board-size) * 0.13);
    /* Rows are always sized for the larger card, so splitting into three
       hands shrinks the cards without changing the table's height. */
    --card-h-max: calc(var(--board-size) * 0.13 * 1.4);
    --line: 1.25rem;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows:
      calc(var(--line) + var(--card-h-max) + 4px)
      calc(3 * var(--line) + var(--card-h-max) + 18px);
    gap: 6px;
    width: var(--board-size);
    padding: 6px;
    box-sizing: border-box;
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  .table.narrow {
    --card-w: calc(var(--board-size) * 0.1);
  }

  .dealer,
  .hand {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    min-height: 0;
    /* The fan below measures its column, so a long hand overlaps its cards
       instead of overflowing. */
    container-type: inline-size;
  }

  .dealer {
    grid-template-rows: var(--line) var(--card-h-max);
    gap: 4px;
  }

  /* Both axes on the hands grid as well: equal columns, one fixed row. */
  .hands {
    display: grid;
    grid-template-columns: repeat(var(--hands), minmax(0, 1fr));
    grid-template-rows: minmax(0, 1fr);
    gap: 6px;
    min-width: 0;
    min-height: 0;
  }

  .hand {
    grid-template-rows: var(--line) var(--card-h-max) var(--line) var(--line);
    gap: 2px;
    padding: 4px 2px;
    border: 2px solid transparent;
    border-radius: 6px;
  }

  /* The hand in play: a solid border here and "in play" written beneath it. */
  .hand.in-play {
    border-color: var(--game-win-highlight);
    background: color-mix(in srgb, var(--game-win-highlight) 12%, transparent);
  }

  .line {
    margin: 0;
    min-width: 0;
    font-size: 0.8125rem;
    line-height: var(--line);
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .dealer .line {
    font-weight: 600;
  }

  .line.total {
    font-weight: 700;
  }

  .line.result {
    font-weight: 600;
  }

  .fan {
    /* Each card shows at least its corner: half a card apart when there is
       room, closer when the column is narrow, always within it. */
    --step: min(
      calc(var(--card-w) * 0.5),
      calc((100cqw - var(--card-w)) / max(1, calc(var(--n) - 1)))
    );
    position: relative;
    width: calc(var(--card-w) + max(0, calc(var(--n) - 1)) * var(--step));
    max-width: 100%;
    height: var(--card-h-max);
    margin-inline: auto;
    min-width: 0;
    min-height: 0;
  }

  .card {
    position: absolute;
    top: calc((var(--card-h-max) - var(--card-w) * 1.4) / 2);
    left: calc(var(--i) * var(--step));
    width: var(--card-w);
    height: calc(var(--card-w) * 1.4);
    box-sizing: border-box;
    border: 1px solid var(--game-grid);
    border-radius: calc(var(--card-w) * 0.1);
    background: var(--game-bg);
    color: var(--game-text);
    font-size: calc(var(--card-w) * 0.3);
    font-weight: 700;
    line-height: 1;
  }

  /* Red suits take the X mark's colour and black suits the ink; every card
     also shows its suit symbol, so none relies on colour alone. */
  .card.red {
    color: var(--game-x);
  }

  .card .index {
    position: absolute;
    top: 6%;
    left: 6%;
    white-space: nowrap;
  }

  /* The face-down card: striped, and announced as "Face-down card". */
  .card.down {
    background: repeating-linear-gradient(
      45deg,
      var(--game-x) 0 4px,
      color-mix(in srgb, var(--game-x) 55%, var(--game-bg)) 4px 8px
    );
  }

  .purse {
    display: flex;
    gap: 16px;
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .shoe {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }

  .controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto;
    width: 100%;
    max-width: 420px;
  }

  .set {
    grid-area: 1 / 1;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-content: start;
    gap: 6px;
  }

  .set button {
    min-height: 44px;
    padding: 6px 12px;
    font-size: 1rem;
  }

  .betting button {
    flex: 1 0 calc(33% - 8px);
  }

  .play button {
    flex: 1 0 0;
    min-width: 0;
  }

  .endgame button {
    flex: 1 0 auto;
  }

  .set button.primary {
    font-weight: 700;
  }

  .set button:disabled {
    color: var(--text-muted);
    cursor: default;
  }

  .set.hidden,
  .endgame.hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .set button {
      transition: none;
    }
  }
</style>
