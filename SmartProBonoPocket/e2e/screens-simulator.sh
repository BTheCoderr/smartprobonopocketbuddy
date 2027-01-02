#!/usr/bin/env bash
# Renders the iPhone screens and checks PDF export on a booted simulator.
# Usage: screens-simulator.sh <path to .app> <output directory>
set -euo pipefail
# This check replaces app data and may reset the whole Keychain of the booted simulator.
if [ "${CI:-}" != true ] && [ "${DISPOSABLE_SIMULATOR:-}" != 1 ]; then
  echo "This erases data on the booted simulator. Boot a new one, then set DISPOSABLE_SIMULATOR=1."
  exit 1
fi
app=$1; out=$2; id=com.bferrell514.smartpocketbuddy
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
marker=$(mktemp)
xcrun simctl install booted "$app"
xcrun simctl location booted set 41.8240,-71.4128
xcrun simctl status_bar booted override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4
# Sets permissions and fictional data. Erasing the app resets both.
seed() {
xcrun simctl privacy booted grant location "$id"
xcrun simctl privacy booted grant microphone "$id"
data=$(xcrun simctl get_app_container booted "$id" data)
store="$data/Library/Application Support/$id/RCTAsyncLocalStorage_V1"
mkdir -p "$store" "$data/Documents"
say -o /tmp/voice.aiff "This is a fictional test recording."
afconvert -f m4af -d aac /tmp/voice.aiff "$data/Documents/recording_1700000000000.m4a"
node - "$store/manifest.json" <<'JS'
const ago = (days, hours) => { const d = new Date(); d.setDate(d.getDate() - days); d.setHours(hours, 20, 0, 0); return d.toISOString(); };
const note = (id, type, at, account, extra) => ({ type, when: '', where: '', followUp: '', ...extra, account, id, createdAt: at, updatedAt: at });
const route = Array.from({ length: 12 }, (_, i) => ({ t: ago(1, 18), lat: 41.82 + i / 1000, lng: -71.41, accuracy: 6 }));
// The recording path is from an older app container, as it is after an App Store update.
const old = 'file:///var/mobile/Containers/Data/Application/00000000-OLD/Documents/recording_1700000000000.m4a';
require('fs').writeFileSync(process.argv[2], JSON.stringify({
  '@smartpocketbuddy_incidents_v1': JSON.stringify({ version: 1, records: [
    note('demo-1', 'accident', ago(1, 9), 'A silver car reversed into my parked car outside the library. Nobody was hurt. The driver stopped and we exchanged details.', { when: 'About 9 in the morning', where: 'Library parking lot, Elm Street', followUp: 'Ask the library whether a camera covers the lot.' }),
    note('demo-2', 'workplace', ago(4, 15), 'The loading door closed while I was under it. I stepped back in time.', { when: 'Just after 3 pm' }),
  ] }),
  '@smartprobono_safety_events': JSON.stringify([
    { id: 'evt_1', scenario: 'other', timestamp: ago(1, 18), status: 'completed', label: 'Evening walk', recordingUri: old, route },
    { id: 'evt_2', scenario: 'travel', timestamp: ago(12, 8), status: 'completed', locationLink: 'https://maps.apple.com/?ll=41.82,-71.41' },
  ]),
  '@smartprobono_emergency_contact': JSON.stringify({ name: 'Test Contact', phone: '4015550100' }),
  '@smartpocketbuddy_onboarding_complete': 'true',
  '@smartpocketbuddy_has_seen_recording_disclosure': 'true',
}));
JS
}
seed
# Copy each exported PDF while the share sheet is open; the app deletes its own copy afterwards.
( while true; do find "$data/Library/Caches/records-export" -name '*.pdf' -exec cp {} "$out/export.pdf" \; 2>/dev/null || true; sleep 0.3; done ) & watcher=$!
# Maestro 2 keeps screenshots in its own results folder instead of the working directory.
finish() {
  kill "$watcher" 2>/dev/null || true
  find "$HOME/.maestro" "$HOME/work" -name '*.png' -newer "$marker" -not -path "$out/*" \( -name 'light-*' -o -name 'dark-*' \) -exec cp {} "$out/" \; 2>/dev/null || true
  ls "$out"
}
trap finish EXIT
cd "$out"
for theme in light dark; do
  xcrun simctl ui booted appearance "$theme"
  maestro test -e THEME="$theme" "$here/screens.yaml"
done
[ -s export.pdf ] || { echo "FAIL: no PDF was exported"; exit 1; }
if find "$data/Library/Caches/records-export" "$data/Library/Caches/Print" -name '*.pdf' 2>/dev/null | grep .; then echo "FAIL: an unencrypted PDF was left behind"; exit 1; fi
echo "PASS: PDF exported and the app's copy deleted"
maestro test -e THEME=dark-normal "$here/session.yaml"
# The welcome check erased the app, so restore the fictional data.
xcrun simctl terminate booted "$id" || true
seed
xcrun simctl ui booted content_size accessibility-large
maestro test -e THEME=dark "$here/session.yaml"
sips -s format png export.pdf --out pdf-page.png >/dev/null
