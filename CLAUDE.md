# Tabletop Tavern

A collection of tabletop games, built as a Svelte 5 + TypeScript SPA and shipped
to web, desktop (Tauri v2) and — eventually — mobile from one codebase.

Currently: a splash screen that transitions into a menu of fifty games, all
playable, grouped into six categories with a search box at the top. Each menu
card plays a tiny looping preview of its game.

This was a Bevy (Rust) app until the migration on the `ts-migration` branch. If
you need the original, it's at commit `5992733`.

## Toolchain

Node, pnpm, Rust and butler are pinned via `mise` — see `mise.toml` and
`mise.lock`. Run `mise install` once per clone. Don't rely on a system-wide
`node`/`pnpm`; prefix commands with `mise x --` (e.g. `mise x -- pnpm test`) or
use the `mise run` tasks.

Rust is still pinned because **Tauri's shell is Rust**. It is a build-time
dependency of packaging only — no application logic lives in `src-tauri/`, and
adding a game never means touching Rust.

## Commands

| Command              | What it does                                    |
| -------------------- | ----------------------------------------------- |
| `pnpm dev`           | Vite dev server with hot reload                 |
| `pnpm build`         | Production build into `dist/`                   |
| `pnpm lint`          | Prettier check + ESLint                         |
| `pnpm format`        | Prettier write                                  |
| `pnpm check`         | `svelte-check` + `tsc` (types inside templates) |
| `pnpm test`          | Vitest unit + component tests                   |
| `pnpm e2e`           | Playwright, against a real production build     |
| `pnpm desktop`       | `tauri dev` — the desktop app                   |
| `pnpm desktop:build` | `tauri build` — desktop bundles                 |
| `pnpm dev:site`      | Vite dev server for the website landing page    |
| `pnpm build:site`    | The website into `dist-site/` (game at `play/`) |
| `pnpm preview:site`  | Serve `dist-site/` as the website does          |
| `pnpm signal`        | The online-play signalling server, on port 8787 |

CI runs `lint`, `check`, `test`, `build` and `e2e`. Keep `pnpm lint` clean before
pushing; CI fails on unformatted code.

## Structure

- `src/main.ts`, `src/App.svelte` — entry point and route outlet
- `src/app.css` — design tokens (see below) and resets
- `src/lib/games.ts` — **the game registry**; single source of truth for the menu
  and for `/game/:id` routing
- `src/lib/router.svelte.ts` — hash router (`#/`, `#/menu`, `#/game/:id`)
- `src/lib/platform.ts` — `isDesktopApp` / `isWeb` / `quitApp()`
- `src/routes/` — `Splash`, `Menu`, `GameHost`
- `src/components/GameCard.svelte` — one menu button
- `src/games/<id>/` — one directory per game
- `src/games/shared/` — rule code belonging to no single game: the 3x3 line
  geometry (`grid3.ts`), the strike-through drawn over a winning 3x3 line
  (`StrikeThrough.svelte`, used at both levels of Advanced Tic Tac Toe), the
  pre-game setup flow (`setup.ts`), and the difficulty vocabulary
  (`difficulty.ts`). The in-game stat tiles are there too: `hud/HudLayout.svelte`
  puts them beside the board when both fit and directly above it otherwise.
  Every game's local screen uses it, a new game should too, and
  `e2e/games/hud.spec.ts` fails without an entry for it; online screens still
  draw their own readouts. Every game also
  passes `HudLayout` a `createHistory()` (`hud/history.svelte.ts`) for the
  hideable History section, and words its entries in its own `history.ts`:
  add them where a change is committed, for people and computers alike, and
  never let one reveal what the board hides. `e2e/games/history.spec.ts` fails
  for a game without a scenario in `e2e/games/history/`. It sits under `src/games/` rather
  than `src/lib/` because everything in `src/lib/` is shell infrastructure that
  knows nothing about game rules
- `src-tauri/` — the Tauri shell
- `src/lib/net/`, `src/routes/Online.svelte`, `src/routes/online/` — online
  play: the room protocol, the host and guest ends, WebRTC, and the lobby (see
  Online play below)
