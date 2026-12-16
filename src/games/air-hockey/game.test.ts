import { describe, expect, it } from 'vitest'
import {
  CENTRE_Y,
  DRAG_MAX_SPEED,
  DT,
  GOAL_LEFT,
  HOLD_LIMIT_TICKS,
  HOME_Y,
  IDLE,
  KEY_SPEED,
  LENGTH,
  MALLET_RADIUS,
  newGame,
  position,
  PUCK_MAX_SPEED,
  PUCK_RADIUS,
  SERVE_WAIT_TICKS,
  SERVE_Y,
  shotClock,
  speed,
  step,
  WIDTH,
  type Body,
  type Control,
  type Game,
  type GameEvent,
} from './game'

type Controls = readonly [Control, Control]

const NONE: Controls = [IDLE, IDLE]

/** A live table at a fixed position: no wait, Player 1 to have served. */
function live(fields: Parameters<typeof position>[1], target = 7): Game {
  return position(newGame(target, 0), fields)
}

/** Steps `ticks` times under fixed controls, collecting every event. */
function run(
  game: Game,
  ticks: number,
  controls: Controls | ((g: Game) => Controls) = NONE,
): { game: Game; events: GameEvent[]; frames: Game[] } {
  const events: GameEvent[] = []
  const frames: Game[] = []
  let g = game
  for (let i = 0; i < ticks; i++) {
    const c = typeof controls === 'function' ? controls(g) : controls
    const r = step(g, c)
    g = r.game
    events.push(...r.events)
    frames.push(g)
  }
  return { game: g, events, frames }
}

/** Steps until `done` holds, or fails after `limit` ticks. */
function until(
  game: Game,
  done: (g: Game, events: readonly GameEvent[]) => boolean,
  controls: Controls = NONE,
  limit = 2000,
) {
  const events: GameEvent[] = []
  let g = game
  for (let i = 0; i < limit; i++) {
    const r = step(g, controls)
    g = r.game
    events.push(...r.events)
    if (done(g, r.events)) return { game: g, events, ticks: i + 1 }
  }
  throw new Error(`not reached in ${limit} ticks`)
}

const drag = (x: number, y: number): Control => ({
  target: { x, y },
  dir: { x: 0, y: 0 },
})
const keys = (x: number, y: number): Control => ({
  target: null,
  dir: { x, y },
})

/** Moves the mallets out of the puck's way, to the far corners. */
const CLEAR = [
  { x: 180, y: 285 },
  { x: 180, y: 15 },
] as const

describe('newGame', () => {
  it('opens with the first server waiting to serve from their half', () => {
    const g = newGame(5, 1)
    expect(g.score).toEqual([0, 0])
    expect(g.target).toBe(5)
    expect(g.server).toBe(1)
    expect(g.puck).toEqual({ x: WIDTH / 2, y: SERVE_Y[1], vx: 0, vy: 0 })
    expect(g.wait).toBe(SERVE_WAIT_TICKS)
  })

  it('goes live after one second', () => {
    const { game, events, ticks } = until(newGame(), (g) => g.wait === 0)
    expect(ticks).toBe(SERVE_WAIT_TICKS)
    expect(events).toEqual([{ type: 'live' }])
    expect(game.puck.vx).toBe(0)
  })
})

describe('puck and rails', () => {
  it('bounces off a side rail at the mirrored angle, a little slower', () => {
    const g = live({
      puck: { x: 40, y: 120, vx: -200, vy: -100 },
      mallets: CLEAR,
    })
    const { game } = until(g, (n) => n.puck.vx > 0)
    expect(game.puck.vy).toBeLessThan(0)
    // The along-rail speed carries on; the into-rail speed reverses at ~0.9.
    expect(game.puck.vx / -game.puck.vy).toBeCloseTo(0.9 * 2, 1)
    expect(speed(game.puck)).toBeLessThan(speed(g.puck))
  })

  it('bounces off the end rail beside the goal mouth, with no goal', () => {
    const g = live({ puck: { x: 30, y: 60, vx: 0, vy: -250 }, mallets: CLEAR })
    const { game, events } = run(g, 120)
    expect(game.puck.vy).toBeGreaterThan(0)
    expect(game.score).toEqual([0, 0])
    expect(events).toEqual([])
  })

  it('never lets a strike exceed the top speed', () => {
    const g = live({
      puck: { x: 100, y: 225, vx: 0, vy: 0 },
      mallets: [{ x: 100, y: 250 }],
    })
    // Swing up through the puck at full speed while it rushes towards us.
    const swung = position(g, {
      puck: { x: 100, y: 228, vx: 0, vy: 680 },
      mallets: [{ x: 100, y: 250, vx: 0, vy: -DRAG_MAX_SPEED }],
    })
    const { frames } = run(swung, 60, [drag(100, 150), IDLE])
    const fastest = Math.max(...frames.map((f) => speed(f.puck)))
    expect(fastest).toBeLessThanOrEqual(PUCK_MAX_SPEED + 1e-9)
    expect(fastest).toBeCloseTo(PUCK_MAX_SPEED, 5)
  })

  it('glides on, slowly losing speed, and never speeds up by itself', () => {
    const g = live({ puck: { x: 100, y: 150, vx: 300, vy: 0 }, mallets: CLEAR })
    const { frames } = run(g, 1200)
    for (let i = 1; i < frames.length; i++) {
      expect(speed(frames[i].puck)).toBeLessThanOrEqual(
        speed(frames[i - 1].puck),
      )
    }
    const last = speed(frames[frames.length - 1].puck)
    expect(last).toBeGreaterThan(0)
    expect(last).toBeLessThan(300)
  })
})

