<script lang="ts">
  import PlayersIcon from '../shared/PlayersIcon.svelte'
  import { createRoller } from '../shared/dice/roll.svelte'
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import type { Difficulty, Rng } from '../shared/difficulty'
  import { computerStep, DIFFICULTIES } from './ai'
  import {
    canHold,
    canRoll,
    canScore,
    choose,
    isOver,
    MAX_ROLLS,
    newGame,
    playAgain as freshGame,
    roll,
    rollFaces,
    toggleHold,
    type Box,
    total,
    type Game,
    type PlayerCount,
  } from './game'
  import {
    back,
    DEFAULT_KINDS,
    EMPTY_SETUP,
    isComputerSeat,
    seatName,
    seats,
    stepFor,
    type SeatKind,
    type YachtSetup,
  } from './setup'
  import { promptText, scoredText } from './text'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { changesBetween } from './history'
  import type { Stat } from '../shared/hud/stat'
  import DiceRow from './DiceRow.svelte'
  import ScoreSheet from './ScoreSheet.svelte'

  /**
   * The dice. Injectable so the component test can fix every roll; the app
   * itself never passes one.
   */
  let { rng = Math.random }: { rng?: Rng } = $props()

  /**
   * How long a computer seat waits before each step — a roll, a change of
   * holds, or a score — so a person watching can follow it.
   */
  const COMPUTER_DELAY_MS = 600

  /**
   * Above the dice, up to four tiles share a row with Roll and the History
   * button, so it takes a little more than the sheet's width. Beside them
   * `--hud-row` is 0px, and the tiles stand against the sheet.
   */
  const TILES_ACROSS =
    'min(90vw, 420px, calc(min(90vw, 55vh, 420px) + var(--hud-row)))'

  let setup = $state<YachtSetup>({ ...EMPTY_SETUP })
  /** The seat screen's choices, committed only on Continue. */
  let draftKinds = $state<SeatKind[]>([...DEFAULT_KINDS])
  // Raw, not deeply reactive: every rule returns a fresh game rather than
  // mutating one, so reassignment is the only change there is to track.
  let game = $state.raw<Game>(newGame(1))
  const history = createHistory()

  let rollButton = $state<HTMLButtonElement | null>(null)
  /** Holds each roll back until the dice have tumbled. */
  const roller = createRoller()

  const step = $derived(stepFor(setup))
  const inPlay = $derived(seats(setup))
  const over = $derived(isOver(game))
  const computerTurn = $derived(
    step === 'play' && !over && isComputerSeat(setup, game.turn),
  )
  // Nothing to do while the dice are in the air: the result isn't in yet.
  const personTurn = $derived(
    step === 'play' && !over && !computerTurn && !roller.rolling,
  )

  const nameOf = (seat: number) => seatName(setup, seat)

  /** P1, C2 … — the column header, short enough for four narrow columns. */
  function shortName(seat: number): string {
    return `${isComputerSeat(setup, seat) ? 'C' : 'P'}${seat + 1}`
  }

  const prompt = $derived(promptText(game, over, computerTurn, nameOf))
  const event = $derived(game.last ? scoredText(game.last, nameOf) : '')

  // Three or four full names don't fit beside Roll in a narrow window, so
  // those games use the same short names as the sheet's columns.
  const tileName = (seat: number) =>
    game.sheets.length > 2 ? shortName(seat) : nameOf(seat)

  const stats = $derived<Stat[]>(
    game.sheets.map((sheet, seat) => ({
      label: tileName(seat),
      value: total(sheet),
      active: !over && game.sheets.length > 1 && game.turn === seat,
      pulse: true,
    })),
  )

  // --- Setup ---

  function choosePlayers(players: PlayerCount) {
    setup = { ...setup, players }
  }

  function setKind(seat: number, kind: SeatKind) {
    draftKinds[seat] = kind
  }

  function confirmSeats() {
    setup = { ...setup, kinds: [...draftKinds] }
    // No toss and no opening roll: seat 1 starts the first game.
    roller.cancel()
    game = newGame(setup.players ?? 1)
    history.start()
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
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

  /** Every roll, hold and score lands here, whoever made it. */
  function commit(next: Game) {
    const changes = changesBetween(game, next, nameOf)
    game = next
    for (const { seat, kind, text } of changes) {
      // Playing alone there is only one voice, so it needs no name.
      const speaker =
        seat === null || next.sheets.length === 1
          ? undefined
          : ({
              name: tileName(seat),
              side: seat === 0 ? 'left' : 'right',
            } as const)
      history.add(kind, text, speaker)
    }
  }

  function doRoll() {
    if (!personTurn) return
    const next = roll(game, rollFaces(rng))
    roller.roll(() => commit(next))
  }

  function hold(die: number) {
    if (!personTurn) return
    commit(toggleHold(game, die))
  }

  async function take(box: Box) {
    if (!personTurn) return
    const next = choose(game, box)
    if (next === game) return // a filled box, or nothing rolled yet
    commit(next)
    // The clicked box has just turned into plain text, taking keyboard focus
    // with it. Hand it to Roll, which is what the next person needs.
    await tick()
    if (personTurn) rollButton?.focus()
  }

  function playAgain() {
    // Same seats and difficulty; the first turn moves on to the next seat.
    game = freshGame(game)
    history.start()
  }

  // Drive the computer seats, one step per pause: roll, change holds, roll
  // again, score. Every change of game re-runs this, which is what carries a
  // computer seat through its turn and on to the next computer seat.
  $effect(() => {
    if (!computerTurn || !setup.difficulty || roller.rolling) return

    const snapshot = game
    const level = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (Play Again, navigation)
      // while the timer was pending.
      if (game !== snapshot) return
      const next = computerStep(snapshot, level, rng)
      // A step that rolls tumbles the dice like a person's roll does.
      if (next.rolls > snapshot.rolls) roller.roll(() => commit(next))
      else commit(next)
    }, COMPUTER_DELAY_MS)

    return () => clearTimeout(timer)
  })
