<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import type { Player } from '../shared/grid3'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    isComputer,
    randomMark,
    roleLabel,
    roleOf,
    stepFor,
    tossWinner,
    withToss,
    type Coin,
    type Mode,
    type Setup,
    type Step,
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import type { Stat } from '../shared/hud/stat'
  import { versusStats } from '../shared/hud/versus.svelte'
  import { acceptsMarking, chooseMove, DIFFICULTIES } from './ai'
  import { changesBetween } from './history'
  import { coordinate, KOMI, STONE_NAME, type Size, type Stone } from './board'
  import GoBoard from './GoBoard.svelte'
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
  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  // Raw: a `Game` is immutable and replaced wholesale on every move, so there
  // is nothing for a deep proxy to track -- and its history is a Set.
  let game = $state.raw<Game>(newGame(9))
  /** A refused move, or the computer disagreeing; cleared by the next move. */
  let notice = $state('')
  /** Resigning takes a second press; any move cancels the first. */
  let resignArmed = $state(false)
  let boardRef = $state<ReturnType<typeof GoBoard> | null>(null)

  const step = $derived.by((): Step | 'size' => {
    const shared = stepFor(setup)
    return shared === 'toss' && size === null ? 'size' : shared
  })

  const over = $derived(game.phase === 'over')
  const marking = $derived(game.phase === 'marking')
  const counted = $derived(marking ? currentCount(game) : null)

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

  const legendText = $derived(
    marking || over
      ? `Small stone: dead · Square: territory · Komi ${KOMI}`
      : 'Solid stone: Black · Outlined: White · Dot: last move',
  )

  /** Whose turn it is and nothing more, which the tiles already show. */
  const plainTurn = $derived(game.phase === 'play' && !notice && !game.last)

  const stats = $derived<Stat[]>(
    versusStats(
      setup,
      (mark) => STONE_NAME[mark === MARK.black ? 'black' : 'white'],
      (mark) => ({
        value: game.captures[mark === MARK.black ? 'black' : 'white'],
        unit: 'captured',
        pulse: true,
      }),
      game.phase === 'play' ? MARK[game.turn] : null,
    ),
  )

  /** Every change within a game goes through here, so the log follows it. */
  function advance(next: Game) {
    const changes = changesBetween(game, next)
    game = next
    for (const { side, kind, text } of changes) {
      if (side === null) history.add(kind, text)
      else {
        const role = roleOf(setup, MARK[side])
        const name = `${roleLabel(setup.mode, role)} (${STONE_NAME[side]})`
        const at = role === 'first' ? 'left' : 'right'
        history.add(kind, text, { name, side: at })
      }
    }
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
    // The computer picks its own colour, so that screen is skipped for it.
    const next = withToss(setup, c, flip, randomMark)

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
    history.start()
    notice = ''
    resignArmed = false
    boardRef?.reset(n)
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
    advance(next)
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
        history.add('note', 'The computer disagrees about the dead stones')
        advance(resume(game))
        return
      }
      advance(acceptScore(game))
      return
    }
    if (idle) return
    resignArmed = false
    notice = ''
    advance(pass(game, Math.random))
  }

  function resumeOrResign() {
    if (marking) {
      notice = ''
      advance(resume(game))
      return
    }
    if (idle) return
    if (!resignArmed) {
      resignArmed = true
      return
    }
    resignArmed = false
    notice = ''
    advance(resign(game))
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
      advance(next)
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
      <button onclick={() => choose('pvp')}
        ><ModeIcon mode="pvp" />Player vs Player</button
      >
      <button onclick={() => choose('pvc')}
        ><ModeIcon mode="pvc" />Player vs Computer</button
      >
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
    <CoinToss
      toss={pendingToss}
      outcome={`${tossWinnerLabel} chooses colours.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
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
    <HudLayout {stats} {history}>
      {#snippet above()}
        <p class="status" aria-live="polite">
          <span class:sr-only={plainTurn}>{statusText}</span>
        </p>
      {/snippet}

      {#snippet surface()}
        <GoBoard bind:this={boardRef} {game} {idle} onpoint={pointClicked} />
      {/snippet}

      {#snippet below()}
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
            {marking
              ? 'Resume play'
              : resignArmed
                ? 'Confirm resign'
                : 'Resign'}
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
      {/snippet}
    </HudLayout>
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
    --hud-gap: 6px;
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

  /* Short windows put the stats above the board too, so the rows close up. */
  @media (max-height: 700px) {
    .game {
      --hud-gap: 4px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .choices button {
      transition: none;
    }
  }
</style>
