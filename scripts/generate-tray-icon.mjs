// Reproducible small-surface assets; desktop/installer/about artwork stays intact.
import {readFileSync, writeFileSync, copyFileSync, existsSync} from 'node:fs';
import {resolve, join} from 'node:path';
import {execFileSync} from 'node:child_process';
const run = resolve(process.argv[2] || '');
if (!process.argv[2] || !existsSync(join(run, 'manifest.json'))) {
  throw new Error('Pass a governed run directory containing manifest.json');
}
function exportPng(input, name, size, destination) {
  const output = join(run, name);
  execFileSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'icon', input, '--output', output, '--png', String(size)], {stdio:'inherit'});
  copyFileSync(join(output, `${size}x${size}.png`), destination);
}
exportPng('assets/branding/earpan-tray.svg', 'tray-export', 32, 'src-tauri/icons/tray.png');
const ink = readFileSync('assets/branding/earpan-tray.svg', 'utf8');
if (!ink.includes('stroke="#181818"')) throw new Error('Missing tray stroke color');
const inverse = join(run, 'tray-dark-taskbar.svg');
writeFileSync(inverse, ink.replace('stroke="#181818"', 'stroke="#f5f5f5"'));
exportPng(inverse, 'tray-dark-export', 32, 'src-tauri/icons/tray-dark.png');
if (process.argv.includes('--tray-only')) process.exit(0);
exportPng('assets/branding/earpan-notification.svg', 'notification-export', 128, 'public/notification-icon.png');
const source = readFileSync('assets/branding/earpan-app.svg', 'utf8');
if (!source.includes('viewBox="0 0 1254 1254"')) throw new Error('Unexpected branding viewport');
const svg = source.replace('viewBox="0 0 1254 1254"', 'viewBox="64 64 1128 1128"');
const input = join(run, 'brand.svg');
writeFileSync(input, svg);
exportPng(input, 'brand-export', 128, 'public/brand-icon.png');
