import { readFileSync, existsSync } from 'node:fs';
const html = readFileSync(new URL('../client/index.html', import.meta.url), 'utf8');
for (const token of ['<canvas id="minimap"','id="stick"','id="buttons"','manifest.webmanifest','three.module.js']) {
  if (!html.includes(token)) throw new Error(`Missing required mobile game element: ${token}`);
}
if (!existsSync(new URL('../client/manifest.webmanifest', import.meta.url))) throw new Error('PWA manifest missing');
console.log('BIG SMOKE web shell checks passed. Native platform build still requires Android SDK / Xcode.');
