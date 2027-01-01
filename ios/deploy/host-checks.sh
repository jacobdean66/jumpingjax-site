#!/bin/bash
# Runs ios/JumpingJaxKit/HostChecks inside a generated app on a simulator.
# Usage: host-checks.sh <folder> <target> <bundle id>   (the app is modified)
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo "Run on a clean GitHub-hosted runner."; exit 1; }
folder="$1" target="$2" bundle="$3"
cp "$(dirname "$0")/../JumpingJaxKit/HostChecks/App.swift" "$folder/App.swift"
work=$(mktemp -d)
xcodebuild -quiet -project "$folder/$target.xcodeproj" -scheme "$target" -configuration Debug -derivedDataPath "$work" \
  -destination 'generic/platform=iOS Simulator' CODE_SIGN_IDENTITY=- ENABLE_TESTABILITY=YES build
udid=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
print(next(d["udid"] for r,ds in sorted(json.load(sys.stdin)["devices"].items(),reverse=True) if ".iOS-" in r for d in ds if d["name"].startswith("iPhone")))')
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$work/Build/Products/Debug-iphonesimulator/$target.app"
trap 'xcrun simctl shutdown "$udid" || true' EXIT
container=$(xcrun simctl get_app_container "$udid" "$bundle" data)
result="$container/Documents/host-checks.txt"
rm -f "$result"
launched=$(xcrun simctl launch "$udid" "$bundle")
echo "$launched"
for _ in $(seq 180); do
  if [[ -f "$result" ]] && grep -q '^HOST CHECKS' "$result"; then break; fi
  if ! kill -0 "${launched##* }" 2>/dev/null; then break; fi
  sleep 1
done
cat "$result"
grep -qx 'HOST CHECKS PASSED' "$result"
