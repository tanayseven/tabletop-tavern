<!--
  Sea Battle's online screen. Fleet placement is drafted here, on your own
  device, and only the finished fleet is sent; from then on everything comes
  from the host's view, which carries your own fleet and the public record of
  shots, never the other fleet until the game is over.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import SeaGrid, { markLook, WORD, type CellView } from './SeaGrid.svelte'
  import {
    CELL_COUNT,
    cellName,
    draftOf,
    emptyDraft,
    FLEET,
    fleetOf,
    KINDS,
    nextUnplaced,
    pickUp,
    placeShip,
    PROBLEM_TEXT,
    randomFleet,
    SHIP_TYPES,
    slotAt,
    unplacedCount,
    type Draft,
    type Fleet,
    type Orientation,
    type ShipKind,
  } from './fleet'
  import { afloatKindsFromMarks, type Seat, type Shot } from './game'
  import type { SeaBattleView } from './net'

  let { view, you, players, act }: OnlineProps<SeaBattleView> = $props()

  /** Below this window height the own-fleet grid folds, as it does locally. */
  const FOLD_BELOW_PX = 890

  const CELLS = Array.from({ length: CELL_COUNT }, (_, index) => index)

  const me = $derived<Seat | null>(you === 0 || you === 1 ? you : null)
  /** Whose sea the big board shows: the enemy's, or player 1's for a watcher. */
  const target = $derived<Seat>(me === null ? 1 : me === 0 ? 1 : 0)
  /** Whose fleet the small board shows. */
  const home = $derived<Seat>(target === 0 ? 1 : 0)
  const over = $derived(view.winner !== null)
  const myTurn = $derived(
    me !== null && view.phase === 'battle' && !over && view.turn === me,
  )

  // Placement is a draft on this device until Ready sends the fleet.
  let draft = $state.raw<Draft>(emptyDraft())
  let selected = $state<number | null>(0)
  let orientation = $state<Orientation>('across')
  let notice = $state('')
  let focusIndex = $state(0)
  let innerHeight = $state(900)
  let showOwn = $state(false)

  const folded = $derived(innerHeight < FOLD_BELOW_PX)
  const placing = $derived(
    view.phase === 'place' && me !== null && !view.ready[me],
  )
  const mainShowsOwn = $derived(
    view.phase === 'battle' && folded && showOwn && me !== null,
  )

  // A new game (Play Again) starts placement over with an empty draft.
  let lastPhase = $state<'place' | 'battle'>('place')
  $effect(() => {
    if (view.phase === 'place' && lastPhase === 'battle') {
      draft = emptyDraft()
      selected = 0
      orientation = 'across'
      notice = ''
      showOwn = false
    }
    lastPhase = view.phase
  })

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? `Player ${player + 1}`)

  const whose = (player: number) =>
    player === you
      ? 'Your'
      : `${players[player]?.name ?? `Player ${player + 1}`}'s`

  const shipName = (kind: ShipKind) => SHIP_TYPES[kind].name

  function describeShot(shot: Shot): string {
    const shooter = nameOf(shot.shooter)
    const at = cellName(shot.cell)
    switch (shot.kind) {
      case 'miss':
        return `${shooter} fired at ${at}: miss.`
      case 'hit':
        return `${shooter} fired at ${at}: hit — another shot.`
      case 'sunk':
        return `${shooter} fired at ${at}: sank a ${shipName(shot.sunk!)} — another shot.`
      case 'won': {
        const end = shot.shooter === you ? 'You win!' : `${shooter} wins!`
        return `${shooter} fired at ${at} and sank the last ship, a ${shipName(shot.sunk!)}. ${end}`
      }
    }
  }

  const statusText = $derived.by(() => {
    if (view.phase === 'place') {
      if (placing) {
        const lead = notice ? `${notice} ` : ''
        if (selected === null)
          return `${lead}Your fleet is placed — press Ready.`
        const type = SHIP_TYPES[FLEET[selected]]
        return `${lead}Place the ${type.name} (${type.size}), ${orientation}.`
      }
      const waiting = ([0, 1] as const).filter((seat) => !view.ready[seat])
      return waiting.length === 1
        ? `Waiting for ${nameOf(waiting[0])} to place their fleet.`
        : 'Waiting for both fleets to be placed.'
    }
    const shot = view.lastShot ? describeShot(view.lastShot) : ''
    if (over) return shot
    const turn = myTurn ? 'Your shot.' : `${whose(view.turn)} shot.`
    return `${shot ? `${shot} ` : ''}${turn}`
  })

  const tallyText = $derived.by(() => {
    if (view.phase !== 'battle') return ''
    const left = (seat: Seat) =>
      `${afloatKindsFromMarks(view.marks[seat]).length} of ${FLEET.length}`
    return me === null
      ? `${whose(1)} fleet afloat: ${left(1)} · ${whose(0)} fleet afloat: ${left(0)}`
      : `Enemy afloat: ${left(target)} · Your fleet afloat: ${left(me)}`
  })

  const scoreText = $derived(
    `${nameOf(0)}: ${view.wins[0]} · ${nameOf(1)}: ${view.wins[1]}`,
  )

  /** The player everyone is waiting on, if their connection is down. */
  const waitingOn = $derived.by(() => {
    const awaited =
      view.phase === 'place'
        ? ([0, 1] as const).filter((seat) => !view.ready[seat])
        : over
          ? []
          : [view.turn]
    return (
      awaited
        .map((seat) => players[seat])
        .find((p) => p && p.kind === 'member' && !p.connected) ?? null
    )
  })

  // --- Placement ------------------------------------------------------------

  function placeAt(cell: number) {
    const slot = slotAt(draft, cell)
    if (slot !== null) {
      draft = pickUp(draft, slot)
      selected = slot
      notice = `Picked up the ${shipName(FLEET[slot])}.`
      return
    }
    if (selected === null) {
      notice = 'Every ship is placed. Click one to pick it up, or press Ready.'
      return
    }
    const kind = FLEET[selected]
    const result = placeShip(draft, selected, cell, orientation)
    if (!result.ok) {
      notice = `Can't place the ${shipName(kind)} at ${cellName(cell)}: ${PROBLEM_TEXT[result.problem]}.`
      return
    }
    draft = result.draft
    notice = ''
    selected = nextUnplaced(draft, kind) ?? nextUnplaced(draft)
  }

  function selectKind(kind: ShipKind) {
    const slot = nextUnplaced(draft, kind)
    if (slot === null) return
    selected = slot
    notice = ''
  }

  function rotate() {
    orientation = orientation === 'across' ? 'down' : 'across'
    notice = ''
  }

  function randomise() {
    // Only this player's own layout: nothing the host has to agree on.
    draft = draftOf(randomFleet())
    selected = null
    notice = ''
  }

  function clear() {
    draft = emptyDraft()
    selected = 0
    notice = ''
  }

  const ready = $derived(fleetOf(draft) !== null)

  function pressReady() {
    const fleet = fleetOf(draft)
    if (fleet && placing) act({ type: 'fleet', ships: fleet })
  }

  function keyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (placing && (event.key === 'r' || event.key === 'R')) {
      event.preventDefault()
      rotate()
    }
  }

  function onCell(cell: number) {
    if (placing) placeAt(cell)
    else if (actionable(cell)) act({ type: 'fire', cell })
  }

  function actionable(cell: number): boolean {
    if (placing) return true
    if (!myTurn || mainShowsOwn) return false
    return view.marks[target][cell] === 'untried'
  }

  // --- Drawing --------------------------------------------------------------

  function hasShip(fleet: Fleet | null, cell: number): boolean {
    return fleet?.some((s) => s.cells.includes(cell)) ?? false
  }

  function placementView(cell: number): CellView {
    const where = `Your fleet, ${cellName(cell)}`
    const slot = slotAt(draft, cell)
    if (slot === null) return { look: 'empty', label: `${where}, open sea` }
    return { look: 'ship', label: `${where}, ${shipName(FLEET[slot])}` }
  }

  /** A sea as its shooter sees it: marks, and unfound ships once it's over. */
  function shotAtView(seat: Seat, cell: number, title: string): CellView {
    const where = `${title}, ${cellName(cell)}`
    const mark = view.marks[seat][cell]
    if (mark !== 'untried') {
      return { look: markLook(mark), label: `${where}, ${WORD[mark]}` }
    }
    if (hasShip(view.revealed?.[seat] ?? null, cell)) {
      return { look: 'unfound', label: `${where}, ship not found` }
    }
    return { look: 'empty', label: `${where}, untried` }
  }

  /** Your own sea: your ships under the other side's marks. */
  function ownView(cell: number): CellView {
    const where = `Your fleet, ${cellName(cell)}`
    const mark = me === null ? 'untried' : view.marks[me][cell]
    if (mark !== 'untried') {
      return { look: markLook(mark), label: `${where}, ${WORD[mark]}` }
    }
    if (hasShip(view.fleet, cell)) {
      return { look: 'ship', label: `${where}, ship` }
    }
    return { look: 'empty', label: `${where}, open sea` }
  }

  const mainLabel = $derived(
    placing || mainShowsOwn || (view.phase === 'place' && me !== null)
      ? 'Your fleet'
      : me === null
        ? `${whose(target)} fleet`
        : 'Enemy sea',
  )
  const smallLabel = $derived(
    me === null ? `${whose(home)} fleet` : 'Your fleet',
  )

  const mainCells = $derived(
    CELLS.map((cell) => {
      if (placing) return placementView(cell)
      if (view.phase === 'place') {
        return me === null ? shotAtView(target, cell, mainLabel) : ownView(cell)
      }
      return mainShowsOwn ? ownView(cell) : shotAtView(target, cell, mainLabel)
    }),
  )
  const smallCells = $derived(
    CELLS.map((cell) =>
      me === null ? shotAtView(home, cell, smallLabel) : ownView(cell),
    ),
  )
