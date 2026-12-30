#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
work=$(mktemp -d)
xcodebuild -version
xcodebuild -project Reception.xcodeproj -scheme Reception -configuration Debug \
  -derivedDataPath "$work/Build" -destination 'generic/platform=iOS Simulator' \
  CODE_SIGNING_ALLOWED=NO build
app="$work/Build/Build/Products/Debug-iphonesimulator/Reception.app"
test -x "$app/Reception"
cmp Profiles.json "$app/Profiles.json"
test -s "$app/Assets.car"
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")" = com.jumpingjaxllc.operations
if [[ "${1:-}" != --launch ]]; then exit 0; fi
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo "Use a clean GitHub-hosted simulator for screenshot checks."; exit 1; }
mkdir -p screenshots
for device in iPhone iPad; do
  udid=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
devices=json.load(sys.stdin)["devices"]
for runtime in sorted(devices,reverse=True):
    if ".iOS-" not in runtime: continue
    for d in devices[runtime]:
        if d["name"].startswith(sys.argv[1]) and d["state"]=="Shutdown":
            print(d["udid"])
            sys.exit(0)
sys.exit("No available simulator for "+sys.argv[1])' "$device")
  xcrun simctl bootstatus "$udid" -b
  trap 'xcrun simctl shutdown "$udid" || true' EXIT
  xcrun simctl install "$udid" "$app"
  launched=$(xcrun simctl launch "$udid" com.jumpingjaxllc.operations)
  pid=${launched##* }
  sleep 10
  xcrun simctl io "$udid" screenshot "screenshots/$device.png"
  ps -p "$pid" -o comm= | grep -F Reception.app/Reception
  xcrun simctl shutdown "$udid"
  trap - EXIT
done
