<!--
  The carrom board as both screens draw it: the markings, the pieces, and the
  striker waiting on the baseline with its aim line. While `canAct` is true a
  drag on the striker slides it along the baseline and a drag anywhere else
  aims, both writing straight into `shot`.
-->
<script lang="ts">
  import {
    aimDirection,
    angleTo,
    BASE_HALF,
    BASE_Y,
    CENTRE,
    clampAim,
    isIdle,
    POCKET_RADIUS,
    POCKETS,
    radiusOf,
    SIZE,
    STRIKER_RADIUS,
    X_MAX,
    X_MIN,
    type Game,
    type Seat,
    type Shot,
  } from './game'

  let {
    game,
    shot = $bindable(),
    canAct,
    placeOk,
    showAim,
    label,
  }: {
    game: Game
    shot: Shot
    /** Whether the player looking at it may place and aim the striker now. */
    canAct: boolean
    /** Whether the striker fits where it is; drawn dashed when it doesn't. */
    placeOk: boolean
    /** Whether to draw the aim line from the waiting striker. */
    showAim: boolean
    label: string
  } = $props()

  const boardOver = $derived(game.boardOver !== null)

  /** The striker waiting on the baseline, and its aim line. */
  const ghost = $derived.by(() => {
    if (!isIdle(game)) return null
    const y = BASE_Y[game.turn]
    const [dx, dy] = aimDirection(game.turn, shot.angle)
    const length = 40 + shot.power * 2.5
    return {
      x: shot.x,
      y,
      from: [shot.x + dx * STRIKER_RADIUS, y + dy * STRIKER_RADIUS],
      to: [shot.x + dx * length, y + dy * length],
    }
  })

  // --- Pointer: drag the striker along its baseline, or aim anywhere else ---

  let svg = $state<SVGSVGElement | null>(null)
  let dragging = $state<'aim' | 'place' | null>(null)

  function boardPoint(e: PointerEvent): [number, number] | null {
    const rect = svg?.getBoundingClientRect()
    if (!rect || !rect.width) return null
    return [
      ((e.clientX - rect.left) / rect.width) * SIZE,
      ((e.clientY - rect.top) / rect.height) * SIZE,
    ]
  }

  function pointerAt(e: PointerEvent) {
    const p = boardPoint(e)
    if (!p || !canAct || !dragging) return
    const [bx, by] = p
    if (dragging === 'place') {
      shot.x = Math.round(Math.max(X_MIN, Math.min(X_MAX, bx)))
    } else {
      // A point behind the striker leaves the aim at the nearest allowed angle.
      const a = clampAim(angleTo(game.turn, shot.x, bx, by))
      shot.angle = Math.round(a * 10) / 10
    }
  }

  function onPointerDown(e: PointerEvent) {
    const p = boardPoint(e)
    if (!p || !canAct) return
    const [bx, by] = p
    const onStriker =
      Math.hypot(bx - shot.x, by - BASE_Y[game.turn]) < STRIKER_RADIUS * 2
    dragging = onStriker ? 'place' : 'aim'
    svg?.setPointerCapture?.(e.pointerId)
    pointerAt(e)
  }

  function onPointerUp() {
    dragging = null
  }

  const SEATS: readonly Seat[] = [0, 1]

  const ARROWS = POCKETS.map(([px, py]) => {
    const ex = px < CENTRE ? 1 : -1
    const ey = py < CENTRE ? 1 : -1
    return {
      x1: px + ex * 60,
      y1: py + ey * 60,
      x2: px + ex * 230,
      y2: py + ey * 230,
    }
  })
</script>

<!-- The board is drawn in board millimetres, so the SVG scales crisply to
     whatever size the layout gives it, at any pixel density. -->
<svg
  bind:this={svg}
  class="board"
  class:aiming={canAct}
  viewBox="0 0 {SIZE} {SIZE}"
  role="img"
  aria-label={label}
  onpointerdown={onPointerDown}
  onpointermove={pointerAt}
  onpointerup={onPointerUp}
  onpointercancel={onPointerUp}
