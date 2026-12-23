<script lang="ts">
  import { atEnd, type History } from './history.svelte'

  /** `onhide` runs from the Hide button. The parent decides where focus goes. */
  let { history, onhide }: { history: History; onhide: () => void } = $props()

  let log = $state<HTMLElement | null>(null)

  // Plain, not state: nothing is drawn from it. True while the end is in view,
  // which is when new entries should be followed.
  let following = true

  function toEnd() {
    if (log && following) log.scrollTop = log.scrollHeight
  }

  $effect(() => {
    void history.entries
    toEnd()
  })

  // The panel is as tall as the board leaves it, so a resize would otherwise
  // leave the newest entry just out of sight.
  $effect(() => {
    if (!log || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(toEnd)
    observer.observe(log)
    return () => observer.disconnect()
  })

  const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', ' ']

  /** Merge Tiles plays the arrow keys from anywhere; in here they scroll. */
  function onkeydown(event: KeyboardEvent) {
    if (SCROLL_KEYS.includes(event.key)) event.stopPropagation()
  }
</script>

<section class="history" aria-label="History">
  <header>
    <h3>History</h3>
    <button class="hide" onclick={onhide} aria-label="Hide history">Hide</button
    >
  </header>
  <!-- `aria-live="off"`: the status line already announces each move, and a
       log would say it all again. It takes focus so the keyboard can scroll. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="log"
    role="log"
    aria-live="off"
    aria-label="Moves so far"
    tabindex="0"
    bind:this={log}
    onscroll={() => (following = log === null || atEnd(log))}
    {onkeydown}
  >
    <ol>
      {#if history.trimmed}
        <li class="note">Earlier moves are no longer listed</li>
      {/if}
      {#each history.entries as entry, index (entry.id)}
        {@const speaker = entry.speaker}
        {@const before = history.entries[index - 1]}
        <li class="{entry.kind} {speaker?.side ?? ''}">
          {#if speaker}
            <!-- One name heads a run of moves by the same player; the rest
                 keep it for screen readers. -->
            <span
              class="name"
              class:sr-only={before?.speaker?.name === speaker.name}
              >{speaker.name}<span class="sr-only">: </span></span
            >
          {/if}
          <span class="text">{entry.text}</span>
        </li>
      {/each}
    </ol>
  </div>
</section>

<style>
  .history {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg-page);
    color: var(--text);
    overflow: hidden;
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    padding: 2px 2px 2px 8px;
    border-bottom: 1px solid var(--border);
    background: var(--btn);
  }

  h3 {
    margin: 0;
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .hide {
    padding: 4px 6px;
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 0.75rem;
    text-decoration: underline;
    cursor: pointer;
  }

  .hide:hover {
    color: var(--text);
  }

  .log {
    flex: 1 1 0;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    padding: 6px;
  }

  .log:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }

  ol {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 0.75rem;
    line-height: 1.3;
  }

  li {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    /* Positioned, so a visually hidden name is hidden within its own entry
       instead of stretching the list. */
    position: relative;
    overflow-wrap: anywhere;
  }

  .right {
    align-items: flex-end;
  }

  .name {
    margin-top: 2px;
    color: var(--text-muted);
    font-size: 0.6875rem;
  }

  .text {
    max-width: 100%;
    padding: 3px 7px;
    border: 1px solid var(--border);
    border-radius: 8px;
    border-bottom-left-radius: 2px;
    background: var(--btn);
  }

  .left .text,
  .right .text {
    max-width: 92%;
  }

  .right .text {
    border-radius: 8px;
    border-bottom-right-radius: 2px;
    background: color-mix(in srgb, var(--btn-active) 22%, var(--bg-page));
  }

  .undo .text {
    border-style: dashed;
    background: transparent;
    font-style: italic;
  }

  /* What nobody said in particular runs down the middle, without a bubble. */
  .note,
  .result,
  .start {
    align-items: center;
    text-align: center;
    color: var(--text-muted);
  }

  .note .text,
  .result .text,
  .start .text {
    padding: 1px 4px;
    border: none;
    background: transparent;
  }

  .result .text {
    color: var(--text);
    font-weight: 700;
  }

  .start {
    flex-direction: row;
    gap: 4px;
  }

  .start .text {
    flex: none;
  }

  .start::before,
  .start::after {
    content: '';
    flex: 1;
    border-top: 1px solid var(--border);
  }
</style>
