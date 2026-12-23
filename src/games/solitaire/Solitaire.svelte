<script lang="ts">
  import { tick } from 'svelte'
  import { plural } from '../shared/text'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import {
    deal,
    DRAW_OPTIONS,
    isWon,
    readyToFinish,
    type Draw,
    type Game,
  } from './game'
  import {
    canUndo,
    clickColumn,
    clickFoundation,
    clickStock,
    clickWaste,
    finishOne,
    newTable,
    statusText,
    undo,
    type Table,
  } from './table'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { changeOf } from './history'
  import KlondikeTable from './KlondikeTable.svelte'

  /**
   * Both props exist for tests only; the game host passes neither. `rng` makes
   * the shuffle reproducible, and `start` skips the draw choice and opens on a
   * prepared table.
   */
  let { rng = Math.random, start }: { rng?: Rng; start?: Game } = $props()

  /** Between cards of the automatic finish: quick, but slow enough to watch. */
  const FINISH_STEP_MS = 120

  function initialTable(): Table | null {
    return start ? newTable(start) : null
  }

  // `null` while the draw is being chosen. Raw state: every table is a fresh
  // immutable value, and identity is how the finish effect spots a change.
  let table = $state.raw<Table | null>(initialTable())
  const history = createHistory()
  history.start()

  const game = $derived(table?.game)
  const won = $derived(game ? isWon(game) : false)
  const finishing = $derived(game ? readyToFinish(game) : false)
  const status = $derived(table ? statusText(table) : '')

  function begin(draw: Draw) {
    table = newTable(deal(draw, rng))
    history.start()
  }

  /** Every change to the table goes through here, so the log follows it. */
  function commit(from: Table, to: Table) {
    table = to
    const change = changeOf(from, to)
    if (change === null) return
    history.add(change.kind, change.text)
    if (isWon(to.game)) {
      history.add('result', `Won in ${plural(to.game.moves, 'move')}`)
    }
  }

  function newDeal() {
    if (game) begin(game.draw)
  }

  function act(next: (t: Table) => Table, event?: Event) {
    if (!table) return
    const button = event?.currentTarget
    const hadFocus =
      button instanceof HTMLElement && button === document.activeElement
    commit(table, next(table))
    if (hadFocus) void keepFocus(button)
  }

  /**
   * A card that moves is a new button in its new place, and the stock turns
   * into an empty slot once it runs out, so the button that was just pressed
   * can vanish -- and with it the keyboard player's place on the table. When
   * that happens, focus lands on the last live button of the same pile or
   * column instead of falling back to the top of the page.
   */
  async function keepFocus(button: HTMLElement) {
    const place = button.closest('.pile, .column')
    await tick()
    if (button.isConnected || !place?.isConnected) return
    const buttons = place.querySelectorAll<HTMLButtonElement>(
      'button:not(:disabled)',
    )
    buttons[buttons.length - 1]?.focus()
  }

  // The automatic finish: one card per tick. Re-runs on every new table, and
  // a deal or navigation part-way through cancels the pending tick.
  $effect(() => {
    if (!finishing || !table) return
    const snapshot = table
    const timer = setTimeout(() => {
      if (table === snapshot) commit(snapshot, finishOne(snapshot))
    }, FINISH_STEP_MS)
    return () => clearTimeout(timer)
  })
</script>

<div class="game">
  {#if !table || !game}
    <h2>Choose the draw</h2>
    <div class="choices">
      {#each DRAW_OPTIONS as option (option.draw)}
        <!-- Explicit label, so the blurb is a description rather than part of
             the button's name. -->
        <button
          class="wide"
          aria-label={option.label}
          aria-describedby="draw-blurb-{option.draw}"
          onclick={() => begin(option.draw)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id="draw-blurb-{option.draw}">{option.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <!-- Snippets are closures, so the null check above has to be kept in a
         constant to reach inside them. -->
    {@const current = table}
    <HudLayout
      stats={[{ label: 'Moves', value: game.moves }]}
      boardWidth="100%"
      column={682}
      {history}
    >
      {#snippet above()}
        <p class="status" aria-live="polite">{status}</p>
      {/snippet}
      {#snippet actions()}
        <!-- Leaving mid-game is allowed: a game of patience can stall with no
           way forward, and making the player finish it would trap them. -->
        <button class="tool" onclick={newDeal}>New Deal</button>
        <button
          class="tool"
          disabled={!canUndo(current)}
          onclick={(event) => act(undo, event)}>Undo</button
        >
      {/snippet}
      {#snippet surface()}
        <KlondikeTable
          table={current}
          onstock={(event) => act(clickStock, event)}
          onwaste={(event) => act(clickWaste, event)}
          onfoundation={(suit, event) =>
            act((t) => clickFoundation(t, suit), event)}
          oncolumn={(c, i, event) => act((t) => clickColumn(t, c, i), event)}
        />
      {/snippet}
      {#snippet below()}
        <!-- Always rendered, only hidden, so the row keeps its space and the table
         doesn't jump at the win. `inert` keeps the hidden buttons out of the
         focus order and the accessibility tree. -->
        <div class="choices row endgame" class:hidden={!won} inert={!won}>
          <button onclick={newDeal}>Deal Again</button>
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}
</div>

<style>
  /* The pre-game screen follows the other games' shape. */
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
  .tool {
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

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover,
  .tool:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .tool:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .tool:disabled {
    color: var(--text-muted);
    cursor: default;
  }

  .wide {
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: center;
  }

  .level {
    font-size: var(--fs-button);
  }

  .blurb {
    font-size: 0.875rem;
    color: var(--text-muted);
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

  /* Two lines reserved: refusal reasons are longer than the idle hint, and a
     status line that grew would push the table down mid-move. */
  .status {
    margin: 0;
    font-size: 1rem;
    line-height: 1.3;
    min-height: 2.6em;
    text-align: center;
  }

  .tool {
    padding: 6px 14px;
    font-size: 1rem;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .tool {
      transition: none;
    }
  }
</style>