describe('mallets', () => {
  it('stops with its centre on the centre line', () => {
    const g = live({ puck: { x: 30, y: 200 } })
    const { game } = run(g, 240, [keys(0, -1), IDLE])
    expect(game.mallets[0].y).toBe(CENTRE_Y)
    const top = run(g, 240, [IDLE, drag(100, 290)]).game
    expect(top.mallets[1].y).toBe(CENTRE_Y)
  })

  it('cannot leave the table or enter its own goal', () => {
    const g = live({ puck: { x: 30, y: 200 } })
    const corner = run(g, 300, [drag(-50, 400), drag(260, -60)]).game
    expect(corner.mallets[0]).toMatchObject({
      x: MALLET_RADIUS,
      y: LENGTH - MALLET_RADIUS,
    })
    expect(corner.mallets[1]).toMatchObject({
      x: WIDTH - MALLET_RADIUS,
      y: MALLET_RADIUS,
    })
    // Straight down into the mouth: stopped by the end line.
    const mouth = run(g, 300, [drag(100, 400), IDLE]).game
    expect(mouth.mallets[0].y).toBe(LENGTH - MALLET_RADIUS)
  })

  it('deflects the puck back off a still mallet, a little slower', () => {
    const g = live({
      puck: { x: 100, y: 180, vx: 0, vy: 250 },
      mallets: [{ x: 100, y: 230 }],
    })
    const { game } = until(g, (n) => n.puck.vy < 0)
    expect(speed(game.puck)).toBeLessThan(250)
    expect(speed(game.puck)).toBeGreaterThan(200)
  })

  it('strikes harder when moving than when still', () => {
    const at = {
      puck: { x: 100, y: 225 },
      mallets: [{ x: 100, y: 255 }],
    } as const
    const still = run(live(at), 60).game
    const moving = run(live(at), 60, [keys(0, -1), IDLE]).game
    expect(speed(still.puck)).toBe(0)
    expect(moving.puck.vy).toBeLessThan(-KEY_SPEED)
  })

  it('meets the other mallet at the centre line and never overlaps it', () => {
    const g = live({
      puck: { x: 30, y: 230 },
      mallets: [
        { x: 100, y: 200 },
        { x: 100, y: 100 },
      ],
    })
    const { frames } = run(g, 240, [keys(0, -1), keys(0, 1)])
    for (const f of frames) {
      const [a, b] = f.mallets
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(
        2 * MALLET_RADIUS - 1e-9,
      )
      expect(a.y).toBeGreaterThanOrEqual(CENTRE_Y)
      expect(b.y).toBeLessThanOrEqual(CENTRE_Y)
    }
    const end = frames[frames.length - 1].mallets
    expect(end[0].y - end[1].y).toBeCloseTo(2 * MALLET_RADIUS, 5)
  })

  it('never lets a dragged mallet outrun its top speed', () => {
    const g = live({ puck: { x: 30, y: 100 } })
    const { frames } = run(g, 30, [drag(10, 160), IDLE])
    let prev: Body = g.mallets[0]
    for (const f of frames) {
      const moved = Math.hypot(f.mallets[0].x - prev.x, f.mallets[0].y - prev.y)
      expect(moved).toBeLessThanOrEqual(DRAG_MAX_SPEED * DT + 1e-9)
      prev = f.mallets[0]
    }
    // It trails the pointer rather than jumping to it.
    expect(frames[0].mallets[0].x).toBeGreaterThan(90)
  })

  it('moves by keyboard at a steady speed below the dragging top speed', () => {
    const g = live({ puck: { x: 30, y: 100 } })
    const { game } = run(g, 12, [keys(1, 0), IDLE])
    expect(game.mallets[0].x - g.mallets[0].x).toBeCloseTo(12 * KEY_SPEED * DT)
    expect(KEY_SPEED).toBeLessThan(DRAG_MAX_SPEED * (2 / 3))
  })

  it('never lets a computer speed limit exceed the dragging top speed', () => {
    const g = live({ puck: { x: 30, y: 100 } })
    const fast: Control = { ...drag(10, 160), maxSpeed: 5000 }
    const { game } = step(g, [fast, IDLE])
    const moved = Math.hypot(
      game.mallets[0].x - g.mallets[0].x,
      game.mallets[0].y - g.mallets[0].y,
    )
    expect(moved).toBeCloseTo(DRAG_MAX_SPEED * DT)
  })
})

