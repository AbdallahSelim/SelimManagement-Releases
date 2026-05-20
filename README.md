# ERP System - Cross-Platform Application

This is a cross-platform ERP system that can be built as:
- **Desktop Application** (Windows .exe) using Electron
- **Android Application** (.apk) using Capacitor

## Prerequisites

### For Desktop Build
- Node.js 18+ and npm
- Windows OS (for .exe build)

### For Android Build
- Node.js 18+ and npm
- Android Studio with:
  - Android SDK
  - Android SDK Platform-Tools
  - Android SDK Build-Tools
- Java Development Kit (JDK) 11+

## Quick Start

1. Install dependencies:
```bash
npm install
```

2. Initialize Capacitor (first time only):
```bash
npx cap init "ERP System" "com.erp.system" --web-dir=dist
npx cap add android
```

## Building the Application

### Build Desktop Application (.exe)

```bash
npm run build:desktop
```

The executable will be created in:
- `electron/release/` folder

### Build Android Application (.apk)

```bash
npm run build:android
```

The APK will be created in:
- `android/app/build/outputs/apk/debug/app-debug.apk`

Or use the batch files:
- `build-desktop.bat` - Build Windows executable
- `build-android.bat` - Build Android APK

## Development

### Run Desktop App
```bash
npm run dev:desktop
```

### Run Android App (with live reload)
```bash
npm run dev:android
```

## Project Structure

```
erp-system/
├── electron/           # Electron desktop app files
│   └── main.js        # Main process
├── android/           # Android native project
├── src/               # React source code
├── dist/              # Built web assets
├── build-desktop.bat  # Desktop build script
├── build-android.bat  # Android build script
└── package.json       # Dependencies and scripts
```

## Features

- Sales management
- Inventory tracking
- Customer management
- Financial tracking
- Installment payments
- Daily reconciliation
- Employee management

## Notes

- The system uses Supabase as the backend
- All data is stored in the cloud
- Works offline with cached data
- Syncs when connection is restored