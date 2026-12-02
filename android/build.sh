#!/usr/bin/env bash
# Minimal APK build: aapt2 + javac + d8 + zipalign + apksigner (no Gradle).
set -euo pipefail
cd "$(dirname "$0")"
KEYSTORE="$PWD/keystore/debug.keystore"
mkdir -p "$PWD/keystore"

SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$PWD/../.android/sdk}}"
JAVA="${JAVA_HOME:-$PWD/../.android/jdk-17.0.21.1+2}"
BT="$SDK/build-tools/34.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"
export PATH="$JAVA/bin:$BT:$PATH"

rm -rf build
mkdir -p build/classes build/dex

"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link \
  -o build/base.apk \
  -I "$PLATFORM" \
  --manifest AndroidManifest.xml \
  -A assets \
  --min-sdk-version 23 \
  --target-sdk-version 34 \
  build/res.zip

javac -source 8 -target 8 -bootclasspath "$PLATFORM" -d build/classes src/app/museloom/MainActivity.java
"$BT/d8" --lib "$PLATFORM" --min-api 23 --output build/dex build/classes/app/museloom/*.class

cd build
zip -q base.apk -j dex/classes.dex
"$BT/zipalign" -f 4 base.apk aligned.apk

if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$KEYSTORE" -alias androiddebugkey \
    -storepass android -keypass android -dname "CN=Android Debug,O=Android,C=US" \
    -keyalg RSA -keysize 2048 -validity 10000 >/dev/null 2>&1
fi

"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass pass:android --key-pass pass:android \
  --out ../MuseLoom.apk aligned.apk
cd ..
"$BT/apksigner" verify --print-certs MuseLoom.apk | head -4
echo "APK: $(pwd)/MuseLoom.apk ($(du -h MuseLoom.apk | cut -f1))"
