<script lang="ts">
  import type { Player } from '../shared/grid3'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    isComputer,
    roleLabel,
    roleOf,
    stepFor,
    tossWinner,
    type Coin,
    type Mode,
    type Setup,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { chooseMove, DIFFICULTIES } from './ai'
  import { holeTowards, isArrow } from './focus'
  import {
    HOLES,
    HOME,
    holeName,
    movesFrom,
    newGame,
    pegsHome,
    play,
    PEGS_PER_SIDE,
    type Game,
    type Side,
  } from './game'

  interface Props {
    /**
     * The position each game starts from. Only the component test passes one,
     * so it can reach a win without playing up to it; the app always starts
     * from the opening position, and Play Again always returns to it.
     */
    startPosition?: Game
  }

  let { startPosition }: Props = $props()

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  // The shared setup flow speaks in X and O. Here Ruby stands in for X and
  // Jade for O -- the same palette colours -- and nowhere else, so the toss and
  // the colour choice run through the shared code unchanged.
  type Colour = Player
  const COLOUR_NAME: Record<Colour, string> = { X: 'Ruby', O: 'Jade' }
  const SHAPE: Record<Colour, string> = { X: 'solid', O: 'ring' }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole, so a deep
  // proxy would only add cost to every rules call that walks the 121 holes.
  let game = $state.raw<Game>(newGame())

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  let selected = $state<number | null>(null)
  /** The hole last focused or clicked; `null` until the player does so. */
  let focused = $state<number | null>(null)
  let buttons = $state<HTMLButtonElement[]>([])

  const step = $derived(stepFor(setup))
  const result = $derived(game.status)
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.turn)

  /**
   * Player 1 always starts at the bottom, whatever colour they play, so the
   * board never turns round. The bottom side's colour is whichever one the
   * setup gives to the first role.
   */
  const bottomColour = $derived<Colour>(
    roleOf(setup, 'X') === 'first' ? 'X' : 'O',
  )

  function colourOf(side: Side): Colour {
    return side === 'bottom' ? bottomColour : bottomColour === 'X' ? 'O' : 'X'
  }

  function sideOf(colour: Colour): Side {
    return colour === bottomColour ? 'bottom' : 'top'
  }

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, colourOf(turn)),
  )
  const humanTurn = $derived(step === 'play' && !over && !awaitingComputer)

  const destinations = $derived(
    selected === null || !humanTurn ? [] : movesFrom(game.pegs, selected),
  )
  const offered = $derived(new Set(destinations.map((m) => m.to)))

  /** "Player 1" / "Player 2", or "You" / "The computer" against the computer. */
  function who(side: Side): string {
    if (setup.mode === 'pvc') return side === 'bottom' ? 'You' : 'The computer'
    return roleLabel(setup.mode, side === 'bottom' ? 'first' : 'second')
  }

  function whose(side: Side): string {
    if (setup.mode === 'pvc') {
      return side === 'bottom' ? 'Your' : "The computer's"
    }
    return `${who(side)}'s`
  }

  function colourText(side: Side): string {
    const colour = colourOf(side)
    return `${COLOUR_NAME[colour]} (${SHAPE[colour]} pegs)`
  }

  function wins(side: Side): string {
    return setup.mode === 'pvc' && side === 'bottom'
      ? 'You win'
      : `${who(side)} wins`
  }

  const statusText = $derived.by(() => {
    if (result.kind === 'draw') {
      return 'Neither side can move — the game is a draw.'
    }
    if (result.kind === 'won') {
      const { winner, mover } = result
      const name = `${wins(winner)} (${COLOUR_NAME[colourOf(winner)]})`
      if (winner !== mover) {
        const target =
          setup.mode === 'pvc' && winner === 'bottom'
            ? 'your'
            : `${COLOUR_NAME[colourOf(winner)]}'s`
        return `${name} — ${whose(mover)} move filled the last hole of ${target} target.`
      }
      const own = pegsHome(game.pegs, winner)
      // Kept to two lines: the status line reserves two and clips a third.
      const left = PEGS_PER_SIDE - own
      return own === PEGS_PER_SIDE
        ? `${name} — all ten target holes are filled.`
        : `${name} — the target is full, ${left} of them the other side's.`
    }
    let text = `${whose(turn)} turn — ${colourText(turn)}.`
    if (selected !== null && humanTurn) {
      const n = destinations.length
      text += ` Peg on ${holeName(selected)} selected: ${n} ${n === 1 ? 'move' : 'moves'}.`
    }
    return text
  })

  const noteText = $derived.by(() => {
    const move = game.lastMove
    if (!move) return 'No moves yet.'
    const mover = game.pegs[move.to]!
    const how =
      move.jumps === 0
        ? 'a step'
        : `${move.jumps} ${move.jumps === 1 ? 'jump' : 'jumps'}`
    let text = `${who(mover)} moved ${holeName(move.from)} to ${holeName(move.to)} (${how}).`
    if (game.passed) {
      const you = setup.mode === 'pvc' && game.passed === 'bottom'
      text += you
        ? ' You have no legal move and pass.'
        : ` ${who(game.passed)} has no legal move and passes.`
    }
    return text
  })

  function isLast(index: number): boolean {
    const move = game.lastMove
    return move !== null && (move.from === index || move.to === index)
  }

  /** Which home point a hole belongs to, for the tint while it is empty. */
  function homeOf(index: number): Side | null {
    if (HOME.bottom.includes(index)) return 'bottom'
    if (HOME.top.includes(index)) return 'top'
    return null
  }

  function holeLabel(index: number): string {
    const peg = game.pegs[index]
    const { row, hole } = HOLES[index]
    let text = `Row ${row}, hole ${hole}: `
    text += peg === null ? 'empty' : `${COLOUR_NAME[colourOf(peg)]} peg`
    if (index === selected) text += ', selected'
    if (offered.has(index)) text += ', legal move'
    if (isLast(index)) text += ', last move'
    return text
  }

  /** The star's single tab stop: the hole last used, else the first one. */
  const tabStop = $derived(focused ?? 0)

  function choose(mode: Mode) {
    setup = { ...setup, mode }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin() }
  }

  function start(next: Setup) {
    setup = next
    selected = null
    focused = null
    const startingSide = sideOf(next.startingMark ?? 'X')
    game = startPosition ?? newGame(startingSide)
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    let next: Setup = { ...setup, call: c, flip }
    pendingToss = null

    // The computer picks its own colour, so that screen is skipped for it.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: Math.random() < 0.5 ? 'X' : 'O' }
      start(next)
      return
    }
    setup = next
  }

  function chooseColour(colour: Colour) {
    start({ ...setup, startingMark: colour })
  }

  function goBack() {
    // Clear any un-acknowledged toss first, so Back from the result panel
    // returns to the call rather than skipping the screen entirely.
    if (pendingToss) {
      pendingToss = null
      return
    }
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    setup = previous
  }

  function clickHole(index: number) {
    focused = index
    if (!humanTurn) return
    if (game.pegs[index] === turn) {
      selected = selected === index ? null : index
      return
    }
    if (selected === null || !offered.has(index)) return
    const next = play(game, { from: selected, to: index })
    if (next === game) return
    game = next
    selected = null
  }

  function onKeydown(event: KeyboardEvent, index: number) {
    if (!isArrow(event.key)) return
    event.preventDefault()
    const next = holeTowards(index, event.key)
    focused = next
    buttons[next]?.focus()
  }

  function playAgain() {
    // Same mode, difficulty and colours, and the same side moving first.
    game = newGame(game.startingSide)
    selected = null
  }

  // Drive the computer's turn. Its move is chosen after the delay, so the cost
  // of thinking is on top of it -- which is why Hard's look-ahead is capped.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      game = play(snapshot, chooseMove(snapshot, difficulty))
    }, COMPUTER_DELAY_MS)

    return () => clearTimeout(timer)
  })

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const colourChooserLabel = $derived(
    setup.call && setup.flip
      ? roleLabel(setup.mode, tossWinner(setup.call, setup.flip))
      : '',
  )
