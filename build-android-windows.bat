@echo off
echo ===================================================
echo   BILGIR BALA - Capacitor Android APK Tayyorlash
echo ===================================================
call npm install
if not exist "android" (
  call npx cap add android
)
call npx cap sync android
echo Tayyor! Endi Android Studio ochilmoqda...
call npx cap open android
pause
