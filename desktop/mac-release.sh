#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
: "${APPLE_API_KEY:?Path to Apple API .p8 required}"
: "${APPLE_API_KEY_ID:?Apple API key ID required}"
: "${APPLE_API_ISSUER:?Apple issuer ID required}"
: "${APPLE_TEAM_ID:?Team ID required}"
[[ "$APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ && -r "$APPLE_API_KEY" ]]
identity=$(security find-identity -v -p codesigning | awk -v team="($APPLE_TEAM_ID)" '/"Developer ID Application: / && index($0,team) {print $2; exit}')
if [[ -z "$identity" ]]; then echo "Developer ID Application identity missing" >&2; exit 1; fi
auth=(--key "$APPLE_API_KEY" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER")
mkdir -p dist
out=$(mktemp -d "$PWD/dist/release.XXXXXX")
app="$out/mac-arm64/Handaryeon.app"
version=$(node -p 'require("./package.json").version')
dmg="$out/Handaryeon-$version-mac-arm64.dmg"
build=(node_modules/.bin/electron-builder --arm64 -c.productName=Handaryeon "-c.directories.output=$out" -c.mac.notarize=false --publish never)
notarize() {
  local package="$1" ticket="$2" result="$3"
  xcrun notarytool submit "$package" "${auth[@]}" --wait --output-format json > "$result"
  cat "$result"
  [[ "$(plutil -extract status raw "$result")" == Accepted ]] || return 1
  xcrun stapler staple "$ticket"
  xcrun stapler validate "$ticket"
}
node --test policy.test.cjs
"${build[@]}" --mac dir -c.forceCodeSigning=true "-c.mac.identity=$identity"
codesign --verify --deep --strict "$app"
codesign -dv --verbose=4 "$app" 2>&1 | grep -F 'Authority=Developer ID Application:'
"$app/Contents/MacOS/Handaryeon" --user-data-dir="$(mktemp -d)" --camp-smoke-test
ditto -c -k --keepParent "$app" "$out/app.zip"
notarize "$out/app.zip" "$app" "$out/app.json"
spctl --assess --type execute --verbose=2 "$app"
"${build[@]}" --mac dmg --prepackaged "$app" -c.dmg.writeUpdateInfo=false
codesign --force --timestamp --sign "$identity" "$dmg"
notarize "$dmg" "$dmg" "$out/dmg.json"
hdiutil verify "$dmg"
spctl --assess --type open --context context:primary-signature --verbose=2 "$dmg"
echo "$dmg"
