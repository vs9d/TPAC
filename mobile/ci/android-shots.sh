#!/usr/bin/env bash
# Opens the TPAC app on an Android emulator and photographs each page in mobile/ci/pages.txt.
set -euo pipefail
OUT="$1"; APK="$2"; mkdir -p "$OUT"
adb wait-for-device
adb shell settings put global sysui_demo_allowed 1 || true
adb shell am broadcast -a com.android.systemui.demo -e command enter >/dev/null || true
adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 0941 >/dev/null || true
adb shell am broadcast -a com.android.systemui.demo -e command notifications -e visible false >/dev/null || true
adb install -r "$APK"
PRODUCT=$(curl -fsSL https://thetpac.com/ar/shop | grep -o '/ar/product/[^"?#]*' | head -1 || true)
adb shell am start -n com.thetpac.app/.MainActivity
sleep 4; adb exec-out screencap -p > "$OUT/00-launch.png"
sleep 25
grep -v '^#' mobile/ci/pages.txt | while read -r name path; do
  [ "$path" = "PRODUCT" ] && path="$PRODUCT"
  [ -z "$path" ] && continue
  if [ "$name" != "01-home" ]; then adb shell am start -a android.intent.action.VIEW -d "tpac://open$path" com.thetpac.app >/dev/null; sleep 15; fi
  adb exec-out screencap -p > "$OUT/$name.png"
  echo "shot $name $path"
done
