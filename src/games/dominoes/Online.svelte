<!--
  Dominoes' online screen. It holds no game state of its own: everything comes
  from the host's view, which carries only your own tiles, and every click is
  a request the host may refuse.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import DominoTable from './DominoTable.svelte'
  import { sameTile, tileKey, type End, type Seat, type Tile } from './game'
  import type { DominoesView } from './net'
  import TileFace from './TileFace.svelte'
  import { numberName, show, speak } from './tiles'

  let { view, you, players, act }: OnlineProps<DominoesView> = $props()

  /** The tile waiting for an end to be chosen, by key. */
  let selected = $state<string | null>(null)
  let notice = $state<string | null>(null)

  // A fresh view means the table moved: forget any half-made choice.
  $effect(() => {
    void view
    selected = null
    notice = null
  })

  const seat = $derived<Seat | null>(you === 0 || you === 1 ? you : null)
  /** At the bottom: you, or player 1 for a watcher. */
  const bottom = $derived<Seat>(seat ?? 0)
  const top = $derived<Seat>(bottom === 0 ? 1 : 0)
  const result = $derived(view.result)
  const matchOver = $derived(view.winner !== null)
  const roundOver = $derived(result !== null && !matchOver)
  const moves = $derived(view.moves)
  const myTurn = $derived(moves !== null)
  const open = $derived(
    view.line.length === 0
      ? null
      : ([view.line[0].left, view.line[view.line.length - 1].right] as const),
  )

  const nameOf = (player: number) =>
    player === you ? 'You' : (players[player]?.name ?? `Player ${player + 1}`)
  const verb = (player: number, plain: string, third: string) =>
    player === you ? plain : third

  const playable = $derived(
    new Set(moves ? moves.plays.map((p) => tileKey(p.tile)) : []),
  )
  const selectedEnds = $derived<End[]>(
    moves && selected
      ? moves.plays
          .filter((p) => tileKey(p.tile) === selected)
          .map((p) => p.end)
      : [],
  )

  const statusText = $derived.by(() => {
    if (result) {
      if (result.reason === 'domino') {
        const w = result.winner!
        return `${nameOf(w)} ${verb(w, 'domino', 'dominoes')} and ${verb(w, 'score', 'scores')} ${result.points}.`
      }
      const tail =
        result.winner === null
          ? 'A tie, so nobody scores.'
          : `${nameOf(result.winner)} ${verb(result.winner, 'score', 'scores')} ${result.points}.`
      return `Blocked: ${nameOf(0)} ${result.pips[0]} pips, ${nameOf(1)} ${result.pips[1]}. ${tail}`
    }
    if (notice) return notice
    if (!moves) return `${nameOf(view.turn)}'s turn…`
    if (!open) return 'Your turn: lead any tile.'
    if (moves.plays.length > 0) return 'Your turn: play a tile.'
    if (moves.draw) return 'Your turn: no tile fits, so draw.'
    return 'Your turn: no tile fits, so pass.'
  })

  const logText = $derived.by(() => {
    if (view.winner !== null) {
      const w = view.winner
      const l = w === 0 ? 1 : 0
      return `${nameOf(w)} ${verb(w, 'win', 'wins')} the match, ${view.scores[w]} to ${view.scores[l]}!`
    }
    const done = view.last
    if (!done) return ''
    const who = nameOf(done.seat)
    switch (done.kind) {
      case 'lead':
        return `${who} led ${show(done.tile)}.`
      case 'play':
        return `${who} played ${show(done.tile)} on the ${done.end} end.`
      case 'draw':
        return done.tile
          ? `${who} drew ${show(done.tile)}.`
          : `${who} drew a tile.`
      case 'pass':
        return `${who} passed.`
    }
    return ''
  })

  const scoreText = $derived(
    `Hand ${view.roundNumber}, first to ${view.target}. ${nameOf(0)}: ${view.scores[0]}, ${nameOf(1)}: ${view.scores[1]}`,
  )

  const boneyardText = $derived(
    view.variant === 'block'
      ? `Boneyard: ${view.boneyard}, not used`
      : `Boneyard: ${view.boneyard}`,
  )

  const handLabel = (player: Seat) =>
    player === you ? 'Your tiles' : `${nameOf(player)}'s tiles`

  /** What the bottom row holds face up: your tiles, or both at hand's end. */
  const bottomTiles = $derived<readonly Tile[] | null>(
    view.shown ? view.shown[bottom] : view.hand,
  )

  function tileLabel(tile: Tile): string {
    let text = speak(tile)
    if (myTurn) {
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

  function chooseTile(tile: Tile) {
    if (!moves) return
    const ends = moves.plays
      .filter((p) => sameTile(p.tile, tile))
      .map((p) => p.end)
    if (ends.length === 0) {
      notice = `${show(tile)} doesn't match either open end.`
      return
    }
    if (ends.length === 1) {
      act({ type: 'play', tile, end: ends[0] })
      return
    }
    selected = tileKey(tile)
    notice = `${show(tile)} fits both ends: choose the left or right end.`
  }

  function chooseEnd(end: End) {
    if (!moves || !selected || !selectedEnds.includes(end)) return
    const play = moves.plays.find((p) => tileKey(p.tile) === selected)
    if (play) act({ type: 'play', tile: play.tile, end })
  }
</script>

<div class="game">
  <p class="status" aria-live="polite">{statusText}</p>
  <p class="caption">{scoreText}</p>

  <p class="caption">
    {handLabel(top)}: {view.counts[top]} · {boneyardText}
  </p>
  <div
    class="opponent"
    role="group"
    aria-label={view.shown
      ? `${handLabel(top)}: ${view.shown[top].map(speak).join(', ') || 'none'}`
      : `${handLabel(top)}: ${view.counts[top]}, face down`}
  >
    {#if view.shown}
      {#each view.shown[top] as tile (tileKey(tile))}
        <span class="tile upright small">
          <TileFace a={tile[0]} b={tile[1]} />
        </span>
      {/each}
    {:else}
      {#each { length: view.counts[top] }, i (i)}
        <span class="tile upright small facedown" aria-hidden="true"></span>
      {/each}
    {/if}
  </div>

  <DominoTable line={view.line} laidLeft={view.laidLeft} />

  <p class="caption log" aria-live="polite">{logText}</p>

  {#if bottomTiles}
    <div class="hand" role="group" aria-label={handLabel(bottom)}>
      {#each bottomTiles as tile (tileKey(tile))}
        {@const key = tileKey(tile)}
        <button
          class="tile upright mine"
          class:playable={myTurn && playable.has(key)}
          class:nofit={myTurn && !playable.has(key)}
          class:selected={selected === key}
          aria-label={tileLabel(tile)}
          aria-pressed={selected === key}
          disabled={!myTurn}
          onclick={() => chooseTile(tile)}
        >
          <TileFace a={tile[0]} b={tile[1]} />
        </button>
      {/each}
    </div>
  {:else}
    <div
      class="hand"
      role="group"
      aria-label={`${handLabel(bottom)}: ${view.counts[bottom]}, face down`}
    >
      {#each { length: view.counts[bottom] }, i (i)}
        <span class="tile upright mine facedown" aria-hidden="true"></span>
      {/each}
    </div>
  {/if}

  <!-- One reserved slot for the in-hand controls and the end-of-hand buttons,
       each always rendered and only hidden, so nothing moves when a hand
       ends. -->
  <div class="controls">
    <div
      class="choices row"
      class:hidden={result !== null || you === null}
      inert={result !== null || you === null}
    >
      <button
        class="end"
        disabled={!selectedEnds.includes('left')}
        aria-label={endLabel('left')}
        onclick={() => chooseEnd('left')}
      >
        ◀ {selectedEnds.includes('left') ? 'Play here' : open ? open[0] : '–'}
      </button>
      <button disabled={!moves?.draw} onclick={() => act({ type: 'draw' })}
        >Draw</button
      >
      <button disabled={!moves?.pass} onclick={() => act({ type: 'pass' })}
        >Pass</button
      >
      <button
        class="end"
        disabled={!selectedEnds.includes('right')}
        aria-label={endLabel('right')}
        onclick={() => chooseEnd('right')}
      >
        {selectedEnds.includes('right') ? 'Play here' : open ? open[1] : '–'} ▶
      </button>
    </div>
    <div
      class="choices row"
      class:hidden={!roundOver || you === null}
      inert={!roundOver || you === null}
    >
      <button onclick={() => act({ type: 'next' })}>Next Hand</button>
    </div>
    <div
      class="choices row"
      class:hidden={!matchOver || you === null}
      inert={!matchOver || you === null}
    >
      <button onclick={() => act({ type: 'again' })}>Play Again</button>
    </div>
  </div>
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    width: 100%;
    color: var(--game-text);
    --board: min(90vw, 55vh, 420px);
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
    --half-pad: 8%;
  }

  .tile.facedown {
    background: color-mix(in srgb, var(--game-grid) 70%, var(--game-bg));
  }

  .hand {
    display: flex;
    gap: 6px;
    align-items: center;
    width: var(--board);
    height: calc(var(--hand-tile) + 20px);
    --hand-tile: clamp(64px, 8vh, 72px);
    padding: 0 4px;
    box-sizing: border-box;
    overflow-x: auto;
    overflow-y: hidden;
  }

  /* Auto margins keep a short hand centred and a long one scrollable. */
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
    transition: transform 120ms ease;
  }

  button.tile.mine {
    cursor: pointer;
  }

  button.tile.mine:disabled {
    cursor: default;
  }

  /* Shape and position as well as colour, as at one device. */
  .tile.mine.playable {
    transform: translateY(-6px);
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

  .controls {
    display: grid;
    grid-template-columns: 1fr;
    grid-template-rows: auto;
    width: var(--board);
  }

  .controls > * {
    grid-area: 1 / 1;
    min-width: 0;
    min-height: 0;
  }

  .choices {
    display: flex;
    justify-content: center;
    gap: 8px;
  }

  .choices button {
    flex: 1 1 0;
    min-width: 0;
    min-height: 44px;
    padding: 8px;
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: 1rem;
    cursor: pointer;
    transition: background-color 120ms ease;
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

  .choices .end {
    flex-grow: 1.6;
    white-space: nowrap;
  }

  .hidden {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .tile.mine,
    .choices button {
      transition: none;
    }
  }
</style>
