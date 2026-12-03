/**
 * Génère la jaquette de Bar-Man : frontend/public/covers/bar-man.webp
 * (1280 x 720, 16:9, le format des vignettes de la page Jeux des tables).
 *
 *   node scripts/barman-cover.mjs
 *
 * Le moteur de rendu du jeu est empaqueté par esbuild (déjà présent avec Vite)
 * puis exécuté dans Chromium (Playwright) : la jaquette est dessinée par le
 * même code que le jeu. Les polices Orbitron / Silkscreen / Press Start 2P
 * viennent de Google Fonts, comme pour les tables : il faut donc du réseau.
 * WebP comme toutes les jaquettes du bar (cf. backend/src/lib/imageOptimizer.ts).
 */

import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(resolve(root, 'frontend/package.json'));
const esbuild = require('esbuild');
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
}

const bundle = await esbuild.build({
  entryPoints: [resolve(root, 'scripts/barman-cover-scene.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2020',
});
const js = bundle.outputFiles[0].text;

const html = `<!doctype html><html><head>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Press+Start+2P&family=Orbitron:wght@700;900&family=Silkscreen:wght@400;700&display=block">
</head><body style="margin:0;background:#000"><canvas id="c"></canvas></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'networkidle' });
await page.evaluate(() => Promise.all(['900 124px "Orbitron"', '20px "Silkscreen"', '20px "Press Start 2P"'].map((f) => document.fonts.load(f))));
await page.addScriptTag({ content: js });
const dataUrl = await page.evaluate(() => {
  const c = document.getElementById('c');
  window.paintCover(c);
  return c.toDataURL('image/webp', 0.9);
});
await browser.close();

const out = resolve(root, 'frontend/public/covers/bar-man.webp');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64'));
console.log(`jaquette écrite : ${out}`);
