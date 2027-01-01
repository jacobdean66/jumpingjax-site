#!/bin/bash
# Builds an app, opens it on clean iPhone and iPad simulators and saves pictures.
# Usage: simulator.sh <folder> <target> <bundle id> <picture folder>
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo "Run on a clean GitHub-hosted runner."; exit 1; }
folder="$1" target="$2" bundle="$3" pictures="$4"
work=$(mktemp -d)
mkdir -p "$pictures"
xcodebuild -quiet -project "$folder/$target.xcodeproj" -scheme "$target" -configuration Debug -derivedDataPath "$work" \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
app="$work/Build/Products/Debug-iphonesimulator/$target.app"
for device in iPhone iPad; do
  udid=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
for runtime,devices in sorted(json.load(sys.stdin)["devices"].items(),reverse=True):
    for d in devices:
        if ".iOS-" in runtime and d["name"].startswith(sys.argv[1]) and d["state"]=="Shutdown":
            print(d["udid"]); sys.exit(0)
sys.exit("No simulator for "+sys.argv[1])' "$device")
  xcrun simctl bootstatus "$udid" -b
  xcrun simctl install "$udid" "$app"
  launched=$(xcrun simctl launch "$udid" "$bundle")
  sleep 10
  xcrun simctl io "$udid" screenshot "$pictures/$target-$device.png"
  ps -p "${launched##* }" -o comm= | grep -F "$target.app/$target"
  xcrun simctl shutdown "$udid"
done
