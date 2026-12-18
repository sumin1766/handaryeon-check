#!/bin/bash
set -eu
# Use an ASCII helper name on macOS. The website and Windows product keep their Korean titles.
app="dist/mac-arm64/Handaryeon.app"
export CSC_IDENTITY_AUTO_DISCOVERY=false
electron-builder --mac dir --arm64 -c.productName=Handaryeon --publish never
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"
profile=$(mktemp -d)
"$app/Contents/MacOS/Handaryeon" --user-data-dir="$profile" --camp-smoke-test
electron-builder --mac dmg --arm64 -c.productName=Handaryeon --prepackaged "$app" --publish never
hdiutil verify dist/Handaryeon-*-mac-arm64.dmg
