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
  } from '../shared/setup'
  import type { Difficulty } from '../shared/difficulty'
  import { router } from '../../lib/router.svelte'
  import { chooseTurn, DIFFICULTIES } from './ai'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { createHistory } from '../shared/hud/history.svelte'
  import { describeAction } from './history'
  import type { Stat } from '../shared/hud/stat'
  import { versusStats } from '../shared/hud/versus.svelte'
  import MorrisBoard from './MorrisBoard.svelte'
  import {
    act,
    destinations,
    INACTIVITY_LIMIT,
    NAMES,
    newGame,
    onBoard,
    other,
    removable,
    task,
    type Action,
    type Game,
    type Side,
  } from './game'

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  // The shared setup flow speaks in X and O. This game's sides map onto them
  // here and nowhere else: the toss winner's "mark" is the side they chose.
  const MARK_OF: Record<Side, Player> = { light: 'X', dark: 'O' }
  const SIDE_LABEL: Record<Side, string> = { light: 'Light', dark: 'Dark' }

  const DRAW_TEXT = {
    repetition: 'Draw — the same position has come up three times.',
    inactivity: 'Draw — one hundred moves without a piece being removed.',
  } as const

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole, and the
  // rules return the same reference for an illegal action, which a proxy
  // would hide.
  let game = $state.raw<Game>(newGame())
  const history = createHistory()

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** The piece picked up in the moving phases, waiting for a destination. */
  let selected = $state<number | null>(null)

  /**
   * The removal the computer chose along with its step. It plays the step
   * first and the removal a beat later, so the player sees the mill close
   * before a piece vanishes -- but it is one decision, made once.
   */
  let plannedRemoval = $state.raw<{ after: Game; at: number } | null>(null)

  const step = $derived(stepFor(setup))
  const result = $derived(game.result)
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.turn)
  const doing = $derived(task(game))

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, MARK_OF[turn]),
  )

  const targets = $derived(
    selected === null
      ? new Set<number>()
      : new Set(destinations(game, selected)),
  )
  const removals = $derived(new Set(removable(game)))

  function sideLabelOf(side: Side): string {
    const who = roleLabel(setup.mode, roleOf(setup, MARK_OF[side]))
    return `${who} (${SIDE_LABEL[side]})`
  }

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      const loser = SIDE_LABEL[other(result.winner)]
      return result.reason === 'reduced'
        ? `${sideLabelOf(result.winner)} wins — ${loser} has only two pieces left.`
        : `${sideLabelOf(result.winner)} wins — ${loser} has no legal move.`
    }
    if (result.kind === 'draw') return DRAW_TEXT[result.reason]

    const who = sideLabelOf(turn)
    switch (doing) {
      case 'remove':
        return `${who} closed a mill: remove a ${SIDE_LABEL[other(turn)]} piece`
      case 'place':
        return `${who} to place a piece`
      case 'fly':
        return `${who} is down to three pieces: fly a piece anywhere`
      case 'move':
        return selected === null
          ? `${who} to move: pick a piece`
          : `${who} to move: pick where it goes`
    }
  })

  const SIDE_OF: Record<Player, Side> = { X: 'light', O: 'dark' }

  const stats = $derived<Stat[]>([
    ...versusStats(
      setup,
      (mark) => SIDE_LABEL[SIDE_OF[mark]],
      (mark) => ({
        value: onBoard(game, SIDE_OF[mark]),
        unit: 'on board',
        detail: `${game.hand[SIDE_OF[mark]]} in hand`,
      }),
      over ? null : MARK_OF[turn],
    ),
    {
      label: 'No removal',
      value: game.quietMoves,
      unit: `of ${INACTIVITY_LIMIT}`,
      detail: 'moves',
    },
  ])

  function isLast(point: number): boolean {
    return game.lastMove?.to === point
  }

  function pointLabel(point: number): string {
    const cell = game.board[point]
    let label = `${NAMES[point]}, ${cell ? `${SIDE_LABEL[cell]} piece` : 'empty'}`
    if (point === selected) label += ', selected'
    if (targets.has(point)) label += ', can move here'
    if (removals.has(point)) label += ', can be removed'
    if (isLast(point)) label += ', last move'
    return label
  }

  /** Plays an action for either side and writes it in the log. */
  function commit(action: Action) {
    const before = game
    const next = act(before, action)
    if (next === before) return // illegal
    game = next
    const mark = MARK_OF[before.turn]
    history.add('move', describeAction(before, next), {
      name: sideLabelOf(before.turn),
      side: roleOf(setup, mark) === 'first' ? 'left' : 'right',
    })
    if (next.result.kind !== 'in-progress') {
      history.add('result', statusText.replace(/\.$/, ''))
    }
  }

  function clickPoint(point: number) {
    if (over || awaitingComputer) return

    if (doing === 'remove') {
      if (removals.has(point)) commit({ kind: 'remove', at: point })
      return
    }

    if (doing === 'place') {
      commit({ kind: 'place', to: point })
      return
    }

    // Moving or flying.
    if (selected !== null && targets.has(point)) {
      commit({ kind: 'move', from: selected, to: point })
      selected = null
      return
    }
    if (game.board[point] !== turn) return
    if (point === selected) {
      selected = null
      return
    }
    // A piece with nowhere to go cannot be selected; the old one stays.
    if (destinations(game, point).length > 0) selected = point
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && selected !== null) selected = null
  }

  function choose(mode: Mode) {
    setup = { ...setup, mode }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin() }
  }

  function resetBoard() {
    game = newGame()
    selected = null
    plannedRemoval = null
    history.start()
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer picks its own side, so that screen is skipped for it.
    const next = withToss(setup, c, flip, randomMark)

    setup = next
    pendingToss = null
    resetBoard()
  }

  function chooseSide(side: Side) {
    setup = { ...setup, startingMark: MARK_OF[side] }
    resetBoard()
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

  // Drive the computer's turn: its step, then a beat later any removal the
  // step earned. Light places first whoever won the toss, so this may be the
  // very first thing that happens on the board.
  $effect(() => {
    if (!awaitingComputer || !setup.difficulty) return

    const snapshot = game
    const difficulty = setup.difficulty
    const planned = plannedRemoval
    const timer = setTimeout(() => {
      // Guard against the game having moved on (reset, navigation) while the
      // timer was pending.
      if (game !== snapshot) return
      if (planned && planned.after === snapshot) {
        plannedRemoval = null
        commit({ kind: 'remove', at: planned.at })
        return
      }
      const chosen = chooseTurn(snapshot, difficulty)
      commit(chosen.action)
      plannedRemoval =
        chosen.removal === null ? null : { after: game, at: chosen.removal }
    }, COMPUTER_DELAY_MS)

    return () => clearTimeout(timer)
  })

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const sideChooserLabel = $derived(
    setup.call && setup.flip
      ? roleLabel(setup.mode, tossWinner(setup.call, setup.flip))
      : '',
  )
</script>

<svelte:window onkeydown={onKeydown} />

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
          aria-describedby={`blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`blurb-${level.id}`}>{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'toss'}
    <CoinToss
      toss={pendingToss}
      outcome={`${tossWinnerLabel} won the toss and chooses a side.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
  {:else if step === 'mark'}
    <h2>{sideChooserLabel}, choose a side</h2>
    <!-- Said in so many words, because in Tic Tac Toe the toss winner moves
         first whatever they pick, and here they would not. -->
    <p class="note">
      Light always places first. Pick Light to place first, or Dark to place
      second.
    </p>
    <div class="choices">
      <button
        class="wide"
        aria-label="Light"
        onclick={() => chooseSide('light')}
      >
        <span class="level">Light</span>
        <span class="blurb">Places first</span>
      </button>
      <button class="wide" aria-label="Dark" onclick={() => chooseSide('dark')}>
        <span class="level">Dark</span>
        <span class="blurb">Places second</span>
      </button>
    </div>
  {:else}
    <HudLayout {stats} {history}>
      {#snippet above()}
        <p class="status" aria-live="polite">{statusText}</p>
      {/snippet}
      {#snippet surface()}
        <MorrisBoard
          board={game.board}
          {selected}
          targets={[...targets]}
          removals={[...removals]}
          last={game.lastMove?.to ?? null}
          label={pointLabel}
          onpoint={clickPoint}
        />
      {/snippet}
      {#snippet below()}
        <!-- Always rendered, only hidden, so the row keeps its space in the column.
         Inserting it at game over grew the centred column and shunted the board
         upwards mid-game. `inert` keeps the hidden buttons out of the focus
         order and the accessibility tree. -->
        <div class="choices row endgame" class:hidden={!over} inert={!over}>
          <button onclick={resetBoard}>Play Again</button>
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
     screens stay on the shell tokens while the board takes the --game-* set. */
  .game {
    --hud-gap: 14px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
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
    flex: 0 0 76px;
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
    font-size: var(--fs-note);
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

  /* Two lines reserved: "Player 2 (Dark) is down to three pieces: fly a
     piece anywhere" wraps in a narrow window, and the board must not move
     when it does. */
  .status {
    margin: 0;
    max-width: 420px;
    font-size: var(--fs-button);
    line-height: 1.3;
    min-height: 2.6em;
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
