import { describe, expect, it } from 'vitest'
import {
  bounceCount,
  computerControl,
  DIFFICULTIES,
  fold,
  FRESH_MIND,
  LEVELS,
  type Difficulty,
  type Mind,
} from './ai'
import {
  CENTRE_Y,
  DRAG_MAX_SPEED,
  DT,
  GOAL_LEFT,
  GOAL_RIGHT,
  IDLE,
  LENGTH,
  MALLET_RADIUS,
  newGame,
  position,
  PUCK_MAX_SPEED,
  step,
  TICKS_PER_SECOND,
  WIDTH,
  type Control,
  type Game,
  type GameEvent,
  type Side,
} from './game'

/** A small seeded generator, so every run replays exactly. */
function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const LEVEL_IDS = DIFFICULTIES.map((d) => d.id)

interface Seat {
  level: Difficulty | null
  mind: Mind
}

/**
 * Plays `ticks` ticks with the computer on each side given a level, and a
 * still human (or the supplied control) on a side given `null`.
 */
function play(
  start: Game,
  levels: readonly [Difficulty | null, Difficulty | null],
  ticks: number,
  opts: {
    seed?: number
    human?: (g: Game) => Control
    stopWhen?: (g: Game, events: readonly GameEvent[]) => boolean
    each?: (before: Game, after: Game, controls: [Control, Control]) => void
  } = {},
) {
  const rng = seeded(opts.seed ?? 7)
  const seats: [Seat, Seat] = [
    { level: levels[0], mind: FRESH_MIND },
    { level: levels[1], mind: FRESH_MIND },
  ]
  const events: GameEvent[] = []
  let g = start
  for (let i = 0; i < ticks; i++) {
    const controls = seats.map((seat, side) => {
      if (seat.level === null) return opts.human?.(g) ?? IDLE
      const r = computerControl(g, side as Side, seat.level, seat.mind, rng)
      seat.mind = r.mind
      return r.control
    }) as [Control, Control]
    const r = step(g, controls)
    opts.each?.(g, r.game, controls)
    g = r.game
    events.push(...r.events)
    if (opts.stopWhen?.(g, r.events)) return { game: g, events, ticks: i + 1 }
  }
  return { game: g, events, ticks }
}

/** A live table at a fixed position against the computer at the top. */
function live(fields: Parameters<typeof position>[1], server: Side = 0) {
  return position(newGame(7, server), fields)
}

const anyGoal = (_: Game, e: readonly GameEvent[]) =>
  e.some((x) => x.type === 'goal')

describe('DIFFICULTIES', () => {
  it('lists the four shared levels in order', () => {
    expect(LEVEL_IDS).toEqual(['very-easy', 'easy', 'medium', 'hard'])
  })

  it('keeps every level below the player’s top speed, slowest first', () => {
    const speeds = LEVEL_IDS.map((id) => LEVELS[id].speed)
    expect([...speeds].sort((a, b) => a - b)).toEqual(speeds)
    for (const s of speeds) expect(s).toBeLessThan(DRAG_MAX_SPEED)
  })
})

describe('fold and bounceCount', () => {
  it('leaves a straight path alone', () => {
    expect(fold(100)).toBe(100)
    expect(bounceCount(100)).toBe(0)
  })

  it('folds a path past a side rail back inside it', () => {
    expect(fold(-20)).toBeCloseTo(36)
    expect(bounceCount(-20)).toBe(1)
    expect(fold(WIDTH + 20)).toBeCloseTo(WIDTH - 36)
    expect(bounceCount(WIDTH + 20)).toBe(1)
  })
})

