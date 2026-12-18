<!--
  Five-Letter Word Guess online, in race or co-op. The row being typed lives
  here, on each player's own screen; only a whole guess goes to the host,
  which may still refuse it. In co-op everyone types their own row onto the
  one shared board.
-->
<script lang="ts">
  import type { OnlineProps } from '../../lib/net/protocol'
  import type { SoloView } from '../../lib/net/solo'
  import SoloStandings from '../shared/SoloStandings.svelte'
  import Board from './Board.svelte'
  import { isOver, letterForKey, statusText, WORD_LENGTH } from './game'
  import { keyForEvent } from './keys'
  import { gameFromView, refusalFor, type BoardView } from './net'

  let { view, you, players, act }: OnlineProps<SoloView<BoardView>> = $props()

  let typed = $state('')
  let refusal = $state<string | null>(null)

  const board = $derived(view.board)
  const game = $derived(gameFromView(board, typed, refusal))
  const over = $derived(isOver(game))
  /** Watching, or this board is done: nothing to type. */
  const locked = $derived(you === null || over)

  // A guess landing on the board, from you or (in co-op) anyone else, starts
  // a fresh row.
  let guessCount = 0
  $effect.pre(() => {
    const count = board.guesses.length
    if (count !== guessCount) {
      guessCount = count
      typed = ''
      refusal = null
    }
  })

  /** As at one device: two Enters on one refusal re-announce it. */
  let hush = $state(false)
  let hushTimer: ReturnType<typeof setTimeout> | undefined
  $effect(() => () => clearTimeout(hushTimer))

  function press(key: string) {
    if (locked) return
    if (key === 'enter') {
      const why = refusalFor(board, typed)
      if (why) {
        if (why === refusal) {
          clearTimeout(hushTimer)
          hush = true
          hushTimer = setTimeout(() => (hush = false), 100)
        }
        refusal = why
        return
      }
      act({ type: 'guess', word: typed })
      return
    }
    refusal = null
    if (key === 'back') typed = typed.slice(0, -1)
    else {
      const letter = letterForKey(key)
      if (letter && typed.length < WORD_LENGTH) typed += letter
    }
  }

  function onkeydown(event: KeyboardEvent) {
    if (locked) return
    const key = keyForEvent(event)
    if (key) press(key)
  }

  const status = $derived(statusText(game))
</script>

<svelte:window {onkeydown} />

<div class="game">
  <SoloStandings {view} {players} {you} />
  <Board {game} status={hush ? '' : status} onpress={press} {locked} />
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 100%;
    color: var(--game-text);
  }
</style>
