# Tabletop Tavern

A collection of classic tabletop games, playable in a browser, on the desktop,
and (soon) on a phone — all from one codebase.

Built with Svelte 5 + TypeScript, packaged for the desktop with Tauri v2.

## Prerequisites

All tools are pinned with [mise](https://mise.jdx.dev). Once per clone:

```sh
mise install
pnpm install
```

Building the **desktop** app additionally needs Tauri's system dependencies —
see the [Tauri prerequisites](https://tauri.app/start/prerequisites/). On
Debian/Ubuntu:

```sh
sudo apt install libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
```

## Running

```sh
pnpm dev              # in a browser, with hot reload
pnpm desktop          # as a desktop app
```

## What's here

- A splash screen, then a menu of ten games.
- **Tic Tac Toe** is playable: hot-seat or against a computer opponent at four
  difficulty levels, with a coin toss, mark choice and a session scoreboard.
- **Advanced Tic Tac Toe** is playable: the variant usually called Ultimate Tic
  Tac Toe, on nine small boards, where the cell you play inside a board decides
  which board your opponent must play in next. Same setup flow and four
  difficulty levels.
- The other eight are placeholders and show a "Coming soon" label.

## Development

```sh
pnpm lint             # Prettier + ESLint
pnpm check            # svelte-check + tsc
pnpm test             # Vitest unit and component tests
pnpm e2e              # Playwright, against a production build
pnpm build            # production build into dist/
pnpm desktop:build    # desktop bundles (deb/AppImage, msi, dmg)
```

### Adding a game

1. Create `src/games/<id>/` with a root `.svelte` component, keeping the rules
   in a plain `.ts` file beside it so they can be unit-tested directly.
2. Register it in `src/lib/games.ts`:

```ts
{
  id: 'chess',
  title: 'Chess',
  status: 'ready',
  load: () => import('../games/chess/Chess.svelte'),
}
```

The menu, the `#/game/chess` route and code splitting all follow from that
entry. Games left at `status: 'wip'` render as non-interactive placeholders.

## Project layout

```
src/
  lib/games.ts          the game registry — start here
  lib/router.svelte.ts  hash router
  lib/platform.ts       web / desktop / mobile differences
  routes/               Splash, Menu, GameHost
  components/           GameCard
  games/<id>/           one directory per game
src-tauri/              Tauri shell (Rust; not touched to add a game)
e2e/                    Playwright specs
```

## Releasing

Releases are nightly and automatic. At 23:30 IST, if anything that ships has
changed, `main` is tagged with the date (`2026.12.17`, or `2026.12.17.2` for a
second release that day). That tag builds every platform and attaches the files
to a GitHub release:

- **Windows**: installer and portable `.zip`, for x64 and Arm, and an `.msi`
- **macOS**: a universal `.dmg`, and the app in a `.zip`
- **Linux**: AppImage, `.deb`, `.rpm`, an Arch package, and a portable `.tar.gz`
- **Android**: a universal APK, and a signed bundle for Google Play
- **Web**: deployed to tabletoptavern.tanay.tech on every push to `main`, and to
  itch.io with each release

To release now, run **Nightly release tag** from the Actions tab. To try a
desktop build without releasing it, run **Desktop build** with no tag. See
[DEPLOYMENT.md](DEPLOYMENT.md) for the secrets that turn on signing, Google
Play and itch.io.

## History

This started as a [Bevy](https://bevyengine.org) (Rust) app. It was migrated to
TypeScript to make web, desktop and mobile a single build rather than four
cross-compilation targets. The Bevy version is preserved in git history at
commit `5992733`.

## Licence

Copyright (C) 2026 Tanay PrabhuDesai

This program is free software: you can redistribute it and/or modify it under
the terms of the GNU Affero General Public License as published by the Free
Software Foundation, either version 3 of the License, or (at your option) any
later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
PARTICULAR PURPOSE. See the GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License along
with this program, in [LICENSE](LICENSE). If not, see
<https://www.gnu.org/licenses/>.

Because the licence covers use over a network, anyone who runs a modified
version for others to use online must offer those users its source. The game
links to this repository from its menu and the website's footer for that
reason; keep those links pointing at the source of what's actually running.

Releases up to and including `2026.12.18.3` (and every `v*` tag) were published
under the MIT licence, and anyone who has them keeps that licence for those
copies. Everything after that is under AGPL-3.0-or-later. Third-party files
keep their own licences, such as the Apache-2.0 Gradle wrapper under
`src-tauri/gen/android/`.
