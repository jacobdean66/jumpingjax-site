#!/bin/bash
# Builds and checks an unsigned device archive. Signing happens at export.
# Needs: APP_FOLDER APP_TARGET APP_BUNDLE_ID APP_VERSION APP_BUILD ARCHIVE
# Optional: APP_ENTITLEMENTS
set -euo pipefail
cd "$(dirname "$0")/../../$APP_FOLDER"
xcodebuild -version
sdk=$(xcrun --sdk iphoneos --show-sdk-version)
echo "Device SDK $sdk"
[[ "${sdk%%.*}" -ge 26 ]] || { echo "App Store Connect needs the iOS 26 SDK or newer."; exit 1; }
orientations='UIInterfaceOrientationPortrait UIInterfaceOrientationPortraitUpsideDown UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight'
xcodebuild -quiet -project "$APP_TARGET.xcodeproj" -scheme "$APP_TARGET" -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$ARCHIVE" -sdk iphoneos \
  MARKETING_VERSION="$APP_VERSION" CURRENT_PROJECT_VERSION="$APP_BUILD" \
  INFOPLIST_KEY_UISupportedInterfaceOrientations="$orientations" \
  INFOPLIST_KEY_UISupportedInterfaceOrientations_iPad="$orientations" \
  CODE_SIGNING_ALLOWED=NO archive
app="$ARCHIVE/Products/Applications/$APP_TARGET.app"
plist="$app/Info.plist"
cmp Profiles.json "$app/Profiles.json"
test -s "$app/Assets.car" || { echo "The app has no compiled icon."; exit 1; }
lipo "$app/$APP_TARGET" -verify_arch arm64
plutil -lint "$plist"
check() {
  local actual
  actual=$(plutil -extract "$1" raw -o - "$plist") || { echo "Missing $1"; exit 1; }
  [[ "$actual" == "$2" ]] || { echo "Unexpected $1: $actual"; exit 1; }
}
check CFBundleIdentifier "$APP_BUNDLE_ID"
check CFBundleShortVersionString "$APP_VERSION"
check CFBundleVersion "$APP_BUILD"
check DTPlatformName iphoneos
plutil -extract NSFaceIDUsageDescription raw -o - "$plist" >/dev/null
if [[ -n "${APP_ENTITLEMENTS:-}" ]]; then
  # Export keeps only the entitlements it finds in the archive, and an unsigned
  # archive has none. A local ad-hoc signature carries them across.
  codesign --force --sign - --entitlements "$APP_ENTITLEMENTS" --generate-entitlement-der "$app"
  codesign --display --entitlements - --xml "$app" 2>/dev/null | grep -q aps-environment
fi
echo "Verified archive: $APP_BUNDLE_ID $APP_VERSION ($APP_BUILD)"
