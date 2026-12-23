<script lang="ts">
  import ModeIcon from '../shared/ModeIcon.svelte'
  import CoinToss from '../shared/coin/CoinToss.svelte'
  import { tick } from 'svelte'
  import type { Difficulty, Rng } from '../shared/difficulty'
  import {
    back,
    EMPTY_SETUP,
    flipCoin,
    roleLabel,
    roleOf,
    stepFor,
    tossWinner,
    withToss,
    type Coin,
    type Mode,
    type Setup,
  } from '../shared/setup'
  import { router } from '../../lib/router.svelte'
  import { chooseAction, DIFFICULTIES } from './ai'
  import {
    canDraw,
    canPass,
    deal,
    ends,
    endsFor,
    legalPlays,
    newMatch,
    nextRound,
    other,
    play,
    tileKey,
    type Action,
    type Dealt,
    type Done,
    type End,
    type Match,
    type Seat,
    type Tile,
    type Variant,
  } from './game'
  import { createHistory } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import { linesFor } from './history'
  import type { Stat } from '../shared/hud/stat'
  import DominoTable from './DominoTable.svelte'
  import TileFace from './TileFace.svelte'
  import { numberName, show, speak } from './tiles'

  interface Props {
    /**
     * Deals each new round. Only the component test passes one, so it can
     * reach a particular position without relying on the shuffle.
     */
    dealer?: () => Dealt
    /** The coin and the computer's choices. Injectable for the same reason. */
    rng?: Rng
  }

  let { dealer = () => deal(), rng = Math.random }: Props = $props()

  /** How long the computer "thinks", so its move doesn't appear instantly. */
  const COMPUTER_DELAY_MS = 450

  const VARIANTS: readonly { id: Variant; label: string; blurb: string }[] = [
    {
      id: 'block',
      label: 'Block',
      blurb: "A player who can't play passes.",
    },
    {
      id: 'draw',
      label: 'Draw',
      blurb: "A player who can't play draws from the boneyard until they can.",
    },
  ]

  // The shared setup flow speaks in X and O. Dominoes has no marks, so here
  // X stands for "leads the first round": the toss winner who chooses to lead
  // takes X, and one who lets the other player lead takes O. Seat 0 is always
  // the toss's "first" role (Player 1, the human) and seat 1 its "second".

  /** `null` until chosen: the screen in front of the shared ones. */
  let variant = $state<Variant | null>(null)
  let setup = $state<Setup>({ ...EMPTY_SETUP })
  /** Set between calling the coin and acknowledging the result. */
  let pendingToss = $state<{ call: Coin; flip: Coin } | null>(null)

  // Raw, not deeply proxied: a match is immutable and replaced whole.
  let match = $state.raw<Match | null>(null)
  /** Hot-seat only: the tiles are hidden until the next player asks. */
  let covered = $state(false)
  /** The tile waiting for an end to be chosen, by key. */
  let selected = $state<string | null>(null)
  /** A one-off explanation, e.g. why a tile won't play. */
  let notice = $state<string | null>(null)

  /** The tile in the hand that holds the hand's single tab stop. */
  let focusIndex = $state(0)
  let tileButtons = $state<HTMLButtonElement[]>([])
  let leftEndButton = $state<HTMLButtonElement | null>(null)
  let uncoverButton = $state<HTMLButtonElement | null>(null)

  const step = $derived(variant === null ? 'variant' : stepFor(setup))
  const round = $derived(match?.round ?? null)
  const result = $derived(round?.result ?? null)
  const turn = $derived<Seat>(round?.turn ?? 0)
  const open = $derived(round ? ends(round) : null)

  function isComputer(seat: Seat): boolean {
    return setup.mode === 'pvc' && seat === 1
  }

  /** The human player, in Player vs Computer -- who the text says "you" to. */
  function isYou(seat: Seat): boolean {
    return setup.mode === 'pvc' && seat === 0
  }

  function name(seat: Seat): string {
    if (setup.mode === 'pvc') return seat === 0 ? 'You' : 'The computer'
    return roleLabel(setup.mode, seat === 0 ? 'first' : 'second')
  }

  /** `name` in the middle of a sentence. */
  function midName(seat: Seat): string {
    return setup.mode === 'pvc' ? name(seat).toLowerCase() : name(seat)
  }

  /** The verb to go with `name`: "You score", "Player 2 scores". */
  function verb(seat: Seat, plain: string, third: string): string {
    return isYou(seat) ? plain : third
  }

  function handLabel(seat: Seat): string {
    if (isYou(seat)) return 'Your tiles'
    return `${name(seat)}'s tiles`
  }

  const awaitingComputer = $derived(
    step === 'play' &&
      round !== null &&
      result === null &&
      isComputer(turn) &&
      !covered,
  )

  /** True when a human may act on the round right now. */
  const humanTurn = $derived(
    step === 'play' &&
      round !== null &&
      result === null &&
      !isComputer(turn) &&
      !covered,
  )

  /** Shown face up at the bottom: the human's, or the player to move. */
  const bottom = $derived<Seat>(
    setup.mode === 'pvc' || result !== null ? 0 : turn,
  )
  const top = $derived(other(bottom))

  const playable = $derived(
    new Set(
      round && humanTurn ? legalPlays(round).map((p) => tileKey(p.tile)) : [],
    ),
  )
  const selectedTile = $derived(
    selected === null || round === null
      ? null
      : (round.hands[turn].find((t) => tileKey(t) === selected) ?? null),
  )
  const selectedEnds = $derived<End[]>(
    selectedTile && round && humanTurn ? endsFor(round, selectedTile) : [],
  )
  const mayDraw = $derived(humanTurn && round !== null && canDraw(round))
  const mayPass = $derived(humanTurn && round !== null && canPass(round))

  const roundOver = $derived(result !== null && match?.winner === null)
  const matchOver = $derived(match !== null && match.winner !== null)

  const statusText = $derived.by(() => {
    if (!match || !round) return ''
    if (result) {
      let text: string
      if (result.reason === 'domino') {
        const w = result.winner!
        text = `${name(w)} ${verb(w, 'domino', 'dominoes')} and ${verb(w, 'score', 'scores')} ${result.points}.`
      } else {
        text = `Blocked: ${name(0)} ${verb(0, 'hold', 'holds')} ${result.pips[0]} pips, ${midName(1)} ${result.pips[1]}. `
        text +=
          result.winner === null
            ? 'A tie, so nobody scores.'
            : `${name(result.winner)} ${verb(result.winner, 'score', 'scores')} ${result.points}.`
      }
      return text
    }
    if (covered) return `Pass the device to ${name(turn)}.`
    if (notice) return notice
    if (isComputer(turn)) return "The computer's turn…"
    const who = isYou(turn) ? 'Your turn' : `${name(turn)}'s turn`
    if (!open) return `${who}: lead any tile.`
    if (legalPlays(round).length > 0) return `${who}: play a tile.`
    if (canDraw(round)) return `${who}: no tile fits, so draw.`
    return `${who}: no tile fits, so pass.`
  })

  function describe(done: Done | null): string {
    if (!done) return ''
    const who = name(done.seat)
    switch (done.kind) {
      case 'lead':
        return `${who} led ${show(done.tile)}.`
      case 'play':
        return `${who} played ${show(done.tile)} on the ${done.end} end.`
      case 'draw':
        // Only the drawer may know what they drew.
        return isYou(done.seat)
          ? `${who} drew ${show(done.tile)}.`
          : `${who} drew a tile.`
      case 'pass':
        return `${who} passed.`
    }
  }

  /**
   * The line under the table: the last action, or once the match is won, who
   * won it. The match result goes here rather than on the end of the status
   * line, where a blocked hand's pip counts plus the match result ran to a
   * third line and pushed the table down the moment the match ended.
   */
  const logText = $derived.by(() => {
    if (!match || !round) return ''
    if (match.winner !== null) {
      const w = match.winner
      return `${name(w)} ${verb(w, 'win', 'wins')} the match, ${match.scores[w]} to ${match.scores[other(w)]}!`
    }
    return describe(round.last)
  })

  /** Only whose turn it is, which the tiles already show. */
  const plainTurn = $derived(awaitingComputer && notice === null)

  const stats = $derived.by((): Stat[] => {
    if (!match || !round) return []
    const { scores } = match
    const toPlay = result === null ? round.turn : null
    return [
      ...([0, 1] as const).map((seat) => ({
        label: roleLabel(setup.mode, seat === 0 ? 'first' : 'second'),
        value: scores[seat],
        active: seat === toPlay,
        pulse: true,
      })),
      { label: 'Hand', value: match.roundNumber },
      {
        // The Block game deals from it once and never touches it again.
        label: round.variant === 'block' ? 'Unused tiles' : 'Boneyard',
        value: round.boneyard.length,
      },
    ]
  })

  function tileLabel(tile: Tile): string {
    let text = speak(tile)
    if (humanTurn && bottom === turn) {
      text += playable.has(tileKey(tile)) ? ', playable' : ', does not fit'
    }
    if (selected === tileKey(tile)) text += ', selected'
    return text
  }

  function endLabel(end: End): string {
    const side = end === 'left' ? 'Left' : 'Right'
    if (!open) return `${side} end, none yet`
    const value = numberName(open[end === 'left' ? 0 : 1])
    return selectedEnds.includes(end)
      ? `${side} end, showing ${value}, play the selected tile here`
      : `${side} end, showing ${value}`
  }

  // --- Setup ------------------------------------------------------------------

  function chooseVariant(id: Variant) {
    variant = id
  }

  function choose(mode: Mode) {
    setup = { ...setup, mode }
  }

  function chooseDifficulty(difficulty: Difficulty) {
    setup = { ...setup, difficulty }
  }

  function call(coin: Coin) {
    pendingToss = { call: coin, flip: flipCoin(rng) }
  }

  function acknowledgeToss() {
    if (!pendingToss) return
    const { call: c, flip } = pendingToss
    // The computer always chooses to lead, so that screen is skipped for it.
    const next = withToss(setup, c, flip, () => 'X')
    setup = next
    pendingToss = null
    if (next.startingMark !== null) startMatch()
  }

  function chooseLead(lead: boolean) {
    setup = { ...setup, startingMark: lead ? 'X' : 'O' }
    startMatch()
  }

  function goBack() {
    if (pendingToss) {
      pendingToss = null
      return
    }
    if (step === 'variant') {
      router.navigate('/menu')
      return
    }
    const previous = back(setup)
    if (previous === null) {
      variant = null
      return
    }
    setup = previous
  }

  // --- Play -------------------------------------------------------------------

  const history = createHistory()

  function freshRound() {
    covered = setup.mode === 'pvp'
    selected = null
    notice = null
    focusIndex = 0
  }

  function startMatch() {
    const firstLeader: Seat = roleOf(setup, 'X') === 'first' ? 0 : 1
    match = newMatch(variant ?? 'block', firstLeader, dealer())
    history.start()
    freshRound()
  }

  function apply(action: Action) {
    if (!match) return
    const before = match.round.turn
    const next = play(match, action)
    if (next === match) return
    match = next
    const names = [
      roleLabel(setup.mode, 'first'),
      roleLabel(setup.mode, 'second'),
    ] as const
    for (const { kind, text, speaker } of linesFor(next, names)) {
      history.add(kind, text, speaker)
    }
    selected = null
    notice = null
    // The turn has passed to the other player: hide both hands until they ask.
    if (
      setup.mode === 'pvp' &&
      next.round.result === null &&
      next.round.turn !== before
    ) {
      covered = true
    }
  }

  async function uncover() {
    covered = false
    await tick()
    tileButtons[focusIndex]?.focus()
  }

  async function chooseTile(tile: Tile, index: number) {
    focusIndex = index
    if (!humanTurn || !round || bottom !== turn) return
    const options = endsFor(round, tile)
    if (options.length === 0) {
      // Changes nothing but the note: a tile waiting for its end stays
      // selected.
      notice = `${show(tile)} doesn't match either open end.`
      return
    }
    if (options.length === 1) {
      apply({ kind: 'play', tile, end: options[0] })
      await tick()
      focusIndex = Math.min(focusIndex, Math.max(0, tileButtons.length - 1))
      if (!covered) tileButtons[focusIndex]?.focus()
      return
    }
    selected = tileKey(tile)
    notice = `${show(tile)} fits both ends: choose the left or right end.`
    await tick()
    leftEndButton?.focus()
  }

  async function chooseEnd(end: End) {
    if (!humanTurn || !selectedTile || !selectedEnds.includes(end)) return
    apply({ kind: 'play', tile: selectedTile, end })
    await tick()
    focusIndex = 0
    if (!covered) tileButtons[0]?.focus()
  }

  function draw() {
    if (mayDraw) apply({ kind: 'draw' })
  }

  function pass() {
    if (mayPass) apply({ kind: 'pass' })
  }

  async function nextHand() {
    if (!match || !roundOver) return
    match = nextRound(match, dealer())
    history.add('note', `Hand ${match.roundNumber}`)
    freshRound()
    await tick()
    if (covered) uncoverButton?.focus()
  }

  function playAgain() {
    // Same game, mode, difficulty and first leader -- a fresh match from 0-0.
    startMatch()
  }

  function onTileKeydown(event: KeyboardEvent) {
    const count = round?.hands[bottom].length ?? 0
    if (count === 0) return
    const moves: Record<string, number> = {
      ArrowLeft: focusIndex - 1,
      ArrowRight: focusIndex + 1,
      Home: 0,
      End: count - 1,
    }
    const target = moves[event.key]
    if (target === undefined) return
    event.preventDefault()
    focusIndex = Math.min(count - 1, Math.max(0, target))
    tileButtons[focusIndex]?.focus()
  }

  // Keep the tab stop on a tile that exists as the hand shrinks.
  $effect(() => {
    const size = round?.hands[bottom].length ?? 0
    if (focusIndex >= size) focusIndex = Math.max(0, size - 1)
  })

  // Drive the computer's turn, one action (lead, play, draw or pass) at a time.
  $effect(() => {
    if (!awaitingComputer || !match || !setup.difficulty) return
    const snapshot = match
    const difficulty = setup.difficulty
    const timer = setTimeout(() => {
      // Guard against the match having moved on while the timer was pending.
      if (match !== snapshot) return
      apply(chooseAction(snapshot.round, difficulty, rng))
    }, COMPUTER_DELAY_MS)
    return () => clearTimeout(timer)
  })

  const tossWinnerLabel = $derived(
    pendingToss
      ? roleLabel(setup.mode, tossWinner(pendingToss.call, pendingToss.flip))
      : '',
  )

  const leadChooserLabel = $derived(
    setup.call && setup.flip
      ? roleLabel(setup.mode, tossWinner(setup.call, setup.flip))
      : '',
  )
