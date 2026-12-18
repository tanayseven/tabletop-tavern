<script lang="ts">
  import { router } from '../../lib/router.svelte'
  import type { Difficulty, Rng } from '../shared/difficulty'
  import DieFace from '../shared/dice/Die.svelte'
  import { createRoller } from '../shared/dice/roll.svelte'
  import { chooseAction, DIFFICULTIES } from './ai'
  import {
    bidProblem,
    callLiar,
    canCallLiar,
    canRaise,
    DICE_PER_PLAYER,
    FACES,
    matchesFace,
    minRaise,
    newGame,
    nextRound,
    openingRoll,
    PERSON,
    placeBid,
    seatsFor,
    totalDice,
    withHands,
    type Bid,
    type Face,
    type Game,
    type PlayerCount,
    type Seat,
  } from './game'
  import { back, EMPTY_SETUP, stepFor, type LiarsSetup } from './setup'
  import {
    bidText,
    dieLabel,
    facePlural,
    openingLead,
    openingText,
    seatLabel,
    seatName,
    seatNote,
    statusText,
  } from './text'

  /**
   * The dice. Injectable so the component test can fix every roll; the app
   * itself never passes one.
   */
  let { rng = Math.random }: { rng?: Rng } = $props()

  /** How long a computer player "thinks", so a person can follow each bid. */
  const COMPUTER_DELAY_MS = 650

  let setup = $state<LiarsSetup>({ ...EMPTY_SETUP })
  // Raw, not deeply reactive: every rule returns a fresh game rather than
  // mutating one, so reassignment is the only change there is to track.
  let game = $state.raw<Game>(withHands(2, PERSON, []))
  /** What the bid controls currently say; only ever sent if it is legal. */
  let selection = $state<Bid>({ quantity: 1, face: 2 })

  const step = $derived(stepFor(setup))
  const seats = $derived(seatsFor(game.players))
  const over = $derived(game.phase === 'over')
  const revealed = $derived(game.phase !== 'bidding')
  /**
   * Every hand is shaken at the start of a round. Nobody bids until the dice
   * settle, and until then your own dice show only a tumble, not their faces.
   */
  const roller = createRoller()

  const yourTurn = $derived(
    step === 'play' &&
      game.phase === 'bidding' &&
      game.turn === PERSON &&
      !roller.rolling,
  )
  const computerTurn = $derived(
    step === 'play' &&
      game.phase === 'bidding' &&
      game.turn !== PERSON &&
      !roller.rolling,
  )
  const diceInPlay = $derived(totalDice(game))
  const problem = $derived(bidProblem(game.bid, selection, diceInPlay))

  /** Only the opening statement of the very first round quotes the roll. */
  let firstRound = $state(true)

  const status = $derived(
    statusText(
      game,
      firstRound && setup.opening ? openingLead(setup.opening) : '',
    ),
  )

  const hint = $derived.by(() => {
    if (game.phase === 'reveal') return 'Press Next round to go on.'
    if (!yourTurn) return ''
    if (!canRaise(game)) return 'No higher bid is possible.'
    return problem ?? ''
  })

  // --- Setup ---

  function choosePlayers(players: PlayerCount) {
    setup = { ...setup, players }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function rollOpening() {
    if (setup.players === null) return
    setup = { ...setup, opening: openingRoll(setup.players, rng) }
  }

  function start() {
    if (!setup.opening || setup.players === null) return
    firstRound = true
    setGame(newGame(setup.players, setup.opening.first, rng))
    setup = { ...setup, started: true }
    shake()
  }

  function goBack() {
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    setup = previous
  }

  // --- Play ---

  /**
   * Every change of game goes through here, so the bid controls start on a
   * legal bid whenever the turn reaches the person.
   */
  function setGame(next: Game) {
    game = next
    if (next.phase !== 'bidding' || next.turn !== PERSON) return
    if (!bidProblem(next.bid, selection, totalDice(next))) return
    const prefer = next.bid?.face ?? selection.face
    for (const face of [prefer, 2, 3, 4, 5, 6, 1] as Face[]) {
      const quantity = minRaise(next.bid, face, totalDice(next))
      if (quantity !== null) {
        selection = { quantity, face }
        return
      }
    }
  }

  function changeQuantity(by: number) {
    const quantity = Math.max(1, Math.min(diceInPlay, selection.quantity + by))
    selection = { ...selection, quantity }
  }

  function chooseFace(face: Face) {
    selection = { ...selection, face }
  }

  function bid() {
    if (!yourTurn || problem) return
    setGame(placeBid(game, selection))
  }

  function liar() {
    if (!yourTurn || !canCallLiar(game)) return
    setGame(callLiar(game))
  }

  function next() {
    if (game.phase !== 'reveal') return
    firstRound = false
    setGame(nextRound(game, rng))
    shake()
  }

  function playAgain() {
    // Same players and difficulty; everyone back to five dice, and a fresh
    // opening roll, quoted in the status line.
    const players = setup.players
    if (players === null) return
    const opening = openingRoll(players, rng)
    setup = { ...setup, opening }
    firstRound = true
    roller.cancel()
    setGame(newGame(players, opening.first, rng))
    shake()
  }

  /** Tumble every hand just dealt; play resumes once they settle. */
  function shake() {
    roller.roll(() => {})
  }

  /** Five slots per seat; a lost die leaves an empty one behind. */
  function slots(seat: Seat): (Face | null)[] {
    const hand = game.dice[seat]
    return Array.from({ length: DICE_PER_PLAYER }, (_, i) => hand[i] ?? null)
  }

  function shown(seat: Seat): boolean {
    return seat === PERSON || revealed
  }

  function countsNow(value: Face | null): boolean {
    return (
      revealed &&
      value !== null &&
      game.reveal !== null &&
      matchesFace(value, game.reveal.bid.face)
    )
  }

  // Drive the computer players, one bid or call per pause. Every change of
  // game re-runs this, which carries play round the table to the person.
  $effect(() => {
    if (!computerTurn || !setup.difficulty) return

    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      const action = chooseAction(snapshot, difficulty, rng)
      setGame(
        action.kind === 'liar'
          ? callLiar(snapshot)
          : placeBid(snapshot, action.bid),
      )
    }, COMPUTER_DELAY_MS)

    return () => clearTimeout(timer)
  })
