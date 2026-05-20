const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#4f46e5"/>
      <stop offset="100%" style="stop-color:#7c3aed"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="80" fill="url(#bg)"/>
  <text x="256" y="300" font-family="Arial,sans-serif" font-size="280" font-weight="bold" fill="white" text-anchor="middle">ERP</text>
</svg>`;

const publicDir = path.join(__dirname, '../public');
const androidDir = path.join(__dirname, '../android/app/src/main/res');

async function generateIcons() {
  const svgBuffer = Buffer.from(svgContent);

  const pngPath = path.join(publicDir, 'icon.png');
  await sharp(svgBuffer).resize(256, 256).png().toFile(pngPath);
  console.log('Created icon.png');

  const pngToIco = (await import('png-to-ico')).default;
  const icoBuffer = await pngToIco(pngPath);
  fs.writeFileSync(path.join(publicDir, 'icon.ico'), icoBuffer);
  console.log('Created icon.ico');

  const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
  const sizeMap = {
    'mdpi': 48,
    'hdpi': 72,
    'xhdpi': 96,
    'xxhdpi': 144,
    'xxxhdpi': 192
  };

  for (const density of densities) {
    const dir = path.join(androidDir, `mipmap-${density}`);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const size = sizeMap[density];
    await sharp(svgBuffer).resize(size, size).png().toFile(path.join(dir, `ic_launcher.png`));
    console.log(`Created mipmap-${density}/ic_launcher.png`);
  }

  console.log('All icons generated successfully!');
}

generateIcons().catch(console.error);