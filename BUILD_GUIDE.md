# ERP System - Build Guide

## Overview
This document provides comprehensive instructions for building the ERP System as a **Desktop Application** (Windows) and **Android Mobile Application**.

---

## Prerequisites

### Required Software
1. **Node.js** (v18 or higher) - [Download](https://nodejs.org/)
2. **Git** - [Download](https://git-scm.com/)
3. **Java Development Kit (JDK)** - Required for Android builds
4. **Android Studio** - Required for Android builds (with SDK)

### Environment Variables
Ensure the following are in your system PATH:
- `node`
- `npm`
- `java` (JAVA_HOME should be set)
- Android SDK tools (ANDROID_HOME should be set)

---

## Project Structure

```
erp-system/
├── electron/           # Desktop application code
│   └── main.js        # Electron main process
├── android/           # Android native project
├── src/               # React frontend source code
├── public/            # Static assets
├── dist/              # Built web assets
├── build-desktop.bat  # Windows desktop build script
├── build-android.bat  # Android build script
└── package.json       # Project dependencies
```

---

## Building Desktop Application (Windows)

### Quick Build
Simply double-click `build-desktop.bat` or run it from command prompt.

### Manual Build Steps

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Build Web Assets**
   ```bash
   npm run build
   ```

3. **Build Desktop App**
   ```bash
   npm run electron:build
   ```

### Output
- **Location**: `release/` folder
- **Executable**: `ERP System Setup.exe` (installer) or portable `.exe`

### Development Mode
```bash
npm run electron:dev
```

---

## Building Android Application

### Quick Build
Simply double-click `build-android.bat` or run it from command prompt.

### Manual Build Steps

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Build Web Assets**
   ```bash
   npm run build
   ```

3. **Add Android Platform** (first time only)
   ```bash
   npx cap add android
   ```

4. **Sync to Android**
   ```bash
   npx cap sync android
   ```

5. **Build APK**
   ```bash
   cd android
   gradlew assembleDebug
   ```

### Output
- **Debug APK**: `android/app/build/outputs/apk/debug/app-debug.apk`
- **Release APK**: `android/app/build/outputs/apk/release/app-release.apk`

### Development Mode (Live Reload)
```bash
npx cap open android
```
Then run from Android Studio with device connected.

---

## Installing the APK on Android Device

### Method 1: Via ADB
```bash
adb install android\app\build\outputs\apk\debug\app-debug.apk
```

### Method 2: Manual Transfer
1. Copy the APK file to your Android device
2. Enable "Install from unknown sources" in settings
3. Open the APK file to install

---

## Configuration Files

### Electron Configuration
- **File**: `electron/main.js`
- **Window Size**: 1400x900 (default), 1024x700 (minimum)
- **Title**: "ERP System"

### Capacitor Configuration
- **File**: `capacitor.config.json`
- **App ID**: Configured in the file
- **App Name**: Configured in the file

### Android Configuration
- **App Name**: `android/app/src/main/res/values/strings.xml`
- **App Icon**: `android/app/src/main/res/mipmap-*/`
- **Splash Screen**: `android/app/src/main/res/drawable/splash.xml`

---

## Troubleshooting

### Desktop Build Issues
1. **Electron not found**: Run `npm install` again
2. **Build fails**: Ensure you have the latest Node.js version
3. **Window doesn't appear**: Check if antivirus is blocking

### Android Build Issues
1. **Gradle sync fails**: Open project in Android Studio and sync
2. **SDK not found**: Set ANDROID_HOME environment variable
3. **Capacitor not initialized**: Run `npx cap init`
4. **Web assets not loading**: Run `npm run build` before `cap sync`

### Common Solutions
```bash
# Clean and rebuild
rm -rf node_modules
rm -rf android/app/build
npm install
npm run build
npx cap sync android
```

---

## Build Commands Reference

| Command | Description |
|---------|-------------|
| `npm install` | Install all dependencies |
| `npm run build` | Build web assets |
| `npm run electron:dev` | Run desktop app in dev mode |
| `npm run electron:build` | Build desktop executable |
| `npx cap add android` | Add Android platform |
| `npx cap sync android` | Sync web assets to Android |
| `npx cap open android` | Open in Android Studio |

---

## Support

For issues or questions, please check:
1. Project documentation in `COMPREHENSIVE_SYSTEM_GUIDE.md`
2. GitHub repository issues
3. Build logs for specific error messages

---

**Version**: 1.0.0  
**Last Updated**: 2024