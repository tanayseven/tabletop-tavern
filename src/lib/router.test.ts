import { describe, expect, it } from 'vitest'
import { parseHash } from './router.svelte'

describe('parseHash', () => {
  it('treats an empty or root hash as the splash screen', () => {
    // All four are what a browser actually reports for "no route yet".
    expect(parseHash('')).toEqual({ name: 'splash' })
    expect(parseHash('#')).toEqual({ name: 'splash' })
    expect(parseHash('#/')).toEqual({ name: 'splash' })
    expect(parseHash('#//')).toEqual({ name: 'splash' })
  })

  it('parses the menu', () => {
    expect(parseHash('#/menu')).toEqual({ name: 'menu' })
    expect(parseHash('#/menu/')).toEqual({ name: 'menu' })
  })

  it('parses a game id', () => {
    expect(parseHash('#/game/tic-tac-toe')).toEqual({
      name: 'game',
      id: 'tic-tac-toe',
    })
  })

  it('sends a renamed game’s old id to its new one', () => {
    expect(parseHash('#/game/blackjack')).toEqual({
      name: 'game',
      id: 'twenty-one',
    })
  })

  it('ignores a query string', () => {
    expect(parseHash('#/game/chess?debug=1')).toEqual({
      name: 'game',
      id: 'chess',
    })
  })

  it('parses the online start screen and room links', () => {
    expect(parseHash('#/online')).toEqual({
      name: 'online',
      code: null,
      invite: null,
      game: null,
    })
    expect(parseHash('#/online/ABCDEF')).toEqual({
      name: 'online',
      code: 'ABCDEF',
      invite: null,
      game: null,
    })
    // A room code read out loud gets typed in whatever case.
    expect(parseHash('#/online/abcdef/')).toEqual({
      name: 'online',
      code: 'ABCDEF',
      invite: null,
      game: null,
    })
    // The invite itself keeps its case.
    expect(parseHash('#/online/abcdef/aB-9_x')).toEqual({
      name: 'online',
      code: 'ABCDEF',
      invite: 'aB-9_x',
      game: null,
    })
    expect(parseHash('#/online/ABCDEF/a=b')).toEqual({ name: 'menu' })
    expect(parseHash('#/online/ABC')).toEqual({ name: 'menu' })
    expect(parseHash('#/online/ABCDE1')).toEqual({ name: 'menu' })
  })

  it('reads the game to host from the online start screen', () => {
    expect(parseHash('#/online?game=chess')).toEqual({
      name: 'online',
      code: null,
      invite: null,
      game: 'chess',
    })
    // Anything that couldn't be a game id is dropped, not passed on.
    expect(parseHash('#/online?game=Bad_Id')).toMatchObject({ game: null })
    // Room links never carry one: the host has already chosen.
    expect(parseHash('#/online/ABCDEF?game=chess')).toMatchObject({
      game: null,
    })
  })

  it('parses the privacy policy', () => {
    expect(parseHash('#/privacy')).toEqual({ name: 'privacy' })
  })

  it('falls back to the menu rather than erroring', () => {
    // A stale bookmark or a hand-typed URL should still land somewhere useful.
    expect(parseHash('#/nope')).toEqual({ name: 'menu' })
    expect(parseHash('#/game/')).toEqual({ name: 'menu' })
    expect(parseHash('#/game/Bad_Id')).toEqual({ name: 'menu' })
    expect(parseHash('#/game/a/b')).toEqual({ name: 'menu' })
  })
})
