#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../Reception"
xcodebuild -version
sdk=$(xcrun --sdk iphoneos --show-sdk-version)
echo "Device SDK $sdk"
[[ "${sdk%%.*}" -ge 26 ]]
archive="$RUNNER_TEMP/Operations.xcarchive"
xcodebuild -quiet -project Reception.xcodeproj -scheme Reception -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" -sdk iphoneos \
  MARKETING_VERSION=1.0 CURRENT_PROJECT_VERSION="$GITHUB_RUN_NUMBER.$GITHUB_RUN_ATTEMPT" \
  CODE_SIGNING_ALLOWED=NO archive
app="$archive/Products/Applications/Reception.app"
cmp Profiles.json "$app/Profiles.json"
test -s "$app/Assets.car"
lipo "$app/Reception" -verify_arch arm64
plutil -lint "$app/Info.plist"
check() {
  test "$(plutil -extract "$1" raw -o - "$app/Info.plist")" = "$2" || { echo "Unexpected $1"; exit 1; }
}
check CFBundleIdentifier com.jumpingjaxllc.operations
check CFBundleShortVersionString 1.0
check CFBundleVersion "$GITHUB_RUN_NUMBER.$GITHUB_RUN_ATTEMPT"
check DTPlatformName iphoneos
echo "Verified unsigned iOS device archive, version 1.0 ($GITHUB_RUN_NUMBER.$GITHUB_RUN_ATTEMPT)"
