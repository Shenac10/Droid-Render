#!/bin/sh
# Requiere: openjdk-17, aapt, dalvik-exchange, zipalign, apksigner, android.jar. La web compilada va en assets/www.
set -e
JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
rm -rf out assets && mkdir -p out/classes assets
cp -r ../dist assets/www && cp shim.js assets/
javac -encoding utf-8 -nowarn --release 8 -cp "$JAR" -d out/classes src/app/droidrender/*.java
dalvik-exchange --dex --min-sdk-version=29 --output=out/classes.dex out/classes
aapt package -f -M AndroidManifest.xml -S res -A assets -I "$JAR" --min-sdk-version 29 --target-sdk-version 34 -F out/u.apk
(cd out && zip -q u.apk classes.dex)
zipalign -f 4 out/u.apk out/a.apk
[ -f droidrender.keystore ] || keytool -genkeypair -keystore droidrender.keystore -storepass droidrender -keypass droidrender -alias dr -keyalg RSA -keysize 2048 -validity 10000 -dname CN=DroidRender
apksigner sign --ks droidrender.keystore --ks-pass pass:droidrender --out out/DroidRender.apk out/a.apk
