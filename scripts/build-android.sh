#!/usr/bin/env bash
# Builds a practice Android app on this PC, without Expo's servers (README, "The finished app"). From Majis Core.
#   bash scripts/build-android.sh http://127.0.0.1:8000/api          for a phone on the cable (adb reverse tcp:8000 tcp:8000)
#   FAST=1 bash scripts/build-android.sh <the same address>          only src/ changed since the last build
# It works in a short folder of its own: Windows refuses paths over 260 letters, and this workspace's are long.
# The app is "Kheengz practice" with an id of its own, signed with Android's public test key: never the one people get.
set -euo pipefail
API=${1:?Say which server: the address of the API, ending in /api}
HERE=$(cd "$(dirname "$0")/.." && pwd)
OUT=${KHEENGZ_BUILD_DIR:-/c/kz}
export JAVA_HOME=${JAVA_HOME:-"C:/Program Files/Android/Android Studio/jbr"}
export ANDROID_HOME=${ANDROID_HOME:-"$(cygpath -m "$LOCALAPPDATA")/Android/Sdk"}
export EXPO_PUBLIC_API_URL=$API NODE_ENV=production CI=1

mkdir -p "$OUT"
# What is there now, committed or not; never the .env or the packages.
rm -rf "$OUT/src" "$OUT/assets"
(cd "$HERE" && tar -cf - app.json package.json package-lock.json tsconfig.json src assets) | tar -xf - -C "$OUT"
cd "$OUT"
node -e '
  const fs = require("fs"), app = JSON.parse(fs.readFileSync("app.json", "utf8"));
  app.expo.name = "Kheengz practice";
  app.expo.scheme = "kheengzpractice";
  app.expo.android.package = "com.kheengz.practice";
  fs.writeFileSync("app.json", JSON.stringify(app, null, 2));
'
if ! cmp -s package-lock.json .installed; then
  npm ci --no-audit --no-fund
  cp package-lock.json .installed
fi
if [ -z "${FAST:-}" ]; then
  npx expo prebuild --platform android --clean --no-install

  # 64-bit ARM is every phone sold for years; a second kind doubles the time. ABIS=arm64-v8a,armeabi-v7a for old ones.
  P=android/gradle.properties
  sed -i "s/^reactNativeArchitectures=.*/reactNativeArchitectures=${ABIS:-arm64-v8a}/; s/^org.gradle.jvmargs=.*/org.gradle.jvmargs=-Xmx${HEAP:-2048m} -XX:MaxMetaspaceSize=768m/; s/^org.gradle.parallel=.*/org.gradle.parallel=false/" $P
  printf '\norg.gradle.workers.max=%s\nkotlin.compiler.execution.strategy=in-process\n' "${WORKERS:-2}" >> $P
  # Even from a short folder some paths pass 260 letters: CMake 3's ninja cannot take them, CMake 4's can.
  CMAKE=$(ls "$(cygpath "$ANDROID_HOME")/cmake" | grep -E '^[4-9]' | sort -V | tail -1 || true)
  [ -n "$CMAKE" ] || { echo "Install CMake 4 in Android Studio: SDK Manager, SDK Tools."; exit 1; }
  printf '\nandroid.externalNativeBuild.cmake.version = "%s"\n' "$CMAKE" >> android/app/build.gradle
  # Android refuses plain http in a finished app. Only a practice build, against this PC, may use it.
  case $API in http://*) sed -i 's/<application /<application android:usesCleartextTraffic="true" /' android/app/src/main/AndroidManifest.xml ;; esac
fi

cd android
./gradlew assembleRelease --no-daemon --console=plain
APK=app/build/outputs/apk/release/app-release.apk
ls -la "$APK"
# One library's setting can take a permission from another without a word (Majis Core lost its microphone so).
TOOLS=$(ls -d "$(cygpath "$ANDROID_HOME")"/build-tools/* | sort -V | tail -1)
MAY=$("$TOOLS/aapt2.exe" dump permissions "$APK")
echo "$MAY"
for need in CAMERA RECORD_AUDIO INTERNET; do
  grep -q "android.permission.$need'" <<< "$MAY" || { echo "This app may not use $need: look at the plugins in app.json."; exit 1; }
done
for never in SYSTEM_ALERT_WINDOW READ_MEDIA_IMAGES READ_MEDIA_VIDEO; do
  ! grep -q "android.permission.$never'" <<< "$MAY" || { echo "This app asks for $never, which it does not need: block it in app.json."; exit 1; }
done
echo "BUILT"