</script>

<svelte:window bind:innerHeight />

<div class="game">
  <p class="status" aria-live="polite">{statusText}</p>

  <div class="boards">
    <SeaGrid
      cells={mainCells}
      label={mainLabel}
      bind:focusIndex
      {actionable}
      oncell={onCell}
      onkey={keyDown}
    />

    {#if view.phase === 'place'}
      <div
        class="ships"
        role="group"
        aria-label="Ships to place"
        inert={!placing}
      >
        {#each KINDS as kind (kind)}
          {@const left = unplacedCount(draft, kind)}
          {@const type = SHIP_TYPES[kind]}
          <button
            class="tool"
            aria-label={`${type.name}, ${type.size} ${type.size === 1 ? 'cell' : 'cells'}, ${left} to place`}
            aria-pressed={selected !== null && FLEET[selected] === kind}
            disabled={!placing || left === 0}
            onclick={() => selectKind(kind)}>{type.name} ×{left}</button
          >
        {/each}
      </div>
      <div class="tools">
        <button class="tool" disabled={!placing} onclick={rotate}
          >Rotate: {orientation}</button
        >
        <button class="tool" disabled={!placing} onclick={randomise}
          >Random fleet</button
        >
        <button class="tool" disabled={!placing} onclick={clear}>Clear</button>
        <button
          class="tool ready"
          disabled={!placing || !ready}
          onclick={pressReady}>Ready</button
        >
      </div>
    {:else}
      <div class="tally">
        <span>{tallyText}</span>
        {#if folded && me !== null}
          <button
            class="tool"
            aria-pressed={showOwn}
            onclick={() => (showOwn = !showOwn)}
            >{showOwn ? 'Show enemy sea' : 'Show my fleet'}</button
          >
        {/if}
      </div>
      {#if !folded}
        <SeaGrid cells={smallCells} label={smallLabel} size="small" />
      {/if}
    {/if}
  </div>

  <p class="score">{scoreText}</p>

  <p class="hint" class:hidden={!waitingOn} aria-live="polite">
    Waiting for {waitingOn?.name ?? 'them'} to reconnect…
  </p>

  <!-- Always rendered and only hidden, so the grids don't move when the game
       ends (see CLAUDE.md's layout traps). -->
  <div
    class="choices row endgame"
    class:hidden={!over || me === null}
    inert={!over || me === null}
  >
    <button onclick={() => act({ type: 'again' })}>Play Again</button>
  </div>
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 100%;
    color: var(--game-text);
  }

  /* Two lines reserved, so the grids never move as the status changes. */
  .status {
    margin: 0;
    width: min(90vw, 420px);
    font-size: 1rem;
    line-height: 1.3;
    height: 2.6em;
    overflow: hidden;
    text-align: center;
  }

  .boards {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }

  .ships,
  .tools,
  .tally {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 6px;
    width: min(90vw, 420px);
  }

  .tally {
    font-size: 0.875rem;
    color: var(--text-muted);
    min-height: 2em;
  }

  .tool {
    padding: 6px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 0.875rem;
    cursor: pointer;
  }

  .tool:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .tool[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .tool:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .score,
  .hint {
    margin: 0;
    font-size: 0.875rem;
    min-height: 1.3em;
    color: var(--text-muted);
    text-align: center;
  }

  .choices {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 12px;
  }

  .choices button {
    min-width: 160px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1rem;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button:hover {
    background: var(--btn-hover);
  }

  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
