#!/usr/bin/env bash
# Gathers what `tauri build` made for one platform into <out-dir>, named the way a
# release's files are named, and makes the forms Tauri doesn't: the portable .zips and
# .tar.gz, and the Arch Linux package. Run by desktop.yml after each build.
#
#   collect-desktop.sh <platform> <version-label> <out-dir>
#
# <platform> is linux-x64, windows-x64, windows-arm64 or macos. <version-label> is the
# date tag, or "dev" for a build that isn't released. Every file is named
# tabletop-tavern-<label>-<platform>.<type>, which itch.sh and the website's download
# list (src/site/release.ts) both rely on, so change them together.
#
# Fails if a file the platform should have is missing, so a bundle Tauri silently
# skipped is noticed here rather than in the release.
set -euo pipefail

usage="Usage: collect-desktop.sh <linux-x64|windows-x64|windows-arm64|macos> <label> <out-dir>"
platform=${1:?$usage}
label=${2:?$usage}
mkdir -p "${3:?$usage}"
# Absolute, as some steps below run from a staging folder
out=$(cd "$3" && pwd)
root=$(cd "$(dirname "$0")/../.." && pwd)
name=tabletop-tavern
prefix=$name-$label-$platform

# The one file matching a glob, or a failure naming what was looked for
one() {
  local matches=()
  shopt -s nullglob
  matches=($1)
  shopt -u nullglob
  if (( ${#matches[@]} != 1 )); then
    echo "Expected one file matching $1, found ${#matches[@]}" >&2
    exit 1
  fi
  printf '%s' "${matches[0]}"
}

# Copies the one file matching a glob to a destination. Through a variable, as set -e
# doesn't stop the script when a command substitution fails inside an argument
take() {
  local file
  file=$(one "$1")
  cp "$file" "$2"
}

case $platform in
  linux-x64)
    release=$root/src-tauri/target/x86_64-unknown-linux-gnu/release
    take "$release/bundle/deb/*.deb" "$out/$prefix.deb"
    take "$release/bundle/rpm/*.rpm" "$out/$prefix.rpm"
    take "$release/bundle/appimage/*.AppImage" "$out/$prefix.AppImage"

    # Portable: the binary with a .desktop entry and its icon. It needs the system's
    # WebKitGTK 4.1, which the packages declare and this can't
    staging=$(mktemp -d)
    trap 'rm -rf "$staging"' EXIT
    install -m 755 "$release/$name" "$staging/$name"
    install -m 644 "$root/src-tauri/icons/128x128.png" "$staging/$name.png"
    install -m 644 "$root/scripts/release/$name.desktop" "$staging/$name.desktop"
    tar -czf "$out/$prefix.tar.gz" -C "$staging" .

    # Arch Linux, which Tauri doesn't bundle for, made with nfpm from the same files
    (cd "$root" && NFPM_VERSION=${NFPM_VERSION:-0.0.1} \
      nfpm package --config scripts/release/nfpm.yaml --packager archlinux \
      --target "$out/$prefix.pkg.tar.zst")
    ;;

  windows-x64 | windows-arm64)
    if [[ $platform == windows-x64 ]]; then
      triple=x86_64-pc-windows-msvc
    else
      triple=aarch64-pc-windows-msvc
    fi
    release=$root/src-tauri/target/$triple/release
    take "$release/bundle/nsis/*-setup.exe" "$out/$prefix-setup.exe"
    # WiX makes the MSI for x64 only
    if [[ $platform == windows-x64 ]]; then
      take "$release/bundle/msi/*.msi" "$out/$prefix.msi"
    fi
    # Portable: the .exe alone, which runs on the WebView2 that Windows 10 and 11 ship
    staging=$(mktemp -d)
    trap 'rm -rf "$staging"' EXIT
    cp "$release/$name.exe" "$staging/Tabletop Tavern.exe"
    (cd "$staging" && 7z a -tzip -bso0 "$out/$prefix.zip" "Tabletop Tavern.exe")
    ;;

  macos)
    release=$root/src-tauri/target/universal-apple-darwin/release
    take "$release/bundle/dmg/*.dmg" "$out/$prefix.dmg"
    # ditto keeps the bundle's symlinks, extended attributes and signature, which zip
    # would lose
    app=$(one "$release/bundle/macos/*.app")
    ditto -c -k --sequesterRsrc --keepParent "$app" "$out/$prefix.zip"
    ;;

  *)
    echo "$usage" >&2
    exit 1
    ;;
esac

ls -l "$out"
