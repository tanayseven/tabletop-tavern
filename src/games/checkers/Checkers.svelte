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
  import {
    between,
    completedMove,
    fileOf,
    isPlayable,
    legalMoves,
    newGame,
    nextLandings,
    play,
    rankOf,
    SIZE,
    squareAt,
    squareName,
    status,
    type Game,
    type Piece,
    type Side,
  } from './game'

  interface Props {
    /**
     * The position each game starts from. Only the component test passes one,
     * so it can reach a multi-jump or an ending without playing up to it; the
     * app always starts from the opening position.
     */
    startPosition?: Game
  }

  let { startPosition }: Props = $props()

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  const FILES = 'abcdefgh'
  const CROWN = '♛︎'

  // The shared setup flow speaks in X and O. Checkers keeps that vocabulary
  // at arm's length: Dark stands in for X and Light for O, here and nowhere
  // else, so the toss and the side choice run through the shared code
  // unchanged.
  const MARK: Record<Side, Player> = { dark: 'X', light: 'O' }
  const SIDE_NAME: Record<Side, string> = { dark: 'Dark', light: 'Light' }

  let setup = $state<Setup>({ ...EMPTY_SETUP })
  // Raw, not deeply proxied: a game is immutable and replaced whole, so a deep
  // proxy only adds cost to every rules call that walks the board.
  let game = $state.raw<Game>(newGame())
  let session = $state({ gamesPlayed: 0, firstWins: 0, secondWins: 0 })

  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  /** The piece picked up, and the landings played so far of a multi-jump. */
  let selected = $state<number | null>(null)
  let landed = $state<number[]>([])
  /** A one-off explanation, e.g. why a piece won't select. */
  let notice = $state<string | null>(null)

  /** The square last focused or clicked; `null` until the player does so. */
  let focused = $state<number | null>(null)
  let buttons = $state<HTMLButtonElement[]>([])

  const step = $derived(stepFor(setup))
  const result = $derived(status(game))
  const over = $derived(result.kind !== 'in-progress')
  const turn = $derived(game.turn)
  const moves = $derived(legalMoves(game))
  const capturing = $derived(moves.length > 0 && moves[0].captures.length > 0)

  const awaitingComputer = $derived(
    step === 'play' && !over && isComputer(setup, MARK[turn]),
  )
  const humanTurn = $derived(step === 'play' && !over && !awaitingComputer)

  const targets = $derived(
    selected === null ? [] : nextLandings(moves, selected, landed),
  )
  const midChain = $derived(selected !== null && landed.length > 0)
  const jumped = $derived(
    selected === null
      ? []
      : landed.map((to, i) => between(i === 0 ? selected! : landed[i - 1], to)),
  )

  /** Where the selected piece stands now: its start, or its latest landing. */
  const pieceAt = $derived(
    selected === null
      ? null
      : landed.length > 0
        ? landed[landed.length - 1]
        : selected,
  )

  /**
   * Player 1's pieces start at the bottom. Light starts on ranks 1-3, so when
   * Player 1 plays Dark the board is turned round. It doesn't turn between
   * moves in hot-seat play.
   */
  const bottom = $derived<Side>(
    roleOf(setup, MARK.dark) === 'first' ? 'dark' : 'light',
  )

  /** The 64 squares in screen order, top-left first. */
  const order = $derived(
    Array.from({ length: SIZE * SIZE }, (_, i) => {
      const row = Math.floor(i / SIZE)
      const column = i % SIZE
      return bottom === 'light'
        ? squareAt(column, SIZE - 1 - row)
        : squareAt(SIZE - 1 - column, row)
    }),
  )

  /** The board's single tab stop: the top-left square until one is chosen. */
  const tabStop = $derived(focused ?? order[0])

  /** The board as drawn, with a multi-jump in progress shown part-played. */
  function pieceOn(square: number): Piece | null {
    if (selected !== null && landed.length > 0) {
      if (square === selected) return null
      if (square === pieceAt) return game.board[selected]
    }
    return game.board[square]
  }

  function sideLabel(side: Side): string {
    return `${roleLabel(setup.mode, roleOf(setup, MARK[side]))} (${SIDE_NAME[side]})`
  }

  const statusText = $derived.by(() => {
    if (result.kind === 'won') {
      const loser = SIDE_NAME[result.winner === 'dark' ? 'light' : 'dark']
      const why =
        result.reason === 'no-pieces'
          ? `${loser} has no pieces left`
          : `${loser} has no legal move`
      return `${sideLabel(result.winner)} wins — ${why}`
    }
    if (result.kind === 'draw') {
      return 'Draw — forty moves each without a capture or a crowning'
    }
    if (midChain) return 'Keep jumping — the capture must be completed'
    if (notice) return notice
    const who = `${sideLabel(turn)} to move`
    return capturing ? `${who} — a capture is compulsory` : who
  })

  const scoreText = $derived(
    `Games played: ${session.gamesPlayed} — ` +
      `${roleLabel(setup.mode, 'first')}: ${session.firstWins}, ` +
      `${roleLabel(setup.mode, 'second')}: ${session.secondWins}`,
  )

  function squareLabel(square: number): string {
    const name = squareName(square)
    if (!isPlayable(square)) return `${name}, unused light square`
    const piece = pieceOn(square)
    let text = piece
      ? `${name}, ${piece.side} ${piece.king ? 'king' : 'man'}`
      : `${name}, empty`
    if (jumped.includes(square)) text += ', jumped'
    if (square === pieceAt) text += ', selected'
    if (targets.includes(square)) text += ', legal move'
    return text
  }

  function cancel() {
    selected = null
    landed = []
  }

  function startGame() {
    game = startPosition ?? newGame()
    cancel()
    notice = null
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

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    let next: Setup = { ...setup, call: c, flip }

    // The computer picks its own side, so that screen is skipped for it.
    if (tossWinner(c, flip) === 'second' && setup.mode === 'pvc') {
      next = { ...next, startingMark: Math.random() < 0.5 ? 'X' : 'O' }
    }

    setup = next
    pendingToss = null
    startGame()
  }

  function chooseSide(side: Side) {
    // `startingMark` holds whichever side the toss winner picked. Unlike the
    // Tic Tac Toe games it doesn't decide who opens: Dark always does.
    setup = { ...setup, startingMark: MARK[side] }
    startGame()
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

  function land(square: number) {
    if (selected === null) return
    const path = [...landed, square]
    const done = completedMove(moves, selected, path)
    if (done) {
      game = play(game, done)
      cancel()
    } else {
      landed = path
    }
  }

  function activate(square: number) {
    focused = square
    if (!humanTurn) return
    notice = null

    if (targets.includes(square)) {
      land(square)
      return
    }
    // The start square cancels, both before the first jump and part-way
    // through a chain. Nothing else does anything mid-chain.
    if (square === selected) {
      cancel()
      return
    }
    if (midChain) return

    const piece = game.board[square]
    if (piece?.side !== turn) return // empty, the opponent's, or a light square

    if (moves.some((move) => move.from === square)) {
      selected = square
      landed = []
    } else {
      cancel()
      notice = capturing
        ? `${squareName(square)} can't capture, and a capture is compulsory`
        : `${squareName(square)} has no legal move`
    }
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      cancel()
      notice = null
      return
    }
    const deltas: Record<string, [number, number]> = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    }
    const delta = deltas[event.key]
    if (!delta) return
    event.preventDefault()

    const at = order.indexOf(tabStop)
    const row = Math.min(
      SIZE - 1,
      Math.max(0, Math.floor(at / SIZE) + delta[1]),
    )
    const column = Math.min(SIZE - 1, Math.max(0, (at % SIZE) + delta[0]))
    const index = row * SIZE + column
    focused = order[index]
    buttons[index]?.focus()
  }

  function playAgain() {
    // Same mode, difficulty and sides — only the board is reset.
    startGame()
  }

  // Tally each game exactly once, the moment it ends.
  // A plain variable, not state: it is only a guard, and as state it would
  // proxy the game and never compare equal to it again.
  let recordedFor: Game | null = null
  $effect(() => {
    if (!over || recordedFor === game) return
    recordedFor = game

    session.gamesPlayed += 1
    if (result.kind === 'won') {
      if (roleOf(setup, MARK[result.winner]) === 'first') {
        session.firstWins += 1
      } else {
        session.secondWins += 1
      }
    }
  })

  // Drive the computer's turn. Its whole move, chain and all, lands at once.
  // Hard's search runs after the delay and is bounded by a node budget, so it
  // adds a few milliseconds rather than freezing the page.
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

  const sideChooserLabel = $derived(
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
          aria-describedby={`blurb-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`blurb-${level.id}`}>{level.blurb}</span>
        </button>
      {/each}
    </div>
  {:else if step === 'toss'}
    {#if pendingToss}
      <h2>Coin toss</h2>
      <p class="toss-result" aria-live="polite">
        You called {pendingToss.call}. It was
        <strong>{pendingToss.flip}</strong>.<br />
        {tossWinnerLabel} wins the toss.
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
    <h2>{sideChooserLabel}, choose a side</h2>
    <!-- Said in so many words, as in Chess: in Tic Tac Toe the toss winner
         moves first whatever they pick, and here they would not. -->
    <p class="note">
      Dark always moves first. Pick Dark to open the game, or Light to answer.
    </p>
    <div class="choices">
      <button
        class="wide"
        aria-label="Dark"
        aria-describedby="side-dark"
        onclick={() => chooseSide('dark')}
      >
        <span class="level">Dark</span>
        <span class="blurb" id="side-dark">Moves first</span>
      </button>
      <button
        class="wide"
        aria-label="Light"
        aria-describedby="side-light"
        onclick={() => chooseSide('light')}
      >
        <span class="level">Light</span>
        <span class="blurb" id="side-light">Moves second</span>
      </button>
    </div>
  {:else}
    <p class="status" aria-live="polite">{statusText}</p>

    <!-- `group` rather than `grid`, as in Advanced Tic Tac Toe: the squares are
         one flat run of buttons, without the row elements ARIA's grid needs.
         It is still a single tab stop -- only the focused square has
         tabindex 0, and the arrow keys move between the rest. -->
    <div class="board" role="group" aria-label="Checkers board">
      {#each order as square, index (square)}
        {@const piece = pieceOn(square)}
        <button
          bind:this={buttons[index]}
          class="square"
          class:dark={isPlayable(square)}
          class:last={game.lastMove?.from === square ||
            game.lastMove?.to === square}
          class:selected={square === pieceAt}
          class:target={targets.includes(square)}
          tabindex={square === tabStop ? 0 : -1}
          aria-label={squareLabel(square)}
          onclick={() => activate(square)}
          onkeydown={onKeydown}
        >
          {#if index % SIZE === 0}
            <span class="coord rank" aria-hidden="true"
              >{rankOf(square) + 1}</span
            >
          {/if}
          {#if index >= SIZE * (SIZE - 1)}
            <span class="coord file" aria-hidden="true"
              >{FILES[fileOf(square)]}</span
            >
          {/if}
          {#if piece}
            <span
              class="disc"
              class:light={piece.side === 'light'}
              class:taken={jumped.includes(square)}
              aria-hidden="true">{piece.king ? CROWN : ''}</span
            >
          {/if}
          {#if targets.includes(square)}
            <span class="dot" aria-hidden="true"></span>
          {/if}
        </button>
      {/each}
    </div>

    <p class="score">{scoreText}</p>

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
  /* Same shape as the Tic Tac Toe screens; see that component for why the
     pre-game screens stay on the shell tokens while the board takes the
     --game-* set. */
  .game {
    /* Pieces keep their lightness in both palettes, so "Light" and "Dark"
       never swap meaning: --game-bg and --game-text trade places between the
       palettes, so the dark-palette blocks below trade them back. The board
       is built from exactly the same blends as Chess's, so the two games look
       related; change one and change the other. */
    --piece-light: var(--game-bg);
    --piece-dark: var(--game-text);
    --sq-light: color-mix(
      in srgb,
      var(--piece-light) 62%,
      var(--game-win-highlight)
    );
    --sq-dark: color-mix(
      in srgb,
      var(--piece-dark) 45%,
      var(--game-win-highlight)
    );
    --sq-last: color-mix(
      in srgb,
      var(--game-win-highlight) 55%,
      var(--sq-dark)
    );
    --select: var(--game-o);
    --target: var(--game-o);

    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  /* The same two routes to the dark palette as app.css: the system preference
     unless light is forced, or dark forced outright. */
  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .game {
      --piece-light: var(--game-text);
      --piece-dark: var(--game-bg);
    }
  }

  :global(:root[data-theme='dark']) .game {
    --piece-light: var(--game-text);
    --piece-dark: var(--game-bg);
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

  .toss-result {
    margin: 0;
    text-align: center;
    font-size: 1.125rem;
    line-height: 1.6;
  }

  /* Two lines reserved: "Player 2 (Light) to move — a capture is
     compulsory" and the multi-jump reminder wrap at the narrowest window, and
     a status line that grew by a line mid-game would push the board down. */
  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 2.6em;
    max-width: min(90vw, 420px);
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }

  .score {
    margin: 0;
    font-size: 18px;
    color: var(--text-muted);
    text-align: center;
  }

  /* The shared sizing rule. Eight squares across 420px is about 52px each. */
  .board {
    display: grid;
    /* Both axes explicit, so all 64 tracks stay equal whatever lands in them. */
    grid-template-columns: repeat(8, 1fr);
    grid-template-rows: repeat(8, 1fr);
    width: min(90vw, 55vh, 420px);
    aspect-ratio: 1;
    border: 4px solid var(--game-grid);
    /* Discs, crowns and labels are sized off the board, via cqi. */
    container-type: inline-size;
  }

  /* Grid items refuse to shrink below their content by default; every square
     opts out. Everything drawn on a square is absolutely positioned on top of
     it, so nothing takes part in sizing the tracks. */
  .square {
    position: relative;
    min-width: 0;
    min-height: 0;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: var(--sq-light);
    cursor: default;
    transition: background-color 120ms ease;
  }

  .square.dark {
    background: var(--sq-dark);
    cursor: pointer;
  }

  .square.dark.last {
    background: var(--sq-last);
  }

  .square.selected {
    box-shadow: inset 0 0 0 0.9cqi var(--select);
  }

  .square:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: -3px;
    z-index: 1;
  }

  /* Drawn discs, with a rim in the opposite colour so each stands out on the
     dark squares, and a crown for a king -- told apart by shape, not colour. */
  .disc {
    position: absolute;
    inset: 12%;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--piece-dark);
    border: 0.7cqi solid var(--piece-light);
    box-shadow: inset 0 0 0 1.2cqi var(--sq-dark);
    color: var(--piece-light);
    font-family: 'Segoe UI Symbol', 'Noto Sans Symbols 2', 'DejaVu Sans', serif;
    font-size: 6.5cqi;
    line-height: 1;
    pointer-events: none;
  }

  .disc.light {
    background: var(--piece-light);
    border-color: var(--piece-dark);
    color: var(--piece-dark);
  }

  /* A piece jumped during a capture still in progress: hollow, not faded. */
  .disc.taken {
    background: none;
    box-shadow: none;
    border-style: dashed;
  }

  /* Legal destinations: always drawn, never hover-only. */
  .dot {
    position: absolute;
    inset: 35%;
    border-radius: 50%;
    background: var(--target);
    box-shadow: 0 0 0 0.4cqi var(--piece-light);
    pointer-events: none;
  }

  .coord {
    position: absolute;
    font-size: 2.3cqi;
    font-weight: 700;
    line-height: 1;
    pointer-events: none;
    color: var(--sq-dark);
  }

  .square.dark .coord {
    color: var(--sq-light);
  }

  .coord.rank {
    top: 0.5cqi;
    left: 0.6cqi;
  }

  .coord.file {
    bottom: 0.4cqi;
    right: 0.7cqi;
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
    .square,
    .choices button {
      transition: none;
    }
  }
</style>
