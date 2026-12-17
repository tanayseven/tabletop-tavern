# Deployment

How Tabletop Tavern gets from `main` to players on every platform. The pipeline
is ported from [`tanayseven/celebrations`](https://github.com/tanayseven/celebrations);
where it differs, this says why.

## Releases

Every night at 23:30 IST, `nightly-tag.yml` tags `main` with the date in IST,
`YYYY.MM.DD`, or `YYYY.MM.DD.N` for the Nth release that day, but only if
something that ships has changed since the last date tag. Docs, tests, CI, the
release scripts, editor settings and the website's landing page don't count.

It then calls each platform's workflow for the tag, as a tag pushed by a
workflow doesn't start other workflows. Each of them also runs on a date tag
pushed by hand, and from the Actions tab. They all attach to one GitHub
release: whichever build gets there first creates it, and the rest upload to it
with `--clobber`. itch.io runs with `if: always()`, so one broken build doesn't
hold back the others; the missing file then fails the itch.io run, loudly.

Unlike celebrations, the tag goes on `main`'s own commit, with no "Release
<tag>" commit. Celebrations writes one because F-Droid reads the version from
the tagged source; with no F-Droid build here, there's nothing to write, and a
bare tag can't conflict with a merge that lands while the job runs.

The old `v*.*.*` tags stay in history; `v0.5.0` was the last of them.

## Versions

One date tag, mapped to whatever each platform requires by
`scripts/release/version.sh <tag> [code|semver]`:

| Where                                     | Format                          | `2026.12.16`, 2nd release | Why                                                                       |
| ----------------------------------------- | ------------------------------- | ------------------------- | ------------------------------------------------------------------------- |
| Git tag, GitHub, itch.io, Android name    | `YYYY.MM.DD[.N]`                | `2026.12.16.2`            | Readable, sorts by date                                                   |
| Tauri app version, Windows MSI (`semver`) | `YY.M.(D×100+N)`                | `26.12.1602`              | Tauri wants semver with no leading zeros; MSI caps parts at 255.255.65535 |
| Android `versionCode` (`code`)            | days since 2026-01-01 × 100 + N | `34902`                   | Same as celebrations; always increasing; Play refuses a code it's seen    |

The files say `0.0.1`, the version of a local build (Tauri refuses `0.0.0` for
Android). Builds pass the real one in
with `tauri build --config`; Android's version name comes from `RELEASE_TAG` in
`src-tauri/gen/android/app/build.gradle.kts`. Tauri's own versionCode formula
(major × 1,000,000 + minor × 1,000 + patch) would go backwards across a month
with this semver, so the code is always passed in explicitly.

## Platforms and channels

| Platform | Files (`tabletop-tavern-<tag>-…`)                                             | Built on                               | Signing                                                | Published to                                                    |
| -------- | ----------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------- |
| Web      | `dist-site/` (landing page, game at `/play/`)                                 | `ubuntu`                               | n/a                                                    | S3 → tabletoptavern.tanay.tech on every push to `main`; itch.io |
| Linux    | `linux-x64.AppImage`, `.deb`, `.rpm`, `.pkg.tar.zst` (nfpm), `.tar.gz`        | `ubuntu-24.04` (WebKitGTK 4.1)         | none                                                   | GitHub release; itch.io                                         |
| Windows  | `windows-{x64,arm64}-setup.exe`, `windows-{x64,arm64}.zip`, `windows-x64.msi` | `windows-latest`; Arm cross-compiled   | none yet: SmartScreen warns on first run               | GitHub release; itch.io                                         |
| macOS    | `macos.dmg`, `macos.zip` (universal)                                          | `macos-latest`                         | Developer ID + notarisation with the `APPLE_*` secrets | GitHub release; itch.io                                         |
| Android  | `android.apk` (universal), `android.aab`                                      | `ubuntu` with the runner's SDK and NDK | the upload key; without it, a throwaway debug key      | GitHub release (APK); itch.io; Google Play                      |

`scripts/release/collect-desktop.sh` gathers Tauri's bundles under those names
and makes the portable archives and the Arch package, which Tauri doesn't.
The same names are written in `android.yml`, `itch.sh` and the website's
`src/site/release.ts`, which reads the newest release from GitHub in the
visitor's browser, so the website needs no redeploy after a release.

## Workflows

| File                | Triggers                                                    | Does                                                                                                    |
| ------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `ci.yml`            | pull request, push to `main`                                | Lint, check, unit and release-script tests, builds, e2e, `cargo check`; deploys the website from `main` |
| `nightly-tag.yml`   | cron `0 18 * * *` (23:30 IST), dispatch                     | Tags `main` if something shipped changed, then calls `desktop`, `android` and `itch`                    |
| `desktop.yml`       | date tag, `workflow_call(tag)`, dispatch, PR on shell/tools | Builds all four desktop targets; releases for a tag, keeps a `dev` build as artifacts otherwise         |
| `android.yml`       | date tag, `workflow_call(tag)`, dispatch(tag)               | APK and (with the key) bundle; attaches them; Play internal → alpha, beta, production 20%               |
| `android-check.yml` | PR on shell/tools, dispatch                                 | An unreleased arm64 APK, so a breaking dependency fails the PR                                          |
| `itch.yml`          | `workflow_call(tag)`, dispatch(tag)                         | Pushes every form to its own channel with butler, refusing any tag that isn't the newest                |

Every job installs only the tools from `mise.lock` it needs, with
`MISE_PARANOID=1`. The Play upload action, which is handed the key, is pinned
to a commit.

## Setting up the stores

Every job checks for its secret and skips with a message rather than failing,
so the pipeline works before any store is set up. To turn each one on:

| Secret                                                                                                                         | Turns on                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `AWS_ACCOUNT_ID` (set)                                                                                                         | Deploying the website                                                                    |
| `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`                                                           | A stable signature on the APK, so each release updates the last, and the bundle for Play |
| `PLAY_SERVICE_ACCOUNT_JSON`                                                                                                    | Publishing to Google Play                                                                |
| `BUTLER_API_KEY`                                                                                                               | itch.io (game `tanayseven/tabletop-tavern`, which must exist first)                      |
| `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_PASSWORD` | A signed, notarised macOS app                                                            |

**The upload key.** Make it once and keep a copy somewhere safe: every APK and
bundle after the first must be signed with it.

```sh
keytool -genkeypair -v -keystore upload-keystore.jks -alias upload \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -i upload-keystore.jks | gh secret set ANDROID_UPLOAD_KEYSTORE_BASE64
gh secret set ANDROID_UPLOAD_KEYSTORE_PASSWORD
```

**Google Play.** Create the app as `tech.tanay.tabletoptavern` in Play Console,
upload the first bundle from a release by hand (Play's API refuses an app that
has never had one), then give a service account release access and store its
JSON key as `PLAY_SERVICE_ACCOUNT_JSON`. The application id can never change
once it's on Play.

## Later

- **iOS / TestFlight.** Needs an Apple Developer account, an App Store Connect
  record, and certificates as secrets; `tauri ios init` works locally.
- **Auto-update for desktop** via Tauri's updater plugin, signing a
  `latest.json` on each release.
- **Windows code signing** (Azure Trusted Signing). Until then SmartScreen
  warns on first run.
- **F-Droid.** Harder than for celebrations' Capacitor app: F-Droid builds
  from source, so it would need the Rust toolchain, NDK and Tauri CLI in its
  build recipe, reproducibly. Worth a separate spike.
- **Discord notifications** (celebrations' `notify.yml`) for each release and
  deploy.
