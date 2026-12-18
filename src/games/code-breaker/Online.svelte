<!--
  Code Breaker's online screen: your board in a race, the shared one in
  co-op, or the leader's when watching. The row being entered lives here, on
  this device; Submit sends the whole guess to the host, which scores it.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import CodeBoard from './CodeBoard.svelte'
  import type { Colour } from './code'
  import {
    canSubmit,
    colourForKey,
    deleteLast,
    describeRow,
    emptySlot,
    isOver,
    press,
    statusText,
    type Game,
    type Slot,
  } from './game'
  import { boardGame, type BoardView } from './net'

  let { view, you, players, act }: OnlineProps<SoloView<BoardView>> = $props()

  const board = $derived(view.board)

  /** The row being entered, and which guess it is for. */
  let draft = $state<Slot[]>([])
  let draftFor = $state(-1)

  const current = $derived(
    draftFor === board.rows.length && draft.length === board.preset.pegs
      ? draft
      : Array<Slot>(board.preset.pegs).fill(null),
  )
  const game = $derived(boardGame(board, current))
  const over = $derived(isOver(game))
  const locked = $derived(you === null || over)

  const status = $derived.by(() => {
    if (you === null && !over) {
      return `Guess ${game.rows.length + 1} of ${game.preset.guesses}`
    }
    if (view.mode === 'race' && over && !view.over) {
      return `${statusText(game)} Waiting for the others…`
    }
    return statusText(game)
  })

  /** Read out once per submitted guess, separately from the status line. */
  const announcement = $derived.by(() => {
    const last = game.rows.at(-1)
    return last ? describeRow(last, game.rows.length) : ''
  })

  function edit(next: Game) {
    draft = [...next.current]
    draftFor = board.rows.length
  }

  function pick(colour: Colour) {
    if (!locked) edit(press(game, colour))
  }

  function remove() {
    if (!locked) edit(deleteLast(game))
  }

  function clearSlot(index: number) {
    if (!locked) edit(emptySlot(game, index))
  }

  function send() {
    if (locked || !canSubmit(game)) return
    act({ type: 'guess', guess: [...game.current] })
  }

  function onkeydown(event: KeyboardEvent) {
    if (locked || event.ctrlKey || event.metaKey || event.altKey) return

    const colour = colourForKey(game, event.key)
    if (colour !== null) {
      pick(colour)
      return
    }

    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      remove()
      return
    }

    if (event.key === 'Enter') {
      // A focused button already turns Enter into its own click.
      if (event.target instanceof HTMLButtonElement) return
      event.preventDefault()
      send()
    }
  }
</script>

<svelte:window {onkeydown} />

<div class="game">
  <p class="status" aria-live="polite">{status}</p>
  <p class="sr-only" aria-live="polite">{announcement}</p>

  <CodeBoard
    {game}
    {locked}
    onpick={pick}
    onremove={remove}
    onclear={clearSlot}
    onsend={send}
  />

  <SoloStandings {view} {players} {you} />
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--gap-grid);
    width: 100%;
    color: var(--game-text);
  }

  .status {
    margin: 0;
    font-size: var(--fs-button);
    min-height: 1.3em;
    text-align: center;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }
</style>
