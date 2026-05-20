const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

function usage() {
  console.log(`
Usage: node scripts/build-client.js [--client <name>] [options]

Options:
  --client <name>    Client name (uses .env.<name>; default: .env.local)
  --apk-only         Build Android APK only
  --desktop-only     Build Desktop installer only
  --publish          Upload Desktop build to GitHub (requires GH_TOKEN)
  --help             Show this help

Examples:
  node scripts/build-client.js                          # build APK using .env.local
  node scripts/build-client.js --client client-a        # build using .env.client-a
  node scripts/build-client.js --apk-only                # APK only
`);
}

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) { usage(); process.exit(0); }

const clientIdx = args.indexOf('--client');
const clientName = clientIdx !== -1 ? args[clientIdx + 1] : null;
const buildDesktop = !args.includes('--apk-only');
const buildApk = !args.includes('--desktop-only');
const publish = args.includes('--publish');

const isCustomClient = !!clientName;
const envFile = path.join(ROOT, isCustomClient ? `.env.${clientName}` : '.env.local');
if (!fs.existsSync(envFile)) {
  console.error(`\u274c File not found: ${path.basename(envFile)}`);
  if (isCustomClient) {
    console.error(`   Create it with: Copy-Item .env.example .env.${clientName}`);
  }
  usage();
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
const version = pkg.version;
const label = isCustomClient ? clientName : 'default';

const envLocalPath = path.join(ROOT, '.env.local');
let backupPath = null;

try {
  if (isCustomClient) {
    if (fs.existsSync(envLocalPath)) {
      backupPath = path.join(ROOT, `.env.local.bak`);
      fs.copyFileSync(envLocalPath, backupPath);
    }
    fs.copyFileSync(envFile, envLocalPath);
  }

  console.log(`\n\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550`);
  console.log(`  Client:    ${label}`);
  console.log(`  Version:   ${version}`);
  console.log(`  Desktop:   ${buildDesktop ? 'ON' : 'OFF'}`);
  console.log(`  APK:       ${buildApk ? 'ON' : 'OFF'}`);
  console.log(`  Publish:   ${publish ? 'ON' : 'OFF'}`);
  console.log(`\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\n`);

  // Step 1: Vite build
  console.log('Step 1/3: Vite build');
  execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });

  // Step 2: Desktop
  if (buildDesktop) {
    console.log('\nStep 2/3: Desktop installer');
    const pf = publish ? ' --publish always' : '';
    execSync(`node scripts/set-env.js && npx electron-builder --win${pf}`, { cwd: ROOT, stdio: 'inherit' });
    const releaseDir = path.join(ROOT, 'release');
    const suffix = isCustomClient ? `-${clientName}` : '';
    const files = [
      [`Selim Management Setup ${version}.exe`, `Selim Management Setup ${version}${suffix}.exe`],
      [`Selim Management ${version}.exe`, `Selim Management ${version}${suffix}.exe`],
    ];
    for (const [src, dst] of files) {
      const srcPath = path.join(releaseDir, src);
      if (fs.existsSync(srcPath)) {
        fs.renameSync(srcPath, path.join(releaseDir, dst));
      }
    }
  }

  // Step 3: Android APK
  if (buildApk) {
    console.log('\nStep 3/3: Android APK');
    execSync('npx cap sync android', { cwd: ROOT, stdio: 'inherit' });
    execSync('cmd /c gradlew.bat assembleDebug', { cwd: path.join(ROOT, 'android'), stdio: 'inherit' });
    const apkSrc = path.join(ROOT, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
    if (fs.existsSync(apkSrc)) {
      const suffix = isCustomClient ? `-${clientName}` : '';
      const apkDst = path.join(ROOT, 'release', `Selim-Management-${version}${suffix}.apk`);
      fs.copyFileSync(apkSrc, apkDst);
      console.log(`   APK \u2192 release/Selim-Management-${version}${suffix}.apk`);
    }
  }

  console.log('\n\u2705 All builds complete! Files in release/');

} catch (err) {
  console.error(`\n\u274c Build failed: ${err.message}`);
  process.exit(1);
} finally {
  if (isCustomClient && backupPath && fs.existsSync(backupPath)) {
    fs.copyFileSync(backupPath, envLocalPath);
    fs.unlinkSync(backupPath);
  }
}