- `server/signal/` — the signalling server online play uses to connect
  players; its own pnpm workspace package
- `site/index.html`, `src/site/` — the website's landing page (see Website below)
- `e2e/` — Playwright specs
- `docs/` — game design documents, one standalone HTML page per game plus
  `docs/index.html`

## Docs

- `docs/*.html` game design/planning documents describe scope, rules, and
  behavior only — no code-specific details (file paths, function/type names,
  code blocks). They should stay readable to someone who doesn't read code.

This is why the Tic Tac Toe doc survived the migration from Bevy unchanged: it
described behaviour rather than Rust, so it remained the spec for the TypeScript
rewrite. Keep new game docs to that standard — `docs/advanced-tic-tac-toe.html`
follows it, and was written and reviewed before any of that game was built.

There is one page per entry in `GAMES`, named after its id, and
`docs/index.html` links them in menu order. Each page is self-contained so it
opens straight from disk: it carries its own copy of the palette, and an inline
script runs an **interactive mockup** of the game with a **Test cases** panel.
Each case in the doc's Testing section is either a button that sets up that
position and says what to click and what should happen, or is marked "check in
the app" when a sketch can't show it. The mockup is a sketch for trying the
rules, not the game; nothing in `src/` uses it. `src/docs.test.ts` fails if a
game has no page, a page's palette drifts from `src/app.css`, a literal colour
appears outside it, or a code block creeps into the prose.

Every item in a doc's "Out of scope" list also gets a detailed plan of its own
under an **Out-of-scope plans** section (after Testing, before Open
questions): summary, behaviour and rules, interface and layout, dependencies,
testing, open questions and a rough size. Out of scope means "not in the first
version", never "unplanned".

`node scripts/check-doc.mjs docs/<id>.html` checks a page against all of the
above: palette copy, literal colours, code blocks, required sections, a plan
for every out-of-scope item, and that the mockup loads and every test-case
button runs without errors. Run it on any page you write or edit.

Trademarked games are documented under generic names with original content
(for example Falling Blocks, Maze Chase, Word Tiles); no page names a
trademarked product, even to say it isn't one.

The docs were Markdown until December 2026; the originals are in git history.

Where two docs disagree, say so in the newer one. Tic Tac Toe's Hard plays
perfectly because that game can be searched to the end; Advanced Tic Tac Toe's
cannot, so its doc states plainly that Hard is strong but beatable rather than
quietly reusing the older promise.

## Conventions

### Adding a game

1. Check `src/games/shared/` first — the 3x3 line geometry, the pre-game setup
   flow (mode → difficulty → toss → mark → play) and the `Difficulty`/`Rng`
   vocabulary are already there. So is the setup flow's look: `ModeIcon.svelte`
   goes beside the mode buttons' words, and `coin/CoinToss.svelte` is the
   whole toss step (the game keeps its own `pendingToss`, `call` and
   `acknowledgeToss`; it passes the outcome sentence). Decorative motion
   goes through `motion.ts`, which skips it under reduced motion and in
   jsdom, so unit tests see results at once. Every two-player game uses the setup flow;
   games whose sides aren't X/O (Light/Dark, Solid/Ring) map them onto it
   locally.
2. Create `src/games/<id>/`, keeping the rules in plain `.ts` files beside the
   component so they can be unit-tested without rendering anything. Tic Tac Toe
   is the worked example: `board.ts` (rules), `ai.ts` (opponent), and a thin
   `TicTacToe.svelte` over the top. Advanced Tic Tac Toe is the second one, and
   names its rules module `game.ts` because with two board levels in play
   `board.ts` would be ambiguous.
3. Add an entry to `GAMES` in `src/lib/games.ts` with a `category`,
   `status: 'ready'` and a `load: () => import(...)`. Optional `keywords` are
   other names the menu search should match (Kalah for Mancala) — never a
   trademarked product name.
4. Write the menu preview: `src/previews/games/<id>.ts`, whose default export
   builds a `Scene` from the helpers in `src/previews/kit.ts`. It's picked up
   automatically, and `src/previews/previews.test.ts` fails for a registered
   game without one.
5. Write its design doc, `docs/<id>.html`, and add it to `docs/index.html`
   under its category (see Docs above).

