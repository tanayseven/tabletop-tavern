<script lang="ts">
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import type { Difficulty, Rng } from '../shared/difficulty'
  import { choosePass, computerPlay, DIFFICULTIES } from './ai'
  import { cardName, type Card } from './cards'
  import HeartsHand from './HeartsHand.svelte'
  import HeartsTable from './HeartsTable.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { linesFor } from './history'
  import {
    collectTrick,
    legalCards,
    newGame,
    nextHand,
    passCards,
    playCard,
    pointsTaken,
    receivedBy,
    refusal,
    SEAT_NAMES,
    SEATS,
    startHand,
    winningPlay,
    YOU,
    type Game,
    type Target,
  } from './game'
  import {
    back,
    EMPTY_SETUP,
    LENGTHS,
    stepFor,
    type HeartsSetup,
  } from './setup'
  import { statsOf, statusText } from './text'

  /**
   * Both props exist for tests only; the game host passes neither. `rng` makes
   * the shuffles and the random computer reproducible, and `deal` replaces the
   * first hand's shuffle with prepared cards (You, West, North, East).
   */
  let {
    rng = Math.random,
    deal,
  }: { rng?: Rng; deal?: readonly (readonly Card[])[] } = $props()

  /** A short pause before each computer card, so a person can follow it. */
  const COMPUTER_DELAY_MS = 600
  /** How long a finished trick stays on the table before it is collected. */
  const TRICK_SHOW_MS = 1000

  let setup = $state<HeartsSetup>({ ...EMPTY_SETUP })
  // Raw, not deeply reactive: every rule returns a fresh game rather than
  // mutating one, and identity is how the timers spot that it moved on.
  let game = $state.raw<Game | null>(null)
  /** Your picks while passing, in the order you chose them. */
  let selected = $state<Card[]>([])
  /** Why the last click was refused; cleared as soon as the game moves. */
  let notice = $state<string | null>(null)

  const step = $derived(stepFor(setup))
  const over = $derived(game?.phase === 'game-over')
  const passing = $derived(game?.phase === 'passing')
  const yourTurn = $derived(game?.phase === 'playing' && game.turn === YOU)
  const legal = $derived(game && yourTurn ? legalCards(game) : [])
  const points = $derived(game ? pointsTaken(game) : [0, 0, 0, 0])
  const winningSeat = $derived(
    game?.phase === 'trick-complete' ? winningPlay(game.trick).seat : null,
  )
  /** Cards you were passed, marked until the first trick is collected. */
  const fresh = $derived(
    game && game.trickNumber === 0 ? (receivedBy(game, YOU)?.cards ?? []) : [],
  )
  const status = $derived(
    notice ?? (game ? statusText(game, selected.length) : ''),
  )

  const history = createHistory()

  /** A new game, from the first hand. */
  function begin(first: Game) {
    game = first
    notice = null
    history.start()
  }

  /** Every later step goes through here, so the log misses none. */
  function update(next: Game) {
    if (game) {
      for (const { kind, text, speaker } of linesFor(game, next)) {
        history.add(kind, text, speaker)
      }
    }
    game = next
    notice = null
  }

  let handGroup = $state<HTMLElement | null>(null)

  /**
   * A keyboard player's place in the hand. The button they pressed can leave
   * -- a played card is removed, Pass and Next hand hide themselves -- and
   * focus would fall back to the top of the page. Instead it moves to the
   * first card that can be pressed now, or to the hand itself while it is
   * the computers' turn. Only when focus was lost or already in the hand, so
   * it never pulls focus away from anything the player chose.
   */
  async function focusHand(target?: () => HTMLElement | null | undefined) {
    await tick()
    const active = document.activeElement
    const lost =
      !active ||
      active === document.body ||
      !active.isConnected ||
      active.closest('[inert]') !== null ||
      (active instanceof HTMLButtonElement && active.disabled)
    if (!handGroup || (!lost && !handGroup.contains(active))) return
    const next =
      target?.() ??
      handGroup.querySelector<HTMLButtonElement>(
        'button:not(:disabled):not(.unplayable)',
      ) ??
      handGroup
    next.focus()
  }

  // When the turn comes back round, put a keyboard player on a card they may
  // play; when the hand or the game ends, on the button that carries on.
  $effect(() => {
    const phase = game?.phase
    if (yourTurn) void focusHand()
    else if (phase === 'hand-over') void focusHand(() => nextButton)
    else if (phase === 'game-over') void focusHand(() => againButton)
  })

  let nextButton = $state<HTMLButtonElement | null>(null)
  let againButton = $state<HTMLButtonElement | null>(null)

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function chooseLength(target: Target) {
    setup = { ...setup, target }
    selected = []
    begin(deal ? startHand({ hands: deal, target }) : newGame(target, rng))
  }

  function goBack() {
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    setup = previous
  }

  function clickCard(card: Card) {
    if (!game) return
    if (game.phase === 'passing') {
      if (selected.includes(card)) {
        selected = selected.filter((c) => c !== card)
        notice = null
      } else if (selected.length === 3) {
        notice =
          'You have already chosen 3 cards. Click a chosen card to put it back.'
      } else {
        selected = [...selected, card]
        notice = null
      }
      return
    }
    if (!yourTurn) return
    const reason = refusal(game, card)
    if (reason) {
      notice = reason
      return
    }
    update(playCard(game, card))
    void focusHand()
  }

  function pass() {
    const difficulty = setup.difficulty
    if (!game || !difficulty || game.phase !== 'passing') return
    if (selected.length !== 3) return
    const current = game
    const choices = SEATS.map((seat) =>
      seat === YOU
        ? selected
        : choosePass(current.hands[seat], difficulty, rng),
    )
    selected = []
    update(passCards(current, choices))
    void focusHand()
  }

  function dealNext() {
    if (game?.phase === 'hand-over') {
      update(nextHand(game, rng))
      void focusHand()
    }
  }

  function playAgain() {
    if (!setup.target) return
    selected = []
    // Same difficulty and length, every total back to zero.
    begin(newGame(setup.target, rng))
    void focusHand()
  }

  // Pace the table: a computer seat's card after a short pause, and a finished
  // trick collected after it has been on show.
  $effect(() => {
    const snapshot = game
    const difficulty = setup.difficulty
    if (step !== 'play' || !snapshot || !difficulty) return

    let timer: ReturnType<typeof setTimeout> | undefined
    if (snapshot.phase === 'playing' && snapshot.turn !== YOU) {
      timer = setTimeout(() => {
        // Guard against the game having moved on (reset, navigation).
        if (game !== snapshot) return
        update(playCard(snapshot, computerPlay(snapshot, difficulty, rng)))
      }, COMPUTER_DELAY_MS)
    } else if (snapshot.phase === 'trick-complete') {
      timer = setTimeout(() => {
        if (game !== snapshot) return
        update(collectTrick(snapshot))
      }, TRICK_SHOW_MS)
    }
    return () => clearTimeout(timer)
  })

  function cardLabel(card: Card): string {
    let label = cardName(card)
    if (selected.includes(card)) label += ', chosen to pass'
    if (yourTurn && !legal.includes(card)) label += ', cannot be played now'
    if (fresh.includes(card)) label += ', passed to you'
    return label
  }
