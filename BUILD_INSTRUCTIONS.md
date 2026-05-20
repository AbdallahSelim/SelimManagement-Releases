# ERP System - Build Instructions

## Project Overview

This is a cross-platform ERP (Enterprise Resource Planning) system built with:
- **Frontend**: React 18 + TypeScript + Vite
- **Styling**: Tailwind CSS
- **Backend**: Supabase (PostgreSQL + Auth + Storage)
- **Desktop**: Electron
- **Mobile**: Capacitor (Android)

## Features

- Dashboard with sales analytics
- Product management with categories
- Sales (Cash & Installment)
- Customer management
- Stock management per store
- Financial reports
- Expense tracking
- User roles (Admin/Employee)
- Multi-store support

---

## Prerequisites

### For Desktop Build (Windows)
1. **Node.js 18+** - [Download](https://nodejs.org/)
2. **npm** (comes with Node.js)
3. Windows OS

### For Android Build
1. **Node.js 18+**
2. **Java JDK 11+** - [Download](https://adoptium.net/)
3. **Android Studio** with:
   - Android SDK
   - Android SDK Platform-Tools
   - Android SDK Build-Tools
4. **Environment Variables**:
   - `JAVA_HOME` = path to JDK
   - `ANDROID_HOME` = path to Android SDK

---

## Quick Build Commands

### Build Desktop Application (Windows .exe)
```bash
npm install
npm run build
npm run electron:build:win
```

**Output**: `release/` folder contains:
- `ERP System Setup 1.0.0.exe` (Installer)
- `win-unpacked/` (Portable version)

### Build Android Application (.apk)
```bash
npm install
npm run build
npx cap sync android
cd android
gradlew assembleDebug
```

**Output**: `android/app/build/outputs/apk/debug/app-debug.apk`

---

## Development

### Run Web Development Server
```bash
npm run dev
```
Opens at http://localhost:5173

### Run Desktop App in Development
```bash
npm run electron:dev
```

### Run Android App with Live Reload
```bash
npm run dev
# In another terminal:
npx cap run android
```

---

## Build Scripts

### Desktop Build Script (build-desktop.bat)
```batch
@echo off
echo Building Desktop Application...
call npm install
call npm run build
call npx electron-builder --win --x64
echo Build complete!
pause
```

### Android Build Script (build-android.bat)
```batch
@echo off
echo Building Android Application...
call npm install
call npm run build
if not exist "android" call npx cap add android
call npx cap sync android
cd android
call gradlew assembleDebug
cd ..
echo Build complete!
pause
```

---

## Configuration Files

### Electron Configuration (package.json)
```json
{
  "build": {
    "appId": "com.erpsystem.desktop",
    "productName": "ERP System",
    "win": {
      "target": ["nsis", "portable"]
    }
  }
}
```

### Capacitor Configuration (capacitor.config.json)
```json
{
  "appId": "com.erpsystem.mobile",
  "appName": "ERP System",
  "webDir": "dist"
}
```

---

## Environment Setup

Create `.env` file in project root:
```env
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
VITE_SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
```

---

## Signing Android APK (Release)

### Generate Keystore
```bash
keytool -genkey -v -keystore erp-release.keystore -alias erp -keyalg RSA -keysize 2048 -validity 10000
```

### Build Signed APK
```bash
cd android
gradlew assembleRelease
```

---

## Troubleshooting

### Desktop Build Issues
1. **Electron not found**: Run `npm install`
2. **Build fails**: Update Node.js to LTS version
3. **White screen**: Check if `dist/` folder exists

### Android Build Issues
1. **SDK not found**: Set `ANDROID_HOME` environment variable
2. **Gradle sync fails**: Open project in Android Studio
3. **Capacitor not initialized**: Run `npx cap init`

### Common Fixes
```bash
# Clean and rebuild
rm -rf node_modules
rm -rf dist
rm -rf android/app/build
npm install
npm run build
```

---

## File Structure

```
erp-system/
├── electron/           # Electron main process
│   └── main.js
├── android/            # Android native project
├── src/               # React source code
│   ├── components/    # Reusable components
│   ├── pages/         # Page components
│   ├── context/       # React context (Auth)
│   ├── hooks/         # Custom hooks
│   └── supabaseClient.ts
├── public/            # Static assets
├── dist/              # Built web assets
└── release/           # Desktop builds output
```

---

## Support

For issues or questions:
1. Check this documentation
2. Check BUILD_GUIDE.md for detailed instructions
3. Check Supabase dashboard for database issues

---

**Version**: 1.0.0  
**Last Updated**: 2024