Nothing else in the app needs to change. The dynamic import is what keeps each game in its
own chunk, so the menu doesn't pay for games nobody opened. Games without a
`load` (status `'wip'`) render a "Coming soon" label and are non-interactive;
none do today, but the path stays tested.

### Online play

A room holds up to ten people. The host's device runs the game: guests send
only what they want to do, the host checks it against the game's own rules,
and everyone is sent a fresh view of the room. Nobody's device holds anything
it isn't allowed to see, except the host's. There is no public list of
rooms. Players reach it from the menu's Play online button, or from the
Play online button in the header of any game that has an `online` entry,
which opens `#/online?game=<id>` so the room starts with that game chosen.
Normally the signalling server introduces devices: the host shares the
room's link (or six-letter code) and anyone who opens it joins. If the host
can't reach the server, or a guest can't, the host falls back to invites: a
single-use link per guest, answered by a reply code the host pastes in, each
carrying one side's whole WebRTC description deflated and base64url-encoded
(`invite.ts`). Both paths exchange the same complete offer and answer; the
server only carries them, so there is one connection code path.

- `src/lib/net/protocol.ts` — the messages, the `RoomView` every screen is
  drawn from, and **`NetGame`**, the interface a game implements to be played
  online. Its `apply` receives whatever a guest sent, unchecked, so it must
  validate the action's shape as well as its legality.
- `host.ts` / `guest.ts` — the two ends of a room. Neither touches the network
  or the DOM: they talk over a `Channel`, which is a WebRTC data channel in the
  app and an in-memory pair in `room.test.ts`.
- `peer.ts` — WebRTC. The host always makes the offer, one connection per
  guest. Candidates are never trickled: each side waits for gathering to
  finish (or a few seconds, as long as it has at least one).
- `signal.ts` — the signalling client, which gives up after six seconds so
  the fallback starts quickly. `invite.ts` — invites and reply codes.
- `session.svelte.ts` — the room this window is in, at module level so moving
  between the lobby and a game never drops the connection.

To make a game playable online, add `net.ts` beside its rules (the
`NetGame`, with a `computer` if it has an opponent), an `Online.svelte`
that draws a view and calls `act`, an `online.ts` exporting both, and point
the registry entry's `online` at it. A game with lobby choices (race or co-op,
a board size, a puzzle's difficulty) declares them as `NetGame.options`; the
host picks them in the lobby, every member sees the choice, and `init`
receives them. They are fixed once the game starts.
One-player games (puzzles, solitaires) don't write a `NetGame` by hand: they
give their solo rules to `soloNetGame` in `src/lib/net/solo.ts`, which adds a
race mode (the same puzzle for everyone, each on their own board with the
same random stream, first to finish wins) and a co-op mode (one shared
board), and their online screen shows `shared/SoloStandings.svelte`. Tic Tac Toe is the worked example; its
board is shared between the local and online screens as `BoardGrid.svelte`.
Unit-test the `NetGame` directly, and add the game to `e2e/online.spec.ts` if
it needs more than the generic flow.

`pnpm dev` talks to `pnpm signal` (see `.env.development`); production builds
use `wss://tavern-signal.tanay.tech`, deployed from personal-cloud
(`ovh-vps/tavern-signal/`; bump the image tag there to upgrade). ICE servers
come from the signalling server when it answers, so a TURN relay can be added
there without an app release; otherwise a public STUN server (`config.ts`).
The e2e suite starts its own signalling server and points the browsers at it,
or at nothing to test the fallback, through the `tavern.signal-url`
localStorage key, and turns STUN off with `tavern.ice`. Chrome hides local
addresses behind mDNS names, which a CI runner can't resolve, so
`playwright.config.ts` turns that off.

A room-link guest whose connection drops reconnects through the server for
two minutes; an invite guest needs a new invite. Mid-game the host holds the
seat either way, and the rejoin token (sessionStorage, per room) reclaims it.

Where WebRTC is missing (some Linux webviews), the online screen says so and
points at the web version rather than failing to connect.

### Menu previews

