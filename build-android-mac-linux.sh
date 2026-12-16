#!/usr/bin/env bash
set -e
echo "=== BILGIR BALA - Capacitor Android APK Tayyorlash ==="
npm install
if [ ! -d "android" ]; then
  npx cap add android
fi
npx cap sync android
npx cap open android