</script>

<div class="game">
  {#if step === 'players'}
    <h2>How many players?</h2>
    <p class="note">You play against computer players.</p>
    <div class="choices">
      {#each [2, 3, 4] as const as count (count)}
        <button onclick={() => choosePlayers(count)}>{count} players</button>
      {/each}
    </div>
  {:else if step === 'difficulty'}
    <h2>Choose a difficulty</h2>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby={`blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`blurb-${level.id}`}>{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'opening'}
    <h2>Opening roll</h2>
    {#if setup.opening}
      <p class="toss-result" aria-live="polite">
        {openingText(setup.opening)}
      </p>
      <div class="choices">
        <button onclick={start}>Start</button>
      </div>
    {:else}
      <p class="note">Everyone rolls one die; the highest bids first.</p>
      <div class="choices">
        <button onclick={rollOpening}>Roll for first bid</button>
      </div>
    {/if}
  {:else}
    <div class="column">
      <p class="status" aria-live="polite">
        {status}
      </p>

      <div class="table" role="group" aria-label="Liar's Dice table">
        {#each seats as seat (seat)}
          {@const toBid = game.phase === 'bidding' && game.turn === seat}
          <div
            class="seat"
            class:turn={toBid}
            class:out={game.counts[seat] === 0}
            role="group"
            aria-label={seatLabel(game, seat)}
          >
            <div class="who" aria-hidden="true">
              <span class="name">{toBid ? '▶ ' : ''}{seatName(seat)}</span>
              <span class="seat-note">{seatNote(game, seat)}</span>
            </div>
            <div
              class="dice"
              role="group"
              aria-label={seat === PERSON
                ? 'Your dice'
                : `${seatName(seat)}'s dice`}
            >
              {#each slots(seat) as value, i (i)}
                <span
                  class="die"
                  class:empty={value === null}
                  class:hidden-die={value !== null && !shown(seat)}
                  class:counts={countsNow(value)}
                  role="img"
                  aria-label={value !== null && roller.rolling
                    ? 'rolling die'
                    : dieLabel(value, shown(seat), countsNow(value))}
                >
                  {#if value !== null}
                    <DieFace
                      {value}
                      rolling={roller.rolling}
                      concealed={!shown(seat)}
                      tone={countsNow(value) ? 'counted' : 'plain'}
                    />
                    {#if countsNow(value)}
                      <span class="tick" aria-hidden="true">✓</span>
                    {/if}
                  {/if}
                </span>
              {/each}
            </div>
          </div>
        {/each}
      </div>

      <div class="controls" role="group" aria-label="Your bid">
        <div class="quantity">
          <button
            class="step"
            aria-label="Fewer dice"
            disabled={!yourTurn || selection.quantity <= 1}
            onclick={() => changeQuantity(-1)}>−</button
          >
          <output class="amount" aria-label="Quantity"
            >{selection.quantity}</output
          >
          <button
            class="step"
            aria-label="More dice"
            disabled={!yourTurn || selection.quantity >= diceInPlay}
            onclick={() => changeQuantity(1)}>+</button
          >
        </div>

        <div class="faces">
          {#each FACES as face (face)}
            <button
              class="face"
              class:selected={selection.face === face}
              aria-label={`Face ${face}, ${facePlural(face)}${face === 1 ? ' (wild)' : ''}`}
              aria-pressed={selection.face === face}
              disabled={!yourTurn}
              onclick={() => chooseFace(face)}
            >
              <DieFace
                value={face}
                showNumber={false}
                tone={selection.face === face ? 'selected' : 'plain'}
              />
              {#if face === 1}<small aria-hidden="true">wild</small>{/if}
            </button>
          {/each}
        </div>

        <div class="actions">
          <button
            class="action"
            disabled={!yourTurn || problem !== null}
            onclick={bid}>Bid {bidText(selection)}</button
          >
          <button
            class="action"
            disabled={!yourTurn || !canCallLiar(game)}
            onclick={liar}>Liar!</button
          >
          <button
            class="action"
            disabled={game.phase !== 'reveal'}
            onclick={next}>Next round</button
          >
        </div>

        <p class="hint" aria-live="polite">{hint}</p>
      </div>

      <!-- Always rendered, only hidden, so the row keeps its space in the
           column. `inert` keeps the hidden buttons out of the focus order and
           the accessibility tree until the game ends. -->
      <div class="choices row endgame" class:hidden={!over} inert={!over}>
        <button onclick={playAgain}>Play Again</button>
        <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
      </div>
    </div>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe screens: pre-game screens on the shell
     tokens, the table on the --game-* set. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  h2 {
    margin: 0;
    font-size: var(--fs-button);
    font-weight: 600;
    text-align: center;
  }

  .note {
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

  .choices button,
  .action,
  .step,
  .face {
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .choices button {
    width: 100%;
    padding: var(--pad-btn);
    font-size: var(--fs-button);
  }

  .choices.row button {
    width: auto;
    min-width: 160px;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:active,
  .action:active:not(:disabled),
  .step:active:not(:disabled),
  .face:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  @media (hover: hover) and (pointer: fine) {
    .choices button:hover,
    .action:hover:not(:disabled),
    .step:hover:not(:disabled),
    .face:hover:not(:disabled) {
      background: var(--btn-hover);
    }
  }

  button:disabled {
    cursor: default;
    color: var(--text-muted);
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
    max-width: 420px;
  }

  /* No board here, so the app's one board sizing rule sets the width of a
     single centred column instead: status, seats, bid controls, end row. */
  .column {
    --column: min(90vw, 55vh, 420px);
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: var(--column);
  }

  /* Up to three lines after a challenge; the height is reserved so the
     column below never jumps as the message changes length. 0.9rem is what
     lets the longest challenge message fit those three lines in the 330px
     column at the 400x600 minimum. */
  .status {
    margin: 0;
    font-size: 0.9rem;
    line-height: 1.35;
    min-height: calc(3 * 1.35em);
    text-align: center;
  }

  .table {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  /* A fixed name column beside five dice slots. Both axes are explicit, and
     lost dice leave empty slots, so no row ever changes size. */
  .seat {
    display: grid;
    grid-template-columns: 104px minmax(0, 1fr);
    grid-template-rows: auto;
    align-items: center;
    gap: 6px;
    padding: 4px;
    border: 2px solid transparent;
  }

  .seat > * {
    min-width: 0;
    min-height: 0;
  }

  .seat.turn {
    border-color: var(--game-win-highlight);
  }

  .seat.out .who {
    color: var(--text-muted);
  }

  .who {
    display: flex;
    flex-direction: column;
    line-height: 1.2;
    overflow: hidden;
  }

  .name {
    font-weight: 600;
    font-size: 0.9rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .seat-note {
    font-size: 0.8rem;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-height: 1.2em;
  }

  .dice {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    grid-template-rows: minmax(0, 1fr);
    gap: 4px;
  }

  /* A slot the 3D die and its number sit in. The die is 70% of the slot's
     width, and the slot is a little taller than wide to fit the number. */
  .die {
    --die-size: 70cqi;
    position: relative;
    display: grid;
    place-items: center;
    container-type: inline-size;
    min-width: 0;
    min-height: 0;
    aspect-ratio: 5 / 6;
    border: 2px solid var(--game-grid);
    border-radius: 6px;
    background: var(--game-bg);
    color: var(--game-text);
    line-height: 1;
  }

  .die.hidden-die {
    background: color-mix(in srgb, var(--game-grid) 30%, var(--game-bg));
  }

  .die.empty {
    border-style: dashed;
    border-color: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    background: transparent;
  }

  /* Dice that count after a challenge: a tick and an underline as well as the
     ring, so nothing relies on colour alone. */
  .die.counts {
    border-color: var(--game-win-highlight);
    box-shadow: inset 0 0 0 2px var(--game-win-highlight);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .tick {
    position: absolute;
    top: 1px;
    right: 3px;
    font-size: 0.65rem;
    color: var(--game-win-highlight);
    text-decoration: none;
  }

  .controls {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .quantity {
    display: grid;
    grid-template-columns: 56px 64px 56px;
    grid-template-rows: 44px;
    justify-content: center;
    align-items: center;
    gap: 8px;
  }

  .step {
    height: 44px;
    font-size: 1.4rem;
  }

  .amount {
    text-align: center;
    font-size: 1.4rem;
    font-weight: 700;
  }

  .faces {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    grid-template-rows: minmax(44px, auto);
    gap: 6px;
  }

  .face {
    --die-size: 30px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    min-width: 0;
    min-height: 44px;
    padding: 2px;
    font-size: 1.2rem;
    font-weight: 600;
    line-height: 1.1;
  }

  .face small {
    font-size: 0.65rem;
    font-weight: 400;
  }

  /* Heavier outline and an underline as well as colour, so the selected face
     reads without relying on hue. */
  .face.selected {
    border: 3px solid var(--game-win-highlight);
    background: color-mix(in srgb, var(--game-win-highlight) 22%, var(--btn));
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .actions {
    display: grid;
    grid-template-columns: 2fr 1fr 1.4fr;
    grid-template-rows: 44px;
    gap: 6px;
  }

  .action {
    min-width: 0;
    min-height: 0;
    padding: 0 4px;
    font-size: 0.95rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .hint {
    margin: 0;
    min-height: 1.3em;
    font-size: 0.85rem;
    color: var(--text-muted);
    text-align: center;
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
    .choices button,
    .action,
    .step,
    .face {
      transition: none;
    }
  }
</style>