describe('goals and serves', () => {
  it('does not count a puck only partly over the goal line', () => {
    const g = live({
      puck: { x: 100, y: 1, vx: 0, vy: -1e-9 },
      mallets: CLEAR,
    })
    const { game } = step(g, NONE)
    expect(game.puck.y).toBeLessThan(PUCK_RADIUS)
    expect(game.score).toEqual([0, 0])
  })

  it('scores for the other player once the whole puck is past the line', () => {
    const g = live({
      puck: { x: 100, y: 14, vx: 0, vy: -240 },
      mallets: CLEAR,
      score: [2, 1],
    })
    const { game, events } = until(g, (_, e) => e.length > 0)
    expect(events).toEqual([
      { type: 'goal', scorer: 0 },
      { type: 'serve', side: 1 },
    ])
    expect(game.score).toEqual([3, 1])
    expect(game.lastGoalInto).toBe(1)
  })

  it('bounces a puck off a goal post and back out, with no goal', () => {
    const g = live({
      puck: { x: GOAL_LEFT + 3, y: 60, vx: 0, vy: -300 },
      mallets: CLEAR,
    })
    const { game, events } = run(g, 180)
    expect(events.filter((e) => e.type === 'goal')).toEqual([])
    expect(game.score).toEqual([0, 0])
    expect(game.puck.y).toBeGreaterThan(0)
  })

  it('counts an own goal for the opponent', () => {
    // Player 1 drives the puck backwards into their own goal.
    const g = live({
      puck: { x: 100, y: 270, vx: 0, vy: 0 },
      mallets: [{ x: 100, y: 240 }, CLEAR[1]],
    })
    const { game, events } = until(g, (_, e) => e.length > 0, [
      keys(0, 1),
      IDLE,
    ])
    expect(events[0]).toEqual({ type: 'goal', scorer: 1 })
    expect(game.score).toEqual([0, 1])
  })

  it('has the scored-on player serve from their half after a wait', () => {
    const g = live({
      puck: { x: 100, y: 285, vx: 0, vy: 300 },
      mallets: [CLEAR[0], { x: 40, y: 60 }],
    })
    const { game } = until(g, (_, e) => e.length > 0)
    expect(game.server).toBe(0)
    expect(game.puck).toEqual({ x: 100, y: SERVE_Y[0], vx: 0, vy: 0 })
    expect(game.mallets.map((m) => m.y)).toEqual([HOME_Y[0], HOME_Y[1]])
    expect(game.mallets.map((m) => m.x)).toEqual([100, 100])
    expect(game.wait).toBe(SERVE_WAIT_TICKS)

    // Nothing moves during the wait, whatever the players do.
    const waited = run(game, SERVE_WAIT_TICKS - 1, [keys(0, -1), keys(0, 1)])
    expect(waited.game.mallets).toEqual(game.mallets)
    expect(waited.game.puck).toEqual(game.puck)
  })
})

