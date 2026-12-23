<script lang="ts">
  import PlayersIcon from '../shared/PlayersIcon.svelte'
  import { router } from '../../lib/router.svelte'
  import type { Difficulty, Rng } from '../shared/difficulty'
  import { createRoller } from '../shared/dice/roll.svelte'
  import { chooseAction, DIFFICULTIES } from './ai'
  import {
    bidProblem,
    callLiar,
    canCallLiar,
    canRaise,
    DICE_PER_PLAYER,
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
    type OpeningRoll,
    type PlayerCount,
    type Seat,
  } from './game'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { changesBetween } from './history'
  import type { Stat } from '../shared/hud/stat'
  import BidControls from './BidControls.svelte'
  import SeatRow from './SeatRow.svelte'
  import { back, EMPTY_SETUP, stepFor, type LiarsSetup } from './setup'
  import {
    bidText,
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
  const history = createHistory()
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

  const stats = $derived<Stat[]>([
    { label: 'Dice in play', value: diceInPlay },
    { label: 'Current bid', value: game.bid ? bidText(game.bid) : 'None' },
  ])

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
    logStart(setup.opening)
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
    const changes = changesBetween(game, next)
    game = next
    for (const { seat, kind, text } of changes) {
      history.add(
        kind,
        text,
        seat === null
          ? undefined
          : { name: seatName(seat), side: seat === PERSON ? 'left' : 'right' },
      )
    }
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

  function logStart(opening: OpeningRoll) {
    history.start()
    history.add('note', openingLead(opening).replace(/\.$/, ''))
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
    logStart(opening)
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
        <button onclick={() => choosePlayers(count)}
          ><PlayersIcon people={1} computers={count - 1} />{count} players</button
        >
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
    <HudLayout {stats} {history} shortBoard>
      {#snippet above()}
        <p class="status" aria-live="polite">
          {status}
        </p>
      {/snippet}

      {#snippet surface()}
        <div class="table" role="group" aria-label="Liar's Dice table">
          {#each seats as seat (seat)}
            <SeatRow
              name={seatName(seat)}
              note={seatNote(game, seat)}
              label={seatLabel(game, seat)}
              diceLabel={seat === PERSON
                ? 'Your dice'
                : `${seatName(seat)}'s dice`}
              turn={game.phase === 'bidding' && game.turn === seat}
              out={game.counts[seat] === 0}
              slots={slots(seat).map((value) => ({
                value,
                shown: shown(seat),
                counts: countsNow(value),
              }))}
              rolling={roller.rolling}
            />
          {/each}
        </div>
      {/snippet}

      {#snippet below()}
        <div class="column">
          <BidControls
            bind:selection
            {diceInPlay}
            enabled={yourTurn}
            {problem}
            canLiar={canCallLiar(game)}
            {hint}
            onbid={bid}
            onliar={liar}
          >
            {#snippet extra()}
              <button disabled={game.phase !== 'reveal'} onclick={next}
                >Next round</button
              >
            {/snippet}
          </BidControls>
        </div>

        <!-- Always rendered, only hidden, so the row keeps its space in the
           column. `inert` keeps the hidden buttons out of the focus order and
           the accessibility tree until the game ends. -->
        <div class="choices row endgame" class:hidden={!over} inert={!over}>
          <button onclick={playAgain}>Play Again</button>
          <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
        </div>
      {/snippet}
    </HudLayout>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe screens: pre-game screens on the shell
     tokens, the table on the --game-* set. */
  .game {
    --hud-gap: 10px;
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

  .choices button {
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

  .choices button:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  @media (hover: hover) and (pointer: fine) {
    .choices button:hover {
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

  /* No board here, so the app's one board sizing rule sets the width of the
     seats and the bid controls instead. */
  .table,
  .column {
    width: min(90vw, 55vh, 420px);
  }

  /* Up to three lines after a challenge; the height is reserved so the
     column below never jumps as the message changes length. 0.9rem is what
     lets the longest challenge message fit those three lines in the 330px
     column at the 400x600 minimum. */
  .status {
    margin: 0;
    width: min(90vw, 55vh, 420px);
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

  /* At the smallest windows the rows close up, to make room for the tiles. */
  @media (max-height: 700px) {
    .game {
      --hud-gap: 6px;
    }

    .table {
      gap: 2px;
    }

    .choices.row button {
      padding: 6px 12px;
      font-size: 1rem;
    }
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
