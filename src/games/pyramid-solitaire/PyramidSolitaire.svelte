<script module lang="ts">
  import { DEFAULT_PASSES, type Passes } from './game'

  /**
   * The last passes chosen, remembered for the rest of the session so the next
   * game offers it again. Module state, because the component is created
   * afresh each time the game is opened.
   */
  let lastPasses: Passes = DEFAULT_PASSES
</script>

<script lang="ts">
  import { tick } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import type { Stat } from '../shared/hud/stat'
  import { changeOf, endText } from './history'
  import PyramidTable from './PyramidTable.svelte'
  import {
    deal,
    outcome,
    PASS_OPTIONS,
    passLimit,
    pyramidLeft,
    randomDealNumber,
    type Game,
  } from './game'
  import {
    canUndo,
    clickCard,
    clickStock,
    newTable,
    replay,
    statusText,
    undo,
    type Table,
  } from './table'

  /**
   * Both props exist for tests only; the game host passes neither. `rng` picks
   * the deal number, and `start` skips the passes choice and opens on a
   * prepared layout.
   */
  let { rng = Math.random, start }: { rng?: Rng; start?: Game } = $props()

  /** Read once: `start` only ever sets up the first table. */
  function initialTable(): Table | null {
    return start ? newTable(start) : null
  }

  // `null` while the passes are being chosen. Raw state: every table is a
  // fresh immutable value.
  let table = $state.raw<Table | null>(initialTable())
  let remembered = $state(lastPasses)

  const history = createHistory()
  history.start()

  const game = $derived(table?.game)
  const result = $derived(game ? outcome(game) : 'playing')
  const over = $derived(result !== 'playing')
  const status = $derived(table ? statusText(table) : '')

  const stats = $derived.by((): Stat[] => {
    if (!game) return []
    const limit = passLimit(game.passes)
    return [
      { label: 'Cards left', value: pyramidLeft(game) },
      {
        label: 'Pass',
        value: game.pass,
        unit: limit === null ? 'no limit' : `of ${limit}`,
      },
      ...(game.dealNumber === null
        ? []
        : [{ label: 'Deal', value: game.dealNumber }]),
    ]
  })

  function begin(passes: Passes) {
    lastPasses = passes
    remembered = passes
    lay(newTable(deal(randomDealNumber(rng), passes)))
  }

  /** A deal can have no moves in it at all, so it can end as it begins. */
  function lay(dealt: Table) {
    table = dealt
    history.start()
    logEnd(dealt)
  }

  function logEnd({ game }: Table) {
    const end = endText(game)
    if (end) history.add('result', end)
  }

  /** Every change to the game goes through here, so the log misses none. */
  function commit(from: Table, to: Table) {
    table = to
    const change = changeOf(from, to)
    if (change === null) return
    history.add(change.kind, change.text)
    logEnd(to)
  }

  function newDeal() {
    if (game) begin(game.passes)
  }

  function replayDeal() {
    if (table) lay(replay(table))
  }

  let pyramidEl = $state<HTMLElement>()
  let stockEl = $state<HTMLButtonElement>()

  function act(next: (t: Table) => Table, event?: Event) {
    if (!table) return
    const button = event?.currentTarget
    const hadFocus =
      button instanceof HTMLElement && button === document.activeElement
    commit(table, next(table))
    if (hadFocus) void keepFocus(button)
  }

  /**
   * A removed card's button leaves the table, and the keyboard player's place
   * would go with it. Focus moves to the nearest card still there -- by
   * position, so it stays in the same part of the pyramid -- or the stock.
   */
  async function keepFocus(button: HTMLElement) {
    const from = Number(button.dataset.position ?? 27)
    await tick()
    if (button.isConnected) return
    const cards = Array.from(
      pyramidEl?.querySelectorAll<HTMLButtonElement>('button.available') ?? [],
    )
    const nearest = cards.sort(
      (a, b) =>
        Math.abs(Number(a.dataset.position) - from) -
        Math.abs(Number(b.dataset.position) - from),
    )[0]
    ;(nearest ?? stockEl)?.focus()
  }
</script>

<div class="game">
  {#if !table || !game}
    <h2>Choose the passes</h2>
    <div class="choices">
      {#each PASS_OPTIONS as option (option.id)}
        <!-- Explicit label, so the blurb is a description rather than part of
             the button's name. -->
        <button
          class="wide"
          class:remembered={option.id === remembered}
          aria-label={option.label}
          aria-describedby="passes-blurb-{option.id}"
          onclick={() => begin(option.id)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id="passes-blurb-{option.id}"
            >{option.blurb}{option.id === remembered
              ? ' — your last choice'
              : ''}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <!-- Snippets are closures, so the null check above has to be kept in a
         constant to reach inside them. -->
    {@const current = table}
    <HudLayout {stats} {history}>
      {#snippet above()}
        <p class="status" aria-live="polite">{status}</p>
      {/snippet}
      {#snippet surface()}
        <PyramidTable
          {game}
          selected={current.selected}
          info={false}
          bind:pyramidEl
          bind:stockEl
          oncard={(ref, event) => act((t) => clickCard(t, ref), event)}
          onstock={(event) => act(clickStock, event)}
        />
      {/snippet}
      {#snippet below()}
        <div class="toolbar">
          <!-- Undo stays offered after a loss, so the player can step back and try
           a different line; after a win the table is frozen. -->
          <button
            disabled={!canUndo(current)}
            onclick={(event) => act(undo, event)}>Undo</button
          >
          <!-- Leaving mid-game is allowed: a game of patience can stall, and
           making the player finish it first would trap them. -->
          <button onclick={newDeal}>New Deal</button>
        </div>

        <!-- Always rendered, only hidden, so the row keeps its space and the table
         doesn't jump at the end. `inert` keeps the hidden buttons out of the
         focus order and the accessibility tree. -->
        <div class="choices row endgame" class:hidden={!over} inert={!over}>
          <button onclick={replayDeal}>Replay This Deal</button>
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
    gap: 8px;
    --hud-gap: 8px;
    width: 100%;
    color: var(--game-text);
  }

  /* The tiles add a row above the table; closing the gaps pays for it, so the
     cards keep their full size at 400 by 600. */
  @media (max-height: 700px) {
    .game {
      --hud-gap: 4px;
    }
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
  .toolbar button {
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

  /* The end-of-game row is as compact as the toolbar: the whole screen has to
     fit 600px of height at the minimum window. */
  .choices.row button,
  .toolbar button {
    width: auto;
    padding: 6px 14px;
    font-size: 1rem;
  }

  .choices.row button {
    min-width: 160px;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover,
  .toolbar button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .toolbar button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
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

  /* The remembered choice: a heavier border, and the blurb says so in words. */
  .wide.remembered {
    border: 2px solid var(--focus-ring);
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

  /* Two lines reserved: refusals and results are longer than the idle prompt,
     and a status line that grew would push the table down mid-move. */
  .status {
    margin: 0;
    font-size: 0.95rem;
    line-height: 1.3;
    min-height: 2.6em;
    text-align: center;
  }

  .toolbar {
    display: flex;
    gap: 12px;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .toolbar button {
      transition: none;
    }
  }
</style>
