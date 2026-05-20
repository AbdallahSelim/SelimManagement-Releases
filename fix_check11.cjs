const fs = require('fs');
const c = fs.readFileSync('src/pages/StockManagement.tsx', 'utf8');
const lines = c.split('\n');

let inTemplate = false;
let startLine = 0;

for (let i = 0; i < lines.length; i++) {
  const l = lines[i];
  for (let j = 0; j < l.length; j++) {
    if (l[j] === '`' && (j === 0 || l[j - 1] !== '\\')) {
      if (!inTemplate) {
        inTemplate = true;
        startLine = i + 1;
        console.log(`Template starts at line ${startLine}`);
      } else {
        inTemplate = false;
        console.log(`Template ends at line ${i + 1}`);
      }
    }
  }
}

if (inTemplate) {
  console.log(`WARNING: Template starting at line ${startLine} is unclosed!`);
}