</script>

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
          aria-describedby="chinese-checkers-blurb-{level.id}"
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id="chinese-checkers-blurb-{level.id}"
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
        {tossWinnerLabel} goes first.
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
    <h2>{colourChooserLabel}, pick your colour</h2>
    <div class="choices">
      {#each ['X', 'O'] as const as colour (colour)}
        <button
          class="colour"
          aria-label={COLOUR_NAME[colour]}
          aria-describedby="chinese-checkers-shape-{colour}"
          onclick={() => chooseColour(colour)}
        >
          <span
            class="swatch"
            class:ruby={colour === 'X'}
            class:jade={colour === 'O'}
            aria-hidden="true"
          ></span>
          <span>{COLOUR_NAME[colour]}</span>
          <span class="blurb" id="chinese-checkers-shape-{colour}"
            >{SHAPE[colour]} pegs</span
          >
        </button>
      {/each}
    </div>
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <!-- `group` rather than `grid`: the star's rows are different lengths and
         offset by half a hole, which ARIA's grid/row/gridcell model can't
         express. The holes are in reading order, top row first. -->
    <div class="star" role="group" aria-label="Chinese Checkers board">
      {#each HOLES as h, index (index)}
        {@const peg = game.pegs[index]}
        {@const home = homeOf(index)}
        <button
          bind:this={buttons[index]}
          class="hole"
          class:tint-ruby={peg === null && home && colourOf(home) === 'X'}
          class:tint-jade={peg === null && home && colourOf(home) === 'O'}
          style:grid-column="{h.column} / span 2"
          style:grid-row={h.row}
          tabindex={index === tabStop ? 0 : -1}
          aria-label={holeLabel(index)}
          onclick={() => clickHole(index)}
          onkeydown={(event) => onKeydown(event, index)}
          onfocus={() => (focused = index)}
        >
          <!-- Every marker is absolutely positioned over the hole, so nothing
               that appears here can ever resize a track. -->
          {#if isLast(index)}
            <span class="marker last" aria-hidden="true"></span>
          {/if}
          {#if peg !== null}
            <span
              class="peg"
              class:ruby={colourOf(peg) === 'X'}
              class:jade={colourOf(peg) === 'O'}
              aria-hidden="true"
            ></span>
          {/if}
          {#if index === selected}
            <span class="marker selected" aria-hidden="true"></span>
          {/if}
          {#if offered.has(index)}
            <span class="marker offered" aria-hidden="true"></span>
          {/if}
        </button>
      {/each}
    </div>

    <!-- Announced too: the status line only says whose turn it is, so
         without this a screen reader never hears what the other side did. -->
    <p class="note" aria-live="polite">{noteText}</p>

    <!-- Always rendered, only hidden, so the row keeps its space in the column.
         `inert` keeps the hidden buttons out of the focus order and the
         accessibility tree until the game ends. -->
    <div class="choices row endgame" class:hidden={!over} inert={!over}>
      <button onclick={playAgain}>Play Again</button>
      <button onclick={() => router.navigate('/menu')}>Back to Menu</button>
    </div>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe games' screen: the pre-game screens stay on
     the shell tokens while the board takes the --game-* set. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Tighter than the shared 16px: the star is height-bound, and with the
       usual gap the Play screen scrolled by about 40px at 400x600. */
    gap: 8px;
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

  /* The endgame row is smaller than the setup buttons, for the same reason
     as the gap above. */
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

  .wide,
  .colour {
    display: flex;
    flex-direction: column;
    align-items: center;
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

  .swatch {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    box-sizing: border-box;
  }

  .toss-result {
    margin: 0;
    text-align: center;
    font-size: 1.125rem;
    line-height: 1.6;
  }

  /* Two lines reserved, whatever the text: a selection adds a sentence to the
     status, and a status that grew would push the star down mid-move. */
  .status {
    margin: 0;
    font-size: var(--fs-button);
    /* The whole column only just fits 400x600 (see the gap above). */
    max-width: 420px;
    line-height: 1.3;
    height: 2.6em;
    overflow: hidden;
    text-align: center;
  }

  /* The note under the star likewise keeps its space, two lines of it, so a
     pass sentence appended at the minimum width never moves anything. */
  .note {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.3;
    height: 2.6em;
    overflow: hidden;
    color: var(--text-muted);
    text-align: center;
  }

  /* The shared sizing rule: the star fits the same square as every other
     board. A star with points at top and bottom is taller than it is wide --
     13 holes across against 17 rows at sqrt(3)/2 of a hole each -- so the
     height fills the square and the width is 13 / (17 * 0.866) of it. */
  .star {
    --board-size: min(90vw, 55vh, 420px);
    --star-width: calc(var(--board-size) * 0.883);
    /* Centre-to-centre distance between neighbouring holes. */
    --hole: calc(var(--star-width) / 13);
    display: grid;
    /* Both axes fixed: equal rows, and half-hole columns so each row can sit
       offset by half a hole from the next. Each hole spans two columns. */
    grid-template-columns: repeat(26, 1fr);
    grid-template-rows: repeat(17, 1fr);
    width: var(--star-width);
    height: var(--board-size);
  }

  /* The tap area is the hole's whole share of the star, with no dead space.
     min-width/min-height 0 so a peg never blows out a track. */
  .hole {
    position: relative;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
  }

  .hole:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -2px;
    border-radius: 50%;
  }

  /* The empty hole itself: a small dot, drawn under any peg. */
  .hole::before,
  .peg,
  .marker {
    content: '';
    position: absolute;
    left: 50%;
    top: 50%;
    border-radius: 50%;
    box-sizing: border-box;
    transform: translate(-50%, -50%);
    pointer-events: none;
  }

  .hole::before {
    width: calc(var(--hole) * 0.3);
    height: calc(var(--hole) * 0.3);
    background: color-mix(in srgb, var(--game-grid) 45%, var(--game-bg));
  }

  /* Home points are tinted in their owner's colour while they stand empty. */
  .hole.tint-ruby::before {
    width: calc(var(--hole) * 0.5);
    height: calc(var(--hole) * 0.5);
    background: color-mix(in srgb, var(--game-x) 35%, var(--game-bg));
  }

  .hole.tint-jade::before {
    width: calc(var(--hole) * 0.5);
    height: calc(var(--hole) * 0.5);
    background: color-mix(in srgb, var(--game-o) 35%, var(--game-bg));
  }

  .peg {
    width: calc(var(--hole) * 0.76);
    height: calc(var(--hole) * 0.76);
  }

  /* Ruby is a solid disc and Jade a ring, so the two sides are told apart by
     shape as well as by colour. */
  .peg.ruby,
  .swatch.ruby {
    background: var(--game-x);
  }

  .peg.jade,
  .swatch.jade {
    background: var(--game-bg);
    border: calc(var(--hole) * 0.2) solid var(--game-o);
  }

  .swatch.jade {
    border-width: 7px;
  }

  /* Selection, legal moves and the last move differ by outline style --
     solid, dashed and a double ring -- not just by colour. */
  .marker.selected {
    width: var(--hole);
    height: var(--hole);
    border: 3px solid var(--game-win-highlight);
  }

  .marker.offered {
    width: calc(var(--hole) * 0.8);
    height: calc(var(--hole) * 0.8);
    border: 2px dashed var(--game-win-highlight);
  }

  .marker.last {
    width: var(--hole);
    height: var(--hole);
    border: 4px double color-mix(in srgb, var(--game-grid) 65%, var(--game-bg));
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
