@echo off
echo ========================================
echo ERP System - Final Build Script
echo ========================================
echo.
echo This script will build both Desktop and Android applications.
echo.
pause

echo.
echo ========================================
echo STEP 1: Checking build output...
echo ========================================

if exist "release\ERP System Setup 1.0.0.exe" (
    echo [OK] Desktop application already built!
    echo     Location: release\ERP System Setup 1.0.0.exe
) else (
    echo [BUILD] Building desktop application...
    call npm run build
    call npx electron-builder --win --x64 --config.nsis.target=nsis
)

echo.
echo ========================================
echo STEP 2: Android Build Requirements
echo ========================================
echo.
echo IMPORTANT: For Android build, you need:
echo   1. Java JDK 11+ installed
echo   2. ANDROID_HOME environment variable set
echo   3. Android SDK installed
echo.
echo If you have these, press any key to continue...
pause

echo.
echo [1/3] Copying web assets to Android...
if not exist "android\app\src\main\assets\public" mkdir "android\app\src\main\assets\public"
xcopy /E /I /Y dist android\app\src\main\assets\public

echo.
echo [2/3] Building Android APK...
cd android
call gradlew.bat assembleDebug
cd ..

echo.
echo [3/3] Checking results...
echo.
echo ========================================
echo BUILD RESULTS
echo ========================================
echo.

if exist "release\ERP System Setup 1.0.0.exe" (
    echo [DESKTOP] ERP System Setup 1.0.0.exe
    echo           Size: 
    for %%A in ("release\ERP System Setup 1.0.0.exe") do echo           %%~zA bytes
    echo.
)

if exist "android\app\build\outputs\apk\debug\app-debug.apk" (
    echo [ANDROID] app-debug.apk
    echo           Location: android\app\build\outputs\apk\debug\
    for %%A in ("android\app\build\outputs\apk\debug\app-debug.apk") do echo           %%~zA bytes
    echo.
) else (
    echo [ANDROID] Build may have failed. Check:
    echo   1. Java JDK is installed (java -version)
    echo   2. ANDROID_HOME is set
    echo   3. Android SDK is installed
)

echo.
echo ========================================
pause
