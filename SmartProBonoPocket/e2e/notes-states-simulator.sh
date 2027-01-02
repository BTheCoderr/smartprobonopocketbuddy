#!/usr/bin/env bash
# Photographs the notes screen when it is locked, damaged and missing its key.
# Run after vault-simulator.sh, which leaves two encrypted fictional notes. Simulator only: it damages data.
# Usage: notes-states-simulator.sh <output directory>
set -euo pipefail
# This check replaces app data and may reset the whole Keychain of the booted simulator.
if [ "${CI:-}" != true ] && [ "${DISPOSABLE_SIMULATOR:-}" != 1 ]; then
  echo "This erases data on the booted simulator. Boot a new one, then set DISPOSABLE_SIMULATOR=1."
  exit 1
fi
out=$1; id=com.bferrell514.smartpocketbuddy
here=$(cd "$(dirname "$0")" && pwd)
marker=$(mktemp)
data=$(xcrun simctl get_app_container booted "$id" data)
notes="$data/Library/Application Support/PocketVault/incidents"
collect() {
  find "$HOME/.maestro" "$HOME/work" -name '*.png' -newer "$marker" -not -path "$out/*" \( -name 'light-*' -o -name 'dark-*' \) -exec cp {} "$out/" \; 2>/dev/null || true
}
trap collect EXIT
cd "$out"
stop() { xcrun simctl terminate booted "$id" || true; }
lock() {
  node -e "const f=require('fs'),p=process.argv[1],d=JSON.parse(f.readFileSync(p));d['@smartpocketbuddy_vault_lock_v1']=process.argv[2];f.writeFileSync(p,JSON.stringify(d))" \
    "$data/Library/Application Support/$id/RCTAsyncLocalStorage_V1/manifest.json" "$1"
}
open_notes() { maestro test -e NAME="$1" -e EXPECT="$2" "$here/notes-open.yaml"; }

stop
open_notes light-22-notes "Workplace incident.*Saved.*"
maestro test "$here/notes-export.yaml"

stop; lock on
open_notes light-20-locked "Saved notes are locked"
maestro test "$here/notes-write.yaml"
[ "$(find "$notes" -name '*.pbv' | wc -l | tr -d ' ')" = 3 ] || { echo "FAIL: the note written while locked was not saved"; exit 1; }
echo "PASS: a note can be saved while the others are locked"

stop; lock off
name=$(basename "$(find "$notes" -name '*.pbv' | sort | head -1)" .pbv)
for file in "$notes/$name.pbv" "$notes/$name.pbm"; do printf 'damaged' > "$file"; done
xcrun simctl ui booted appearance dark
open_notes dark-25-damaged "One note is damaged.*"

stop
xcrun simctl keychain booted reset
open_notes dark-26-lost-key "Start over without these notes"
[ "$(find "$notes" -name '*.pbv' | wc -l | tr -d ' ')" = 3 ] || { echo "FAIL: notes were deleted without being asked"; exit 1; }
echo "PASS: notes stay on the iPhone when their key is missing"
