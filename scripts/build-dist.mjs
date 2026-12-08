/* Copies the static web app into dist/ so Tauri can bundle it for desktop and
   Android. The web version is served straight from the repo root — this script
   only exists because Tauri needs a single self-contained frontend folder.
   Run: npm run build:web */
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

for (const entry of ['index.html', 'css', 'js', 'icon.svg', 'manifest.json', 'sw.js']) {
  cpSync(join(root, entry), join(dist, entry), { recursive: true });
}

console.log('dist/ ready (index.html, css, js, icon.svg, manifest.json, sw.js)');
