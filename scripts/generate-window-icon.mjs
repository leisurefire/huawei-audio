import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const run = resolve(process.argv[2] || '.');
if (!process.argv[2] || !existsSync(join(run, 'manifest.json'))) {
  throw new Error('Pass a run directory containing manifest.json');
}

const artwork = readFileSync('assets/branding/earpan-app.svg', 'utf8');
const viewport = 'viewBox="0 0 1254 1254"';
if (!artwork.includes(viewport)) throw new Error('Unexpected source viewport');
// Fit the rounded tile's bounds to the square Windows icon cell.
const source = join(run, 'window-icon.svg');
writeFileSync(source, artwork.replace(viewport, 'viewBox="76 87 1103 1083" preserveAspectRatio="none"'));
const output = join(run, 'window-icons');
execFileSync(process.execPath, [
  'node_modules/@tauri-apps/cli/tauri.js', 'icon', source, '--output', output,
], { stdio: 'inherit' });
for (const name of ['icon.ico', 'icon.png', '32x32.png']) {
  copyFileSync(join(output, name), join('src-tauri/icons', name));
}
