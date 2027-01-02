#!/usr/bin/env bash
# Makes a password-protected backup, erases the app and its keys, then restores from the file.
# Usage: backup-simulator.sh <path to .app> <output directory>
set -euo pipefail
# These checks replace app data and, in some cases, reset the whole Keychain of the booted simulator.
if [ "${CI:-}" != true ] && [ "${DISPOSABLE_SIMULATOR:-}" != 1 ]; then
  echo "This erases data on the booted simulator. Boot a new one, then set DISPOSABLE_SIMULATOR=1."
  exit 1
fi
app=$1; out=$2; id=com.bferrell514.smartpocketbuddy
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
finish() {
  status=$?
  set +e
  if [ "$status" != 0 ]; then
    echo "=== Text on screen"
    maestro hierarchy 2>/dev/null | grep -E '"(accessibilityText|text|title|hintText)" : "[^"]+"' | sort -u | cut -c1-200 | head -50
    xcrun simctl io booted screenshot "$out/backup-failure.png"
  fi
  find ~/.maestro/tests -name 'backup-*.png' -exec cp {} "$out" \;
  for image in "$out"/backup-*.png; do
    [ -e "$image" ] || continue
    sips -s format jpeg -s formatOptions 45 --resampleHeight 1100 "$image" --out /tmp/small.jpg >/dev/null
    echo "=== SCREEN $(basename "$image" .png) $(base64 -i /tmp/small.jpg | tr -d '\n')"
  done
}
trap finish EXIT
fresh() { # Installs the app with new keys and the given stored values.
  xcrun simctl uninstall booted "$id" || true
  xcrun simctl keychain booted reset
  xcrun simctl install booted "$app"
  data=$(xcrun simctl get_app_container booted "$id" data)
  mkdir -p "$data/Library/Application Support/$id/RCTAsyncLocalStorage_V1"
  node - "$data/Library/Application Support/$id/RCTAsyncLocalStorage_V1/manifest.json" "$1" <<'JS'
const at = '2026-12-01T10:00:00.000Z';
const note = { type: 'accident', when: 'Noon', where: 'Test Street', account: 'BACKUPNOTE fictional', followUp: '', id: 'note-1', createdAt: at, updatedAt: at };
const values = { '@smartpocketbuddy_onboarding_complete': 'true', '@smartpocketbuddy_has_seen_recording_disclosure': 'true' };
if (process.argv[3] === 'full') Object.assign(values, {
  '@smartpocketbuddy_incidents_v1': JSON.stringify({ version: 1, records: [note] }),
  '@smartprobono_emergency_contact': JSON.stringify({ name: 'BACKUPCONTACT', phone: '5550100' }),
  '@smartprobono_medical_notes': 'BACKUPMEDICAL fictional',
});
require('fs').writeFileSync(process.argv[2], JSON.stringify(values));
JS
}
device=$(xcrun simctl list devices booted -j | node -e "console.log(Object.values(JSON.parse(require('fs').readFileSync(0)).devices).flat()[0].dataPath)")
cd "$out"

fresh full
# An older backup could pass for this run's file. Stop instead of deleting files this run did not make.
backups() { find "$device" -name 'SmartProBono-backup-*.pbbackup' -not -path "$data/*" -type f 2>/dev/null || true; }
[ -z "$(backups)" ] || { echo "FAIL: this simulator already holds a backup. Use a new one."; exit 1; }
maestro test "$here/backup-save.yaml"
file=$(backups | head -1)
[ -n "$file" ] || { echo "FAIL: the backup file was not saved"; exit 1; }
[ "$(head -c 4 "$file")" = PBB1 ] || { echo "FAIL: unknown backup format"; exit 1; }
if grep -qE 'BACKUPNOTE|BACKUPCONTACT|BACKUPMEDICAL' "$file"; then echo "FAIL: readable text in the backup"; exit 1; fi
if find "$data" -name '*.pbbackup' | grep .; then echo "FAIL: the app kept a copy of the backup"; exit 1; fi
echo "PASS: backup saved outside the app, with no readable text"

fresh empty
maestro test "$here/backup-restore.yaml"
xcrun simctl terminate booted "$id" 2>/dev/null || true
if grep -rlE 'BACKUPNOTE|BACKUPCONTACT|BACKUPMEDICAL' "$data"; then echo "FAIL: restored text found unencrypted"; exit 1; fi
echo "PASS: wrong password refused, then notes and contact restored and sealed on a fresh install"