describe('the seven-second rule', () => {
  it('calls a foul after seven seconds in one half: no score, other serves', () => {
    const g = live({ puck: { x: 100, y: 225 }, mallets: CLEAR })
    const { game, events, ticks } = until(g, (_, e) => e.length > 0)
    expect(ticks).toBe(HOLD_LIMIT_TICKS)
    expect(events).toEqual([
      { type: 'foul', side: 0 },
      { type: 'serve', side: 1 },
    ])
    expect(game.score).toEqual([0, 0])
    expect(game.server).toBe(1)
    expect(game.puck.y).toBe(SERVE_Y[1])
    expect(game.wait).toBe(SERVE_WAIT_TICKS)
  })

  it('restarts the clock whenever the puck crosses the centre line', () => {
    const g = live({
      puck: { x: 100, y: 170, vx: 0, vy: -60 },
      mallets: CLEAR,
      hold: { side: 0, ticks: 6 * 120 },
    })
    const { game, events } = until(g, (n) => n.hold.side === 1)
    expect(events).toEqual([])
    expect(game.hold.ticks).toBe(0)
  })

  it('runs no clock for a puck sitting exactly on the line', () => {
    const g = live({ puck: { x: 100, y: CENTRE_Y }, mallets: CLEAR })
    const { game, events } = run(g, HOLD_LIMIT_TICKS + 10)
    expect(game.hold).toEqual({ side: null, ticks: 0 })
    expect(events).toEqual([])
  })

  it('does not run during the wait before a serve', () => {
    const { game } = run(newGame(), SERVE_WAIT_TICKS)
    expect(game.hold.ticks).toBe(0)
    const { ticks } = until(game, (_, e) => e.some((x) => x.type === 'foul'))
    expect(ticks).toBe(HOLD_LIMIT_TICKS)
  })

  it('shows the seconds left on the table from four seconds on', () => {
    const g = live({ puck: { x: 100, y: 75 }, mallets: CLEAR })
    expect(shotClock(run(g, 4 * 120 - 1).game)).toBeNull()
    expect(shotClock(run(g, 4 * 120).game)).toEqual({ side: 1, seconds: 3 })
    expect(shotClock(run(g, 6 * 120 + 1).game)).toEqual({
      side: 1,
      seconds: 1,
    })
  })
})

describe('winning the match', () => {
  it('ends the moment the winning goal goes in', () => {
    const g = live(
      {
        puck: { x: 100, y: 14, vx: 0, vy: -300 },
        mallets: CLEAR,
        score: [2, 2],
      },
      3,
    )
    const { game, events } = until(g, (_, e) => e.length > 0)
    expect(events).toEqual([
      { type: 'goal', scorer: 0 },
      { type: 'win', side: 0 },
    ])
    expect(game.winner).toBe(0)
    expect(game.score).toEqual([3, 2])
    expect(speed(game.puck)).toBe(0)
  })

  it('ignores all input once the match is over', () => {
    const g = live(
      {
        puck: { x: 100, y: 14, vx: 0, vy: -300 },
        mallets: CLEAR,
        score: [0, 0],
      },
      1,
    )
    const over = until(g, (n) => n.winner !== null).game
    const after = run(over, 120, [keys(0, -1), drag(0, 0)])
    expect(after.game).toBe(over)
    expect(after.events).toEqual([])
  })

  it('lets either side win', () => {
    const g = position(newGame(1, 1), {
      puck: { x: 100, y: 285, vx: 0, vy: 300 },
      mallets: CLEAR,
    })
    const { game } = until(g, (n) => n.winner !== null)
    expect(game.winner).toBe(1)
    expect(game.score).toEqual([0, 1])
  })
})

describe('the puck stays on the table', () => {
  /** A small seeded generator, so the scramble replays exactly. */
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

  it('leaves the table only through a goal mouth, whatever the mallets do', () => {
    const rng = seeded(3)
    let g = newGame(50, 0)
    let controls: Controls = NONE
    const faults: string[] = []
    for (let i = 0; i < 60 * 120; i++) {
      // Wild swings, changed several times a second, to pin and smash the puck.
      if (i % 20 === 0) {
        controls = [
          drag(rng() * WIDTH, CENTRE_Y + rng() * CENTRE_Y),
          drag(rng() * WIDTH, rng() * CENTRE_Y),
        ]
      }
      const r = step(g, controls)
      const p = r.game.puck
      const inMouth = p.x > GOAL_LEFT && p.x < WIDTH - GOAL_LEFT
      const offSide =
        p.x < PUCK_RADIUS - 1e-9 || p.x > WIDTH - PUCK_RADIUS + 1e-9
      const offEnd =
        !inMouth &&
        (p.y < PUCK_RADIUS - 1e-9 || p.y > LENGTH - PUCK_RADIUS + 1e-9)
      if ((offSide || offEnd) && faults.length < 3) faults.push(`tick ${i}`)
      g = r.game
    }
    expect(faults).toEqual([])
    // The scramble really did play: goals went in.
    expect(g.score[0] + g.score[1]).toBeGreaterThan(0)
  })

  it('sends a goal in only past a whole-puck line, never through a rail', () => {
    // A puck driven hard into the corner beside the mouth comes back out.
    const g = live({
      puck: { x: 40, y: 20, vx: 0, vy: -600 },
      mallets: CLEAR,
    })
    const { events } = run(g, 120)
    expect(events.filter((e) => e.type === 'goal')).toEqual([])
  })
})

describe('Play Again', () => {
  it('starts at 0–0 with the same length and the same first server', () => {
    const g = newGame(3, 1)
    expect(g.score).toEqual([0, 0])
    expect(g.target).toBe(3)
    expect(g.server).toBe(1)
    expect(g.firstServer).toBe(1)
    expect(g.puck.y).toBe(SERVE_Y[1])
  })
})
