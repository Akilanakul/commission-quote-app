import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const generatedDir = path.join(rootDir, 'packages/vendor-contract/src/generated');

function readDirectorySnapshot(dir) {
  if (!fs.existsSync(dir)) return new Map();
  const snapshot = new Map();
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isFile()) {
      snapshot.set(entry.name, fs.readFileSync(fullPath, 'utf8'));
    }
  }
  return snapshot;
}

const before = readDirectorySnapshot(generatedDir);
execSync('npm run contract:generate', { cwd: rootDir, stdio: 'inherit' });
const after = readDirectorySnapshot(generatedDir);

const allKeys = new Set([...before.keys(), ...after.keys()]);
const drifted = [];

for (const key of allKeys) {
  if (before.get(key) !== after.get(key)) {
    drifted.push(key);
  }
}

if (drifted.length > 0) {
  console.error(
    `Contract drift detected in packages/vendor-contract/src/generated: ${drifted.join(', ')}.\n` +
      'Run "npm run contract:generate" and commit the updated generated files.',
  );
  process.exit(1);
}

console.log('Contract check passed: generated vendor-contract matches OpenAPI spec.');
