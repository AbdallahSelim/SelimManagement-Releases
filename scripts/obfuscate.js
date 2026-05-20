/**
 * Obfuscation script for production builds.
 * Runs after Vite build to obfuscate JavaScript bundles.
 * Removes source maps and applies anti-tampering measures.
 */
const fs = require('fs');
const path = require('path');
const JavaScriptObfuscator = require('javascript-obfuscator');

const distDir = path.join(__dirname, '..', 'dist', 'assets');

function walkDir(dir, callback) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath, callback);
    } else {
      callback(fullPath);
    }
  }
}

function obfuscateFile(filePath) {
  const ext = path.extname(filePath);
  if (ext !== '.js') return;

  console.log(`Obfuscating: ${path.relative(distDir, filePath)}`);
  
  const code = fs.readFileSync(filePath, 'utf8');
  
  const obfuscationResult = JavaScriptObfuscator.obfuscate(code, {
    compact: true,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    debugProtection: true,
    debugProtectionInterval: 0,
    disableConsoleOutput: true,
    identifierNamesGenerator: 'mangled',
    log: false,
    renameGlobals: false,
    selfDefending: true,
    simplify: true,
    splitStrings: false,
    stringArray: true,
    stringArrayCallsTransform: true,
    stringArrayEncoding: ['base64'],
    stringArrayIndexShift: true,
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayWrappersCount: 1,
    stringArrayWrappersChainedCalls: true,
    stringArrayWrappersParametersMaxCount: 2,
    stringArrayWrappersType: 'variable',
    stringArrayThreshold: 0.5,
    transformObjectKeys: false,
    unicodeEscapeSequence: false,
  });

  const obfuscatedCode = obfuscationResult.getObfuscatedCode();
  fs.writeFileSync(filePath, obfuscatedCode, 'utf8');
  console.log(`  Done (${(code.length / 1024).toFixed(1)}KB -> ${(obfuscatedCode.length / 1024).toFixed(1)}KB)`);
}

function removeSourceMaps(dir) {
  walkDir(dir, (filePath) => {
    if (filePath.endsWith('.map')) {
      fs.unlinkSync(filePath);
      console.log(`Removed source map: ${path.relative(dir, filePath)}`);
    }
  });
}

function addIntegrityFile(dir) {
  const crypto = require('crypto');
  const assets = [];
  
  walkDir(dir, (filePath) => {
    const relPath = path.relative(dir, filePath);
    if (filePath.endsWith('.js') || filePath.endsWith('.css')) {
      const content = fs.readFileSync(filePath);
      const hash = crypto.createHash('sha256').update(content).digest('hex');
      assets.push({ file: relPath, sha256: hash });
    }
  });

  const integrityPath = path.join(dir, 'integrity.json');
  fs.writeFileSync(integrityPath, JSON.stringify(assets, null, 2));
  console.log(`Integrity file generated: ${integrityPath} (${assets.length} assets)`);
}

console.log('=== Starting obfuscation ===');
console.log(`Dist assets: ${distDir}`);

if (!fs.existsSync(distDir)) {
  console.log('No assets directory found. Skipping obfuscation.');
  process.exit(0);
}

console.log('\nRemoving source maps...');
removeSourceMaps(distDir);

console.log('\nObfuscating JavaScript files...');
walkDir(distDir, obfuscateFile);

console.log('\nGenerating integrity checksums...');
addIntegrityFile(distDir);

console.log('\n=== Obfuscation complete ===');