</script>

<div class="game">
  {#if step === 'players'}
    <h2>How many players?</h2>
    <div class="choices">
      {#each [1, 2, 3, 4] as const as count (count)}
        <button onclick={() => choosePlayers(count)}>
          <PlayersIcon people={count} />{count === 1
            ? '1 player'
            : `${count} players`}
        </button>
      {/each}
    </div>
  {:else if step === 'seats'}
    <h2>Who sits where?</h2>
    <div class="seats">
      {#each inPlay as seat (seat)}
        <div class="seat-row" role="group" aria-label="Seat {seat + 1}">
          <span class="seat-name">Seat {seat + 1}</span>
          <div class="toggle">
            {#each ['person', 'computer'] as const as kind (kind)}
              <button
                aria-pressed={draftKinds[seat] === kind}
                onclick={() => setKind(seat, kind)}
              >
                <PlayersIcon
                  people={kind === 'person' ? 1 : 0}
                  computers={kind === 'computer' ? 1 : 0}
                />{kind === 'person' ? 'Person' : 'Computer'}
              </button>
            {/each}
          </div>
        </div>
      {/each}
    </div>
    <div class="choices">
      <button onclick={confirmSeats}>Continue</button>
    </div>
  {:else if step === 'difficulty'}
    <h2>Choose a difficulty</h2>
    <p class="note">
      One level for every computer seat. Nobody chooses their dice, so even Hard
      can be beaten.
    </p>
    <div class="choices">
      {#each DIFFICULTIES as level (level.id)}
        <button
          class="wide"
          aria-label={level.label}
          aria-describedby="yacht-blurb-{level.id}"
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id="yacht-blurb-{level.id}">{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else}
    <div class="play" style="--players: {game.sheets.length}">
      <HudLayout {stats} {history} boardWidth={TILES_ACROSS}>
        {#snippet above()}
          <div class="status" aria-live="polite">
            <p class="event">{event}</p>
            <p class="prompt">{prompt}</p>
          </div>
        {/snippet}

        {#snippet actions()}
          <button
            class="roll"
            bind:this={rollButton}
            disabled={!personTurn || !canRoll(game)}
            onclick={doRoll}
          >
            Roll ({MAX_ROLLS - game.rolls} left)
          </button>
        {/snippet}

        {#snippet surface()}
          <div class="table">
            <DiceRow
              dice={game.dice}
              held={game.held}
              disabled={!personTurn || !canHold(game)}
              onhold={hold}
              rolling={roller.rolling}
            />

            <ScoreSheet
              {game}
              {over}
              {nameOf}
              {shortName}
              canTake={personTurn && canScore(game)}
              ontake={take}
            />
          </div>
        {/snippet}

        {#snippet below()}
          <!-- Always rendered, only hidden, so the row keeps its space below the
           sheet. Inserting it at game over would grow the centred column and
           shunt everything upwards. `inert` keeps the hidden buttons out of
           the focus order and the accessibility tree. -->
          <div class="choices row endgame" class:hidden={!over} inert={!over}>
            <button onclick={playAgain}>Play Again</button>
            <button onclick={() => router.navigate('/menu')}
              >Back to Menu</button
            >
          </div>
        {/snippet}
      </HudLayout>
    </div>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the other games: pre-game screens on the shell tokens, the
     dice and the sheet on the --game-* set. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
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
    max-width: 420px;
    text-align: center;
    color: var(--text-muted);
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
  .toggle button,
  .roll {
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

  /* The two share the row, whatever its width. */
  .choices.row.endgame button {
    flex: 1;
    min-width: 0;
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover,
  .toggle button:hover,
  .roll:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active,
  .roll:active:not(:disabled) {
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

  /* --- Who sits where --- */

  .seats {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
    max-width: 420px;
  }

  .seat-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .seat-name {
    font-size: var(--fs-button);
  }

  .toggle {
    display: flex;
  }

  .toggle button {
    padding: 8px 12px;
    font-size: 1rem;
  }

  /* Pressed is carried by the fill *and* the weight, not by colour alone. */
  .toggle button[aria-pressed='true'] {
    background: var(--btn-active);
    color: var(--btn-active-text);
    font-weight: 700;
  }

  /* --- Play --- */

  /* No square board, but the same sizing rule as every other game: the
     content is as wide as a board would be, and centred by the host. */
  .play {
    --board-size: min(90vw, 55vh, 420px);
    --die-gap: 8px;
    --die: calc((var(--board-size) - 4 * var(--die-gap)) / 5);
    /* Rows shrink with the window down to 24px; below that the host's stage
       scrolls rather than squeezing further. */
    --row: clamp(24px, 3.6vh, 32px);

    --hud-gap: 10px;
    width: 100%;
  }

  .table {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    width: var(--board-size);
  }

  /* Fixed heights, so a longer message never pushes the dice down. */
  .status {
    width: 100%;
    text-align: center;
  }

  .status p {
    margin: 0;
  }

  .event {
    min-height: 1.3em;
    font-size: 0.9375rem;
    color: var(--text-muted);
  }

  .prompt {
    min-height: 2.6em;
    font-size: 1rem;
    font-weight: 600;
  }

  .roll {
    padding: 6px 10px;
    font-size: 1rem;
    font-variant-numeric: tabular-nums;
  }

  .roll:disabled {
    cursor: default;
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

  @media (hover: hover) and (pointer: fine) {
    .choices button:hover {
      background: var(--btn-hover);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .toggle button,
    .roll {
      transition: none;
    }
  }
</style>