The preview is decorative and must stay cheap: a scene is a static board plus a
few sprites and a list of steps, each patching a handful of properties. One
shared clock (`src/previews/clock.ts`) ticks every card together, runs only
while some card is on screen and the tab is visible, and reduced motion shows
the finished picture instead. The browser animates the steps with CSS
transforms, so no script runs per frame.

**Don't import one game's modules from another.** That quietly turns its rule
module into a public API and the first game can no longer change it freely.
Promote the shared part into `src/games/shared/` instead — but only when it is
genuinely game-agnostic and has at least two real consumers. Anything that
lands there needs a signature that doesn't assume one game's shape: `grid3.ts`
works on a bare `Cell[]` rather than a `Board` precisely so it can serve the
cells of a small board and the nine board owners above them.

### Design tokens

All colours, spacing and font sizes live as custom properties in `src/app.css`.
Spacing and type are carried over from the Bevy build (its `Color::srgb()`
values ×255); the colours are not — they're a warm tavern palette in light and
dark. Don't hardcode a colour in a component — use the variables. There's a
test in `src/tokens.test.ts` that fails if one creeps in.

The palette comes in two namespaced sets, so a game can be re-themed without
dragging the shell with it:

- `--tavern-*` — the shell: splash, menu, game-host chrome
- `--game-*` — the playing surface, at higher contrast so pieces and grid lines
  stay legible

Components don't reference either set directly. They use the **roles** below
them (`--bg-page`, `--btn`, `--text`, `--border`, …), which resolve through
whichever palette is live, so a palette swap only touches the top of `app.css`.

Light is the default and dark follows `prefers-color-scheme`. `data-theme` on
`<html>` overrides the preference. The dark palette is written out twice — CSS
can't share one declaration block between a media query and an attribute
selector — and `tokens.test.ts` pins the two copies together.

`index.html` is the one place a literal colour is allowed: it paints the
background before the stylesheet loads, so it can't reference a token. The same
test pins it to `--tavern-bg`.

### Switching theme

`src/lib/theme.svelte.ts` owns `data-theme`: it stores the player's choice, and
removes the attribute entirely when there is none, so the media query stays in
charge until they actually pick. `ThemeToggle.svelte` is the button, and sits in
the menu's top bar and the game-host header — the palette is most likely to
grate mid-game, and backing out to the menu to change it would end the round.

**The stored choice can't be applied from an inline script.** That's the usual
way to beat the flash, but `tauri.conf.json` sets `script-src 'self'`, which
blocks inline scripts, and that CSP should stay as it is. `initTheme()` runs
from `main.ts` before `mount()` instead: the stylesheet is already linked by
then, so the attribute lands before Svelte renders. There's a regression test in
`e2e/app.spec.ts` that reloads the page and checks the palette survives.

Not every webview implements `matchMedia` (and jsdom doesn't, which is how the
component tests reach that path), so reading the system preference is guarded
and falls back to light.

Menu buttons scale with the viewport: `--card-width` / `--card-height` are
`clamp()`ed vmin values matching the Bevy build's `GAME_BUTTON_VMIN` constants,
and the label font is a fixed fraction of the clamped height so it tracks the
button instead of drifting at the extremes.

### Layout traps this codebase has already hit

- **Never centre a scrollable container with `justify-content: center`.**
  Overflow goes off the _top_, where scrolling can't reach it. `safe center` is
  the documented fix, but Vite's CSS minifier drops the `safe` keyword and
  silently restores the bug. Use `margin-block: auto` on the content instead —
  see `Menu.svelte`. There's a regression test in `e2e/app.spec.ts`.
- **Don't size a grid item as a percentage of an `auto` column.** It's circular,
  and the item silently collapses to its text width. Put the explicit width on
  `grid-template-columns` and let the item fill it — see `Menu.svelte`.
- **Set both grid axes when every track must stay equal — at _every_ nesting
  level.** `grid-template-columns` alone leaves the rows implicit and therefore
  content-sized, so a textless cell is short and grows the moment content lands
  in it — which resized the Tic Tac Toe board on every move. `aspect-ratio` on
  the container doesn't save you; it fixes the container, not the track
  distribution. The Advanced Tic Tac Toe board is two nested grids and needs
  both axes on both. There's a regression test for each in `e2e/app.spec.ts`.
