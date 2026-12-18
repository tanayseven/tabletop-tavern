<script lang="ts">
  import logo from '../../branding/logo.svg'
  import GamePreview from '../components/GamePreview.svelte'
  import ThemeToggle from '../components/ThemeToggle.svelte'
  import Icon from './Icon.svelte'
  import { CATEGORIES, GAMES } from '../lib/games'
  import {
    CATEGORY_INTROS,
    PLAY_PATH,
    categoryAnchor,
    gameUrl,
  } from './content'
  import {
    LATEST_RELEASE_URL,
    PLATFORMS,
    RELEASES_URL,
    REPO,
    detectPlatform,
    downloadsFor,
    fetchLatestRelease,
    formatSize,
    recommendedFor,
    type Platform,
    type Release,
  } from './release'

  const PLATFORM_NAMES: Record<Platform, string> = {
    windows: 'Windows',
    macos: 'macOS',
    linux: 'Linux',
    android: 'Android',
  }

  const PLATFORM_NOTES: Record<Platform, { needs: string; hint: string }> = {
    windows: {
      needs: 'Windows 10 or later.',
      hint: 'Most PCs are x64; Arm is for Windows on Arm, such as laptops with Snapdragon chips. The portable one runs from its folder, without installing. Windows may warn that it doesn’t recognise the app the first time: choose “More info”, then “Run anyway”.',
    },
    macos: {
      needs: 'One app for Macs with Apple silicon and with Intel.',
      hint: 'Open the disk image and drag Tabletop Tavern into Applications.',
    },
    linux: {
      needs: 'For 64-bit PCs (x86-64).',
      hint: 'Make the AppImage executable and run it, or install the .deb with sudo apt install ./ and its name, the .rpm with sudo dnf install ./, or the Arch package with sudo pacman -U.',
    },
    android: {
      needs: 'Android 7.0 or newer.',
      hint: 'Open the APK once it’s downloaded to install it, letting your browser install apps if it asks.',
    },
  }

  const playable = GAMES.filter((g) => g.status === 'ready')
  const sections = CATEGORIES.map((category) => ({
    category,
    anchor: categoryAnchor(category),
    games: GAMES.filter((g) => g.category === category),
  })).filter((s) => s.games.length > 0)

  let release = $state<Release>()
  let releaseFailed = $state(false)

  const yours =
    typeof navigator === 'undefined'
      ? null
      : detectPlatform(navigator.userAgent, navigator.maxTouchPoints)
  const suggestion = $derived(
    release && yours ? recommendedFor(release, yours) : undefined,
  )

  $effect(() => {
    fetchLatestRelease().then(
      (r) => (release = r),
      () => (releaseFailed = true),
    )
  })

  const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' })
</script>

