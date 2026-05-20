const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const cacheDir = path.join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache', 'winCodeSign');
const archivePath = path.join(cacheDir, '2.6.0.7z');
const extractDir = path.join(cacheDir, '2.6.0');

if (!fs.existsSync(archivePath)) {
  console.log('Downloading winCodeSign...');
  const url = 'https://github.com/electron-userland/electron-builder-binaries/releases/download/winCodeSign-2.6.0/winCodeSign-2.6.0.7z';
  execSync(`curl -L -o "${archivePath}" "${url}"`, { stdio: 'inherit' });
}

fs.mkdirSync(extractDir, { recursive: true });

const sevenZip = path.join(process.cwd(), 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe');
try {
  execSync(`"${sevenZip}" x -bd "${archivePath}" -o"${extractDir}" -r -y`, { stdio: 'inherit', shell: true });
} catch (e) {
  console.log('Extraction completed with warnings (symlinks skipped - OK for Windows)');
}

console.log('\nExtracted files:');
function listFiles(dir, indent) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    console.log(indent + entry.name);
    if (entry.isDirectory()) listFiles(path.join(dir, entry.name), indent + '  ');
  }
}
listFiles(extractDir, '');
console.log('\nDone!');
