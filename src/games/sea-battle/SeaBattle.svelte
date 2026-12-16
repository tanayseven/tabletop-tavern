<script lang="ts">
  import { chooseShot, DIFFICULTIES } from './ai'
  import {
    CELL_COUNT,
    cellName,
    columnOf,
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
    rowOf,
    SHIP_TYPES,
    SIZE,
    slotAt,
    unplacedCount,
    type Draft,
    type Fleet,
    type Orientation,
    type ShipKind,
  } from './fleet'
  import {
    afloat,
    fire,
    isOver,
    newGame,
    opponent,
    type Game,
    type Mark,
    type Seat,
    type Shot,
  } from './game'
  import type { Difficulty, Rng } from '../shared/difficulty'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    roleLabel,
    roleOf,
    stepFor,
    tossWinner,
    type Coin,
    type Mode,
    type Setup,
  } from '../shared/setup'
  import { router } from '../../lib/router.svelte'

  /**
   * Injectable so tests can know the toss, the random fleets and the
   * computer's shots. The host never passes it.
   */
  let { rng = Math.random }: { rng?: Rng } = $props()

  /** How long the computer "thinks", so its shot doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  /**
   * Below this window height the own-fleet grid folds behind "Show my fleet".
   * Decided by the window alone, never by anything in the game, so the layout
   * never jumps mid-game.
   *
   * The doc estimated about 700px, but measured in the app both grids need
   * about 886px of window height: under 764px the main board shrinks with the
   * height (55vh) and the own-fleet grid with it (25vh), so between 700 and
   * 886 the screen scrolled by up to about 100px. The default 600x900 window
   * still shows both.
   */
  const FOLD_BELOW_PX = 890

  // The shared setup flow speaks in X and O. Here the toss winner's "mark" is
  // whether they fire first: X fires first, O second. Seat 0 is always the
  // toss caller (Player 1, or you against the computer) and seat 1 the other.
  const FIRES_FIRST = 'X'

  const ROW_LETTERS = 'ABCDEFGHIJ'
  const CELLS = Array.from({ length: CELL_COUNT }, (_, index) => index)
  /** Row or column numbers 0–9, for the header labels. */
  const AXIS = Array.from({ length: SIZE }, (_, index) => index)

  type Phase = 'place' | 'battle'

  interface Cover {
    /** What happened, shown while the device changes hands. */
    lead: string
    /** Who should take the device next. */
    next: string
    button: string
  }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  let phase = $state<Phase>('place')
  /** Whose fleet is being placed. Only ever seat 1 in hot-seat play. */
  let placer = $state<Seat>(0)
  // Raw rather than proxied: drafts, fleets and games are immutable values
  // replaced whole, and the rules compare them by reference.
  let draft = $state.raw<Draft>(emptyDraft())
  /** The `FLEET` slot the next click places, or `null` once all are down. */
  let selected = $state<number | null>(0)
  let orientation = $state<Orientation>('across')
  let fleets = $state.raw<[Fleet | null, Fleet | null]>([null, null])
  let game = $state.raw<Game | null>(null)
  /** Hot-seat only: hides both grids while the device changes hands. */
  let cover = $state<Cover | null>(null)
  /** Why the last placement click did what it did. */
  let notice = $state('')

  /** The main board's one Tab stop: the cell the arrow keys move from. */
  let focusIndex = $state(0)
  let boardEl = $state<HTMLElement | null>(null)

  let innerHeight = $state(900)
  /** Only meaningful while folded: the main board shows your own fleet. */
  let showOwn = $state(false)
  const folded = $derived(innerHeight < FOLD_BELOW_PX)

  const step = $derived(stepFor(setup))
  const over = $derived(game !== null && isOver(game))
  const firstSeat = $derived<Seat>(
    roleOf(setup, FIRES_FIRST) === 'first' ? 0 : 1,
  )
  const computerSeat = $derived<Seat | null>(setup.mode === 'pvc' ? 1 : null)

  /** Whose boards are on screen. The computer never looks at the screen. */
  const viewer = $derived.by<Seat>(() => {
    if (setup.mode === 'pvc') return 0
    if (phase === 'place') return placer
    if (game === null) return 0
    return game.winner ?? game.turn
  })

  const computersTurn = $derived(
    step === 'play' &&
      phase === 'battle' &&
      game !== null &&
      !over &&
      game.turn === computerSeat,
  )

  /** True when the big board shows your own fleet rather than the enemy's. */
  const mainShowsOwn = $derived(phase === 'battle' && folded && showOwn)

  // --- Names ----------------------------------------------------------------

  function who(seat: Seat): string {
    if (setup.mode === 'pvc') return seat === 0 ? 'You' : 'The computer'
    return `Player ${seat + 1}`
  }

  function whose(seat: Seat): string {
    if (setup.mode === 'pvc') return seat === 0 ? 'Your' : "The computer's"
    return `Player ${seat + 1}'s`
  }

  function shipName(kind: ShipKind): string {
    return SHIP_TYPES[kind].name
  }

  function describeShot(shot: Shot): string {
    const shooter = who(shot.shooter)
    const at = cellName(shot.cell)
    switch (shot.kind) {
      case 'miss':
        return `${shooter} fired at ${at}: miss.`
      case 'hit':
        return `${shooter} fired at ${at}: hit — another shot.`
      case 'sunk':
        return `${shooter} fired at ${at}: sank a ${shipName(shot.sunk!)} — another shot.`
      case 'won': {
        const end =
          setup.mode === 'pvc'
            ? shot.shooter === 0
              ? 'You win!'
              : 'The computer wins.'
            : `${shooter} wins!`
        return `${shooter} fired at ${at} and sank the last ship, a ${shipName(shot.sunk!)}. ${end}`
      }
    }
  }

  function describeAfloat(seat: Seat): string {
    if (game === null) return ''
    const left = afloat(game, seat)
    return `${left.length} of ${FLEET.length}`
  }

  /**
   * Under a cover the status line still says what just happened, so the
   * shot (or the handover) is announced by the live region, not only drawn
   * on the cover.
   */
  function coverStatus(c: Cover): string {
    return `${c.lead} Pass the device to ${c.next}.`
  }

  const statusText = $derived.by(() => {
    if (phase === 'place') {
      if (cover) return coverStatus(cover)
      const lead = notice ? `${notice} ` : ''
      const prefix = setup.mode === 'pvp' ? `${who(placer)}: ` : ''
      if (selected === null) {
        return `${lead}${whose(placer)} fleet is placed — press Ready.`
      }
      const type = SHIP_TYPES[FLEET[selected]]
      const verb = prefix ? 'place' : 'Place'
      return `${lead}${prefix}${verb} the ${type.name} (${type.size}), ${orientation}.`
    }
    if (game === null) return ''
    if (cover) return coverStatus(cover)
    const shot = game.lastShot ? describeShot(game.lastShot) : ''
    if (over) return shot
    return `${shot ? `${shot} ` : ''}${whose(game.turn)} shot.`
  })

  const tallyText = $derived(
    game === null
      ? ''
      : `Enemy afloat: ${describeAfloat(opponent(viewer))} · ${whose(viewer)} fleet afloat: ${describeAfloat(viewer)}`,
  )

  // --- Setup ----------------------------------------------------------------

  function choose(mode: Mode) {
    setup = { ...setup, mode }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin(rng) }
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    let next: Setup = { ...setup, call: c, flip }

    // The computer always chooses to fire first, so that screen is skipped.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: FIRES_FIRST }
    }

    setup = next
    pendingToss = null
    if (stepFor(next) === 'play') startPlacement()
  }

  function chooseOrder(fireFirst: boolean) {
    setup = { ...setup, startingMark: fireFirst ? 'X' : 'O' }
    startPlacement()
  }

  /** Empty grids for Player 1: the start of every game, Play Again included. */
  function startPlacement() {
    phase = 'place'
    placer = 0
    draft = emptyDraft()
    selected = 0
    orientation = 'across'
    fleets = [null, null]
    game = null
    cover = null
    notice = ''
    showOwn = false
    focusIndex = 0
  }

  function goBack() {
    // Clear any un-acknowledged toss first, so Back from the result panel
    // returns to the call rather than skipping the screen entirely.
    if (pendingToss) {
      pendingToss = null
      return
    }
    if (step === 'play') {
      if (placer === 1) {
        // Back from Player 2's placement goes to Player 1's, with their fleet
        // as they left it -- but only once the device is back in their hands.
        placer = 0
        draft = fleets[0] ? draftOf(fleets[0]) : emptyDraft()
        selected = nextUnplaced(draft)
        orientation = 'across'
        fleets = [null, null]
        notice = ''
        cover = {
          lead: "Back to Player 1's fleet.",
          next: who(0),
          button: `I'm ${who(0)} — show my fleet`,
        }
        return
      }
      // From Player 1's placement: back to the first-shot choice, ships
      // thrown away. When the computer made that choice the screen was
      // skipped, so the shared rule takes us back to the toss instead.
      const computerChose =
        setup.mode === 'pvc' &&
        setup.call !== null &&
        setup.flip !== null &&
        tossWinner(setup.call, setup.flip) === 'second'
      setup = computerChose
        ? (back(setup) ?? setup)
        : { ...setup, startingMark: null }
      return
    }
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    setup = previous
  }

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
    // Keep placing the same kind while any are left, then the next kind.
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
    draft = draftOf(randomFleet(rng))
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
    if (fleet === null || phase !== 'place') return
    if (setup.mode === 'pvc') {
      fleets = [fleet, randomFleet(rng)]
      startBattle()
    } else if (placer === 0) {
      fleets = [fleet, null]
      placer = 1
      draft = emptyDraft()
      selected = 0
      orientation = 'across'
      notice = ''
      cover = {
        lead: "Player 1's fleet is ready.",
        next: who(1),
        button: `I'm ${who(1)} — place my fleet`,
      }
    } else {
      fleets = [fleets[0], fleet]
      startBattle()
    }
  }

  function startBattle() {
    const [one, two] = fleets
    if (!one || !two) return
    game = newGame([one, two], firstSeat)
    phase = 'battle'
    notice = ''
    focusIndex = 0
    cover =
      setup.mode === 'pvp'
        ? handover(`Both fleets are ready. ${who(firstSeat)} fires first.`)
        : null
  }

  // --- Battle ---------------------------------------------------------------

  function handover(lead: string): Cover {
    if (game === null) return { lead, next: '', button: '' }
    const next = who(game.turn)
    return { lead, next, button: `I'm ${next} — show my boards` }
  }

  function commit(next: Game) {
    if (game === null || next === game) return
    game = next
    // Hot-seat: a miss hands the device over, so the boards go behind a cover.
    if (setup.mode === 'pvp' && next.lastShot?.kind === 'miss') {
      // The next player starts on the enemy sea, like the first player did.
      showOwn = false
      cover = handover(describeShot(next.lastShot))
    }
  }

  function fireAt(cell: number) {
    if (game === null || over || computersTurn || mainShowsOwn) return
    commit(fire(game, cell))
  }

  function onCell(cell: number) {
    focusIndex = cell
    if (cover) return
    if (phase === 'place') placeAt(cell)
    else fireAt(cell)
  }

  function uncover() {
    cover = null
  }

  // Drive the computer's shots. A hit keeps the turn, so this re-runs after
  // each one until the computer misses or wins.
  $effect(() => {
    if (!computersTurn || !game || !setup.difficulty) return

    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (Play Again, navigation)
      // while the timer was pending.
      if (game !== snapshot) return
      const target = snapshot.marks[opponent(snapshot.turn)]
      commit(fire(snapshot, chooseShot(target, difficulty, rng)))
    }, COMPUTER_DELAY_MS)

    return () => clearTimeout(timer)
  })

  // --- Keyboard -------------------------------------------------------------

  function moveFocus(cell: number) {
    focusIndex = cell
    boardEl?.querySelectorAll<HTMLButtonElement>('.cell')[cell]?.focus()
  }

  function keyDown(event: KeyboardEvent) {
    const steps: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    }
    const move = steps[event.key]
    if (move) {
      event.preventDefault()
      const r = rowOf(focusIndex) + move[0]
      const c = columnOf(focusIndex) + move[1]
      if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) moveFocus(r * SIZE + c)
      return
    }
    // Enter and Space need no handler: they click the focused button.
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (phase === 'place' && (event.key === 'r' || event.key === 'R')) {
      event.preventDefault()
      rotate()
    }
  }

  // --- Drawing --------------------------------------------------------------

  type Look = 'empty' | 'ship' | 'miss' | 'hit' | 'sunk' | 'water' | 'unfound'

  interface CellView {
    look: Look
    label: string
  }

  const GLYPH: Record<Look, string> = {
    empty: '',
    ship: '■',
    miss: '•',
    hit: '✕',
    sunk: '✖',
    water: '~',
    unfound: '○',
  }

  const WORD: Record<Mark, string> = {
    untried: 'untried',
    miss: 'miss',
    hit: 'hit',
    sunk: 'sunk ship',
    water: 'water beside a sunk ship',
  }

  /** A shot mark as it looks on either grid. */
  function markLook(mark: Mark): Look {
    return mark === 'untried' ? 'empty' : mark
  }

  function placementView(cell: number): CellView {
    const where = `${whose(placer)} fleet, ${cellName(cell)}`
    const slot = slotAt(draft, cell)
    if (slot === null) return { look: 'empty', label: `${where}, open sea` }
    return { look: 'ship', label: `${where}, ${shipName(FLEET[slot])}` }
  }

  function enemyView(cell: number): CellView {
    const where = `Enemy sea, ${cellName(cell)}`
    if (game === null) return { look: 'empty', label: where }
    const target = opponent(viewer)
    const mark = game.marks[target][cell]
    if (mark !== 'untried') {
      return { look: markLook(mark), label: `${where}, ${WORD[mark]}` }
    }
    // Only once the game is over: the enemy fleet is never shown in play.
    if (over && game.fleets[target].some((s) => s.cells.includes(cell))) {
      return { look: 'unfound', label: `${where}, ship not found` }
    }
    return { look: 'empty', label: `${where}, untried` }
  }

  function ownView(cell: number): CellView {
    const where = `${whose(viewer)} fleet, ${cellName(cell)}`
    if (game === null) return { look: 'empty', label: where }
    const mark = game.marks[viewer][cell]
    if (mark !== 'untried') {
      return { look: markLook(mark), label: `${where}, ${WORD[mark]}` }
    }
    if (game.fleets[viewer].some((s) => s.cells.includes(cell))) {
      return { look: 'ship', label: `${where}, ship` }
    }
    return { look: 'empty', label: `${where}, open sea` }
  }

  /** While covered nothing secret is drawn, even underneath the cover. */
  const BLANK: CellView = { look: 'empty', label: 'Covered' }

  function mainView(cell: number): CellView {
    if (cover) return BLANK
    if (phase === 'place') return placementView(cell)
    return mainShowsOwn ? ownView(cell) : enemyView(cell)
  }

  function smallView(cell: number): CellView {
    return cover ? BLANK : ownView(cell)
  }

  const mainLabel = $derived(
    phase === 'place'
      ? `${whose(placer)} fleet`
      : mainShowsOwn
        ? `${whose(viewer)} fleet`
        : 'Enemy sea',
  )

  /** Whether clicking a cell of the main board could do anything right now. */
  function actionable(cell: number): boolean {
    if (cover) return false
    if (phase === 'place') return true
    if (game === null || over || computersTurn || mainShowsOwn) return false
    return game.marks[opponent(game.turn)][cell] === 'untried'
  }

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const orderChooserLabel = $derived(
    setup.call && setup.flip
      ? roleLabel(setup.mode, tossWinner(setup.call, setup.flip))
      : '',
  )
