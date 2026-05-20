const fs = require('fs');
const path = require('path');

const envPath = path.resolve(__dirname, '..', '.env.local');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf-8');
  const match = content.match(/^GH_TOKEN=(.+)$/m);
  if (match && !process.env.GH_TOKEN) {
    process.env.GH_TOKEN = match[1].trim();
    console.log('GH_TOKEN loaded from .env.local');
  }
}
