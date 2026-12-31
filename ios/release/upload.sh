#!/bin/bash
set -euo pipefail
umask 077
[[ "$GITHUB_REPOSITORY" == jacobdean66/jumpingjax-site && "$GITHUB_REF" == refs/heads/ios/jumping-jax-operations ]]
if [[ ! "${ASC_KEY_ID:-}" =~ ^[A-Z0-9]{10}$ || ! "${APPLE_TEAM_ID:-}" =~ ^[A-Z0-9]{10}$ ||
      ! "${ASC_ISSUER_ID:-}" =~ ^[a-fA-F0-9-]{36}$ || -z "${ASC_PRIVATE_KEY:-}" ]]; then
  echo 'Missing or invalid apple-production settings. No upload attempted.'
  exit 1
fi
temp="$(mktemp -d "$RUNNER_TEMP/apple.XXXXXXXX")"
trap 'rm -f "$temp/key.p8" "$temp/export.plist"' EXIT
printf '%s\n' "$ASC_PRIVATE_KEY" > "$temp/key.p8"
unset ASC_PRIVATE_KEY
if ! openssl pkey -in "$temp/key.p8" -noout </dev/null >/dev/null 2>&1; then
  echo 'Check the multiline P8 environment secret. No upload attempted.'
  exit 1
fi
opts="$temp/export.plist"
plutil -create xml1 "$opts"
plutil -insert method -string app-store-connect "$opts"
plutil -insert destination -string upload "$opts"
plutil -insert signingStyle -string automatic "$opts"
plutil -insert teamID -string "$APPLE_TEAM_ID" "$opts"
plutil -insert manageAppVersionAndBuildNumber -bool NO "$opts"
xcodebuild -exportArchive -archivePath "$RUNNER_TEMP/Operations.xcarchive" \
  -exportPath "$temp/Export" -exportOptionsPlist "$opts" -allowProvisioningUpdates \
  -authenticationKeyPath "$temp/key.p8" -authenticationKeyID "$ASC_KEY_ID" \
  -authenticationKeyIssuerID "$ASC_ISSUER_ID"