- **A grid or flex item won't shrink below its content by default.** `min-width`
  and `min-height` are `auto` on items, so a large glyph blows out a track
  instead of overflowing its own box. Every item in both of Advanced Tic Tac
  Toe's grids sets `min-width: 0; min-height: 0` — without it the owner glyph
  un-squares the whole board at small sizes. Related: anything overlaid on a
  track (that owner glyph) must be absolutely positioned, so it never takes
  part in sizing the tracks underneath it.
- **`opacity` blends an element into whatever is behind it, which may be a
  themed colour.** Dimming the unplayable boards with `opacity` darkened them in
  the light palette and washed them out in the dark one, because the surface
  behind them is `--game-grid` — dark in one theme and light in the other. If a
  signal has to read the same in both, change the element's own colour with
  `color-mix()` rather than fading it. Check both palettes before believing a
  screenshot, and let the transitions settle first: the cells carry a 120ms
  `background-color` transition, so a shot taken straight after a theme switch
  catches the palette mid-fade and is worth nothing.
- **Don't insert content into a centred column mid-interaction.** Conditionally
  rendering the Tic Tac Toe endgame buttons grew the column at game over and
  shunted the board 35px upwards just as the player was looking at it. Render
  the element always and hide it (`visibility: hidden` plus `inert`, so it stays
  out of the focus order and the accessibility tree) to reserve its space.
  There's a regression test in `e2e/app.spec.ts`.
- **Hover is not universal.** Hover-only affordances are invisible on a phone,
  which is why the "Coming soon" label is always visible rather than a tooltip.
  If you do add one, gate it on `@media (hover: hover) and (pointer: fine)` and
  provide a fallback.
- **Text inside a button becomes part of its accessible name.** If a button
  carries supplementary text, give it an explicit `aria-label` so screen readers
  announce the name and the description separately.
- **`@keyframes` offsets can't use `var()`.** Where a timeline exists in both TS
  and CSS (the splash), keep the constants in a module and add a test that reads
  the component and pins the two together — see `splash-timeline.test.ts`.

### Platform differences

Quit exists only in the desktop app. That's gated in three places which must
stay in agreement: the `cfg` in `src-tauri/Cargo.toml`, `platforms` in
`src-tauri/capabilities/desktop.json`, and `isDesktopApp` in
`src/lib/platform.ts`. Web has no process to exit; mobile shouldn't self-quit.

### Tauri

`tauri.conf.json` sets a strict CSP. `style-src` allows `'unsafe-inline'`
because `index.html` carries an inline anti-flash background style; `script-src`
is `'self'` and should stay that way.

**The desktop window is portrait (600×900), and that's deliberate.** The games
size their board with the same rule — `min(90vw, 55vh, 420px)` — so there is one
number to reason about; it stops growing at 420px, reached at any width from
~470px once the window is ~764px tall. Extra width past that is empty margin
either side of the board, while the menu's cards need the height: with fifty games
the menu scrolls at any size, so its fixed header and search box carry it,
and a taller window still shows more of it. 1000px tall isn't the default because a
1366×768 or 1280×800 laptop would open it partly off-screen. An 81-cell board is
height-bound in a way a 9-cell one isn't, so Advanced Tic Tac Toe strengthens
the portrait choice rather than straining it.

The minimums (400×600) are where things actually break rather than merely look
cramped: below 400px wide the score line wraps and the endgame buttons can't sit
side by side (`min-width: 160px` each), so the game screen overflows at any
height; below ~600px tall the board screen overflows too.

