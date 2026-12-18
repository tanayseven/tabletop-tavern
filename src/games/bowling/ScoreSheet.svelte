<!--
  The score sheet: every bowler's frames and running totals. Shared by the
  local game and the online one.
-->
<script lang="ts">
  import { FRAMES, scoreSheet, totalOf, type Bowler } from './game'
  import { frameLabel } from './text'

  let {
    bowlers,
    current,
  }: {
    bowlers: readonly Bowler[]
    /** Whose frame it is, or `null` once the game is over. */
    current: number | null
  } = $props()

  const sheets = $derived(bowlers.map((b) => scoreSheet(b)))
  const many = $derived(bowlers.length >= 3)
</script>

<div class="sheet" class:many role="group" aria-label="Score sheet">
  <div class="sheet-row head" aria-hidden="true">
    <span></span>
    {#each Array.from({ length: FRAMES }, (_, i) => i + 1) as f (f)}
      <span>{f}</span>
    {/each}
    <span>Total</span>
  </div>
  {#each bowlers as bowler, seat (seat)}
    {@const isCurrent = seat === current}
    <div
      class="sheet-row"
      class:current={isCurrent}
      class:other={!isCurrent}
      role="group"
      aria-label={bowler.name}
    >
      <span class="who">{isCurrent ? '▶ ' : ''}{bowler.name}</span>
      {#each sheets[seat] as frame, f (f)}
        <span class="frame" role="group" aria-label={frameLabel(f, frame)}>
          <span class="marks" aria-hidden="true">
            {#each frame.marks as mark, m (m)}
              <span class:split={mark.split}>{mark.text}</span>
            {/each}
          </span>
          <span class="frame-total" aria-hidden="true">{frame.total ?? ''}</span
          >
        </span>
      {/each}
      <span class="grand">{totalOf(bowler)}</span>
    </div>
  {/each}
  <!-- Shown instead of the other rows only when the window is too short
       for three or four full ones. -->
  <p class="others" aria-hidden="true">
    {bowlers
      .flatMap((b, i) => (i === current ? [] : [`${b.name} ${totalOf(b)}`]))
      .join(' · ')}
  </p>
</div>

<style>
  .sheet {
    width: min(100%, 480px);
    font-size: 0.75rem;
  }

  .sheet-row {
    display: grid;
    /* Both axes explicit, so a box with marks in it is no taller than one
       without. The tenth is half as wide again, for its three marks. */
    grid-template-columns:
      minmax(0, 5.5em) repeat(9, minmax(0, 1fr)) minmax(0, 1.5fr)
      minmax(0, 2.6em);
    grid-template-rows: 2.6em;
    border-bottom: 1px solid var(--border);
  }

  .sheet-row > * {
    min-width: 0;
    min-height: 0;
  }

  .sheet-row.head {
    grid-template-rows: 1.4em;
    color: var(--text-muted);
    text-align: center;
    border-bottom: none;
  }

  .who {
    align-self: center;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .current .who {
    font-weight: 700;
  }

  .frame {
    display: grid;
    grid-template-rows: 1fr 1fr;
    border-left: 1px solid var(--border);
    text-align: center;
  }

  .marks {
    display: flex;
    justify-content: space-evenly;
    align-items: center;
  }

  .marks .split {
    border: 1px solid var(--game-x);
    border-radius: 50%;
    padding: 0 3px;
  }

  .frame-total {
    font-weight: 600;
  }

  .grand {
    align-self: center;
    text-align: center;
    font-weight: 700;
    border-left: 1px solid var(--border);
  }

  .others {
    display: none;
    margin: 2px 0 0;
    color: var(--text-muted);
  }

  /* Too short for three or four full rows: the current bowler's row, plus one
     line of everyone else's running totals. */
  @media (max-height: 700px) {
    .many .sheet-row.other {
      display: none;
    }

    .many .others {
      display: block;
    }
  }
</style>
