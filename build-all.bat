@echo off
echo ========================================
echo ERP System - Complete Build Script
echo ========================================
echo.
echo This script will build:
echo   1. Desktop Application (Windows .exe)
echo   2. Android Application (.apk)
echo.
pause

echo.
echo ========================================
echo STEP 1: Installing Dependencies
echo ========================================
call npm install
if %errorlevel% neq 0 goto :error

echo.
echo ========================================
echo STEP 2: Building Web Assets
echo ========================================
call npm run build
if %errorlevel% neq 0 goto :error

echo.
echo ========================================
echo STEP 3: Building Desktop Application
echo ========================================
call npx electron-builder --win --x64
if %errorlevel% neq 0 goto :error

echo.
echo ========================================
echo STEP 4: Building Android Application
echo ========================================

REM Initialize Capacitor if not already done
if not exist "android" (
    echo Initializing Capacitor Android platform...
    call npx cap add android
)

echo Syncing to Android...
call npx cap sync android
if %errorlevel% neq 0 goto :error

echo Building APK...
cd android
call gradlew assembleDebug
if %errorlevel% neq 0 goto :error_android
cd ..

echo.
echo ========================================
echo BUILD COMPLETE!
echo ========================================
echo.
echo Desktop Application:
echo   Location: release\
echo   Installer: release\ERP System Setup 1.0.0.exe
echo.
echo Android Application:
echo   Location: android\app\build\outputs\apk\debug\
echo   APK: app-debug.apk
echo.
echo ========================================
goto :end

:error_android
cd ..
echo.
echo ========================================
echo Android build failed with error code %errorlevel%
echo ========================================
exit /b %errorlevel%

:error
echo.
echo ========================================
echo Build failed with error code %errorlevel%
echo ========================================
exit /b %errorlevel%

:end
pause
