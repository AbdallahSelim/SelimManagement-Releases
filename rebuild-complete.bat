@echo off
echo ========================================
echo ERP System - Complete Rebuild Script
echo ========================================
echo.

echo [IMPORTANT] Close any programs using the project folder!
echo.
pause

echo.
echo [1/4] Cleaning old files...
if exist "node_modules" (
    echo Removing node_modules...
    rmdir /s /q node_modules 2>nul
)
if exist "package-lock.json" del /f package-lock.json 2>nul
if exist "dist" rmdir /s /q dist 2>nul

echo.
echo [2/4] Installing fresh dependencies...
call npm install --force
if %errorlevel% neq 0 (
    echo npm install failed. Trying with legacy peer deps...
    call npm install --legacy-peer-deps
)

echo.
echo [3/4] Building web application...
call npx tsc -b
if %errorlevel% neq 0 (
    echo TypeScript compilation had errors, continuing anyway...
)
call npx vite build
if %errorlevel% neq 0 (
    echo Vite build failed!
    pause
    exit /b 1
)

echo.
echo [4/4] Building Electron desktop application...
call npx electron-builder --win --x64

echo.
echo ========================================
echo Build Complete!
echo ========================================
echo.
echo Desktop Application:
dir /b release\*.exe 2>nul
echo.
echo ========================================
pause