>
  <rect class="felt" x="0" y="0" width={SIZE} height={SIZE} />
  <rect class="line" x="2" y="2" width={SIZE - 4} height={SIZE - 4} />
  {#each SEATS as seat (seat)}
    <g class="baseline" class:current={!boardOver && game.turn === seat}>
      {#each [-BASE_HALF, BASE_HALF] as dy (dy)}
        <line
          x1={X_MIN}
          x2={X_MAX}
          y1={BASE_Y[seat] + dy}
          y2={BASE_Y[seat] + dy}
        />
      {/each}
      {#each [X_MIN, X_MAX] as x (x)}
        <circle cx={x} cy={BASE_Y[seat]} r={BASE_HALF} />
      {/each}
    </g>
  {/each}
  <circle class="line" cx={CENTRE} cy={CENTRE} r="85" />
  {#each ARROWS as a, i (i)}
    <line class="line" x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} />
  {/each}
  {#each POCKETS as [px, py], i (i)}
    <circle class="pocket" cx={px} cy={py} r={POCKET_RADIUS} />
  {/each}

  {#each game.pieces as p (p.id)}
    {@const r = radiusOf(p.kind)}
    {#if p.kind === 'W'}
      <circle class="coin-white" cx={p.x} cy={p.y} r={r - 2} />
      <circle class="dot" cx={p.x} cy={p.y} r={r * 0.22} />
    {:else if p.kind === 'B'}
      <circle class="coin-black" cx={p.x} cy={p.y} {r} />
    {:else if p.kind === 'Q'}
      <circle class="queen" cx={p.x} cy={p.y} {r} />
      <text class="queen-mark" x={p.x} y={p.y} font-size={r * 1.2}>Q</text>
    {:else}
      <circle class="striker" cx={p.x} cy={p.y} {r} />
      <circle class="hole" cx={p.x} cy={p.y} r={r * 0.35} />
    {/if}
  {/each}

  {#if ghost}
    <circle
      class="striker"
      class:blocked={!placeOk}
      cx={ghost.x}
      cy={ghost.y}
      r={STRIKER_RADIUS}
    />
    <circle class="hole" cx={ghost.x} cy={ghost.y} r={STRIKER_RADIUS * 0.35} />
    {#if showAim}
      <line
        class="aim"
        x1={ghost.from[0]}
        y1={ghost.from[1]}
        x2={ghost.to[0]}
        y2={ghost.to[1]}
      />
    {/if}
  {/if}
</svg>

<style>
  /* The board's own roles, all mixed from the game palette so they follow the
     theme: the coins swap shades with the board, and their shapes carry the
     meaning. */
  .board {
    --felt: color-mix(in srgb, var(--game-bg) 82%, var(--game-win-highlight));
    --coin-white: var(--game-bg);
    --coin-black: var(--game-text);
    --queen: var(--game-x);
    --striker: var(--game-o);
    --aim: var(--game-win-highlight);
    --pocket: var(--game-grid);
    --board-line: color-mix(in srgb, var(--game-grid) 55%, var(--game-bg));

    /* The shared sizing rule, so there is one number to reason about across
       every board in the app. */
    display: block;
    flex: none;
    width: var(--board-size, min(90vw, 55vh, 420px));
    height: var(--board-size, min(90vw, 55vh, 420px));
    touch-action: none;
  }

  .board.aiming {
    cursor: crosshair;
  }

  .felt {
    fill: var(--felt);
  }

  .line,
  .baseline line,
  .baseline circle {
    fill: none;
    stroke: var(--board-line);
    stroke-width: 2;
  }

  .baseline.current line,
  .baseline.current circle {
    stroke: var(--game-grid);
    stroke-width: 3;
  }

  .pocket {
    fill: var(--pocket);
  }

  /* White: an open ring with a dot. Black: a solid disc. Queen: a Q. Striker:
     a hole in the middle. No piece relies on colour alone. */
  .coin-white {
    fill: var(--coin-white);
    stroke: var(--coin-black);
    stroke-width: 4;
  }

  .dot,
  .coin-black {
    fill: var(--coin-black);
  }

  .queen {
    fill: var(--queen);
  }

  .queen-mark {
    fill: var(--game-bg);
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
    pointer-events: none;
    user-select: none;
  }

  .striker {
    fill: var(--striker);
  }

  .striker.blocked {
    fill: color-mix(in srgb, var(--striker) 40%, var(--felt));
    stroke: var(--game-x);
    stroke-width: 3;
    stroke-dasharray: 6 4;
  }

  .hole {
    fill: var(--felt);
  }

  .aim {
    stroke: var(--aim);
    stroke-width: 4;
    stroke-dasharray: 10 7;
    stroke-linecap: round;
  }
</style>
