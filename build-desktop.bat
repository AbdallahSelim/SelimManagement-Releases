@echo off
echo ========================================
echo ERP System - Desktop Build Script
echo ========================================
echo.

echo [1/5] Installing dependencies...
call npm install
if %errorlevel% neq 0 goto :error

echo.
echo [2/5] Building web assets...
call npm run build
if %errorlevel% neq 0 goto :error

echo.
echo [3/5] Creating release directory...
if not exist "release" mkdir release

echo.
echo [4/5] Building Electron app for Windows...
call npx electron-builder --win --x64
if %errorlevel% neq 0 goto :error

echo.
echo [5/5] Verifying build output...
if exist "release\win-unpacked" (
    echo Build successful!
    echo Output directory: release\win-unpacked
    echo Installer: release\ERP System Setup 1.0.0.exe
) else (
    echo Warning: Expected output not found
)

echo.
echo ========================================
echo Desktop build completed successfully!
echo ========================================
goto :end

:error
echo.
echo ========================================
echo Build failed with error code %errorlevel%
echo ========================================
exit /b %errorlevel%

:end
pause