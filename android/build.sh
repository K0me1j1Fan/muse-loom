#!/usr/bin/env bash
# Minimal APK build: aapt2 + javac + d8 + zipalign + apksigner (no Gradle).
set -euo pipefail
cd "$(dirname "$0")"
KEYSTORE="$PWD/keystore/debug.keystore"
EXPECTED_CERT_SHA256="${MUSE_LOOM_CERT_SHA256:-dc522b69ac9c9ff3c6d36b11ca576a6a2f199405e6d7dcfe2b0c1b1f96fd3981}"

DEFAULT_ANDROID_ROOT="/home/k0me1j1fan/dsh_plugin/.android"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$DEFAULT_ANDROID_ROOT/sdk}}"
JAVA="${JAVA_HOME:-$DEFAULT_ANDROID_ROOT/jdk-17.0.21.1+2}"
BT="$SDK/build-tools/34.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"
export PATH="$JAVA/bin:$BT:$PATH"

if [ ! -x "$JAVA/bin/keytool" ] || [ ! -d "$BT" ] || [ ! -f "$PLATFORM" ]; then
  echo "ERROR: Android JDK/SDK not found." >&2
  echo "JDK: $JAVA" >&2
  echo "SDK: $SDK" >&2
  exit 1
fi

if [ ! -f "$KEYSTORE" ]; then
  echo "ERROR: missing Android signing key: $KEYSTORE" >&2
  echo "Restore the fixed keystore from backup. Do not generate a new key." >&2
  exit 1
fi

KEY_CERT_SHA256="$(
  keytool -list -v -keystore "$KEYSTORE" -storepass android -alias androiddebugkey 2>/dev/null \
    | sed -n 's/.*SHA256: //p' \
    | head -1 \
    | tr -d ':' \
    | tr 'A-F' 'a-f'
)"
if [ "$KEY_CERT_SHA256" != "$EXPECTED_CERT_SHA256" ]; then
  echo "ERROR: Android signing certificate does not match the fixed release key." >&2
  echo "Expected: $EXPECTED_CERT_SHA256" >&2
  echo "Actual:   ${KEY_CERT_SHA256:-unknown}" >&2
  exit 1
fi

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
APK_CERT_SHA256="$(
  "$BT/apksigner" verify --print-certs MuseLoom.apk 2>/dev/null \
    | sed -n 's/.*SHA-256 digest: //p' \
    | head -1 \
    | tr 'A-F' 'a-f'
)"
if [ "$APK_CERT_SHA256" != "$EXPECTED_CERT_SHA256" ]; then
  echo "ERROR: signed APK certificate mismatch." >&2
  exit 1
fi
echo "APK: $(pwd)/MuseLoom.apk ($(du -h MuseLoom.apk | cut -f1))"
