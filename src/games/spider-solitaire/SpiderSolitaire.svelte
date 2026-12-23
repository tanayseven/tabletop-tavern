<script lang="ts">
  import { tick } from 'svelte'
  import type { Rng } from '../shared/difficulty'
  import { plural } from '../shared/text'
  import { router } from '../../lib/router.svelte'
  import type { SuitCount } from './cards'
  import { deal, isWon, RUNS_TO_WIN, SUIT_OPTIONS, type Game } from './game'
  import { lastSuits, rememberSuits } from './session'
  import {
    canUndo,
    clickCard,
    clickEmpty,
    clickStock,
    newTable,
    statusText,
    undo,
    type Table,
  } from './table'
  import { createHistory } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { changeOf } from './history'
  import SpiderTable from './SpiderTable.svelte'

  /**
   * Both props exist for tests only; the game host passes neither. `rng` makes
   * the shuffle reproducible, and `start` skips the suit choice and opens on a
   * prepared table.
   */
  let { rng = Math.random, start }: { rng?: Rng; start?: Game } = $props()

  function initialTable(): Table | null {
    return start ? newTable(start) : null
  }

  // `null` while the suits are being chosen. Raw state: every table is a fresh
  // immutable value, so there is nothing for deep reactivity to track.
  let table = $state.raw<Table | null>(initialTable())

  const history = createHistory()
  history.start()

  const game = $derived(table?.game)
  const won = $derived(game ? isWon(game) : false)
  const status = $derived(table ? statusText(table) : '')
  const remembered = lastSuits()

  const stats = $derived([
    { label: 'Moves', value: game?.moves ?? 0 },
    {
      label: 'Runs',
      value: game?.completed.length ?? 0,
      unit: `of ${RUNS_TO_WIN}`,
      pulse: true,
    },
  ])

  function begin(suits: SuitCount) {
    rememberSuits(suits)
    table = newTable(deal(suits, rng))
    history.start()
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

  function newDeal() {
    if (game) begin(game.suits)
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
   * A card that moves is a new button in its new place, and a column that
   * empties turns into a slot, so the button just pressed can vanish -- and
   * with it the keyboard player's place on the table. When that happens, focus
   * lands on the last live button of the same column (or the stock) instead of
   * falling back to the top of the page.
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

  /** The remembered suit choice takes focus, so Enter deals it straight away. */
  function focusIfRemembered(suits: SuitCount) {
    return (node: HTMLElement) => {
      if (suits === remembered) node.focus()
    }
  }
</script>

<div class="game">
  {#if !table || !game}
    <h2>Choose the suits</h2>
    <div class="choices">
      {#each SUIT_OPTIONS as option (option.suits)}
        <!-- Explicit label, so the blurb is a description rather than part of
             the button's name. -->
        <button
          class="wide"
          class:remembered={option.suits === remembered}
          aria-label={option.label}
          aria-describedby="suits-blurb-{option.suits}"
          onclick={() => begin(option.suits)}
          {@attach focusIfRemembered(option.suits)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id="suits-blurb-{option.suits}"
            >{option.blurb}</span
          >
        </button>
      {/each}
    </div>
    <button class="back" onclick={() => router.navigate('/menu')}>Back</button>
  {:else}
    <!-- Snippets are closures, so the null check above has to be kept in a
         constant to reach inside them. -->
    {@const current = table}
    <HudLayout {stats} {history} column={612} boardWidth="100%">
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
        <SpiderTable
          table={current}
          onstock={(event) => act(clickStock, event)}
          oncard={(c, i, event) => act((t) => clickCard(t, c, i), event)}
          onempty={(c, event) => act((t) => clickEmpty(t, c), event)}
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
    /* Tighter than the other games: every pixel of height goes to the columns. */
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

  /* The last choice this session: a heavier edge as well as the focus it
     takes, so it reads as the default without relying on colour. */
  .choices button.remembered {
    border-width: 3px;
  }

  /* The end-of-game row is as compact as the toolbar: at 400 by 600 every
     pixel of height it gives back goes to the longest columns. */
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

  /* Three lines reserved: a completed run adds a sentence to the move that
     finished it, and a status line that grew would push the table down. */
  .status {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.3;
    min-height: 3.9em;
    text-align: center;
  }

  .tool {
    padding: 6px 12px;
    font-size: 1rem;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .tool {
      transition: none;
    }
  }
</style>
