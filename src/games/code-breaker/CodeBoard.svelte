<!--
  The Code Breaker board and its input: the code row, every guess row, the
  palette and Delete/Submit. Shared by the local screen and the online one,
  which hold the game and decide what each press does.
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { History } from '../shared/hud/history.svelte'
  import HudLayout from '../shared/hud/HudLayout.svelte'
  import type { Stat } from '../shared/hud/stat'
  import { marks, type Colour } from './code'
  import { canSubmit, describeRow, isOver, type Game } from './game'

  let {
    game,
    locked = false,
    boardEl = $bindable(),
    onpick,
    onremove,
    onclear,
    onsend,
    endgame,
    stats,
    history,
    above,
  }: {
    game: Game
    /** Hides the input without ending the game, as for a watcher. */
    locked?: boolean
    boardEl?: HTMLElement
    onpick: (colour: Colour) => void
    onremove: () => void
    onclear: (index: number) => void
    onsend: () => void
    /** Shown in the input's place once the game is over. */
    endgame?: Snippet
    /** Drawn as tiles by the board, with `above` over both. */
    stats?: Stat[]
    /** Listed with the tiles, where the screen keeps one. */
    history?: History
    above?: Snippet
  } = $props()

  const over = $derived(isOver(game))
  const ready = $derived(canSubmit(game))
  const inputOff = $derived(over || locked)

  /** The palette's colours, 1 to 6 (or 8 on Hard). */
  const colours = $derived(
    Array.from({ length: game.preset.colours }, (_, i) => i + 1),
  )

  /** Row and slot indices, so every row is drawn from the start. */
  const guessNumbers = $derived(
    Array.from({ length: game.preset.guesses }, (_, n) => n),
  )
  const slotNumbers = $derived(
    Array.from({ length: game.preset.pegs }, (_, i) => i),
  )
</script>

<!-- display: contents, so the board and controls stay items of the screen's
     column while the sizes and peg colours below reach both. -->
