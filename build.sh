#!/usr/bin/env bash
# Compile Mijote sans Gradle ni dépendance. Prérequis : JDK 17+, zip, SDK Android (build-tools 36, platform 36).
#   SDK_BT=/chemin/build-tools/36.0.0 SDK_JAR=/chemin/platforms/android-36/android.jar ./build.sh
set -euo pipefail
cd "$(dirname "$0")"
BT="${SDK_BT:-${ANDROID_HOME:-}/build-tools/36.0.0}"; JAR="${SDK_JAR:-${ANDROID_HOME:-}/platforms/android-36/android.jar}"
VERSION_CODE=2; VERSION_NAME=1.1
[ -f mijote.jks ] && [ -f signature.properties ] || { echo "Il manque mijote.jks et signature.properties (voir README)"; exit 1; }
KS_PASS=$(sed -n 's/^motdepasse=//p' signature.properties); export KS_PASS
rm -rf build; mkdir -p build/gen build/classes build/dex
"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link -I "$JAR" --manifest AndroidManifest.xml -A assets --java build/gen --min-sdk-version 26 --target-sdk-version 34 \
  --version-code $VERSION_CODE --version-name $VERSION_NAME -o build/base.apk build/res.zip
javac -nowarn --release 11 -encoding UTF-8 -classpath "$JAR" -d build/classes $(find src build/gen -name '*.java')
"$BT/d8" --release --min-api 26 --lib "$JAR" --output build/dex $(find build/classes -name '*.class')
(cd build/dex && zip -q ../base.apk classes.dex)
"$BT/zipalign" -f -P 16 4 build/base.apk build/aligned.apk
"$BT/apksigner" sign --ks mijote.jks --ks-key-alias mijote --ks-pass env:KS_PASS --out "build/Mijote-$VERSION_NAME.apk" build/aligned.apk
"$BT/apksigner" verify --verbose "build/Mijote-$VERSION_NAME.apk" | head -4
ls -l "build/Mijote-$VERSION_NAME.apk"
