<script module lang="ts">
  import type { CellCount } from './game'

  /**
   * The options are remembered for next time within the session -- module
   * state outlives the component, which is unmounted on the way back to the
   * menu. A typed deal number is deliberately not remembered.
   */
  const remembered: { cellCount: CellCount; auto: boolean } = {
    cellCount: 4,
    auto: true,
  }
</script>

<script lang="ts">
  import { tick, untrack } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { plural } from '../shared/text'
  import { router } from '../../lib/router.svelte'
  import type { Card } from './cards'
  import {
    CELL_OPTIONS,
    dealColumns,
    isValidDeal,
    isWon,
    MAX_DEAL,
    MIN_DEAL,
  } from './game'
  import { createHistory } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { changeOf, dealText } from './history'
  import FreeCellTable from './FreeCellTable.svelte'
  import {
    canUndo,
    clickCell,
    clickColumn,
    clickFoundation,
    newTable,
    restart,
    setAuto,
    statusText,
    undo,
    type Table,
  } from './table'

  /**
   * Both props exist for tests only; the game host passes neither. `rng` picks
   * the random deal numbers, and `start` skips the options screen and opens on
   * a prepared layout with the remembered options.
   */
  let {
    rng = Math.random,
    start,
  }: { rng?: Rng; start?: readonly (readonly Card[])[] } = $props()

  let cellCount = $state<CellCount>(remembered.cellCount)
  let auto = $state(remembered.auto)
  let typed = $state('')
  let optionsMessage = $state('')

  // `null` while the options are being chosen. Raw state: every table is a
  // fresh immutable value.
  let table = $state.raw<Table | null>(
    start ? newTable(start, { cellCount, auto }) : null,
  )

  const history = createHistory()
  history.start()
  untrack(() => table && logDeal(table))

  const game = $derived(table?.game)
  const won = $derived(game ? isWon(game) : false)
  const status = $derived(table ? statusText(table) : '')

  const stats = $derived([
    { label: 'Moves', value: game?.moves ?? 0 },
    ...(typeof table?.deal === 'number'
      ? [{ label: 'Deal', value: table.deal }]
      : []),
  ])

  function randomDeal(): number {
    return MIN_DEAL + Math.floor(rng() * MAX_DEAL)
  }

  function begin(deal: number) {
    remembered.cellCount = cellCount
    remembered.auto = auto
    table = newTable(dealColumns(deal), { cellCount, auto, deal })
    logDeal(table)
  }

  /** The fresh deal, and any cards auto-move sent up as part of it. */
  function logDeal(dealt: Table) {
    history.start()
    const text = dealText(dealt)
    if (text) history.add('note', text)
  }

  /** Every change to the game goes through here, so the log misses none. */
  function commit(from: Table, to: Table) {
    table = to
    const change = changeOf(from, to)
    if (change === null) return
    history.add(change.kind, change.text)
    if (isWon(to.game)) {
      history.add('result', `Won in ${plural(to.game.moves, 'move')}`)
    }
  }

  function dealTyped(event: SubmitEvent) {
    event.preventDefault()
    const n = Number(typed.trim())
    if (typed.trim() === '' || !isValidDeal(n)) {
      optionsMessage = 'Enter a deal number from 1 to 1,000,000.'
      return
    }
    begin(n)
  }

  /** Abandons the game for the options screen; no confirmation, by design. */
  function newDeal() {
    table = null
    typed = ''
    optionsMessage = ''
  }

  function restartDeal() {
    if (!table) return
    // Pressed on an untouched deal, there is nothing to log.
    const played = table.past.length > 0
    table = restart(table)
    if (played) logDeal(table)
  }

  function toggleAuto() {
    if (!table) return
    auto = !table.auto
    remembered.auto = auto
    commit(table, setAuto(table, auto))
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
   * A card that moves is a new button in its new place, so the button just
   * pressed can vanish -- and with it a keyboard player's place on the table.
   * When that happens, focus lands on the last live button of the same column
   * or place instead of falling back to the top of the page.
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
</script>

<div class="game">
  {#if !table || !game}
    <h2>FreeCell</h2>

    <div class="choices" role="group" aria-label="Free cells">
      {#each CELL_OPTIONS as option (option.count)}
        <!-- Explicit label, so the blurb is a description rather than part of
             the button's name. -->
        <button
          class="wide"
          class:chosen={cellCount === option.count}
          aria-pressed={cellCount === option.count}
          aria-label={option.label}
          aria-describedby="cells-blurb-{option.count}"
          onclick={() => (cellCount = option.count)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id="cells-blurb-{option.count}"
            >{option.blurb}</span
          >
        </button>
      {/each}
    </div>

    <div class="choices">
      <button
        role="switch"
        aria-checked={auto}
        aria-label="Auto-move"
        onclick={() => (auto = !auto)}>Auto-move: {auto ? 'On' : 'Off'}</button
      >
      <button onclick={() => begin(randomDeal())}>Random Deal</button>
    </div>

    <form class="deal-form" onsubmit={dealTyped}>
      <label for="deal-number">Deal number</label>
      <input
        id="deal-number"
        type="text"
        inputmode="numeric"
        autocomplete="off"
        placeholder="1 to 1,000,000"
        bind:value={typed}
      />
      <button type="submit">Deal</button>
    </form>
    <p class="options-message" aria-live="polite">{optionsMessage}</p>

    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <!-- Snippets are closures, so the null check above has to be kept in a
         constant to reach inside them. -->
    {@const current = table}
    <HudLayout {stats} {history} column={644} boardWidth="100%">
      {#snippet above()}
        <p class="status" aria-live="polite">{status}</p>

        <div class="toolbar">
          <!-- Leaving mid-game is allowed: a deal can run into a dead end, and
           making the player finish it first would trap them. -->
          <button onclick={newDeal}>New Deal</button>
          <button onclick={restartDeal}>Restart Deal</button>
          <button
            disabled={!canUndo(current)}
            onclick={(event) => act(undo, event)}>Undo</button
          >
        </div>
      {/snippet}
      {#snippet actions()}
        <button
          class="tool switch"
          role="switch"
          aria-checked={current.auto}
          aria-label="Auto-move"
          onclick={toggleAuto}>Auto-move: {current.auto ? 'On' : 'Off'}</button
        >
      {/snippet}
      {#snippet surface()}
        <FreeCellTable
          table={current}
          chrome="calc(272px + max(36px, var(--hud-row)))"
          oncell={(cell, event) => act((t) => clickCell(t, cell), event)}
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
          <button onclick={() => begin(randomDeal())}>Deal Again</button>
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Tighter than the other games: every pixel of height goes to the
       columns, which squeeze at 400 by 600. */
    gap: 8px;
    --hud-gap: 8px;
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
  .toolbar button,
  .tool,
  .deal-form button {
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

  /* The end-of-game row is as compact as the toolbar, for the same reason. */
  .choices.row button {
    width: auto;
    min-width: 160px;
    padding: 6px 14px;
    font-size: 1rem;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover,
  .deal-form button:hover,
  .tool:hover,
  .toolbar button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .deal-form button:active,
  .tool:active,
  .toolbar button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  /* The chosen number of free cells: a ring rather than a fill, so it never
     reads as the pressed (:active) state. */
  .choices button.chosen {
    box-shadow: inset 0 0 0 3px var(--game-win-highlight);
  }

  .toolbar button:disabled {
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

  .deal-form {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    max-width: 420px;
  }

  .deal-form label {
    flex: none;
  }

  .deal-form input {
    flex: 1;
    min-width: 0;
    padding: 10px;
    border: 1px solid var(--border);
    background: var(--bg-page);
    color: var(--text);
    font: inherit;
  }

  .deal-form button {
    flex: none;
    font-size: 1rem;
  }

  .options-message {
    margin: 0;
    min-height: 1.3em;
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

  /* Two lines reserved: refusal reasons and the list of cards that went up on
     their own are longer than the idle hint, and a status line that grew
     would push the table down mid-move. */
  .status {
    margin: 0;
    font-size: 1rem;
    line-height: 1.3;
    min-height: 2.6em;
    text-align: center;
  }

  .toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .toolbar button {
    padding: 6px 14px;
    font-size: 1rem;
  }

  .tool {
    padding: 4px 10px;
    font-size: 0.9rem;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .deal-form button,
    .tool,
    .toolbar button {
      transition: none;
    }
  }
</style>
