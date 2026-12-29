#!/bin/bash
# Builds Travel Hub as a Mac app and puts it in Applications.
#   npm run mac
# Needs Apple's command line tools: xcode-select --install
# Run it again after an update. Trips are stored outside the app and stay.
set -euo pipefail
cd "$(dirname "$0")/.."

ID="${MAC_APP_ID:-io.github.feimma-111.travel-hub}"
NAME="${MAC_APP_NAME:-Travel Hub}"
DEST="${MAC_APP_DIR:-/Applications}"
[ -w "$DEST" ] || DEST="$HOME/Applications"
VERSION="$(node -p 'require("./package.json").version')"
WORK="$(mktemp -d)"
trap 'rm -rf "${WORK:?}"' EXIT
APP="$WORK/$NAME.app"

# Never write over an app that is not ours.
id_of() { /usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$1/Contents/Info.plist" 2>/dev/null || true; }
if [ -e "$DEST/$NAME.app" ] && [ "$(id_of "$DEST/$NAME.app")" != "$ID" ]; then
  echo "Another app is already at $DEST/$NAME.app. Nothing was changed." >&2
  exit 1
fi

npm run build
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$DEST"
cp -R dist "$APP/Contents/Resources/web"

mkdir "$WORK/icon.iconset"
swiftc -o "$WORK/make-icon" mac/make-icon.swift
for size in 16 32 128 256 512; do
  "$WORK/make-icon" public/icons/icon-maskable-512.png $size "$WORK/icon.iconset/icon_${size}x${size}.png"
  "$WORK/make-icon" public/icons/icon-maskable-512.png $((size * 2)) "$WORK/icon.iconset/icon_${size}x${size}@2x.png"
done
iconutil -c icns -o "$APP/Contents/Resources/icon.icns" "$WORK/icon.iconset"

# MAC_APP_EXTRA adds the test driver. See scripts/mac-test.sh.
# shellcheck disable=SC2086
swiftc -O -parse-as-library -swift-version 5 -target "$(uname -m)-apple-macos14.0" ${MAC_APP_EXTRA:-} -o "$APP/Contents/MacOS/TravelHub" mac/TravelHub.swift

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>$ID</string>
  <key>CFBundleName</key><string>$NAME</string>
  <key>CFBundleDisplayName</key><string>$NAME</string>
  <key>CFBundleExecutable</key><string>TravelHub</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$(date +%Y%m%d%H%M)</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.travel</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSLocalNetworkUsageDescription</key><string>To reach Ollama on another computer you own, if you set one up in Settings.</string>
  <key>NSAppTransportSecurity</key><dict>
    <key>NSAllowsLocalNetworking</key><true/>
    <key>NSExceptionDomains</key><dict><key>ts.net</key><dict>
      <key>NSIncludesSubdomains</key><true/><key>NSExceptionAllowsInsecureHTTPLoads</key><true/>
    </dict></dict>
  </dict>
</dict></plist>
PLIST

codesign --force --sign - "$APP"
codesign --verify --strict "$APP"

# Swap only after everything above has worked.
rm -rf "${DEST:?}/${NAME:?}.app"
mv "$APP" "$DEST/$NAME.app"
echo "Installed $DEST/$NAME.app. If it was open, quit it and open it again."