Advanced Tic Tac Toe is now what the minimum is really pinned by. Sharing the
420px cap puts its cells at roughly 39px in the default window and 29px at
400×600 — cramped, but still clickable, and the board stays square with no
sideways scroll (there's an e2e test at exactly that size). Growing this game's
board past Tic Tac Toe's was considered and rejected: one sizing rule across
both games is worth more than a few pixels per cell. Revisit if a third game
wants a different shape.

Most of the fifty games are square boards, which is what keeps portrait the
right shape, but the card tables (Klondike, Spider, FreeCell) are genuinely
wide and several screens are tight at 400×600. Darts, Backgammon, Twenty-One
and Sea Battle cap their board by the height left after their other rows
(`calc(100vh - …px)`) because the shared rule alone overflowed the stage. A
game that carries more than a status line and an endgame row under its board
needs the same check.

**Fit it with Linux's fonts, not just the Mac's.** CI runs on Ubuntu, where
`system-ui` resolves to DejaVu Sans: noticeably wider and taller than San
Francisco, so text that fits on one line locally wraps there. Seven layouts
passed every e2e test on macOS and overflowed in CI by 4–69px. Verdana has
near-identical metrics and is on every Mac: put it first in the `body`
font stack in `src/app.css` (temporarily, never committed) and run the e2e
specs to reproduce CI's numbers. The game header is pinned to one line (the
title truncates) for the same reason.

## Website

tabletoptavern.tanay.tech has a landing page at `/`, in the manner of
celebrations.tanay.tech: the games by category, each card a link straight into
that game, and a Download section. The game itself is served beneath it at
`/play/`. **Only the website has it**: it's built by its own config,
`vite.site.config.ts`, so `dist/` (which the desktop app and itch.io ship) is
the game alone. `pnpm build:site` builds the page into `dist-site/` and then the
game into `dist-site/play/`, and that directory is what deploys.

- The cards reuse `GamePreview` and the registry, so a new game appears on the
  landing page with nothing to change here. Each category needs one line in
  `CATEGORY_INTROS` (`src/site/content.ts`); the typecheck fails without it.
- Download links are read from the GitHub API in the visitor's browser, so a
  release shows up without redeploying; if GitHub can't be reached each
  platform links to the latest release page. Which file goes under which system
  is `src/site/release.ts`.
- Links from when the game was at `/` (`/#/game/chess`) redirect to `/play/`.
- The S3 origin doesn't add `index.html` to a path without a trailing slash, so
  always link to `/play/`, never `/play`.
- `e2e/site.spec.ts` runs against `dist-site/` on port 4174.

## CI/CD

The release pipeline is ported from `tanayseven/celebrations`; DEPLOYMENT.md has
the whole of it, and the secrets each store needs.

- `ci.yml` — on every push and pull request: lint, check, unit tests, release
  script tests, the game and website builds, and e2e, plus `cargo check` of the
  Tauri shell on all three desktop systems. On pushes to `main` it deploys the
  website (see Website above).
- `nightly-tag.yml` — at 23:30 IST, tags `main` `YYYY.MM.DD` (or `.N`) if
  anything that ships has changed since the last date tag, then calls
  `desktop.yml`, `android.yml` and `itch.yml` for it. A tag pushed by a workflow
  doesn't start other workflows, which is why it calls them.
- `desktop.yml` — Linux (AppImage, .deb, .rpm, Arch, portable .tar.gz),
  Windows x64 and Arm (installer, portable .zip; .msi for x64) and universal
  macOS (.dmg, .app in a .zip), attached to the tag's release. On a pull
  request that touches the shell or the toolchain it builds them unreleased.
- `android.yml` — a universal APK, and with the upload key a signed bundle,
  published to Google Play when its service account is set.
  `android-check.yml` builds an arm64 APK for pull requests.
- `itch.yml` — every form of the release on its own itch.io channel.

**Versions come from the date tag, never from a file.** The `0.0.1` in
`package.json`, `tauri.conf.json` and `Cargo.toml` is what a local build
carries; `scripts/release/version.sh` maps a tag to Tauri's semver and
Android's versionCode, and the workflows pass them in with `--config`.

**The Android project in `src-tauri/gen/android` is committed**, as Tauri
generates it once and expects it kept. Its `app/build.gradle.kts` is edited by
hand for release signing and the version name, so don't regenerate it with
`tauri android init` without carrying those across.

Release files are named `tabletop-tavern-<tag>-<platform>.<type>`. That name is
written in `collect-desktop.sh`, `android.yml`, `itch.sh` and the website's
`src/site/release.ts`, so change them together.

## Git

- Never add a co-author trailer (e.g. "Co-Authored-By: Claude") to commits.