</script>

<div class="game">
  {#if step === 'difficulty'}
    <h2>Choose a difficulty</h2>
    <p class="hint">One level for all three computer players.</p>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <button
          class="wide"
          aria-label={level.label}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb">{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'length' || !game}
    <h2>How long a game?</h2>
    <div class="choices">
      {#each LENGTHS as length (length.target)}
        <button
          class="wide"
          aria-label={length.label}
          onclick={() => chooseLength(length.target)}
        >
          <span class="level">{length.label}</span>
          <span class="blurb">{length.blurb}</span>
        </button>
      {/each}
    </div>
  {:else}
    <!-- Snippets are closures, so the null check above has to be kept in a
         constant to reach inside them. -->
    {@const current = game}
    <HudLayout
      stats={statsOf(current)}
      {history}
      boardWidth="min(90vw, 420px, calc((100vh - 226px - var(--hud-row)) / 1.37))"
    >
      {#snippet above()}
        <p class="status" role="status" aria-live="polite">{status}</p>
      {/snippet}
      {#snippet surface()}
        <div class="sized">
          <HeartsTable
            seats={SEATS.map((seat) => ({
              seat,
              name: SEAT_NAMES[seat],
              cards: current.hands[seat].length,
              total: current.totals[seat],
              points: points[seat],
              toMove: current.phase === 'playing' && current.turn === seat,
            }))}
            trick={current.trick}
            winner={winningSeat}
            side={(seat) => seat}
          />
        </div>
      {/snippet}
      {#snippet below()}
        <div class="sized">
          <HeartsHand
            cards={current.hands[YOU]}
            chosen={(card) => selected.includes(card)}
            unplayable={(card) => yourTurn && !legal.includes(card)}
            fresh={(card) => fresh.includes(card)}
            disabled={() => !passing && !yourTurn}
            pressable={passing}
            label={cardLabel}
            onclick={clickCard}
            bind:element={handGroup}
          />
        </div>
        <!-- One reserved row: the pass button, "Next hand" and the end-of-game
         buttons take turns in the same grid cell. Each is always rendered and
         only hidden, so the column never grows and the table never moves;
         `inert` keeps the hidden ones out of the focus order. -->
        <div class="actions">
          <div
            class="choices row step"
            class:hidden={!passing && current.phase !== 'hand-over'}
            inert={!passing && current.phase !== 'hand-over'}
          >
            {#if current.phase === 'hand-over'}
              <button bind:this={nextButton} onclick={dealNext}
                >Next hand</button
              >
            {:else}
              <button disabled={selected.length !== 3} onclick={pass}
                >Pass 3 cards</button
              >
            {/if}
          </div>
          <div class="choices row endgame" class:hidden={!over} inert={!over}>
            <button bind:this={againButton} onclick={playAgain}
              >Play Again</button
            >
            <button onclick={() => router.navigate('/menu')}
              >Back to Menu</button
            >
          </div>
        </div>
      {/snippet}
    </HudLayout>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe screens: the pre-game screens stay on the
     shell tokens while the table takes the --game-* set. */
  .game {
    --hud-gap: 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 100%;
    color: var(--game-text);
  }

  /* In a narrow row the hearts tile needs the widest share for its label. */
  .game :global(.hud > :last-child) {
    flex-grow: 1.4;
  }

  /*
   * Not the shared min(90vw, 55vh, 420px) square, deliberately (see the
   * design doc's layout notes): the same 420px cap and 90% width limit, but
   * the height limit leaves room for your hand under the table, which is
   * about 0.37 of the table's size, plus ~226px of header, status and button
   * row, and the tiles when they are above it. The layout works that out;
   * these pass it on to the table and the hand.
   */
  .sized {
    --table-size: var(--hud-board);
    --hand-gap: 4px;
    --hand-card-w: calc((var(--table-size) - 6 * var(--hand-gap)) / 7);
    --hand-card-h: calc(var(--hand-card-w) * 1.3);
    display: contents;
  }

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  .hint {
    margin: 0;
    color: var(--text-muted);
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

  .choices button:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .choices button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active:not(:disabled) {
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

  /* Two lines reserved, so a longer sentence never pushes the table down.
     It takes the column's full width (up to 420px) rather than the table's:
     at the 400x600 minimum the table is only about 263px across, and the
     longest sentences -- a hand summary with the next passing direction --
     would wrap to a third line at that width. */
  .status {
    margin: 0;
    font-size: 1rem;
    line-height: 1.3;
    min-height: 2.6em;
    width: 100%;
    max-width: 420px;
    text-align: center;
  }

  .actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto;
    width: 100%;
    max-width: 420px;
  }

  .actions > .choices {
    grid-area: 1 / 1;
  }

  .actions > .hidden {
    visibility: hidden;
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

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
