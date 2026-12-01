#!/usr/bin/env bash
# Runs inside reactivecircus/android-emulator-runner after boot (.github/workflows/android-emulator.yml).
# Applies the profile's display / dark / font / locale settings, then drives the desks.
# Env: DEVICE_ID, APK, OUT. Never fails the job: results and notes land in OUT/<device>/result.json.
set -u
cd "$(dirname "$0")/.."
cfg="$(node -e '
  import("./scripts/android-emulator-lib.mjs").then(({ DEVICES }) => {
    const d = DEVICES.find((x) => x.id === process.env.DEVICE_ID);
    if (!d) { console.error("unknown device " + process.env.DEVICE_ID); process.exit(1); }
    console.log([d.wm?.size || "", d.wm?.density || "", d.dark ? 1 : 0, d.fontScale || "", d.locale || "", d.api, d.disableGms ? 1 : 0].join("|"));
  });')" || exit 0
IFS='|' read -r WM_SIZE WM_DENSITY DARK FONT LOCALE API NO_GMS <<<"$cfg"
echo "profile ${DEVICE_ID}: size=${WM_SIZE:-stock} density=${WM_DENSITY:-stock} dark=${DARK} font=${FONT:-1} locale=${LOCALE:-en-US} api=${API}"

wait_boot() {
  for _ in $(seq 1 90); do
    [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ] && return 0
    sleep 2
  done
  echo "boot did not complete"
}

adb wait-for-device
wait_boot
if [ -n "${LOCALE}" ]; then
  if adb root >/dev/null 2>&1; then
    sleep 3
    adb wait-for-device
    adb shell setprop persist.sys.locale "${LOCALE}"
    adb shell setprop ctl.restart zygote
    sleep 8
    adb wait-for-device
    wait_boot
    sleep 5
    echo "system locale now $(adb shell getprop persist.sys.locale | tr -d '\r')"
  else
    echo "adb root unavailable; per-app locale after install"
  fi
fi
if [ "${NO_GMS}" = "1" ]; then
  # Fire OS / HarmonyOS stand-in: switch Google Play services off on the Google APIs image.
  adb root >/dev/null 2>&1 && sleep 3 && adb wait-for-device
  adb shell pm disable-user --user 0 com.google.android.gms || adb shell pm disable com.google.android.gms || true
  echo "gms: $(adb shell pm list packages -d | grep -c com.google.android.gms) disabled"
fi
if [ -n "${WM_SIZE}" ]; then adb shell wm size "${WM_SIZE}"; fi
if [ -n "${WM_DENSITY}" ]; then adb shell wm density "${WM_DENSITY}"; fi
if [ "${DARK}" = "1" ]; then adb shell cmd uimode night yes; fi
if [ -n "${FONT}" ]; then adb shell settings put system font_scale "${FONT}"; fi
# Keep the screen on and unlocked for screenshots.
adb shell svc power stayon true || true
adb shell input keyevent 82 || true
adb shell settings put secure show_ime_with_hard_keyboard 1 || true
# Slow CI emulators ANR the launcher; do not let crash/ANR dialogs cover the app.
adb shell settings put global hide_error_dialogs 1 || true
sleep 3

if [ -n "${LOCALE}" ] && [ "$(adb shell getprop persist.sys.locale | tr -d '\r')" != "${LOCALE}" ] && [ "${API}" -ge 33 ]; then
  adb install -r -g "${APK}" && adb shell cmd locale set-app-locales ca.kidease.app --locales "${LOCALE}" || true
fi

node scripts/android-emulator-desks.mjs --device="${DEVICE_ID}" --apk="${APK}" --out="${OUT}" --app-base="${APP_BASE:-http://127.0.0.1:8081}" --budget-min="${BUDGET_MIN:-26}" || echo "desk runner exited $?"
exit 0
