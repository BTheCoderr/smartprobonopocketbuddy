#!/usr/bin/env bash
# Safety sessions and contacts when private storage is damaged, read-only or has lost its key.
# Usage: emergency-simulator.sh <path to .app> <output directory>
set -euo pipefail
app=$1; out=$2; id=com.bferrell514.smartpocketbuddy
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
personal=
finish() {
  status=$?
  set +e
  [ -n "$personal" ] && chmod 755 "$personal"
  if [ "$status" != 0 ]; then
    echo "=== Text on screen"
    maestro hierarchy 2>/dev/null | grep -E '"(accessibilityText|text|title)" : "[^"]+"' | sort -u | cut -c1-200 | head -40
    xcrun simctl io booted screenshot "$out/emergency-failure.png"
  fi
  find ~/.maestro/tests \( -name 'damaged-*.png' -o -name 'lostkey-*.png' -o -name 'storage-*.png' \) -exec cp {} "$out" \;
  for image in "$out"/{damaged,lostkey,storage,emergency}-*.png; do
    [ -e "$image" ] || continue
    sips -s format jpeg -s formatOptions 45 --resampleHeight 1100 "$image" --out /tmp/small.jpg >/dev/null
    echo "=== SCREEN $(basename "$image" .png) $(base64 -i /tmp/small.jpg | tr -d '\n')"
  done
}
trap finish EXIT
# Start clean, so this does not depend on earlier checks.
xcrun simctl uninstall booted "$id" || true
xcrun simctl keychain booted reset
xcrun simctl install booted "$app"
xcrun simctl location booted set 41.8240,-71.4128
xcrun simctl privacy booted grant location "$id"
data=$(xcrun simctl get_app_container booted "$id" data)
store="$data/Library/Application Support/$id/RCTAsyncLocalStorage_V1"
personal="$data/Library/Application Support/PocketVaultPersonal/personal"
contact="$personal/smartprobono_emergency_contact"
mkdir -p "$store"
node - "$store/manifest.json" <<'JS'
require('fs').writeFileSync(process.argv[2], JSON.stringify({
  '@smartpocketbuddy_onboarding_complete': 'true',
  '@smartpocketbuddy_has_seen_recording_disclosure': 'true',
  '@smartprobono_emergency_contact': JSON.stringify({ name: 'Test Contact', phone: '5550100' }),
}));
JS
stop() { xcrun simctl terminate booted "$id" 2>/dev/null || true; }
xcrun simctl launch booted "$id"
for _ in $(seq 60); do [ -s "$contact.pbm" ] && break; sleep 1; done
[ -s "$contact.pbv" ] || { echo "FAIL: the contact was never sealed"; exit 1; }
sleep 2; stop
cd "$out"

echo "--- Storage cannot be written"
chmod 555 "$personal"
maestro test "$here/emergency-storage.yaml"
stop
chmod 755 "$personal"
echo "PASS: a session started while storage could not be written"

echo "--- Contact damaged"
for copy in "$contact.pbv" "$contact.pbm"; do echo damaged > "$copy"; done
maestro test -e CASE=damaged -e PROBLEM="Some saved data is damaged" "$here/emergency.yaml"
stop
echo "PASS: damaged contact explained, session started, contact added again"

echo "--- Key lost"
xcrun simctl keychain booted reset
maestro test -e CASE=lostkey -e PROBLEM="Add your contacts again" "$here/emergency.yaml"
stop
if grep -rlE 'NEWCONTACTMARKER' "$data"; then echo "FAIL: contact found unencrypted"; exit 1; fi
echo "PASS: lost key explained, session started, contact added again and sealed"
