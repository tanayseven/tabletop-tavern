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
    type Step,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { acceptsMarking, chooseMove, DIFFICULTIES } from './ai'
  import {
    centre,
    columnLetters,
    coordinate,
    KOMI,
    starPoints,
    STONE_NAME,
    type Size,
    type Stone,
  } from './board'
  import {
    acceptScore,
    attempt,
    currentCount,
    isRefusal,
    newGame,
    pass,
    resign,
    resume,
    toggleDead,
    type Game,
    type Refusal,
  } from './game'

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  // The shared setup flow speaks in X and O. Go keeps that vocabulary for the
  // toss and the colour choice and maps it here, so the shared code stays
  // untouched: `startingMark` is whichever colour the toss winner picked.
  // Unlike the Tic Tac Toe games it does not decide who starts -- Black
  // always does.
  const MARK: Record<Stone, Player> = { black: 'X', white: 'O' }

  const SIZE_OPTIONS: { size: Size; blurb: string }[] = [
    { size: 9, blurb: 'Quicker, and the place to learn' },
    { size: 13, blurb: 'A longer game with more room' },
  ]

  /** Shown in the status line when a stone is refused. */
  const REFUSED: Partial<Record<Refusal, string>> = {
    suicide: 'Not allowed: that stone would have no liberties.',
    repeat: 'Not allowed: that would repeat an earlier position (ko).',
  }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  /** Go's own setup step, between difficulty and the toss. */
  let size = $state<Size | null>(null)
  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  // Raw: a `Game` is immutable and replaced wholesale on every move, so there
  // is nothing for a deep proxy to track -- and its history is a Set.
  let game = $state.raw<Game>(newGame(9))
  /** A refused move, or the computer disagreeing; cleared by the next move. */
  let notice = $state('')
  /** Resigning takes a second press; any move cancels the first. */
  let resignArmed = $state(false)
  /** The board's single tab stop; the arrow keys move it. */
  let focusIndex = $state(centre(9))
  let board = $state<HTMLElement>()

  const step = $derived.by((): Step | 'size' => {
    const shared = stepFor(setup)
    return shared === 'toss' && size === null ? 'size' : shared
  })

  const over = $derived(game.phase === 'over')
  const marking = $derived(game.phase === 'marking')
  const counted = $derived(marking ? currentCount(game) : null)
  const stars = $derived(new Set(starPoints(game.size)))

  const awaitingComputer = $derived(
    step === 'play' &&
      game.phase === 'play' &&
      isComputer(setup, MARK[game.turn]),
  )

  /** Only the actions row and the board are idle while the computer thinks. */
  const idle = $derived(over || awaitingComputer)

  function isYou(stone: Stone): boolean {
    return setup.mode === 'pvc' && !isComputer(setup, MARK[stone])
  }

  function who(stone: Stone): string {
    const name = STONE_NAME[stone]
    if (setup.mode === 'pvc') {
      return isYou(stone) ? 'You' : `Computer (${name})`
    }
    return `${roleLabel(setup.mode, roleOf(setup, MARK[stone]))} (${name})`
  }

  const statusText = $derived.by(() => {
    const result = game.result
    if (result) {
      const winner = isYou(result.winner)
        ? 'You win'
        : `${who(result.winner)} wins`
      return result.kind === 'resign'
        ? `${winner} by resignation.`
        : `${winner} by ${result.margin} points ` +
            `(Black ${result.black}, White ${result.white}).`
    }
    if (counted) {
      return (
        'Both players passed. Mark the dead stones, then Accept score. ' +
        `Count: Black ${counted.black}, White ${counted.white}.`
      )
    }

    const turn = game.turn
    const toMove = awaitingComputer
      ? `${who(turn)} is thinking…`
      : isYou(turn)
        ? `Your move (${STONE_NAME[turn]}).`
        : `${who(turn)} to move.`
    const last = game.last
    const before = notice
      ? `${notice} `
      : last?.kind === 'pass'
        ? `${STONE_NAME[last.stone]} passed — `
        : last?.kind === 'place'
          ? `${STONE_NAME[last.stone]} played ${coordinate(game.size, last.point)} — `
          : ''
    return before + toMove
  })

  const capturesText = $derived(
    `Stones captured — by Black: ${game.captures.black}, ` +
      `by White: ${game.captures.white}`,
  )

  const legendText = $derived(
    marking || over
      ? `Small stone: dead · Square: territory · Komi ${KOMI}`
      : 'Solid stone: Black · Outlined: White · Dot: last move',
  )

  const boardLabel = $derived(
    `Go board, ${game.size} by ${game.size}, columns A to ` +
      `${columnLetters(game.size).slice(-1)} without I, rows from 1 at the bottom`,
  )

  function pointLabel(index: number): string {
    const stone = game.points[index]
    let label = `${coordinate(game.size, index)}, ${
      stone ? `${STONE_NAME[stone]} stone` : 'empty'
    }`
    if (isLast(index)) label += ', last move'
    if (marking && stone && game.dead.has(index)) label += ', marked dead'
    const owner = counted?.owner[index]
    if (marking && !stone && owner) label += `, ${STONE_NAME[owner]} territory`
    return label
  }

  function isLast(index: number): boolean {
    return (
      game.phase === 'play' &&
      game.last?.kind === 'place' &&
      game.last.point === index
    )
  }

  function territory(index: number): Stone | null {
    if (!counted || game.points[index] !== null) return null
    return counted.owner[index]
  }

  /** Board-edge classes, so the lines stop at the outermost crossings. */
  function edges(index: number): string {
    const n = game.size
    const row = Math.floor(index / n)
    const col = index % n
    return [
      row === 0 ? 'top' : '',
      row === n - 1 ? 'bottom' : '',
      col === 0 ? 'left' : '',
      col === n - 1 ? 'right' : '',
    ].join(' ')
  }

  function choose(mode: Mode) {
    setup = { ...setup, mode }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function chooseSize(chosen: Size) {
    size = chosen
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin() }
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    let next: Setup = { ...setup, call: c, flip }

    // The computer picks its own colour, so that screen is skipped for it.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: Math.random() < 0.5 ? 'X' : 'O' }
    }

    setup = next
    pendingToss = null
    startGame()
  }

  function chooseColour(stone: Stone) {
    setup = { ...setup, startingMark: MARK[stone] }
    startGame()
  }

  function startGame() {
    const n = size ?? 9
    game = newGame(n)
    notice = ''
    resignArmed = false
    focusIndex = centre(n)
  }

  function goBack() {
    // Clear any un-acknowledged toss first, so Back from the result panel
    // returns to the call rather than skipping the screen entirely.
    if (pendingToss) {
      pendingToss = null
      return
    }
    // The size screen sits between the shared steps, so stepping back from
    // the toss lands on it rather than on whatever the shared flow says.
    if (step === 'toss') {
      size = null
      return
    }
    const previous = back(setup)
    if (previous === null) {
      router.navigate('/menu')
      return
    }
    setup = previous
  }

  function pointClicked(index: number) {
    focusIndex = index
    if (marking) {
      game = toggleDead(game, index)
      return
    }
    if (game.phase !== 'play' || awaitingComputer) return
    const next = attempt(game, index)
    if (next === 'occupied') return // does nothing, and keeps any notice
    resignArmed = false
    if (isRefusal(next)) {
      notice = REFUSED[next] ?? ''
      return
    }
    notice = ''
    game = next
  }

  function passOrAccept() {
    if (marking) {
      const computer: Stone | null =
        setup.mode === 'pvc'
          ? isComputer(setup, MARK.black)
            ? 'black'
            : 'white'
          : null
      if (computer && !acceptsMarking(game, computer)) {
        notice =
          'The computer disagrees about the dead stones, so play resumes.'
        game = resume(game)
        return
      }
      game = acceptScore(game)
      return
    }
    if (idle) return
    resignArmed = false
    notice = ''
    game = pass(game, Math.random)
  }

  function resumeOrResign() {
    if (marking) {
      notice = ''
      game = resume(game)
      return
    }
    if (idle) return
    if (!resignArmed) {
      resignArmed = true
      return
    }
    resignArmed = false
    notice = ''
    game = resign(game)
  }

  const ARROWS: Record<string, [number, number]> = {
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
  }

  function onKeydown(event: KeyboardEvent, index: number) {
    const delta = ARROWS[event.key]
    if (!delta) return
    event.preventDefault()
    const n = game.size
    const row = Math.floor(index / n) + delta[0]
    const col = (index % n) + delta[1]
    if (row < 0 || row >= n || col < 0 || col >= n) return
    focusIndex = row * n + col
    board?.querySelectorAll('button')[focusIndex]?.focus()
  }

  function playAgain() {
    // Same mode, difficulty, size and colours — only the board is cleared.
    startGame()
  }

  // Drive the computer's turn. The thinking runs *after* the delay, so its
  // cost is on top of it -- which is why Hard has a fixed play-out budget.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = game
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      const choice = chooseMove(snapshot, difficulty)
      const next =
        choice === 'pass'
          ? pass(snapshot, Math.random)
          : attempt(snapshot, choice)
      // chooseMove only offers legal points; the guard is for the type.
      if (isRefusal(next)) return
      notice = ''
      game = next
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
          aria-describedby={`go-level-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`go-level-${level.id}`}>{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'size'}
    <h2>Choose a board size</h2>
    <div class="choices">
      {#each SIZE_OPTIONS as option (option.size)}
        <button
          class="wide"
          aria-label={`${option.size}×${option.size}`}
          aria-describedby={`go-size-${option.size}`}
          onclick={() => chooseSize(option.size)}
        >
          <span class="level">{option.size}×{option.size}</span>
          <span class="blurb" id={`go-size-${option.size}`}>{option.blurb}</span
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
        {tossWinnerLabel} chooses colours.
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
    <h2>{colourChooserLabel}, choose a colour</h2>
    <div class="choices">
      <button
        class="wide"
        aria-label="Black"
        aria-describedby="go-colour-black"
        onclick={() => chooseColour('black')}
      >
        <span class="level">Black</span>
        <span class="blurb" id="go-colour-black">Moves first</span>
      </button>
      <button
        class="wide"
        aria-label="White"
        aria-describedby="go-colour-white"
        onclick={() => chooseColour('white')}
      >
        <span class="level">White</span>
        <span class="blurb" id="go-colour-white">
          Moves second, with {KOMI} points of komi
        </span>
      </button>
    </div>
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <!-- One tab stop for the whole board (the arrow keys move it), so Tab
         reaches Pass and Resign without crossing 81 or 169 points. -->
    <div
      class="board"
      class:large={game.size === 13}
      style:--n={game.size}
      role="group"
      aria-label={boardLabel}
      bind:this={board}
    >
      {#each game.points as stone, index (index)}
        <button
          class={`point ${edges(index)}`}
          class:black={stone === 'black'}
          class:white={stone === 'white'}
          class:star={stars.has(index)}
          class:last={isLast(index)}
          class:dead={marking && stone !== null && game.dead.has(index)}
          class:territory-black={territory(index) === 'black'}
          class:territory-white={territory(index) === 'white'}
          tabindex={index === focusIndex ? 0 : -1}
          aria-label={pointLabel(index)}
          aria-disabled={marking ? stone === null : idle || stone !== null}
          onclick={() => pointClicked(index)}
          onfocus={() => (focusIndex = index)}
          onkeydown={(event) => onKeydown(event, index)}
        ></button>
      {/each}
    </div>

    <p class="line">{capturesText}</p>

    <!-- The same two buttons throughout; only their words change, so the row
         never reflows between play and marking. -->
    <div class="choices row actions">
      <button
        disabled={!marking && idle}
        aria-label={marking
          ? 'Accept score'
          : `Pass (${STONE_NAME[game.turn]})`}
        onclick={passOrAccept}
      >
        {marking ? 'Accept score' : 'Pass'}
      </button>
      <button
        disabled={!marking && idle}
        aria-label={marking
          ? 'Resume play'
          : `${resignArmed ? 'Confirm resign' : 'Resign'} (${STONE_NAME[game.turn]})`}
        onclick={resumeOrResign}
      >
        {marking ? 'Resume play' : resignArmed ? 'Confirm resign' : 'Resign'}
      </button>
    </div>

    <p class="line legend">{legendText}</p>

    <!-- Always rendered, only hidden, so the row keeps its space in the column.
         Inserting it at game over would grow the centred column and shunt the
         board upwards. `inert` keeps the hidden buttons out of the focus
         order and the accessibility tree. -->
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
  /* Same shape as Tic Tac Toe's screen; see that component for why the pre-game
     screens stay on the shell tokens while the board takes the --game-* set.
     The play screen is tighter than theirs: at the 400x600 minimum it has to
     fit five rows around a 330px board, so its gaps and button rows are
     compact and its type scales with the window's height. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 100%;
    color: var(--game-text);
  }

  h2 {
    margin: 0 0 var(--gap-grid);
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
    gap: 8px;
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

  /* Compact, and a fixed size whatever their words say, so "Pass" becoming
     "Accept score" never moves anything. */
  .choices.row button {
    width: 160px;
    padding: 4px 8px;
    font-size: clamp(0.875rem, 2.6vh, 1.125rem);
  }

  .endgame.hidden {
    visibility: hidden;
  }

  .choices button:hover:not(:disabled) {
    background: var(--btn-hover);
  }

  .choices button:active:not(:disabled) {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .choices button:disabled {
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
  }

  /* Two lines reserved, so a longer message (a refusal, the count) does not
     push the board down mid-game. */
  .status {
    margin: 0;
    max-width: min(90vw, 420px);
    font-size: clamp(0.875rem, 2.4vh, 1.25rem);
    line-height: 1.25;
    min-height: 2.5em;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }

  .line {
    margin: 0;
    font-size: clamp(0.75rem, 2.1vh, 1rem);
    line-height: 1.25;
    color: var(--text-muted);
    text-align: center;
  }

  .legend {
    font-size: clamp(0.6875rem, 1.9vh, 0.875rem);
  }

  /* The shared sizing rule: square, and never taller than the space left. */
  .board {
    --line: 2px;
    display: grid;
    /* Both axes explicit, so a row never grows when a stone lands in it. */
    grid-template-columns: repeat(var(--n), 1fr);
    grid-template-rows: repeat(var(--n), 1fr);
    width: min(90vw, 55vh, 420px);
    aspect-ratio: 1;
    border: 1px solid color-mix(in srgb, var(--game-grid) 40%, var(--game-bg));
    background: var(--game-bg);
  }

  .board.large {
    --line: 1px;
  }

  /* Each point is the whole square around a crossing, so the tap target is
     the square, not the crossing. The lines are two background strokes
     through its middle, cut in half at the board's edge so they stop at the
     outermost crossings. */
  .point {
    --v-size: var(--line) 100%;
    --v-pos: center;
    --h-size: 100% var(--line);
    --h-pos: center;
    position: relative;
    /* Allowed to shrink below its contents, so nothing on a point ever
       resizes a track. */
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background-color: transparent;
    background-image:
      linear-gradient(var(--game-grid), var(--game-grid)),
      linear-gradient(var(--game-grid), var(--game-grid));
    background-repeat: no-repeat;
    background-size: var(--v-size), var(--h-size);
    background-position: var(--v-pos), var(--h-pos);
    cursor: pointer;
  }

  .point.top {
    --v-size: var(--line) 50%;
    --v-pos: center bottom;
  }

  .point.bottom {
    --v-size: var(--line) 50%;
    --v-pos: center top;
  }

  .point.left {
    --h-size: 50% var(--line);
    --h-pos: right center;
  }

  .point.right {
    --h-size: 50% var(--line);
    --h-pos: left center;
  }

  .point[aria-disabled='true'] {
    cursor: default;
  }

  /* Everything on a point is laid over it, never sized into it. */
  .point::before,
  .point::after {
    position: absolute;
    pointer-events: none;
  }

  /* Stones: Black solid, White outlined, so they differ in shape as well as
     lightness and keep their meaning in both palettes. */
  .point.black::after,
  .point.white::after {
    content: '';
    inset: 6%;
    border-radius: 50%;
  }

  .point.black::after {
    background: var(--game-text);
  }

  .point.white::after {
    background: var(--game-bg);
    border: 2px solid var(--game-text);
  }

  /* Marked dead: the stone shrinks to half size. */
  .point.dead::after {
    inset: 28%;
  }

  /* Territory while marking: a small square, solid for Black, outlined for
     White. */
  .point.territory-black::after,
  .point.territory-white::after {
    content: '';
    inset: 38%;
  }

  .point.territory-black::after {
    background: var(--game-text);
  }

  .point.territory-white::after {
    background: var(--game-bg);
    border: 2px solid var(--game-text);
  }

  /* Guide dots, on empty points only. */
  .point.star:not(.black, .white, .territory-black, .territory-white)::before {
    content: '';
    inset: 40%;
    border-radius: 50%;
    background: var(--game-grid);
  }

  /* The last stone played: a small square in the opposite colour. */
  .point.last::before {
    content: '';
    inset: 38%;
    border-radius: 1px;
    z-index: 1;
  }

  .point.black.last::before {
    background: var(--game-bg);
  }

  .point.white.last::before {
    background: var(--game-text);
  }

  .point:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
    z-index: 2;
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
