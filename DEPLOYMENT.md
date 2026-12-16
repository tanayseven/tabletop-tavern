# Deployment plan

How Tabletop Tavern gets from `main` to players on every platform, modelled on
the pipeline in [`tanayseven/celebrations`](https://github.com/tanayseven/celebrations).
This is a plan: nothing below exists yet unless it says **(exists)**.

## Where we are

- **(exists)** `ci.yml`, on every push and pull request: lint, check, test,
  build and e2e for the web app; `cargo check` of the Tauri shell on Linux,
  macOS and Windows; and, on pushes to `main`, a copy of `dist-site/` (a
  landing page with the game beneath it at `/play/`) to the
  `tabletoptavern.tanay.tech` S3 bucket through an OIDC role. The landing
  page reads each platform's files from the newest release in the visitor's
  browser, so it needs no redeploy after a release.
- **(exists)** `release.yml`, on a `v*.*.*` tag pushed by hand: a draft GitHub
  release; desktop bundles from `tauri-action` (deb/AppImage, msi/nsis, a
  universal dmg); a zipped web build; then it undrafts and pushes the web build
  to itch.io's `html5` channel if `ITCH_TARGET` and `BUTLER_API_KEY` are set.
- The version, `0.4.0`, is written by hand in three places: `package.json`,
  `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
- Mobile is not wired up: `tauri android init` and `tauri ios init` work
  locally, but nothing builds or signs them in CI.

## What celebrations does that we want

1. **Nightly date releases.** Every night at 23:30 IST, `main` is tagged
   `YYYY.MM.DD` (or `YYYY.MM.DD.N` for the Nth release that day), but only if
   something that ships has changed since the last date tag. Docs, CI and editor
   settings don't count. The tag goes on its own "Release <tag>" commit, which
   carries the Android version and the store changelog, pushed atomically with
   the tag and retried if `main` moves on meanwhile.
2. **One tag fans out to every platform.** A tag pushed by a workflow doesn't
   start other workflows, so the nightly job _calls_ the platform workflows as
   reusable workflows. Each one also runs on a hand-pushed date tag, and by hand
   from the Actions tab.
3. **Every platform attaches to one GitHub release.** Whichever build gets
   there first creates it; the rest upload to it with `--clobber`.
4. **Downstream channels run even if one build fails.** itch.io and the
   website use `if: always()`, so a broken macOS build doesn't hold back
   Android. The missing file then fails the run that needed it, loudly.
5. **Stores.** Google Play: the AAB goes to internal testing, then the same
   build is promoted to closed, open and a 20% staged production rollout.
   itch.io: every form it takes, each on its own channel, and only ever the
   newest tag.
6. **Pull-request checks per platform**, limited by `paths`, so a dependency
   bump that breaks Android or desktop fails its PR instead of the nightly.
7. **Hygiene.** `MISE_PARANOID=1`; tools only from `mise.lock`;
   `concurrency` groups so deploys never finish out of order; third-party
   actions that handle keys pinned to a commit; and a Discord notification
   for every release and deploy.

## Versions

One date tag, mapped to whatever each platform requires:

| Where                                                   | Format                          | `2026.12.16`, 2nd release | Why                                                                                       |
| ------------------------------------------------------- | ------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------- |
| Git tag, GitHub, itch.io                                | `YYYY.MM.DD[.N]`                | `2026.12.16.2`            | Readable, sorts by date                                                                   |
| Tauri app version (semver)                              | `YY.M.(D×100+N)`                | `26.12.1602`              | Tauri wants semver, with no leading zeros                                                 |
| Windows MSI (`wix.version`)                             | same as above                   | `26.12.1602`              | MSI caps the parts at 255.255.65535, so `2026` can't be the major                         |
| Android `versionCode`                                   | days since 2026-01-01 × 100 + N | `34902`                   | Same formula as celebrations; always increasing; Play rejects any code it has seen before |
| Android `versionName`, iOS `CFBundleShortVersionString` | the date tag                    | `2026.12.16.2`            | Shown to players                                                                          |
| iOS `CFBundleVersion`                                   | the `versionCode`               | `34902`                   | Must increase with every TestFlight upload                                                |

- `scripts/release/version.sh <tag> [code|semver]` produces each form, ported
  from celebrations' `version.sh` with a `semver` mode added. It rejects any
  other tag shape. A unit test pins all the forms together, the way
  `splash-timeline.test.ts` pins TS to CSS.
- Builds pass the version in through `tauri build --config` and environment
  variables rather than editing files. The three hand-written `0.4.0`s become
  `0.0.0-dev` (the version of a local build), and a check fails CI if anyone
  bumps them by hand.
- The existing `v*.*.*` tags stay in history. `release.yml` is retired once the
  first nightly release has gone out.

## Platforms and channels

| Platform | Artefacts                                                          | Built on                                                    | Signing                                                                                        | Published to                                                                                       |
| -------- | ------------------------------------------------------------------ | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Web      | `dist/`                                                            | `ubuntu`                                                    | n/a                                                                                            | S3 → `tabletoptavern.tanay.tech` on every push to `main` **(exists)**; itch.io `html5` per release |
| Linux    | AppImage, `.deb`, `.rpm`, and the raw binary in `.tar.gz` for itch | `ubuntu-24.04` (links WebKitGTK 4.1)                        | none                                                                                           | GitHub release; itch `linux`                                                                       |
| Windows  | NSIS `.exe`, `.msi`, and a portable `.zip` for itch                | `windows-latest`                                            | Unsigned at first; Azure Trusted Signing later (see "Later")                                   | GitHub release; itch `windows`                                                                     |
| macOS    | universal `.dmg`, and the `.app` in a `.zip` for itch              | `macos-latest`                                              | Developer ID + notarisation when `APPLE_*` secrets are set; ad-hoc otherwise (as celebrations) | GitHub release; itch `mac`                                                                         |
| Android  | universal APK, signed AAB                                          | `ubuntu` with the runner's SDK + NDK, `tauri android build` | Upload keystore from secrets; the AAB is skipped without them                                  | GitHub release (APK); itch `android`; Google Play internal → alpha → beta → production 20%         |
| iOS      | IPA                                                                | `macos-latest`, `tauri ios build`                           | Distribution certificate + provisioning profile                                                | TestFlight (later)                                                                                 |

## Workflows

| File                | Triggers                                                                                                                                                                      | Does                                                                                                                                                                                                                                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml` (trimmed)  | pull request, push to `main`                                                                                                                                                  | Lint, check, unit tests, build, e2e, and `node scripts/check-doc.mjs docs/*.html`. Its deploy job moves out to `deploy.yml`                                                                                                                                                                                               |
| `nightly-tag.yml`   | cron `0 18 * * *` (23:30 IST), dispatch                                                                                                                                       | Port of celebrations' job. The "not shipped" paths are `docs/`, `*.md`, `.github/`, `scripts/check-doc.mjs`, `e2e/`, `.idea/` and editor files. Writes the release commit (Android `version.properties`, Play changelog), tags it, pushes atomically with 3 retries, then calls `desktop`, `android`, `itch` and `deploy` |
| `desktop.yml`       | date tag, `workflow_call(tag)`, dispatch (tag optional → `dev` build kept as an artifact), PR on `src-tauri/**`, `mise.*`, `package.json`, `pnpm-lock.yaml`, `vite.config.ts` | Matrix over linux/windows/macos with `tauri build`, version from `version.sh`; macOS keychain import when `APPLE_CERTIFICATE` is set; uploads to the tag's release                                                                                                                                                        |
| `android.yml`       | date tag, `workflow_call(tag)`, dispatch(tag)                                                                                                                                 | `tauri android build --apk --aab`; signs with the upload key; attaches the APK; publishes the AAB to Play internal testing with `r0adkll/upload-google-play` (pinned to a commit), then `play-release.sh … alpha beta production:0.2`                                                                                     |
| `android-check.yml` | PR on `src-tauri/**`, `src-tauri/gen/android/**`, `package.json`, `pnpm-lock.yaml`, `mise.*`                                                                                  | Unsigned debug APK, so a breaking dependency fails the PR                                                                                                                                                                                                                                                                 |
| `itch.yml`          | `workflow_call(tag)`, dispatch(tag)                                                                                                                                           | Downloads the release's files and pushes each to its channel (`html5`, `windows`, `mac`, `linux`, `android`) with butler, refusing any tag that isn't the newest. Only when `BUTLER_API_KEY` is set                                                                                                                       |
| `deploy.yml`        | push to `main`, `workflow_call`                                                                                                                                               | The S3 deploy, moved out of `ci.yml` and made callable, with `concurrency: deploy-website` and `cancel-in-progress: false`. Gains `Cache-Control` headers: `no-cache` on `index.html`, `immutable` on hashed `assets/*`. Without those, the S3-only role (which can't invalidate CloudFront) serves a stale `index.html`  |
| `notify.yml`        | `workflow_run` of the five above                                                                                                                                              | Posts to Discord through `CI_NOTIFY_WEBHOOK`; skips PR runs                                                                                                                                                                                                                                                               |
| `ios.yml` (later)   | `workflow_call(tag)`, dispatch                                                                                                                                                | `tauri ios build --export-method app-store-connect`, uploads to TestFlight with an App Store Connect API key                                                                                                                                                                                                              |

All of them: `actions/checkout@v7` and `jdx/mise-action@v5` (from today's
`@v4`/`@v2`), each installing only the tools from `mise.lock` that the job
needs (`install_args`), with `MISE_PARANOID: 1`.

## Scripts

Ported from celebrations into `scripts/release/`. Each gets tests that run it
against stand-ins, as celebrations' `scripts/test/` does.

- `version.sh`: tag to `code` or `semver`, as tabled above.
- `notes.sh`: commit subjects since the previous date tag, at most 500
  characters, for Play and F-Droid.
- `itch.sh`: the multi-channel push with the newest-only guard;
  `ITCH_GAME=tanayseven/tabletop-tavern`.
- `play-release.sh`: promotes a Play build across tracks, one edit per track.

## Secrets and variables

| Name                                                                                                                           | Used by     | Needed for              |
| ------------------------------------------------------------------------------------------------------------------------------ | ----------- | ----------------------- |
| `AWS_ACCOUNT_ID` **(exists)**                                                                                                  | deploy      | Web                     |
| `BUTLER_API_KEY`                                                                                                               | itch        | itch.io                 |
| `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_PASSWORD` | desktop     | Signed, notarised macOS |
| `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`                                                           | android     | AAB for Play            |
| `PLAY_SERVICE_ACCOUNT_JSON`                                                                                                    | android     | Publishing to Play      |
| `CI_NOTIFY_WEBHOOK`                                                                                                            | notify      | Discord                 |
| `APP_STORE_CONNECT_API_KEY*`, iOS certificate and profile                                                                      | ios (later) | TestFlight              |

Every job checks for its secret and skips with a message rather than failing,
so the pipeline is useful before any store is set up.

## Rollout

Each phase is one pull request, merged and seen working before the next.

1. **Versions.** `version.sh` and its tests; `0.0.0-dev` in the three files;
   the CI check against hand-bumped versions. _Verify:_ `version.sh 2026.12.16.2 semver`
   prints `26.12.1602`, `code` prints `34902`; a local `tauri build --config`
   produces an MSI named with that version.
2. **Nightly tag + desktop + website.** `nightly-tag.yml`, `desktop.yml`, and
   `deploy.yml` split out of `ci.yml`. _Verify:_ dispatch with no changes →
   "nothing to release"; touch `src/` → tag `YYYY.MM.DD`, a release with three
   desktop builds; dispatch again the same day → `.2`; a docs-only change →
   no tag.
3. **itch.io, all channels.** `itch.yml` and `itch.sh`. _Verify:_ every channel
   shows the tag as its version on itch; re-running an older tag is refused.
4. **Android + Google Play.** Commit the `src-tauri/gen/android` project;
   `android.yml`, `android-check.yml`, `play-release.sh`; the Play listing set
   up by hand first (Play needs one manual AAB upload before the API accepts
   any). _Verify:_ the APK installs on a device; the internal track gets the
   build; the staged rollout shows 20%.
5. **Notifications.** `notify.yml`. _Verify:_ one message per release that
   names each channel's outcome.
6. **Retire `release.yml`.**

## Later

- **iOS / TestFlight** (`ios.yml`). Needs an Apple Developer account, App
  Store Connect app record, and certificates as secrets.
- **Auto-update for desktop** via Tauri's updater plugin, signing a
  `latest.json` on each release. Needs an updater key pair, and a decision on
  whether the store and package-manager builds update themselves.
- **Windows code signing** (Azure Trusted Signing). Until then SmartScreen
  warns on first run.
- **F-Droid.** Harder than for celebrations' Capacitor app: F-Droid builds
  from source, so it would need the Rust toolchain, NDK and Tauri CLI in its
  build recipe, reproducibly. Worth a separate spike.

## Decisions needed before starting

1. **Android/iOS application id.** Today it's `com.tanayseven.tabletoptavern`;
   celebrations uses `tech.tanay.<app>`. It can never change once on Google
   Play, so decide before phase 4.
2. **Nightly time and timezone.** Assumed 23:30 IST, as celebrations.
3. **Production rollout share.** Assumed 20% staged, rolled out by hand.
4. **Drop the MSI** and ship only the NSIS installer on Windows? That would
   lift the MSI version cap, so the semver could carry the full year. Assumed:
   keep the MSI, with the mapped version.
5. **itch.io game slug.** Assumed `tanayseven/tabletop-tavern`.
