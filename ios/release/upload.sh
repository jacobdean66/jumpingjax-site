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
key="$temp/AuthKey_${ASC_KEY_ID}.p8"
trap 'rm -f "$key" "$temp/providers.log" "$temp/export.plist"' EXIT
# Accept the original PEM or the whole file encoded by iOS Shortcuts.
# Do not echo decoded values: GitHub only masks the stored representation.
python3 - "$key" <<'PYTHON'
import base64, binascii, os, sys
data = os.environb[b"ASC_PRIVATE_KEY"].strip()
header, footer = b"-----BEGIN PRIVATE KEY-----", b"-----END PRIVATE KEY-----"
error = "Use the whole original .p8 file or its Base64 encoding. No upload attempted."
if not data.startswith(header):
    try:
        data = base64.b64decode(b"".join(data.split()), validate=True).strip()
    except (ValueError, binascii.Error):
        sys.exit(error)
lines = data.splitlines()
if len(lines) < 3 or lines[0] != header or lines[-1] != footer:
    sys.exit(error)
try:
    base64.b64decode(b"".join(lines[1:-1]), validate=True)
except (ValueError, binascii.Error):
    sys.exit(error)
with open(sys.argv[1], "xb") as target:
    target.write(b"\n".join(lines) + b"\n")
PYTHON
unset ASC_PRIVATE_KEY
if ! openssl pkey -in "$key" -noout </dev/null >/dev/null 2>&1; then
  echo 'Check the multiline P8 environment secret. No upload attempted.'
  exit 1
fi
# Keep Apple provider information out of public Actions logs.
if API_PRIVATE_KEYS_DIR="$temp" xcrun altool --list-providers \
    --apiKey "$ASC_KEY_ID" --apiIssuer "$ASC_ISSUER_ID" >"$temp/providers.log" 2>&1; then
  echo 'Apple provider lookup succeeded. Checking Xcode signing and upload.'
elif grep -Eiq 'unauthorized|authentication failed|unable to authenticate|auth error|invalid credentials|HTTP[^0-9]*401' "$temp/providers.log"; then
  echo '::warning::Apple provider lookup returned an authentication error. Checking Xcode independently.'
else
  echo '::warning::Apple provider lookup was inconclusive. Continuing with Xcode.'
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
  -authenticationKeyPath "$key" -authenticationKeyID "$ASC_KEY_ID" \
  -authenticationKeyIssuerID "$ASC_ISSUER_ID"