<header class="hero">
  <div class="topbar"><ThemeToggle /></div>
  <img class="logo" src={logo} alt="" width="112" height="112" />
  <h1>Tabletop Tavern</h1>
  <p class="tagline">
    {playable.length} classic tabletop games under one roof: board games and dice,
    cards and puzzles, words and a little table sport. Play against a friend on one
    screen or against the computer, in your browser or on Windows, macOS, Linux and
    Android.
  </p>
  <div class="actions">
    <a class="button primary" href={PLAY_PATH}>Play in your browser</a>
    <a class="button" href="#download">Download the app</a>
  </div>
  <nav class="category-links" aria-label="Categories">
    {#each sections as section (section.category)}
      <a href="#{section.anchor}">{section.category}</a>
    {/each}
  </nav>
</header>

<main>
  {#each sections as section (section.category)}
    <section
      class="category"
      id={section.anchor}
      aria-labelledby="{section.anchor}-heading"
    >
      <h2 id="{section.anchor}-heading">{section.category}</h2>
      <p class="intro">{CATEGORY_INTROS[section.category]}</p>
      <ul class="games">
        {#each section.games as game (game.id)}
          <li>
            {#if game.status === 'ready'}
              <a class="game" href={gameUrl(game.id)}>
                <span class="preview"><GamePreview id={game.id} /></span>
                <span class="title">{game.title}</span>
              </a>
            {:else}
              <span class="game soon">
                <span class="preview"><GamePreview id={game.id} /></span>
                <span class="title">{game.title}</span>
                <span class="note">Coming soon</span>
              </span>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/each}

  <h2>In every game</h2>
  <ul class="features">
    <li>
      <strong>A friend or the computer.</strong> Two-player games are played on one
      screen, or against a computer opponent at up to four difficulty levels.
    </li>
    <li>
      <strong>Anywhere.</strong> In a browser on a computer, phone or tablet, or as
      an app on Windows, macOS, Linux and Android.
    </li>
    <li>
      <strong>Light and dark.</strong> Follows your system, or pick one; your choice
      carries over into the games.
    </li>
    <li>
      <strong>Works offline.</strong> The apps carry every game with them.
    </li>
    <li>
      <strong>Private.</strong> No ads, no accounts and no tracking: the games collect
      nothing.
    </li>
    <li>
      <strong>Free and open source.</strong> Licensed under the
      <a href="https://www.gnu.org/licenses/agpl-3.0.html">GNU AGPL v3</a>, with
      the code on
      <a href="https://github.com/{REPO}">GitHub</a>.
    </li>
  </ul>

  <h2 id="download">Download</h2>
  <p>
    Free, with no ads.
    {#if release}
      <span data-testid="release"
        >Version {release.version}, released {dateFormat.format(
          release.published,
        )}.</span
      >
    {/if}
  </p>

  {#if suggestion && yours}
    <div class="recommended">
      <p>For your <strong>{PLATFORM_NAMES[yours]}</strong></p>
      <a class="button primary big" href={suggestion.url}
        >Download ({suggestion.type}, {formatSize(suggestion.bytes)})</a
      >
    </div>
  {/if}

  <div class="platforms">
    {#each PLATFORMS as platform (platform)}
      {@const files = release ? downloadsFor(release, platform) : []}
      <!-- A card with any file icon keeps a slot for one on every file, so
           the names line up whether or not the file has its own. -->
      {@const iconSlot = files.some((f) => f.icon)}
      <section
        class="platform"
        id={platform}
        aria-labelledby="{platform}-heading"
      >
        <h3 id="{platform}-heading">
          <Icon name={platform} size="1.5em" />{PLATFORM_NAMES[platform]}
        </h3>
        <p>{PLATFORM_NOTES[platform].needs}</p>
        <div class="files">
          {#each files as file (file.url)}
            <a class="file" href={file.url}>
              <span class="kind">
                {#if iconSlot}
                  <span class="file-icon">
                    {#if file.icon}<Icon name={file.icon} size="1.25em" />{/if}
                  </span>
                {/if}
                {file.kind}
              </span>
              <span class="detail"
                >{file.arch ? `${file.arch} · ` : ''}{file.type} · {formatSize(
                  file.bytes,
                )}</span
              >
            </a>
          {:else}
            <!-- While the release loads, or if GitHub can't be reached: the
                 release page has every file. -->
            <a class="file" href={LATEST_RELEASE_URL}>
              <span class="kind">Latest release</span>
              <span class="detail"
                >{releaseFailed ? 'On GitHub' : 'Loading…'}</span
              >
            </a>
          {/each}
        </div>
        <p class="hint">{PLATFORM_NOTES[platform].hint}</p>
      </section>
    {/each}
    <section class="platform" id="browser" aria-labelledby="browser-heading">
      <h3 id="browser-heading"><Icon name="browser" size="1.5em" />Browser</h3>
      <p>Nothing to install, on any computer, phone or tablet.</p>
      <div class="files">
        <a class="file" href={PLAY_PATH}>
          <span class="kind">Play now</span>
          <span class="detail">Here, on this site</span>
        </a>
      </div>
    </section>
  </div>
  <p class="more">
    Older versions, and the source code, are on <a href={RELEASES_URL}>GitHub</a
    >.
  </p>
</main>

<footer>
  <nav>
    <a href="https://github.com/{REPO}">Source code</a>
    <a href="/privacy/">Privacy policy</a>
    <a href="https://blog.tanay.tech">Tanay PrabhuDesai</a>
  </nav>
  <p>Pull up a chair. 🎲</p>
  <p class="credits">
    Platform icons: <a href="https://www.svgrepo.com/svg/330851/linux/">Linux</a
    >,
    <a href="https://www.svgrepo.com/svg/175177/dmg-file-format-variant/">DMG</a
    >
    and
    <a href="https://www.svgrepo.com/svg/116521/rpm-file-format-symbol/">RPM</a>
    from SVG Repo;
    <a href="https://www.svgrepo.com/svg/501427/windows/">Windows</a> by
    instructure-ui (MIT);
    <a href="https://www.svgrepo.com/svg/509155/macos/">macOS</a>
    by Orchid (MIT);
    <a href="https://www.svgrepo.com/svg/341619/arch-linux/">Arch Linux</a> by
    CoreUI (GPL);
    <a href="https://www.svgrepo.com/svg/508764/android/">Android</a> by
    <a href="https://pictonic.co/">Pictonic</a>
    (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY</a>).
  </p>
</footer>

<style>
  /* The game shell pins html, body and #app to the viewport and scrolls inside
     its own containers; a landing page scrolls like a document. */
  :global(html),
  :global(body),
  :global(#app) {
    height: auto;
    min-height: 100%;
  }

  :global(body) {
    line-height: 1.6;
    overscroll-behavior: auto;
  }

  a {
    color: var(--tavern-accent);
  }

  main,
  footer {
    max-width: var(--grid-max);
    margin: 0 auto;
    padding: 0 var(--pad-page);
  }

  .hero {
    position: relative;
    text-align: center;
    padding: 4rem var(--pad-page) 3rem;
    background: radial-gradient(
      ellipse 60% 50% at 50% 100%,
      color-mix(in srgb, var(--tavern-primary) 22%, transparent),
      transparent 70%
    );
    border-bottom: 1px solid var(--border);
  }

  .topbar {
    position: absolute;
    top: var(--pad-page);
    right: var(--pad-page);
  }

  .logo {
    width: 7rem;
    height: 7rem;
    border-radius: 1.25rem;
    filter: drop-shadow(
      0 0 1.5rem color-mix(in srgb, var(--tavern-primary) 45%, transparent)
    );
  }

  h1 {
    margin: 0.75rem 0 0.5rem;
    font-size: clamp(2.5rem, 8vw, 4.5rem);
    line-height: 1.1;
    color: var(--text);
  }

  .tagline {
    max-width: 38rem;
    margin: 0 auto 2rem;
    font-size: 1.15rem;
    color: var(--text-muted);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.75rem;
  }

  .button {
    display: inline-block;
    padding: 0.8rem 1.6rem;
    border: 2px solid var(--btn-active);
    border-radius: 999px;
    color: var(--text);
    font-weight: 600;
    text-decoration: none;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .button:hover {
    background: var(--btn-hover);
  }

  .button.primary {
    background: var(--btn-active);
    color: var(--btn-active-text);
  }

  .button.primary:hover {
    background: color-mix(in srgb, var(--btn-active) 85%, var(--text));
  }

  .button.big {
    padding: 1rem 2rem;
    font-size: 1.1rem;
  }

  .category-links {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.5rem 1.25rem;
    margin-top: 2rem;
  }

  .category-links a {
    color: var(--text-muted);
    text-decoration: none;
  }

  .category-links a:hover {
    color: var(--text);
    text-decoration: underline;
  }

  h2 {
    margin: 3rem 0 0.5rem;
    font-size: var(--fs-title);
    line-height: 1.2;
  }

  .category {
    scroll-margin-top: 1rem;
  }

  .intro {
    margin: 0 0 1.25rem;
    color: var(--text-muted);
  }

  .games {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
    gap: var(--gap-grid);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .game {
    display: flex;
    flex-direction: column;
    align-items: center;
    height: 100%;
    padding: var(--pad-btn);
    border: 2px solid var(--border);
    background: var(--btn);
    color: var(--text);
    text-decoration: none;
    transition:
      background-color 120ms ease,
      border-color 120ms ease;
  }

  a.game:hover {
    background: var(--btn-hover);
    border-color: var(--btn-active);
  }

  .preview {
    width: 100%;
    aspect-ratio: 4 / 3;
  }

  .title {
    margin-top: 0.5rem;
    font-weight: 600;
    text-align: center;
  }

  .note {
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .features {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
    gap: 0.75rem 2rem;
    padding: 0;
    list-style: none;
  }

  .features strong {
    color: var(--tavern-accent);
  }

  .recommended {
    margin: 1.5rem 0;
    padding: 1.5rem;
    text-align: center;
    border: 2px solid var(--btn-active);
    background: var(--btn);
  }

  .recommended p {
    margin: 0 0 0.75rem;
  }

  .platforms {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
    gap: var(--gap-grid);
    margin-top: 1.5rem;
  }

  .platform {
    padding: 1rem 1.25rem;
    border: 1px solid var(--border);
    background: var(--btn);
  }

  .platform h3 {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
  }

  .platform p {
    margin: 0.25rem 0 0.75rem;
  }

  .files {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  /* Where the name and the details don't fit side by side, the details drop
     onto a line of their own, still on the right, rather than squeezing the
     name into a column one word wide. */
  .file {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 0.75rem;
    padding: 0.6rem 0.9rem;
    border: 1px solid var(--border);
    background: var(--bg-page);
    color: var(--text);
    text-decoration: none;
  }

  .file:hover {
    border-color: var(--btn-active);
    background: var(--btn-hover);
  }

  .kind {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 600;
  }

  /* Holds a file's icon, or the same space where it has none. */
  .file-icon {
    display: flex;
    flex: none;
    width: 1.25em;
  }

  .detail {
    margin-left: auto;
    color: var(--text-muted);
    white-space: nowrap;
  }

  .hint {
    font-size: 0.9rem;
    color: var(--text-muted);
  }

  .more {
    margin-top: 1.5rem;
  }

  footer {
    margin-top: 4rem;
    padding-block: 2rem;
    border-top: 1px solid var(--border);
    text-align: center;
    color: var(--text-muted);
  }

  .credits {
    font-size: 0.8rem;
  }

  .credits a {
    color: inherit;
  }

  footer nav {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.5rem 1.5rem;
  }

  @media (prefers-reduced-motion: reduce) {
    .button,
    .game {
      transition: none;
    }
  }
</style>
