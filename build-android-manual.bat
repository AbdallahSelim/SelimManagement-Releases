@echo off
echo ========================================
echo ERP System - Android Build Script
echo ========================================
echo.

echo [1/3] Ensuring dist files are copied to Android assets...
if not exist "android\app\src\main\assets\public" mkdir "android\app\src\main\assets\public"
xcopy /E /I /Y dist android\app\src\main\assets\public

echo.
echo [2/3] Building Android APK...
cd android
call gradlew.bat assembleDebug
if %errorlevel% neq 0 (
    echo.
    echo ========================================
    echo Gradle build failed!
    echo Make sure you have:
    echo - Java JDK 11+ installed
    echo - ANDROID_HOME environment variable set
    echo - Android SDK installed
    echo ========================================
    cd ..
    pause
    exit /b %errorlevel%
)
cd ..

echo.
echo [3/3] Verifying build output...
if exist "android\app\build\outputs\apk\debug\app-debug.apk" (
    echo Build successful!
    echo APK location: android\app\build\outputs\apk\debug\app-debug.apk
) else (
    echo Warning: APK not found at expected location
)

echo.
echo ========================================
echo Build process completed!
echo ========================================
pause
