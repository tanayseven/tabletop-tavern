<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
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
  import { COLOUR_NAME, SHAPE, type Colour } from './colours'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { describeMove } from './history'
  import type { Stat } from '../shared/hud/stat'
  import { createTally, versusStats } from '../shared/hud/versus.svelte'
  import Star from './Star.svelte'
  import {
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

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole, so a deep
  // proxy would only add cost to every rules call that walks the 121 holes.
  let game = $state.raw<Game>(newGame())
  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  let selected = $state<number | null>(null)
  /** The hole last focused or clicked; `null` until the player does so. */
  let focused = $state<number | null>(null)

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

  const tally = createTally()

  const stats = $derived<Stat[]>([
    ...versusStats(
      setup,
      (colour) => COLOUR_NAME[colour],
      (_, role) => ({ value: tally.won[role], unit: 'won', pulse: true }),
      over ? null : colourOf(turn),
    ),
    { label: 'Played', value: tally.played },
  ])

  // Tally each game exactly once, the moment it ends. A plain variable, not
  // state: it is only a guard.
  let recordedFor: Game | null = null
  $effect(() => {
    const ended = game.status
    if (ended.kind === 'in-progress' || recordedFor === game) return
    recordedFor = game
    tally.record(
      ended.kind === 'won' ? roleOf(setup, colourOf(ended.winner)) : null,
    )
  })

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
    history.start()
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
    if (!humanTurn) return
    if (game.pegs[index] === turn) {
      selected = selected === index ? null : index
      return
    }
    if (selected === null || !offered.has(index)) return
    commit({ from: selected, to: index })
    selected = null
  }

  /** Moves a peg for either side and writes it in the log. */
  function commit(move: { from: number; to: number }) {
    const mover = turn
    const next = play(game, move)
    if (next === game) return
    game = next
    const role = mover === 'bottom' ? 'first' : 'second'
    history.add('move', describeMove(next.lastMove!), {
      name: `${roleLabel(setup.mode, role)} (${COLOUR_NAME[colourOf(mover)]})`,
      side: mover === 'bottom' ? 'left' : 'right',
    })
    if (next.status.kind !== 'in-progress') {
      history.add('result', statusText.replace(/\.$/, ''))
    } else if (next.passed) {
      const passer = COLOUR_NAME[colourOf(next.passed)]
      history.add('note', `${passer} has no legal move and passes`)
    }
  }

  function playAgain() {
    // Same mode, difficulty and colours, and the same side moving first.
    game = newGame(game.startingSide)
    selected = null
    history.start()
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
      commit(chooseMove(snapshot, difficulty))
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
    <CoinToss
      toss={pendingToss}
      outcome={`${tossWinnerLabel} goes first.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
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
    <HudLayout
      {stats}
      {history}
      boardWidth="min(90vw, 55vh, 420px, calc(100vh - 249px - var(--hud-row)))"
    >
      {#snippet above()}
        <p class="status" aria-live="polite">{statusText}</p>
      {/snippet}
      {#snippet surface()}
        <Star
          --star-size="var(--hud-board)"
          {game}
          {colourOf}
          {selected}
          {offered}
          onpick={clickHole}
          bind:focused
        />
      {/snippet}
      {#snippet below()}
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
      {/snippet}
    </HudLayout>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* Same shape as the Tic Tac Toe games' screen: the pre-game screens stay on
     the shell tokens while the board takes the --game-* set. */
  .game {
    --hud-gap: 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Tighter than the shared 16px: the star is height-bound, and with the
       usual gap the Play screen scrolled by about 40px at 400x600. */
    gap: 8px;
    width: 100%;
    color: var(--game-text);
  }

  /* Above the board the tiles share their row with the History button. The row
     may run wider than the board, so no name is cut short in a 400px window. */
  .game :global(.layout:not(.beside) .bar) {
    width: 100%;
  }

  /* The last tile's label is short, so the two players' tiles get the rest. */
  .game :global(.layout:not(.beside) .tile:last-child) {
    flex: 0 0 60px;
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

  .swatch.ruby {
    background: var(--game-x);
  }

  .swatch.jade {
    background: var(--game-bg);
    border: 7px solid var(--game-o);
  }

  .swatch {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    box-sizing: border-box;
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
