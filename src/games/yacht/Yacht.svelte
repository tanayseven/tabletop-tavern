<script lang="ts">
  import Die from '../shared/dice/Die.svelte'
  import { createRoller } from '../shared/dice/roll.svelte'
  import { tick } from 'svelte'
  import { router } from '../../lib/router.svelte'
  import type { Difficulty, Rng } from '../shared/difficulty'
  import { computerStep, DIFFICULTIES } from './ai'
  import {
    BOXES,
    canHold,
    canRoll,
    canScore,
    choose,
    isOver,
    leaders,
    MAX_ROLLS,
    newGame,
    playAgain as freshGame,
    roll,
    rollFaces,
    score,
    toggleHold,
    total,
    type Box,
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
  import { dieLabel, promptText, scoreButtonLabel, scoredText } from './text'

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

  let setup = $state<YachtSetup>({ ...EMPTY_SETUP })
  /** The seat screen's choices, committed only on Continue. */
  let draftKinds = $state<SeatKind[]>([...DEFAULT_KINDS])
  // Raw, not deeply reactive: every rule returns a fresh game rather than
  // mutating one, so reassignment is the only change there is to track.
  let game = $state.raw<Game>(newGame(1))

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
  const winners = $derived(over && game.sheets.length > 1 ? leaders(game) : [])

  const nameOf = (seat: number) => seatName(setup, seat)

  /** P1, C2 … — the column header, short enough for four narrow columns. */
  function shortName(seat: number): string {
    return `${isComputerSeat(setup, seat) ? 'C' : 'P'}${seat + 1}`
  }

  const prompt = $derived(promptText(game, over, computerTurn, nameOf))
  const event = $derived(game.last ? scoredText(game.last, nameOf) : '')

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

  function doRoll() {
    if (!personTurn) return
    const next = roll(game, rollFaces(rng))
    roller.roll(() => (game = next))
  }

  function hold(die: number) {
    if (!personTurn) return
    game = toggleHold(game, die)
  }

  async function take(box: Box) {
    if (!personTurn) return
    const next = choose(game, box)
    if (next === game) return // a filled box, or nothing rolled yet
    game = next
    // The clicked box has just turned into plain text, taking keyboard focus
    // with it. Hand it to Roll, which is what the next person needs.
    await tick()
    if (personTurn) rollButton?.focus()
  }

  function playAgain() {
    // Same seats and difficulty; the first turn moves on to the next seat.
    game = freshGame(game)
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
      if (next.rolls > snapshot.rolls) roller.roll(() => (game = next))
      else game = next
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
          {count === 1 ? '1 player' : `${count} players`}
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
                {kind === 'person' ? 'Person' : 'Computer'}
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
      <div class="status" aria-live="polite">
        <p class="event">{event}</p>
        <p class="prompt">{prompt}</p>
      </div>

      <div class="dice" role="group" aria-label="Dice">
        {#each game.dice as face, i (i)}
          <button
            class="die"
            class:held={game.held[i]}
            aria-pressed={game.held[i]}
            aria-label={dieLabel(i, face, game.held[i])}
            disabled={!personTurn || !canHold(game)}
            onclick={() => hold(i)}
          >
            <Die
              value={face === 0 ? null : face}
              rolling={roller.rolling && !game.held[i]}
              tone={game.held[i] ? 'selected' : 'plain'}
            />
            <span class="tag" aria-hidden="true"
              >{game.held[i] ? 'Held' : ''}</span
            >
          </button>
        {/each}
      </div>

      <button
        class="roll"
        bind:this={rollButton}
        disabled={!personTurn || !canRoll(game)}
        onclick={doRoll}
      >
        Roll ({MAX_ROLLS - game.rolls} left)
      </button>

      <!-- Rows are `display: contents`, so every cell sits directly on the
           one grid and keeps a fixed track, while the table still reads row
           by row: a box's name, then each player's entry. -->
      <div class="sheet" role="table" aria-label="Score sheet">
        <div class="row" role="row">
          <span class="cell head name" role="columnheader">Box</span>
          {#each inPlay as seat (seat)}
            {@const now = !over && seat === game.turn}
            <span
              class="cell head"
              class:now
              role="columnheader"
              aria-label={nameOf(seat) + (now ? ', playing now' : '')}
              >{now ? '▶ ' : ''}{shortName(seat)}</span
            >
          {/each}
        </div>
        {#each BOXES as box (box.id)}
          <div class="row" role="row">
            <span class="cell name" role="rowheader" aria-label={box.name}>
              <span class="long" aria-hidden="true">{box.name}</span>
              <span class="short" aria-hidden="true">{box.short}</span>
            </span>
            {#each game.sheets as sheet, seat (seat)}
              {@const now = !over && seat === game.turn}
              {@const value = sheet[box.id]}
              <span class="cell" class:now role="cell">
                {#if value !== null}
                  {value}
                {:else if now && personTurn && canScore(game)}
                  {@const points = score(box.id, game.dice)}
                  <button
                    class="preview"
                    aria-label={scoreButtonLabel(box.name, points)}
                    onclick={() => take(box.id)}>({points})</button
                  >
                {/if}
              </span>
            {/each}
          </div>
        {/each}
        <div class="row" role="row">
          <span class="cell name total" role="rowheader">Total</span>
          {#each game.sheets as sheet, seat (seat)}
            {@const win = winners.includes(seat)}
            <span
              class="cell total"
              class:now={!over && seat === game.turn}
              class:win
              role="cell"
              aria-label={win ? `${total(sheet)}, highest total` : undefined}
              >{win ? '★ ' : ''}{total(sheet)}</span
            >
          {/each}
        </div>
      </div>

      <!-- Always rendered, only hidden, so the row keeps its space below the
           sheet. Inserting it at game over would grow the centred column and
           shunt everything upwards. `inert` keeps the hidden buttons out of
           the focus order and the accessibility tree. -->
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
  /* Same shape as the other games: pre-game screens on the shell tokens, the
     dice and the sheet on the --game-* set. */
  .game {
    --now: color-mix(in srgb, var(--game-win-highlight) 18%, var(--game-bg));
    --held: color-mix(in srgb, var(--game-win-highlight) 40%, var(--game-bg));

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

  /* The play column is only 330px wide at the 400x600 minimum, too narrow
     for two 160px buttons side by side, so here they share the row. */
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

  .dice {
    display: grid;
    /* Both axes fixed, so no die is ever sized by the number on it. */
    grid-template-columns: repeat(5, minmax(0, 1fr));
    grid-template-rows: var(--die);
    gap: var(--die-gap);
    width: 100%;
    /* Room for the Held tags, which hang just below their tiles. */
    padding-bottom: calc(var(--die) * 0.13 + 4px);
  }

  .die {
    /* The 3D die fills about 70% of its tile, its number beneath. */
    --die-size: calc(var(--die) * 0.7);
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 2px solid var(--game-grid);
    border-radius: 12%;
    background: var(--game-bg);
    /* Set explicitly: a disabled button would otherwise take the browser's
       greyed-out text. */
    color: var(--game-text);
    font-size: calc(var(--die) * 0.45);
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .die:disabled {
    cursor: default;
  }

  /* Held is a tint, a dashed edge *and* the word, never colour alone. */
  .die.held {
    border-style: dashed;
    background: var(--held);
  }

  /* Hangs just below the tile, in space the row reserves, so the die can fill
     the tile and holding it never moves anything. Positioned absolutely, so
     it never takes part in sizing the tile either. */
  .tag {
    position: absolute;
    top: calc(100% + 3px);
    left: 0;
    right: 0;
    line-height: 1;
    font-size: calc(var(--die) * 0.13);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .roll {
    min-width: 160px;
    padding: 8px 16px;
    font-size: 1.125rem;
  }

  .roll:disabled {
    cursor: default;
    color: var(--text-muted);
  }

  .sheet {
    display: grid;
    /* Both axes fixed: a box never grows when a number lands in it. */
    grid-template-columns: minmax(0, 2fr) repeat(
        var(--players),
        minmax(0, 1fr)
      );
    grid-template-rows: repeat(14, var(--row));
    gap: 1px;
    width: 100%;
    border: 2px solid var(--game-grid);
    background: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
    container-type: inline-size;
    font-size: 0.9375rem;
  }

  .row {
    display: contents;
  }

  .cell {
    display: grid;
    place-items: center;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: var(--game-bg);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .cell.name {
    justify-items: start;
    padding-inline: 6px;
  }

  .head {
    font-weight: 700;
  }

  /* The current player's column: a tint, plus the pointer in its header. */
  .cell.now {
    background: var(--now);
  }

  .total {
    font-weight: 700;
  }

  .win {
    background: var(--held);
  }

  .long,
  .short {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .short {
    display: none;
  }

  /* Narrow sheets shorten the long names rather than wrapping them. */
  @container (max-width: 380px) {
    .long {
      display: none;
    }

    .short {
      display: inline;
    }
  }

  /* A preview is in brackets and italics, unlike a filled score. */
  .preview {
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 1px dashed var(--game-grid);
    background: transparent;
    color: var(--game-text);
    font: inherit;
    font-style: italic;
    cursor: pointer;
  }

  .preview:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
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
    .die:hover:not(:disabled, .held),
    .preview:hover {
      background: var(--btn-hover);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button,
    .toggle button,
    .roll,
    .die {
      transition: none;
    }
  }
</style>