describe('computerControl', () => {
  it('does nothing during the wait before a serve', () => {
    const r = computerControl(newGame(), 1, 'hard', FRESH_MIND, seeded(1))
    expect(r.control).toBe(IDLE)
  })

  it('is deterministic given the same random numbers', () => {
    const start = live({ puck: { x: 60, y: 200, vx: 150, vy: -200 } })
    const a = play(start, ['medium', 'hard'], 600, { seed: 3 })
    const b = play(start, ['medium', 'hard'], 600, { seed: 3 })
    expect(a.game).toEqual(b.game)
  })

  it('Very Easy is slow and only nudges a slow puck', () => {
    // A puck crawling into its half: it goes forward to meet it.
    const crawl = live({
      puck: { x: 100, y: 140, vx: 20, vy: -60 },
      mallets: [{ x: 180, y: 285 }],
    })
    const touched = play(crawl, [null, 'very-easy'], 4 * TICKS_PER_SECOND, {
      stopWhen: (g) => g.puck.vy > 0,
    })
    expect(touched.game.puck.vy).toBeGreaterThan(0)

    // A fast puck: it stays back by its goal rather than going out.
    const fast = live({
      puck: { x: 100, y: 140, vx: 0, vy: -300 },
      mallets: [{ x: 180, y: 285 }],
    })
    let furthest = 0
    play(fast, [null, 'very-easy'], 30, {
      each: (_, g) => (furthest = Math.max(furthest, g.mallets[1].y)),
    })
    expect(furthest).toBeLessThan(45)
  })

  it('Easy blocks a straight shot at its goal', () => {
    const shot = live({
      puck: { x: 100, y: 140, vx: 0, vy: -300 },
      mallets: [
        { x: 180, y: 285 },
        { x: 60, y: 35 },
      ],
    })
    const r = play(shot, [null, 'easy'], 2 * TICKS_PER_SECOND, {
      stopWhen: anyGoal,
    })
    // Saved -- and possibly put away at the other end, but never let in.
    expect(r.game.score[0]).toBe(0)
  })

  // One bank off the left rail into the top goal, starting in the player's
  // half: the same shot the doc's test cases use.
  const BANK = {
    puck: { x: 60, y: 175, vx: -450, vy: -460 },
    mallets: [
      { x: 180, y: 285 },
      { x: 70, y: 30 },
    ],
  } as const

  it('the bank shot really is on target', () => {
    const empty = live({
      ...BANK,
      mallets: [BANK.mallets[0], { x: 180, y: 15 }],
    })
    const r = play(empty, [null, null], 120, { stopWhen: anyGoal })
    expect(r.game.score).toEqual([1, 0])
  })

  it('Easy misreads a shot banked off a rail', () => {
    const r = play(live(BANK), [null, 'easy'], 2 * TICKS_PER_SECOND, {
      stopWhen: anyGoal,
    })
    expect(r.game.score).toEqual([1, 0])
  })

  it('Medium reads a shot banked off one rail', () => {
    const r = play(live(BANK), [null, 'medium'], 2 * TICKS_PER_SECOND, {
      stopWhen: anyGoal,
    })
    expect(r.game.score[0]).toBe(0)
  })

  it('Hard strikes a served puck with an aimed shot within a few seconds', () => {
    // The computer serves; it strikes the puck out of its half towards the
    // player's goal well inside the seven-second limit.
    const serve = newGame(7, 1)
    const r = play(serve, [null, 'hard'], 6 * TICKS_PER_SECOND, {
      stopWhen: (g) => g.puck.y > CENTRE_Y && g.puck.vy > 100,
    })
    expect(r.events.some((e) => e.type === 'foul')).toBe(false)
    expect(r.ticks).toBeLessThan(5 * TICKS_PER_SECOND)
    expect(r.game.puck.vy).toBeGreaterThan(100)
  })

  /**
   * A fan of full-speed shots, straight and banked, struck from just over the
   * centre line with Hard's mallet starting `keeperY` from its end. Returns
   * how many go in; a shot is over once the puck turns back.
   */
  function shotsPast(keeperY: number): number {
    let scored = 0
    for (const guard of [GOAL_LEFT, WIDTH / 2, GOAL_RIGHT]) {
      for (const from of [40, 100, 160]) {
        for (let k = -12; k <= 12; k++) {
          const angle = k / 10
          let g = live({
            puck: {
              x: from,
              y: CENTRE_Y - 15,
              vx: PUCK_MAX_SPEED * Math.sin(angle),
              vy: -PUCK_MAX_SPEED * Math.cos(angle),
            },
            mallets: [
              { x: 180, y: 285 },
              { x: guard, y: keeperY },
            ],
          })
          let mind = FRESH_MIND
          for (let i = 0; i < 2 * TICKS_PER_SECOND; i++) {
            // No aim error, so the count does not hang on a lucky draw.
            const r = computerControl(g, 1, 'hard', mind, () => 0.5)
            mind = r.mind
            const s = step(g, [IDLE, r.control])
            g = s.game
            if (s.events.some((e) => e.type === 'goal')) {
              scored += 1
              break
            }
            if (g.puck.vy > 0) break
          }
        }
      }
    }
    return scored
  }

  it('Hard is strong: from its guard line it saves every shot in the fan', () => {
    expect(shotsPast(35)).toBe(0)
  })

  it('Hard is beatable: caught upfield after its own attack, shots get in', () => {
    // The same fan with its mallet up by the centre line, where it ends a
    // strike -- the moment a quick return shot beats it.
    expect(shotsPast(120)).toBeGreaterThan(10)
  })

  it('Hard beats Very Easy in a short match', () => {
    const r = play(newGame(3, 0), ['very-easy', 'hard'], 600 * 120, {
      stopWhen: (g) => g.winner !== null,
    })
    expect(r.game.winner).toBe(1)
  })
})

