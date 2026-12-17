#!/usr/bin/env bash
# Prints a version for a date tag, YYYY.MM.DD or YYYY.MM.DD.N for the Nth release
# that day, in the form a platform needs. Ported from tanayseven/celebrations.
#
#   version.sh <tag>          the Android versionCode (the default, as celebrations)
#   version.sh <tag> code     the same
#   version.sh <tag> semver   the Tauri app version
#
# code:   the days since 1 January 2026 times 100, plus the release's number that day,
#         so every release is higher than the one before. Google Play refuses a code
#         it has seen, and it must stay below 2,100,000,000.
# semver: YY.M.(D*100+N), so 2026.12.16.2 is 26.12.1602. Tauri wants semver with no
#         leading zeros, and the Windows MSI caps the parts at 255.255.65535, so the
#         year can't be the major.
set -euo pipefail

tag=${1:?Usage: version.sh YYYY.MM.DD[.N] [code|semver]}
form=${2:-code}
if [[ ! $tag =~ ^([0-9]{4})\.([0-9]{2})\.([0-9]{2})(\.([0-9]{1,2}))?$ ]]; then
  echo "Not a date tag like 2026.10.30, or 2026.10.30.2 for a second release that day: $tag" >&2
  exit 1
fi
year=${BASH_REMATCH[1]}
month=$((10#${BASH_REMATCH[2]}))
day=$((10#${BASH_REMATCH[3]}))
number=$((10#${BASH_REMATCH[5]:-1}))
if (( number < 1 || number > 99 )); then
  echo "A day's release number goes from 1 to 99: $tag" >&2
  exit 1
fi

case $form in
  code)
    # Python's dates, as macOS's date and GNU date take different flags. It also
    # rejects a day that doesn't exist, such as 2026.02.30
    days=$(python3 -c "import datetime, sys; print((datetime.date.fromisoformat(sys.argv[1]) - datetime.date(2026, 1, 1)).days)" \
      "$year-${BASH_REMATCH[2]}-${BASH_REMATCH[3]}")
    echo $((days * 100 + number))
    ;;
  semver)
    python3 -c "import datetime, sys; datetime.date.fromisoformat(sys.argv[1])" \
      "$year-${BASH_REMATCH[2]}-${BASH_REMATCH[3]}" 2>/dev/null \
      || { echo "No such day: $tag" >&2; exit 1; }
    echo "$((10#${year:2:2})).$month.$((day * 100 + number))"
    ;;
  *)
    echo "Unknown form $form: use code or semver" >&2
    exit 1
    ;;
esac