</script>

<svelte:window bind:innerHeight />

{#snippet headers()}
  <span class="corner" aria-hidden="true"></span>
  {#each AXIS as c (c)}
    <span class="head" aria-hidden="true" style:grid-area={`1 / ${c + 2}`}
      >{c + 1}</span
    >
  {/each}
  {#each AXIS as r (r)}
    <span class="head" aria-hidden="true" style:grid-area={`${r + 2} / 1`}
      >{ROW_LETTERS[r]}</span
    >
  {/each}
{/snippet}

<div class="game">
  {#if step === 'mode'}
    <h2>How do you want to play?</h2>
    <div class="choices">
      <button onclick={() => choose('pvp')}>Player vs Player</button>
      <button onclick={() => choose('pvc')}>Player vs Computer</button>
    </div>
  {:else if step === 'difficulty'}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby={`sea-battle-${level.id}-blurb`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`sea-battle-${level.id}-blurb`}
            >{level.blurb}</span
          >
        </button>
      {/each}
    </div>
  {:else if step === 'toss'}
    {#if pendingToss}
      <h2>Coin toss</h2>
      <p class="toss-result" aria-live="polite">
        You called {pendingToss.call}. It was
        <strong>{pendingToss.flip}</strong>.<br />
        {tossWinnerLabel} won the toss.
      </p>
      <div class="choices">
        <button onclick={acknowledgeToss}>Continue</button>
      </div>
    {:else}
      <h2>Call the coin</h2>
      <div class="choices">
        <button onclick={() => call('heads')}>Heads</button>
        <button onclick={() => call('tails')}>Tails</button>
      </div>
    {/if}
  {:else if step === 'mark'}
    <h2>{orderChooserLabel}, fire first or second?</h2>
    <div class="choices">
      <button onclick={() => chooseOrder(true)}>Fire first</button>
      <button onclick={() => chooseOrder(false)}>Fire second</button>
    </div>
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <div class="field">
      <div class="boards" class:covered={cover !== null} inert={cover !== null}>
        <!-- `group` rather than `grid`, as in Minesweeper: the cells are plain
             buttons in one flat list, which ARIA's grid/row/gridcell model
             doesn't describe. The board is one Tab stop -- only the focused
             cell carries tabindex 0 -- and the arrow keys move within it. -->
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <div
          class="board main"
          role="group"
          aria-label={mainLabel}
          bind:this={boardEl}
          onkeydown={keyDown}
        >
          {@render headers()}
          {#each CELLS as cell (cell)}
            {@const view = mainView(cell)}
            <button
              class="cell {view.look}"
              style:grid-area={`${rowOf(cell) + 2} / ${columnOf(cell) + 2}`}
              tabindex={cell === focusIndex ? 0 : -1}
              aria-label={view.label}
              aria-disabled={!actionable(cell)}
              onclick={() => onCell(cell)}
              onfocus={() => (focusIndex = cell)}>{GLYPH[view.look]}</button
            >
          {/each}
        </div>

        {#if phase === 'place'}
          <div class="ships" role="group" aria-label="Ships to place">
            {#each KINDS as kind (kind)}
              {@const left = unplacedCount(draft, kind)}
              {@const type = SHIP_TYPES[kind]}
              <button
                class="tool"
                aria-label={`${type.name}, ${type.size} ${type.size === 1 ? 'cell' : 'cells'}, ${left} to place`}
                aria-pressed={selected !== null && FLEET[selected] === kind}
                disabled={left === 0}
                onclick={() => selectKind(kind)}>{type.name} ×{left}</button
              >
            {/each}
          </div>
          <div class="tools">
            <button class="tool" onclick={rotate}>Rotate: {orientation}</button>
            <button class="tool" onclick={randomise}>Random fleet</button>
            <button class="tool" onclick={clear}>Clear</button>
            <button class="tool ready" disabled={!ready} onclick={pressReady}
              >Ready</button
            >
          </div>
        {:else}
          <div class="tally">
            <span>{tallyText}</span>
            {#if folded}
              <button
                class="tool"
                aria-pressed={showOwn}
                onclick={() => (showOwn = !showOwn)}
                >{showOwn ? 'Show enemy sea' : 'Show my fleet'}</button
              >
            {/if}
          </div>
          {#if !folded}
            <div
              class="board small"
              role="group"
              aria-label={`${whose(viewer)} fleet`}
            >
              {@render headers()}
              {#each CELLS as cell (cell)}
                {@const view = smallView(cell)}
                <span
                  class="cell {view.look}"
                  role="img"
                  style:grid-area={`${rowOf(cell) + 2} / ${columnOf(cell) + 2}`}
                  aria-label={view.label}>{GLYPH[view.look]}</span
                >
              {/each}
            </div>
          {/if}
        {/if}
      </div>

      {#if cover}
        <!-- Laid over the grids rather than in place of them, so it takes
             exactly their space and handing over doesn't move anything. -->
        <div class="cover" role="dialog" aria-label="Pass the device">
          <p>{cover.lead}</p>
          <p>Pass the device to {cover.next}.</p>
          <div class="choices">
            <button onclick={uncover}>{cover.button}</button>
          </div>
        </div>
      {/if}
    </div>

    {#if phase === 'battle'}
      <!-- Always rendered in battle, only hidden, so the row keeps its space
           in the column and the grids don't move when the game ends. `inert`
           keeps the hidden buttons out of the focus order and the
           accessibility tree. -->
      <div class="choices row endgame" class:hidden={!over} inert={!over}>
        <button onclick={startPlacement}>Play Again</button>
        <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
      </div>
    {/if}
  {/if}

  <!-- No Back while a cover is up: whoever holds the device may not be the
       player whose screen it would return to. -->
  {#if step !== 'play' || (phase === 'place' && !cover)}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe screens; see TicTacToe.svelte for why the
     pre-game screens stay on the shell tokens while the board takes the
     --game-* set. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Tighter than Tic Tac Toe's gap: this column stacks two grids, a tally
       and the endgame row, and the default window has little height to
       spare. */
    gap: 6px;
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

  .choices button {
    width: 100%;
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices.row button {
    width: auto;
    min-width: 160px;
  }

  /* The endgame row is smaller than the setup buttons: it shares the column
     with both grids. */
  .endgame button {
    padding: 8px 12px;
    font-size: 1rem;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover {
    background: var(--btn-hover);
  }

  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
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

  .toss-result {
    margin: 0;
    text-align: center;
    font-size: 1.125rem;
    line-height: 1.6;
  }

  /* Two lines reserved, always: a shot report plus whose turn it is often
     wraps, and a status line that grew would push both grids down. */
  .status {
    margin: 0;
    width: min(90vw, 420px);
    font-size: 1rem;
    line-height: 1.3;
    height: 2.6em;
    overflow: hidden;
    text-align: center;
  }

  .field {
    position: relative;
  }

  .boards {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }

  /* Hidden but still laid out, so the cover sits over exactly their space. */
  .boards.covered {
    visibility: hidden;
  }

  .cover {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: var(--pad-page);
    background: var(--game-bg);
    border: 1px solid var(--game-grid);
    text-align: center;
  }

  .cover p {
    margin: 0;
    font-size: 1.125rem;
  }

  .board {
    display: grid;
    /* Eleven tracks each way: a header row and column, then the sea. Both
       axes are explicit and every track may shrink below its content, so a
       mark landing never resizes a row or column. */
    grid-template-columns: repeat(11, minmax(0, 1fr));
    grid-template-rows: repeat(11, minmax(0, 1fr));
    gap: 1px;
    aspect-ratio: 1;
    /* The glyphs size from the board, not the window. */
    container-type: inline-size;
  }

  /* The shared rule, also capped by the height left after the header, status,
     tally and endgame rows: with a wider system font (Linux's DejaVu Sans)
     the tally wraps and the shared rule alone overflowed 400x600. */
  .board.main {
    width: min(90vw, 55vh, 420px, calc(100vh - 285px));
  }

  /* Only looked at, never tapped: a quarter of the window height. */
  .board.small {
    width: min(25vh, 90vw);
  }

  .head,
  .corner {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    font-size: calc(100cqw / 11 * 0.42);
    color: var(--text-muted);
  }

  .corner {
    grid-area: 1 / 1;
  }

  .cell {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 0;
    padding: 0;
    overflow: hidden;
    border: none;
    /* The grid lines: each cell's shadow spills one pixel into the gaps
       around it. A shadow takes no layout space, so the tracks stay equal. */
    --line: 0 0 0 1px var(--game-grid);
    box-shadow: var(--line);
    background: var(--game-bg);
    color: var(--game-text);
    font-size: calc(100cqw / 11 * 0.6);
    line-height: 1;
    transition: background-color 120ms ease;
  }

  button.cell {
    cursor: pointer;
  }

  button.cell[aria-disabled='true'] {
    cursor: default;
  }

  .cell:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }

  /* Each result has its own symbol as well as its own colour, so nothing is
     told by colour alone. */
  .cell.ship {
    background: color-mix(in srgb, var(--game-o) 22%, var(--game-bg));
    color: var(--game-o);
  }

  .cell.miss {
    color: var(--text-muted);
  }

  .cell.hit {
    color: var(--game-x);
  }

  .cell.sunk {
    background: color-mix(in srgb, var(--game-x) 18%, var(--game-bg));
    color: var(--game-x);
    /* Sunk ships are outlined as well as marked. */
    box-shadow:
      var(--line),
      inset 0 0 0 2px var(--game-x);
  }

  .cell.water {
    background: color-mix(in srgb, var(--game-o) 10%, var(--game-bg));
    color: var(--game-o);
  }

  .cell.unfound {
    color: var(--game-o);
    box-shadow:
      var(--line),
      inset 0 0 0 2px var(--game-o);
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

  /* Narrow padding so each row of four placement buttons stays on one line
     at 400px wide even with a wider system font (Linux's DejaVu Sans); a
     wrapped row cost a whole extra line and overflowed the 400x600 window. */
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

  .back {
    /* Slimmer than the other games' Back: fleet placement only just fits
       the 400x600 minimum. */
    padding: 4px 16px;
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

  @media (prefers-reduced-motion: reduce) {
    .cell,
    .choices button {
      transition: none;
    }
  }
</style>
