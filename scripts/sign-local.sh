#!/usr/bin/env bash
#
# Make a locally-built .app launchable without a Developer ID.
#
# macOS refuses an app with "…is damaged and can't be opened. You should move
# it to the Bin." in two situations this script addresses:
#
#   1. The bundle carries com.apple.quarantine and has no signature Gatekeeper
#      will accept, so the "damaged" message is really "untrusted".
#   2. The signature is present but stale — electron-builder writes the outer
#      signature, then something touches a nested helper, invalidating it.
#
# An ad-hoc signature (-) is enough for the app to run on this machine,
# including Apple Silicon, where an entirely unsigned binary will not launch at
# all. It is NOT enough to distribute: for that, sign with a Developer ID and
# notarise. See the README.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENTITLEMENTS="$SCRIPT_DIR/../build/entitlements.mac.plist"

APP="${1:-}"
if [[ -z "$APP" ]]; then
  APP="$(find "$SCRIPT_DIR/../dist-desktop" -maxdepth 2 -name '*.app' -print -quit 2>/dev/null || true)"
fi

if [[ -z "$APP" || ! -d "$APP" ]]; then
  echo "usage: $(basename "$0") /path/to/YourApp.app" >&2
  echo "(no .app found under dist-desktop/ either)" >&2
  exit 1
fi

echo "==> Target: $APP"

echo "==> Removing quarantine flag"
xattr -dr com.apple.quarantine "$APP" || true

# Nested code must be signed before the bundle that contains it. Signing the
# outer app first is the usual cause of a signature that verifies as broken:
# every later inner signature invalidates the seal above it. -depth walks
# children before parents, which is exactly the required order.
echo "==> Signing nested code (inner-most first)"
while IFS= read -r -d '' item; do
  codesign --force --timestamp=none --sign - "$item" 2>/dev/null || true
done < <(
  find "$APP/Contents" -depth \
    \( -name '*.dylib' -o -name '*.so' -o -name '*.node' \
       -o -name '*.framework' -o -name '*.app' \) -print0
)

echo "==> Signing the app bundle"
codesign --force --timestamp=none --sign - \
  --entitlements "$ENTITLEMENTS" \
  "$APP"

echo "==> Verifying"
codesign --verify --deep --strict --verbose=2 "$APP"

# spctl judges Gatekeeper acceptance, which an ad-hoc signature never earns.
# A rejection here is expected and does not stop the app opening locally.
if ! spctl -a -t exec -vv "$APP" 2>&1; then
  echo "note: spctl rejects ad-hoc signatures — expected for a local build."
fi

echo "==> Done. The app should now open."
