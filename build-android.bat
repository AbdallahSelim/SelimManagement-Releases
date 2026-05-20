@echo off
chcp 65001 >nul
echo ========================================
echo   ERP System - Android Build Script
echo ========================================
echo.

REM Check for Android SDK
set ANDROID_SDK_NOT_FOUND=0
if exist "%LOCALAPPDATA%\Android\Sdk" (
    set ANDROID_SDK_PATH=%LOCALAPPDATA%\Android\Sdk
) else if exist "%ANDROID_HOME%\Sdk" (
    set ANDROID_SDK_PATH=%ANDROID_HOME%\Sdk
) else if exist "%ANDROID_SDK_ROOT%" (
    set ANDROID_SDK_PATH=%ANDROID_SDK_ROOT%
) else (
    set ANDROID_SDK_NOT_FOUND=1
)

if %ANDROID_SDK_NOT_FOUND%==1 (
    echo [WARNING] Android SDK not found!
    echo.
    echo Please install Android SDK:
    echo 1. Download Android Studio: https://developer.android.com/studio
    echo 2. Install it with default settings
    echo 3. The SDK will be installed to: %LOCALAPPDATA%\Android\Sdk
    echo.
    echo Or set ANDROID_HOME environment variable:
    echo    setx ANDROID_HOME "C:\Users\admin\AppData\Local\Android\Sdk"
    echo.
    echo After installation, run this script again.
    echo.
    pause
    exit /b 1
)

echo [INFO] Using Android SDK: %ANDROID_SDK_PATH%
echo.

echo [1/6] Installing dependencies...
call npm install
if %errorlevel% neq 0 goto :error

echo.
echo [2/6] Building web assets...
call npm run build
if %errorlevel% neq 0 goto :error

echo.
echo [3/6] Checking Android platform...
if not exist "android" (
    echo [INFO] Adding Android platform...
    call npx cap add android
) else (
    echo [INFO] Android platform exists
)

echo.
echo [4/6] Syncing to Android...
call npx cap sync android
if %errorlevel% neq 0 goto :error

REM Update local.properties with correct SDK path
echo sdk.dir=%ANDROID_SDK_PATH% > android\local.properties

echo.
echo [5/6] Building debug APK...
cd android
call gradlew assembleDebug
if %errorlevel% neq 0 goto :error
cd ..

echo.
echo [6/6] Verifying APK...
if exist "android\app\build\outputs\apk\debug\app-debug.apk" (
    echo.
    echo ========================================
    echo   Build completed successfully!
    echo ========================================
    echo.
    echo APK Location:
    echo %CD%\android\app\build\outputs\apk\debug\app-debug.apk
    echo.
    echo You can install this APK on your Android device.
    echo.
) else (
    echo [WARNING] APK not found at expected location
)

goto :end

:error
echo.
echo ========================================
echo   Build failed with error code %errorlevel%
echo ========================================
exit /b %errorlevel%

:end
pause