describe('games between difficulties', () => {
  it('every level stays in its own half, on the table and under its limit', () => {
    // Checked by hand rather than with expect() on every tick: sixteen
    // pairings of forty seconds each is three-quarters of a million checks,
    // and expect() per check made this test slow enough to time out.
    const faults: string[] = []
    const fault = (what: string, tick: number) => {
      if (faults.length < 5) faults.push(`${what} at tick ${tick}`)
    }
    for (const a of LEVEL_IDS) {
      for (const b of LEVEL_IDS) {
        play(newGame(3, 0), [a, b], 40 * TICKS_PER_SECOND, {
          seed: a.length * 31 + b.length,
          each: (before, after, controls) => {
            const t = after.tick
            for (const side of [0, 1] as const) {
              const m = after.mallets[side]
              const was = before.mallets[side]
              if (m.x < MALLET_RADIUS || m.x > WIDTH - MALLET_RADIUS)
                fault(`${a}/${b} side ${side} off a side rail`, t)
              const lo = side === 0 ? CENTRE_Y : MALLET_RADIUS
              const hi = side === 0 ? LENGTH - MALLET_RADIUS : CENTRE_Y
              if (m.y < lo || m.y > hi)
                fault(`${a}/${b} side ${side} out of its half`, t)
              // Only a serve's reset to home or a push by the other mallet
              // may move it further than its own limit allows.
              if (after.wait === 0 && before.wait === 0) {
                const limit = controls[side].maxSpeed ?? DRAG_MAX_SPEED
                const moved = Math.hypot(m.x - was.x, m.y - was.y)
                const [p, q] = after.mallets
                const touching =
                  Math.hypot(p.x - q.x, p.y - q.y) < 2 * MALLET_RADIUS + 1
                if (!touching && moved > limit * DT + 1e-9)
                  fault(`${a}/${b} side ${side} over its speed limit`, t)
              }
            }
            if (
              Math.hypot(after.puck.vx, after.puck.vy) >
              PUCK_MAX_SPEED + 1e-9
            )
              fault(`${a}/${b} puck over the top speed`, t)
          },
        })
      }
    }
    expect(faults).toEqual([])
  })

  it('always ends legally when a match is finished', () => {
    for (const a of LEVEL_IDS) {
      for (const b of LEVEL_IDS) {
        const r = play(newGame(3, 1), [a, b], 300 * TICKS_PER_SECOND, {
          seed: 11,
          stopWhen: (g) => g.winner !== null,
        })
        const g = r.game
        // Equal computers can trade saves for a long time, so a match need not
        // finish; one that does must have finished by the rules.
        expect(g.score[0]).toBeLessThanOrEqual(3)
        expect(g.score[1]).toBeLessThanOrEqual(3)
        const goals = r.events.filter((e) => e.type === 'goal').length
        expect(goals).toBe(g.score[0] + g.score[1])
        if (g.winner !== null) {
          expect(g.score[g.winner]).toBe(3)
          expect(g.score[1 - g.winner]).toBeLessThan(3)
          expect(r.events.at(-1)).toEqual({ type: 'win', side: g.winner })
        }
      }
    }
  })
})
