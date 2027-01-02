#!/usr/bin/env bash
# Real migration, Keychain, save and relaunch check on a booted iOS simulator.
# Usage: vault-simulator.sh <path to .app> <output directory>
set -euo pipefail
# These checks replace app data and, in some cases, reset the whole Keychain of the booted simulator.
if [ "${CI:-}" != true ] && [ "${DISPOSABLE_SIMULATOR:-}" != 1 ]; then
  echo "This erases data on the booted simulator. Boot a new one, then set DISPOSABLE_SIMULATOR=1."
  exit 1
fi
app=$1; out=$2; id=com.bferrell514.smartpocketbuddy
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
# Small copies go in the log for reviewers who cannot download artifacts. Test data only.
print_screens() {
  # Maestro versions differ in where they save screenshots.
  find ~/.maestro/tests -name '0*.png' -exec cp {} "$out" \;
  for image in "$out"/*.png; do
    [ -e "$image" ] || continue
    sips -s format jpeg -s formatOptions 45 --resampleHeight 1100 "$image" --out /tmp/small.jpg >/dev/null
    echo "=== SCREEN $(basename "$image" .png) $(base64 -i /tmp/small.jpg | tr -d '\n')"
  done
}
started=$(date '+%Y-%m-%d %H:%M:%S')
diagnose() {
  status=$?
  set +e
  if [ "$status" = 0 ]; then print_screens; return; fi
  echo "=== App running?"; xcrun simctl spawn booted launchctl list | grep "$id"
  echo "=== Text on screen"
  maestro hierarchy 2>/dev/null | grep -E '"(accessibilityText|text|title)" : "[^"]+"' | sort -u | cut -c1-200 | head -40
  echo "=== Crash reports"
  find ~/Library/Logs/DiagnosticReports -name 'SmartProBono*' -exec sh -c 'cp "$1" "$2"; head -c 6000 "$1"' _ {} "$out" \;
  echo "=== App errors"
  xcrun simctl spawn booted log show --start "$started" --style compact --predicate 'process == "SmartProBono" AND (messageType == error OR messageType == fault OR subsystem == "com.facebook.react.log")' | tail -40 | cut -c1-400
  xcrun simctl io booted screenshot "$out/failure.png"
  print_screens
}
trap diagnose EXIT
xcrun simctl install booted "$app"
data=$(xcrun simctl get_app_container booted "$id" data)
store="$data/Library/Application Support/$id/RCTAsyncLocalStorage_V1"
mkdir -p "$store"
node - "$store/manifest.json" <<'JS'
const at = '2026-12-01T10:00:00.000Z';
const record = { type: 'accident', when: 'Noon', where: 'Test Street', account: 'MIGRATEDMARKER fictional note', followUp: '', id: 'legacy-1', createdAt: at, updatedAt: at };
require('fs').writeFileSync(process.argv[2], JSON.stringify({
  '@smartpocketbuddy_incidents_v1': JSON.stringify({ version: 1, records: [record] }),
  '@smartpocketbuddy_onboarding_complete': 'true',
  '@smartprobono_emergency_contact': JSON.stringify({ name: 'CONTACTMARKER', phone: '5550100' }),
  '@smartprobono_medical_notes': 'MEDICALMARKER fictional',
  '@smartprobono_safety_events': JSON.stringify([{ id: 'evt_1', scenario: 'other', timestamp: at, status: 'completed', label: 'HISTORYMARKER' }]),
}));
JS
grep -rq MIGRATEDMARKER "$data" || { echo "Seeding failed"; exit 1; }
(cd "$out" && maestro test "$here/vault.yaml")
xcrun simctl terminate booted "$id" || true
if grep -rlE 'MIGRATEDMARKER|SAVEDMARKER|CONTACTMARKER|MEDICALMARKER|HISTORYMARKER' "$data"; then echo "FAIL: private text found unencrypted"; exit 1; fi
sealed=$(find "$data/Library/Application Support/PocketVault/incidents" -name '*.pbv' | wc -l | tr -d ' ')
[ "$sealed" = 2 ] || { echo "FAIL: expected 2 sealed records, found $sealed"; exit 1; }
for name in smartprobono_emergency_contact smartprobono_medical_notes smartprobono_safety_events; do
  [ -s "$data/Library/Application Support/PocketVaultPersonal/personal/$name.pbv" ] || { echo "FAIL: $name was not sealed"; exit 1; }
done
echo "PASS: 2 sealed records, contact, medical notes and history sealed, no private text in the app container"
