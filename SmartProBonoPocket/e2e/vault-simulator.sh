#!/usr/bin/env bash
# Real migration, Keychain, save and relaunch check on a booted iOS simulator.
# Usage: vault-simulator.sh <path to .app> <output directory>
set -euo pipefail
app=$1; out=$2; id=com.bferrell514.smartpocketbuddy
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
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
}));
JS
grep -rq MIGRATEDMARKER "$data" || { echo "Seeding failed"; exit 1; }
(cd "$out" && maestro test "$here/vault.yaml")
xcrun simctl terminate booted "$id" || true
if grep -rlE 'MIGRATEDMARKER|SAVEDMARKER' "$data"; then echo "FAIL: incident text found unencrypted"; exit 1; fi
sealed=$(find "$data/Library/Application Support/PocketVault/incidents" -name '*.pbv' | wc -l | tr -d ' ')
[ "$sealed" = 2 ] || { echo "FAIL: expected 2 sealed records, found $sealed"; exit 1; }
echo "PASS: 2 sealed records, no incident text in the app container"
