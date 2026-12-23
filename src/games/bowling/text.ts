import { FRAMES, outcome, type FrameScore, type Game } from './game'
import type { PinId } from './lane'
import type { Lane } from './turn'
import type { AimStyle } from './setup'

/**
 * Everything the game says in words: the status line, the readout and the
 * score sheet's spoken labels. The status changes only when the phase does,
 * never per tick, so a screen reader hears each result once.
 */

export function listPins(ids: readonly PinId[]): string {
  return [...ids].sort((a, b) => a - b).join(', ')
}

/** "frame 3, ball 2", or "frame 10, ball 3 of the tenth". */
export function ballLabel(frame: number, ball: number): string {
  const tenth = frame === FRAMES - 1 ? ' of the tenth' : ''
  return `frame ${frame + 1}, ball ${ball + 1}${tenth}`
}

function resultText(lane: Lane): string {
  const d = lane.last!
  const who = lane.game.bowlers[d.bowler].name
  let text: string
  if (d.strike) text = 'Strike! All ten pins.'
  else if (d.spare) text = `Spare! Cleared the last ${d.count}.`
  else if (d.count === 0)
    text = d.gutter ? 'Gutter ball. No pins.' : 'Missed. No pins.'
  else {
    const pins = d.count === 1 ? 'pin' : 'pins'
    const split = d.split ? ' (split)' : ''
    text = `${d.count} ${pins}. Standing: ${listPins(d.leave)}${split}.`
  }
  return `${who}: ${text}`
}

export function finalText(game: Game): string {
  const result = outcome(game)
  const name = (i: number) => game.bowlers[i].name
  switch (result.kind) {
    case 'solo':
      return `Game over. Final score ${result.total}.`
    case 'won':
      return `Game over. ${name(result.winner)} wins with ${result.total}.`
    case 'tie':
      return `Game over. Tie at ${result.total} between ${result.winners.map(name).join(' and ')}.`
  }
}

export function statusText(lane: Lane, style: AimStyle): string {
  const { game } = lane
  const who = game.bowlers[game.current].name
  const ball = ballLabel(game.frame, game.ball)
  switch (lane.phase) {
    case 'position':
      return style === 'step'
        ? `${who}: ${ball}. Line up, aim, then Roll.`
        : `${who}: ${ball}. Line up, then press Roll to start aiming.`
    case 'aiming':
      return `${who}: aiming. Press Release to let go.`
    case 'thinking':
    case 'computer':
      return `${who} is lining up (${ball}).`
    case 'rolling':
      return `${who}: rolling.`
    case 'result':
      return resultText(lane)
    case 'over':
      return finalText(game)
  }
}

function side(n: number, unit: 'boards' | 'degrees'): string {
  if (Math.abs(n) < 1e-9) return unit === 'boards' ? 'centre' : 'straight'
  const size = Math.abs(n)
  const label =
    unit === 'degrees'
      ? `${size}°`
      : `${size} ${size === 1 ? 'board' : 'boards'}`
  return `${label} ${n < 0 ? 'left' : 'right'}`
}

/** "Start: 3 boards right · Aim: 0.5° left". */
export function readout(board: number, angle: number): string {
  const aim = Math.round(angle * 10) / 10
  return `Start: ${side(board, 'boards')} · Aim: ${side(aim, 'degrees')}`
}

/** Once the ball has gone, only where it was released from matters. */
export function releasedText(board: number): string {
  return `Released from ${side(board, 'boards')}.`
}

/** "Standing: 7, 10", for a screen that counts them elsewhere. */
export function standingList(ids: readonly PinId[]): string {
  return `Standing: ${ids.length ? listPins(ids) : 'none'}`
}

export function standingText(ids: readonly PinId[]): string {
  return `${standingList(ids)} (${ids.length} of 10)`
}

/** The words a screen reader hears for one frame box. */
export function frameLabel(index: number, frame: FrameScore): string {
  const marks = frame.marks.map((m) => m.text).join(' ') || 'not bowled'
  const split = frame.marks.some((m) => m.split) ? ', split' : ''
  const total = frame.total === null ? '' : `, total ${frame.total}`
  return `Frame ${index + 1}: ${marks}${split}${total}`
}
