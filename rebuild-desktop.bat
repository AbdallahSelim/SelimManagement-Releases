@echo off
echo ========================================
echo ERP System - Rebuild Desktop App
echo ========================================
echo.
echo IMPORTANT: This will rebuild the desktop application
echo with the fixed Electron configuration.
echo.
pause

echo.
echo Step 1: Checking if dist folder exists...
if not exist "dist" (
    echo ERROR: dist folder not found!
    echo Please run "npm run build" first or wait for node_modules to be fixed.
    pause
    exit /b 1
)

echo.
echo Step 2: Cleaning old release...
if exist "release" (
    echo Removing old release folder...
    rmdir /s /q release 2>nul
)

echo.
echo Step 3: Building Electron app...
echo This will create a new Windows executable.
echo.
npx electron-builder --win --x64 --config

if %errorlevel% neq 0 (
    echo.
    echo ========================================
    echo Build failed!
    echo.
    echo If you see module errors, please:
    echo 1. Close all programs using this folder
    echo 2. Delete node_modules folder manually
    echo 3. Run: npm install
    echo 4. Run this script again
    echo ========================================
    pause
    exit /b 1
)

echo.
echo ========================================
echo Build Complete!
echo ========================================
echo.
echo The new desktop application is in the release folder.
echo.
echo Files created:
dir /b release\*.exe 2>nul
echo.
echo IMPORTANT: Uninstall the old version first!
echo Then install the new version from:
echo release\ERP System Setup 1.0.0.exe
echo.
pause
