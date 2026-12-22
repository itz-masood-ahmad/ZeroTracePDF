import fs from 'node:fs';
import path from 'node:path';

const targetDir = process.argv[2] || 'apps/web/dist';
const MAX_FILE_BYTES = 45 * 1024 * 1024; // 45 MB safety ceiling below GitHub's 50 MB warning / 100 MB block
const MAX_TOTAL_BYTES = 900 * 1024 * 1024; // 900 MB safety ceiling below GitHub Pages 1 GB limit

if (!fs.existsSync(targetDir)) {
  console.error(`Build directory does not exist: ${targetDir}`);
  process.exit(1);
}

let totalBytes = 0;
let fileCount = 0;
const oversized = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
    } else if (entry.isFile()) {
      const { size } = fs.statSync(fullPath);
      totalBytes += size;
      fileCount += 1;
      if (size > MAX_FILE_BYTES) {
        oversized.push({ path: fullPath, size });
      }
    }
  }
}

walk(targetDir);

const formatMB = (bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

console.log(`GitHub Pages Size Guard: ${fileCount} files, total ${formatMB(totalBytes)}`);

if (oversized.length > 0) {
  console.error('FAIL: Files exceed 45 MB GitHub Pages safety threshold:');
  for (const item of oversized) {
    console.error(`  - ${item.path} (${formatMB(item.size)})`);
  }
  process.exit(1);
}

if (totalBytes > MAX_TOTAL_BYTES) {
  console.error(
    `FAIL: Total site bundle (${formatMB(totalBytes)}) exceeds 900 MB safety threshold.`,
  );
  process.exit(1);
}

console.log('PASS: All assets satisfy GitHub Pages size limits.');