</script>

<div class="game">
  {#if step === 'variant'}
    <h2>Which game?</h2>
    <div class="choices">
      {#each VARIANTS as option (option.id)}
        <button
          class="wide"
          aria-label={option.label}
          aria-describedby={`dominoes-variant-${option.id}`}
          onclick={() => chooseVariant(option.id)}
        >
          <span class="level">{option.label}</span>
          <span class="blurb" id={`dominoes-variant-${option.id}`}
            >{option.blurb}</span
          >
        </button>
      {/each}
    </div>
  {:else if step === 'mode'}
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
          aria-describedby={`dominoes-level-${level.id}`}
          onclick={() => chooseDifficulty(level.id)}
        >
          <span class="level">{level.label}</span>
          <span class="blurb" id={`dominoes-level-${level.id}`}
            >{level.blurb}</span
          >
        </button>
      {/each}
    </div>
  {:else if step === 'toss'}
    <CoinToss
      toss={pendingToss}
      outcome={`${tossWinnerLabel} won the toss.`}
      oncall={call}
      oncontinue={acknowledgeToss}
    />
  {:else if step === 'mark'}
    <h2>{leadChooserLabel}, who leads the first hand?</h2>
    <div class="choices">
      <button onclick={() => chooseLead(true)}>Lead the first hand</button>
      <button onclick={() => chooseLead(false)}
        >Let the other player lead</button
      >
    </div>
  {:else if match && round}
    <!-- Snippets are closures, so the null check above has to be kept in a
         constant to reach inside them. -->
    {@const current = round}
    {@const target = match.target}
    <HudLayout {stats} {history} shortBoard boardWidth="min(90vw, 55vh, 420px)">
      {#snippet above()}
        <p class="status" aria-live="polite">
          <span class:sr-only={plainTurn}>{statusText}</span>
        </p>
      {/snippet}
      {#snippet surface()}
        <p class="caption">
          <!-- No ", face down" here: the backs show it, the row's spoken name
           says it, and the line was cut off at 400px with it. -->
          {handLabel(top)}: {current.hands[top].length} · first to {target}
        </p>
        <div
          class="opponent"
          role="group"
          aria-label={result
            ? `${handLabel(top)}: ${current.hands[top].map(speak).join(', ') || 'none'}`
            : `${handLabel(top)}: ${current.hands[top].length}, face down`}
        >
          {#each current.hands[top] as tile (tileKey(tile))}
            {#if result}
              <span class="tile upright small">
                <TileFace a={tile[0]} b={tile[1]} />
              </span>
            {:else}
              <span class="tile upright small facedown" aria-hidden="true"
              ></span>
            {/if}
          {/each}
        </div>

        <DominoTable line={current.line} laidLeft={current.laidLeft} />
      {/snippet}
      {#snippet below()}
        <!-- No caption over your own row: it cost a line the 400x600 minimum
         doesn't have, the tiles show their own count, and the status line
         already says whose turn (and so whose tiles) it is. -->
        <p class="caption log" aria-live="polite">{logText}</p>

        {#if covered}
          <div class="hand cover">
            <button class="uncover" bind:this={uncoverButton} onclick={uncover}>
              Show {name(turn)}'s tiles
            </button>
          </div>
        {:else}
          <div class="hand" role="group" aria-label={handLabel(bottom)}>
            {#each current.hands[bottom] as tile, index (tileKey(tile))}
              {@const key = tileKey(tile)}
              <button
                class="tile upright mine"
                class:playable={humanTurn &&
                  bottom === turn &&
                  playable.has(key)}
                class:nofit={humanTurn && bottom === turn && !playable.has(key)}
                class:selected={selected === key}
                aria-label={tileLabel(tile)}
                aria-pressed={selected === key}
                tabindex={index === focusIndex ? 0 : -1}
                bind:this={tileButtons[index]}
                onclick={() => chooseTile(tile, index)}
                onkeydown={onTileKeydown}
              >
                <TileFace a={tile[0]} b={tile[1]} />
              </button>
            {/each}
          </div>
        {/if}

        <!-- One reserved slot, shared by the in-hand controls and the end-of-hand
         buttons, which are never needed at the same moment. Every group is
         always rendered and only hidden, so nothing moves when a hand ends;
         `inert` keeps the hidden buttons out of the focus order. -->
        <div class="controls">
          <div
            class="choices row"
            class:hidden={result !== null}
            inert={result !== null}
          >
            <button
              class="end"
              bind:this={leftEndButton}
              disabled={!selectedEnds.includes('left')}
              aria-label={endLabel('left')}
              onclick={() => chooseEnd('left')}
            >
              ◀ {selectedEnds.includes('left')
                ? 'Play here'
                : open
                  ? open[0]
                  : '–'}
            </button>
            <button disabled={!mayDraw} onclick={draw}>Draw</button>
            <button disabled={!mayPass} onclick={pass}>Pass</button>
            <button
              class="end"
              disabled={!selectedEnds.includes('right')}
              aria-label={endLabel('right')}
              onclick={() => chooseEnd('right')}
            >
              {selectedEnds.includes('right')
                ? 'Play here'
                : open
                  ? open[1]
                  : '–'} ▶
            </button>
          </div>
          <div
            class="choices row endgame"
            class:hidden={!roundOver}
            inert={!roundOver}
          >
            <button onclick={nextHand}>Next Hand</button>
          </div>
          <div
            class="choices row endgame"
            class:hidden={!matchOver}
            inert={!matchOver}
          >
            <button onclick={playAgain}>Play Again</button>
            <button onclick={() => router.navigate('/menu')}
              >Back to Menu</button
            >
          </div>
        </div>
      {/snippet}
    </HudLayout>
  {/if}

  {#if step !== 'play'}
    <button class="back" onclick={goBack}>Back</button>
  {/if}
</div>

<style>
  /* As in the other games: the pre-game screens are shell chrome, so their
     buttons stay on the shell tokens; the table and tiles are the game's own
     and draw from the --game-* set. */
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Tight: the Play screen has to fit the 400x600 minimum. */
    gap: 4px;
    --hud-gap: 4px;
    width: 100%;
    color: var(--game-text);
    /* The shared board rule. The table takes the width and two thirds of it
       in height; the rest of the window is needed for the two hands. */
    --board: min(90vw, 55vh, 420px);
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
    min-height: 44px;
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
    flex: 1 1 0;
    min-width: 0;
    padding: 8px;
    font-size: 1rem;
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
    border-style: dashed;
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

  .status {
    margin: 0;
    width: var(--board);
    min-height: 2.6em;
    font-size: 1rem;
    line-height: 1.3;
    text-align: center;
  }

  .caption {
    margin: 0;
    width: var(--board);
    min-height: 1.3em;
    font-size: 0.875rem;
    color: var(--text-muted);
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* --- Tiles ---------------------------------------------------------------- */

  .tile {
    display: grid;
    box-sizing: border-box;
    border: 2px solid var(--game-grid);
    border-radius: 6px;
    background: var(--game-bg);
    color: var(--game-text);
    padding: 0;
    min-width: 0;
    min-height: 0;
  }

  .tile.upright {
    grid-template-columns: 1fr;
    grid-template-rows: 1fr 1fr;
  }

  /* --- The opponent's row ----------------------------------------------- */

  .opponent {
    display: flex;
    gap: 3px;
    justify-content: center;
    width: var(--board);
    height: 22px;
    overflow: hidden;
  }

  .tile.small {
    flex: none;
    width: 12px;
    height: 22px;
    border-width: 1px;
    border-radius: 3px;
  }

  /* The halves' padding, which TileFace reads. */
  .tile.small {
    --half-pad: 8%;
  }

  /* Not `.back`: that is the Back button's class, and its padding made every
     face-down tile 32px wide instead of 12. */
  .tile.facedown {
    background: color-mix(in srgb, var(--game-grid) 70%, var(--game-bg));
  }

  /* --- The player's hand ------------------------------------------------- */

  .hand {
    display: flex;
    gap: 6px;
    align-items: center;
    width: var(--board);
    /* Room for a lifted tile above and a lowered one below; a long hand
       scrolls sideways within the row rather than wrapping. */
    height: calc(var(--hand-tile) + 20px);
    --hand-tile: clamp(64px, 8vh, 72px);
    padding: 0 4px;
    box-sizing: border-box;
    overflow-x: auto;
    overflow-y: hidden;
  }

  /* `safe` would be the idiom, but the minifier drops it -- auto margins on
     the ends keep a short hand centred and a long one scrollable. */
  .hand > :first-child {
    margin-left: auto;
  }

  .hand > :last-child {
    margin-right: auto;
  }

  .tile.mine {
    flex: none;
    height: var(--hand-tile);
    aspect-ratio: 9 / 16;
    cursor: pointer;
    transition: transform 120ms ease;
  }

  /* Playable, unplayable and selected differ in shape and position, never in
     colour alone: raised with a solid border, lowered with a dashed one, and
     lifted further with a double outline. */
  .tile.mine.playable {
    transform: translateY(-6px);
    border-style: solid;
  }

  .tile.mine.nofit {
    transform: translateY(5px);
    border-style: dashed;
    color: var(--text-muted);
  }

  .tile.mine.selected {
    transform: translateY(-10px);
    border: 5px double var(--game-win-highlight);
  }

  .tile.mine:focus-visible {
    outline: 3px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .cover {
    justify-content: center;
  }

  .uncover {
    min-height: 44px;
    padding: 8px 16px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1rem;
    cursor: pointer;
  }

  .uncover:hover {
    background: var(--btn-hover);
  }

  /* --- Controls ------------------------------------------------------------ */

  .controls {
    display: grid;
    grid-template-columns: 1fr;
    grid-template-rows: auto;
    width: var(--board);
  }

  /* Every group sits in the same cell, so they share one reserved height. */
  .controls > * {
    grid-area: 1 / 1;
    max-width: none;
    min-width: 0;
    min-height: 0;
  }

  .controls .hidden {
    visibility: hidden;
  }

  /* The ends get the room: "Play here" is longer than Draw or Pass. */
  .choices.row .end {
    flex-grow: 1.6;
    white-space: nowrap;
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
    .tile.mine,
    .choices button {
      transition: none;
    }
  }
</style>
