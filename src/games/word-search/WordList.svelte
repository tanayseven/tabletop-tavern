<!--
  The theme, the running count and the words to find, shared by the local and
  online screens.
-->
<script lang="ts">
  import { progressText, type Game } from './game'

  let {
    game,
    titled = true,
  }: {
    game: Game
    /** False where the screen shows the theme and count itself; they are
        still read out as the list's heading. */
    titled?: boolean
  } = $props()
</script>

<section class="list" aria-label="Words to find">
  <h3 class="theme" class:visually-hidden={!titled}>{progressText(game)}</h3>
  <ul class="words">
    {#each game.puzzle.placements as { word } (word)}
      {@const done = game.found.includes(word)}
      <!-- The whole word is in the text even when the column cuts it
           short, so a screen reader always hears it in full. The tick is
           decoration; the hidden suffix says the same in words. -->
      <li class:done>
        {#if done}<span aria-hidden="true">✓&nbsp;</span>{/if}{word}<span
          class="visually-hidden">{done ? ', found' : ', not found yet'}</span
        >
      </li>
    {/each}
  </ul>
</section>

<style>
  .list {
    width: var(--board-size);
  }

  .theme {
    margin: 0 0 2px;
    font-size: 0.9rem;
    line-height: 1.2;
    font-weight: 600;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Four columns at every width; at ten words that is three short rows,
     which is what fits Hard at 400x600. */
  .words {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    grid-auto-rows: 1.3em;
    gap: 0 8px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 0.85rem;
  }

  /* Never wraps onto a second line; a word too long for its column is cut
     with an ellipsis, and its label still gives it in full. */
  .words li {
    position: relative;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: 1.3em;
  }

  .words li.done {
    color: color-mix(in srgb, var(--game-text) 55%, var(--game-bg));
    text-decoration: line-through;
    text-decoration-thickness: 2px;
  }

  .visually-hidden {
    margin: 0;
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
