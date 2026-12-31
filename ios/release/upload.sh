#!/bin/bash
set -euo pipefail
umask 077
[[ "$GITHUB_REPOSITORY" == jacobdean66/jumpingjax-site && "$GITHUB_REF" == refs/heads/ios/jumping-jax-operations ]]
# Pin the approved Apple identifiers for this release. Only compare identifiers,
# never log their values. Replace the ID pin when rotating to a different key.
check_identifier() {
  local field="$1" value="$2" expected="$3" actual
  actual=$(printf '%s' "$value" | shasum -a 256 | cut -d ' ' -f1)
  if [[ "$actual" != "$expected" ]]; then
    echo "::error::$field does not match the signing configuration for this release."
    invalid=1
  fi
}
invalid=0
check_identifier ASC_KEY_ID "${ASC_KEY_ID:-}" 749784311eb38f5afd0c29e948cb71043f185fe26b074b25457a80a15e8c0c54
check_identifier ASC_ISSUER_ID "${ASC_ISSUER_ID:-}" a8edc047d366474a344c1372244553b3036c92b95381e428a80c4a142fed0b6c
check_identifier APPLE_TEAM_ID "${APPLE_TEAM_ID:-}" 6f3fe5534b9a15016742be565fc294a3fe174cce17b54197283a73b333064b6d
if [[ -z "${ASC_PRIVATE_KEY:-}" ]]; then
  echo '::error::ASC_PRIVATE_KEY is missing.'
  invalid=1
fi
if [[ "$invalid" != 0 ]]; then exit 1; fi
echo 'Apple release identifiers matched. Checking signing file format.'
temp="$(mktemp -d "$RUNNER_TEMP/apple.XXXXXXXX")"
trap 'rm -f "$temp/key.p8" "$temp/export.plist"' EXIT
printf '%s\n' "$ASC_PRIVATE_KEY" | tr -d '\r' > "$temp/key.p8"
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
