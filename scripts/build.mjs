import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

export const MODULES = [
  'src/core/constants.js',
  'src/core/qr.js',
  'src/core/utils.js',
  'src/core/crypto.js',
  'src/core/fmp4.js',
  'src/core/storage.js',
  'src/core/bridge.js',
  'src/modules/theme.js',
  'src/modules/accounts.js',
  'src/modules/spectrum.js',
  'src/ui/listen-styles.js',
  'src/ui/listen.js',
  'src/modules/listen.js',
  'src/modules/player.js',
  'src/modules/downloader.js',
  'src/modules/subtitles.js',
  'src/modules/enhancer.js',
  'src/modules/discovery.js',
  'src/ui/styles.js',
  'src/ui/manager.js',
  'src/main.js',
];

const OUTPUTS = [
  path.join(rootDir, 'bilipulse.user.js'),
  path.join(rootDir, 'dist', 'bilipulse.user.js'),
];

function normalizeLF(text) {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function buildBundle() {
  const metaPath = path.join(rootDir, 'src/meta.js');
  const meta = normalizeLF(fs.readFileSync(metaPath, 'utf8')).trim();
  const bodyParts = MODULES.map((rel) => {
    const abs = path.join(rootDir, rel);
    return normalizeLF(fs.readFileSync(abs, 'utf8')).replace(/^\n+|\n+$/g, '');
  });
  return `${meta}\n\n(function () {\n  'use strict';\n\n${bodyParts.join('\n\n')}\n})();\n`;
}

const checkMode = process.argv.includes('--check');
const bundle = buildBundle();

if (checkMode) {
  let ok = true;
  for (const outPath of OUTPUTS) {
    const rel = path.relative(rootDir, outPath);
    if (!fs.existsSync(outPath)) {
      console.error(`[check:build] Missing output: ${rel}`);
      ok = false;
      continue;
    }
    const existing = normalizeLF(fs.readFileSync(outPath, 'utf8'));
    if (existing !== bundle) {
      console.error(`[check:build] Out of sync: ${rel} (run "npm run build" to regenerate)`);
      ok = false;
    }
  }
  if (!ok) process.exit(1);
  console.log(`[check:build] OK (${MODULES.length} modules, ${bundle.split('\n').length} lines, ${Buffer.byteLength(bundle, 'utf8')} bytes)`);
} else {
  for (const outPath of OUTPUTS) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, bundle, 'utf8');
  }
  console.log(`[build] Built ${OUTPUTS.length} outputs from ${MODULES.length} modules (${bundle.split('\n').length} lines, ${Buffer.byteLength(bundle, 'utf8')} bytes)`);
}
