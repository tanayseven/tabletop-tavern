/**
 * Menu-card previews: a few seconds of each game, looping, drawn as a tiny SVG
 * scene. They are data, not code -- a scene is a handful of sprites and a list
 * of steps, each step a set of patches to those sprites -- so the menu pays
 * almost nothing for them: no game chunk is loaded, nothing runs per frame,
 * and the motion between steps is a CSS transition the compositor handles.
 */

/** Which palette colour a sprite takes. Resolved to a `--game-*` token. */
export type Role = 'x' | 'o' | 'grid' | 'bg' | 'win' | 'text' | 'muted'

export interface Sprite {
  kind: 'rect' | 'circle' | 'text' | 'line'
  /** Position of the sprite's centre (rect, circle, text) or start (line). */
  x: number
  y: number
  /** rect: size; line: end point, relative to (x, y). */
  w?: number
  h?: number
  /** circle radius, or rect corner radius. */
  r?: number
  text?: string
  /** Font size for text, in viewBox units. */
  size?: number
  role: Role
  /** Outline only, in the role's colour, instead of a fill. */
  stroke?: boolean
  /** A fill with a thin grid-coloured edge as well, like a playing card. */
  outlined?: boolean
  hidden?: boolean
}

export type Patch = Partial<Sprite>

export interface Scene {
  /** viewBox width and height. */
  width: number
  height: number
  /** Drawn once, never animated: board lines, squares, holes. */
  board: Sprite[]
  /** The moving parts, by id. Their starting state is the first frame. */
  sprites: Record<string, Sprite>
  /** One entry per tick; each patches some sprites. */
  steps: Record<string, Patch>[]
}

/** Ticks the finished picture is held for before the loop starts again. */
export const HOLD_TICKS = 3

/** Ticks in one full loop of a scene: its steps, then the hold. */
export function loopLength(scene: Scene): number {
  return scene.steps.length + HOLD_TICKS
}

/**
 * The sprites as they stand after `tick` ticks of the loop. The hold at the end
 * shows the finished picture; the tick after it is the first frame again.
 */
export function frameAt(scene: Scene, tick: number): Record<string, Sprite> {
  const applied = Math.min(tick % loopLength(scene), scene.steps.length)
  const frame: Record<string, Sprite> = {}
  for (const [id, sprite] of Object.entries(scene.sprites)) {
    frame[id] = { ...sprite }
  }
  for (const step of scene.steps.slice(0, applied)) {
    for (const [id, patch] of Object.entries(step)) {
      if (frame[id]) frame[id] = { ...frame[id], ...patch }
    }
  }
  return frame
}

/** The finished picture: what reduced-motion players see, standing still. */
export function finalFrame(scene: Scene): Record<string, Sprite> {
  return frameAt(scene, scene.steps.length)
}
