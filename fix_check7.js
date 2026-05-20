const fs = require('fs');
const content = fs.readFileSync('src/pages/StockManagement.tsx', 'utf8');
const lines = content.split('\n');

// Track string state more carefully
let inSingleQuoteString = false;
let inDoubleQuoteString = false;
let inTemplateLiteral = false;
let templateStartLine = 0;

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  let j = 0;

  while (j < line.length) {
    const ch = line[j];
    const prevCh = j > 0 ? line[j - 1] : '';
    const nextCh = j < line.length - 1 ? line[j + 1] : '';

    // Handle template literals
    if (inTemplateLiteral) {
      if (ch === '`' && prevCh !== '\\') {
        inTemplateLiteral = false;
      }
      j++;
      continue;
    }

    // Handle single quote strings
    if (inSingleQuoteString) {
      if (ch === "'" && prevCh !== '\\') {
        inSingleQuoteString = false;
      }
      j++;
      continue;
    }

    // Handle double quote strings
    if (inDoubleQuoteString) {
      if (ch === '"' && prevCh !== '\\') {
        inDoubleQuoteString = false;
      }
      j++;
      continue;
    }

    // Check for string/template starts
    if (ch === '`') {
      inTemplateLiteral = true;
      templateStartLine = i + 1;
      j++;
      continue;
    }

    if (ch === "'") {
      inSingleQuoteString = true;
      j++;
      continue;
    }

    if (ch === '"') {
      inDoubleQuoteString = true;
      j++;
      continue;
    }

    j++;
  }

  // After processing the line, report if we're still in a string
  if (inSingleQuoteString || inDoubleQuoteString || inTemplateLiteral) {
    const type = inSingleQuoteString ? 'single quote' : inDoubleQuoteString ? 'double quote' : 'template literal';
    console.log(`Unclosed ${type} - started at line ${templateStartLine}, currently at line ${i + 1}: ${line.trim().substring(0, 80)}`);
  }
}