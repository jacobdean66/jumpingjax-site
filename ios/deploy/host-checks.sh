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
xcrun simctl launch --console-pty "$udid" "$bundle" > "$work/output" 2>&1 &
pid=$!
for _ in $(seq 90); do grep -q "HOST CHECKS" "$work/output" && break; sleep 1; done
kill "$pid" 2>/dev/null || true
xcrun simctl shutdown "$udid"
grep -E "^(ok|HOST)" "$work/output" || cat "$work/output"
grep -q "HOST CHECKS PASSED" "$work/output"