<div class="code-board">
  {#snippet surface()}
    <div class="fit" class:sized={stats !== undefined}>
      <!-- Every row is drawn from the start, empty until used, so the board
       never grows or reflows during a game. The number keys work from
       anywhere on the screen; tabindex -1 lets a new game park focus here
       once the button that started it has gone. -->
      <div
        class="board"
        role="group"
        aria-label="Code Breaker board"
        tabindex="-1"
        bind:this={boardEl}
        style:--rows={game.preset.guesses + 1}
        style:--pegs={game.preset.pegs}
        style:--mark-rows={Math.ceil(game.preset.pegs / 2)}
      >
        <div
          class="row code"
          role="group"
          aria-label={over
            ? `The code: ${game.code.join(' ')}`
            : 'The code, hidden'}
        >
          <span class="label" aria-hidden="true">Code</span>
          {#each slotNumbers as i (i)}
            <span class="slot">
              {#if over}
                <span class="peg c{game.code[i]}" aria-hidden="true"
                  >{game.code[i]}</span
                >
              {:else}
                <span class="peg secret" aria-hidden="true">?</span>
              {/if}
            </span>
          {/each}
          <span></span>
        </div>

        {#each guessNumbers as n (n)}
          {@const row = game.rows[n]}
          {@const isCurrent = !over && n === game.rows.length}
          {#if row}
            <div class="row" role="group" aria-label={describeRow(row, n + 1)}>
              <span class="label" aria-hidden="true">{n + 1}</span>
              {#each row.guess as colour, i (i)}
                <span class="slot">
                  <span class="peg c{colour}" aria-hidden="true">{colour}</span>
                </span>
              {/each}
              <span class="feedback" aria-hidden="true">
                {#each marks(row.feedback, game.preset.pegs) as mark, i (i)}
                  <span class="mark {mark}"></span>
                {/each}
              </span>
            </div>
          {:else if isCurrent}
            <div
              class="row current"
              role="group"
              aria-label={`Guess ${n + 1}, being entered`}
            >
              <span class="label" aria-hidden="true">{n + 1}</span>
              {#each game.current as colour, i (i)}
                <span class="slot">
                  <!-- Pressing a filled slot empties it. A convenience only:
                   Delete does the same for the last slot, and is the bigger
                   target at the minimum window. -->
                  <button
                    class="peg {colour === null ? 'empty' : `c${colour}`}"
                    disabled={colour === null || locked}
                    aria-label={colour === null
                      ? `Slot ${i + 1}: empty`
                      : `Slot ${i + 1}: colour ${colour}, press to empty`}
                    onclick={() => onclear(i)}>{colour ?? ''}</button
                  >
                </span>
              {/each}
              <span></span>
            </div>
          {:else}
            <div
              class="row"
              role="group"
              aria-label={`Guess ${n + 1}: not used`}
            >
              <span class="label" aria-hidden="true">{n + 1}</span>
              {#each slotNumbers as i (i)}
                <span class="slot">
                  <span class="peg empty" aria-hidden="true"></span>
                </span>
              {/each}
              <span></span>
            </div>
          {/if}
        {/each}
      </div>
    </div>
  {/snippet}

  {#snippet below()}
    <!-- The input rows and the end-of-game buttons share one space, reserved
       from the start, so nothing below the board moves when one gives way to
       the other. Each is hidden with visibility and `inert`, not removed. -->
    <div class="controls">
      <div class="input" class:hidden={inputOff} inert={inputOff}>
        <div
          class="palette"
          role="group"
          aria-label="Colours"
          style:--colours={game.preset.colours}
        >
          {#each colours as colour (colour)}
            <button
              class="swatch c{colour}"
              aria-label={`Colour ${colour}`}
              onclick={() => onpick(colour)}>{colour}</button
            >
          {/each}
        </div>
        <div class="actions">
          <!-- Always enabled: with nothing filled it simply does nothing, and
             disabling it under the focus would drop the focus on the page. -->
          <button class="action" onclick={onremove}>Delete</button>
          <!-- aria-disabled rather than disabled: Submit is pressed and then
             immediately unavailable again, and a disabled button would drop
             the focus on the page each time. -->
          <button
            class="action"
            aria-disabled={!ready}
            class:unavailable={!ready}
            onclick={onsend}>Submit</button
          >
        </div>
      </div>

      <div class="endgame" class:hidden={!over} inert={!over}>
        {@render endgame?.()}
      </div>
    </div>
  {/snippet}

  {#if stats}
    <HudLayout
      {stats}
      {history}
      boardWidth="min(90vw, 55vh, 420px, calc(100vh - 238px - var(--hud-row)))"
      {above}
      {surface}
      {below}
    />
  {:else}
    {@render surface()}
    {@render below()}
  {/if}
</div>

<style>
  /* In a short window with the tile above the board, the board gives up the
     height the tile takes. */
  .sized {
    --board-size: var(--hud-board);
  }

  .fit {
    display: contents;
  }

  .code-board {
    display: contents;
    /* The one sizing rule every board in the app shares. The rows divide its
       height equally: Medium's eleven are about 38px in the default window
       and 30px at the 400x600 minimum; Hard's thirteen about 32px and 25px. */
    --board-size: min(90vw, 55vh, 420px);

    /* Eight peg colours from the five the playing surface has, mixed rather
       than faded so they hold up over both palettes' --game-bg. Every peg
       carries its number as well, so no rule rests on telling these apart. */
    --peg-1: var(--game-x);
    --peg-2: var(--game-o);
    --peg-3: var(--game-win-highlight);
    --peg-4: var(--game-grid);
    --peg-5: color-mix(in srgb, var(--game-x) 50%, var(--game-o));
    --peg-6: color-mix(in srgb, var(--game-o) 45%, var(--game-bg));
    --peg-7: color-mix(in srgb, var(--game-x) 45%, var(--game-bg));
    --peg-8: color-mix(
      in srgb,
      var(--game-win-highlight) 45%,
      var(--game-grid)
    );
    --peg-empty: color-mix(in srgb, var(--game-grid) 35%, var(--game-bg));
  }

  .action {
    padding: var(--pad-btn);
    border: 1px solid var(--border);
    background: var(--btn);
    color: var(--text);
    font-size: var(--fs-button);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .action:active:not(.unavailable),
  .swatch:active {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .board {
    display: grid;
    /* Both axes. Implicit rows are content-sized, so a row with pegs in it
       would stand taller than an empty one. */
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
    gap: 2px;
    padding: 4px;
    background: var(--game-grid);
    width: var(--board-size);
    aspect-ratio: 1;
  }

  .board:focus {
    outline: none;
  }

  .board:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .row {
    display: grid;
    grid-template-columns: 2em repeat(var(--pegs), minmax(0, 1fr)) 2.6em;
    grid-template-rows: minmax(0, 1fr);
    align-items: center;
    padding: 0 6px;
    background: var(--game-bg);
    /* A grid item won't shrink below its content by default. */
    min-width: 0;
    min-height: 0;
  }

  .row.code {
    background: color-mix(in srgb, var(--game-grid) 18%, var(--game-bg));
  }

  /* The row being entered: a tint and a ring, both visible without a
     pointer. */
  .row.current {
    background: color-mix(
      in srgb,
      var(--game-win-highlight) 22%,
      var(--game-bg)
    );
    box-shadow: inset 0 0 0 2px var(--game-win-highlight);
  }

  .label {
    min-width: 0;
    font-size: calc(var(--board-size) / 32);
    color: var(--game-text);
    text-align: center;
  }

  .slot {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    place-items: center;
    height: 100%;
    min-width: 0;
    min-height: 0;
  }

  .peg {
    height: 84%;
    max-height: 32px;
    aspect-ratio: 1;
    min-width: 0;
    min-height: 0;
    display: grid;
    place-items: center;
    padding: 0;
    /* The colour comes in through --peg, set by the .cN classes below, so a
       class that comes later in this sheet (as .swatch does) can't quietly
       override it with the empty colour. */
    border: 3px solid var(--peg, var(--peg-empty));
    border-radius: 50%;
    background: var(--game-bg);
    color: var(--game-text);
    /* Sized with the board, so the number tracks its peg: about 14px in the
       default window and 11px at the minimum. */
    font-size: calc(var(--board-size) / 30);
    font-weight: 700;
    line-height: 1;
  }

  button.peg {
    cursor: pointer;
  }

  button.peg:disabled {
    cursor: default;
  }

  .peg.empty {
    border-style: dashed;
  }

  .peg.secret {
    border-color: var(--game-grid);
    background: color-mix(in srgb, var(--game-grid) 30%, var(--game-bg));
  }

  .c1 {
    --peg: var(--peg-1);
  }
  .c2 {
    --peg: var(--peg-2);
  }
  .c3 {
    --peg: var(--peg-3);
  }
  .c4 {
    --peg: var(--peg-4);
  }
  .c5 {
    --peg: var(--peg-5);
  }
  .c6 {
    --peg: var(--peg-6);
  }
  .c7 {
    --peg: var(--peg-7);
  }
  .c8 {
    --peg: var(--peg-8);
  }

  /* Two columns of marks; Hard's five take three rows. Solid for right
     place, a ring for wrong place, a faint dot for the rest -- shape carries
     the meaning, not colour. */
  .feedback {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: repeat(var(--mark-rows), minmax(0, 1fr));
    place-items: center;
    gap: 1px;
    height: 80%;
    min-width: 0;
    min-height: 0;
  }

  .mark {
    height: 75%;
    max-height: 9px;
    aspect-ratio: 1;
    min-width: 0;
    min-height: 0;
    box-sizing: border-box;
    border-radius: 50%;
  }

  .mark.right {
    background: var(--game-text);
    border: 2px solid var(--game-text);
  }

  .mark.wrong {
    background: var(--game-bg);
    border: 2px solid var(--game-text);
  }

  .mark.none {
    height: 40%;
    max-height: 4px;
    background: var(--peg-empty);
  }

  .controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto;
    width: var(--board-size);
  }

  /* Both children occupy the same cell, so the space is the larger of the
     two from the start. */
  .input,
  .endgame {
    grid-area: 1 / 1;
    min-width: 0;
    min-height: 0;
  }

  .input {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto;
    gap: 8px;
  }

  /* One row the board's width: Hard's eight keys are about 38px wide at the
     minimum window and Medium's six about 52px; all are 44px tall. */
  .palette {
    display: grid;
    grid-template-columns: repeat(var(--colours), minmax(0, 1fr));
    grid-template-rows: 44px;
    gap: 4px;
  }

  .swatch {
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 4px solid var(--peg, var(--peg-empty));
    border-radius: 12px;
    background: var(--game-bg);
    color: var(--game-text);
    font-size: 1.125rem;
    font-weight: 700;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .actions {
    display: flex;
    gap: 8px;
  }

  .action {
    flex: 1;
    min-width: 0;
    padding: 8px;
    font-size: 1.125rem;
  }

  .action.unavailable {
    cursor: not-allowed;
    color: var(--text-muted);
    background: color-mix(in srgb, var(--btn) 50%, var(--bg-page));
  }

  .endgame {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .hidden {
    visibility: hidden;
  }

  @media (hover: hover) and (pointer: fine) {
    .action:hover:not(.unavailable) {
      background: var(--btn-hover);
    }

    .swatch:hover {
      background: color-mix(in srgb, var(--game-grid) 12%, var(--game-bg));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .swatch,
    .action {
      transition: none;
    }
  }
</style>
