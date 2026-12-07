#!/usr/bin/env bash
# Opens the TPAC app on an iPhone simulator and photographs each page in mobile/ci/pages.txt (+ dark mode).
set -euo pipefail
OUT="$1"; APP="$2"; mkdir -p "$OUT"
UDID=$(xcrun simctl list devices available -j | jq -r '[.devices | to_entries[] | select(.key | test("iOS")) | .value[] | select(.name | test("^iPhone [0-9]+ Pro$"))] | sort_by(.name) | last | .udid')
echo "device: $UDID"
xcrun simctl boot "$UDID" || true
xcrun simctl bootstatus "$UDID" -b
xcrun simctl status_bar "$UDID" override --time "9:41" --dataNetwork wifi --wifiMode active --wifiBars 3 --cellularMode active --cellularBars 4 --batteryState charged --batteryLevel 100
xcrun simctl ui "$UDID" appearance light
xcrun simctl install "$UDID" "$APP"
PRODUCT=$(curl -fsSL https://thetpac.com/ar/shop | grep -o '/ar/product/[^"?#]*' | head -1 || true)
echo "product: ${PRODUCT:-none}"
xcrun simctl launch "$UDID" com.thetpac.app
sleep 4; xcrun simctl io "$UDID" screenshot "$OUT/00-launch.png"
sleep 20
grep -v '^#' mobile/ci/pages.txt | while read -r name path; do
  [ "$path" = "PRODUCT" ] && path="$PRODUCT"
  [ -z "$path" ] && continue
  if [ "$name" != "01-home" ]; then xcrun simctl openurl "$UDID" "tpac://open$path"; sleep 14; fi
  xcrun simctl io "$UDID" screenshot "$OUT/$name.png"
  echo "shot $name $path"
done
xcrun simctl ui "$UDID" appearance dark
xcrun simctl openurl "$UDID" "tpac://open/ar"; sleep 14
xcrun simctl io "$UDID" screenshot "$OUT/08-home-dark.png"
