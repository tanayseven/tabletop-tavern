import { describe, expect, it } from 'vitest'
import { dealOf, newMatch, parseTile, play, type Match } from './game'
import { linesFor } from './history'

const NAMES = ['Player', 'Computer'] as const
const said = (match: Match) =>
  linesFor(match, NAMES).map(({ kind, text, speaker }) =>
    speaker ? `${speaker.name}/${speaker.side}: ${text}` : `${kind}: ${text}`,
  )
const lay = (match: Match, tile: string, end: 'left' | 'right' = 'right') =>
  play(match, { kind: 'play', tile: parseTile(tile), end })

describe('Dominoes history', () => {
  it('names tiles played and never a tile drawn', () => {
    let match = newMatch(
      'draw',
      0,
      dealOf(['6-4', '1-1'], ['2-2', '3-3'], ['6-5', '4-2']),
    )
    expect(said(match)).toEqual([])
    match = lay(match, '6-4')
    expect(said(match)).toEqual(['Player/left: Led 6–4'])
    match = play(match, { kind: 'draw' })
    expect(said(match)).toEqual(['Computer/right: Drew a tile'])
    match = lay(match, '6-5', 'left')
    expect(said(match)).toEqual(['Computer/right: 6–5 on the left end'])
  })

  it('logs a pass, a blocked hand and a match', () => {
    let match = newMatch('block', 0, dealOf(['6-4', '1-1'], ['2-2']))
    match = play(lay(match, '6-4'), { kind: 'pass' })
    expect(said(match)).toEqual(['Computer/right: Passed'])
    expect(said(play(match, { kind: 'pass' }))).toEqual([
      'Player/left: Passed',
      'result: Blocked, 2 pips to 4: Player scores 4',
    ])
    const out = lay(newMatch('block', 0, dealOf(['6-4'], ['2-2']), 4), '6-4')
    expect(said(out)).toEqual([
      'Player/left: Led 6–4',
      'result: Player dominoes and scores 4',
      'result: Player wins the match, 4 to 0',
    ])
  })
})
