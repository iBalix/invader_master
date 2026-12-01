/**
 * Rend une jaquette SVG de jeu maison en JPEG (format des cartes du
 * catalogue des tables : 1280x720), avec les polices du bar (Press Start 2P,
 * Bebas Neue) chargées depuis Google Fonts comme sur les dalles.
 *
 *   node scripts/render-cover.cjs frontend/public/games/snakeshots/cover.svg frontend/public/games/snakeshots/cover.jpg
 *
 * Nécessite Playwright + Chromium (npx playwright install chromium si absent).
 */

const { readFileSync } = require('node:fs');
const { chromium } = require('playwright');

(async () => {
  const [, , svgPath, outPath, w = '1280', h = '720'] = process.argv;
  if (!svgPath || !outPath) {
    console.error('usage : node scripts/render-cover.cjs <cover.svg> <cover.jpg> [largeur] [hauteur]');
    process.exit(1);
  }
  const svg = readFileSync(svgPath, 'utf8');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html><head>
<link href="https://fonts.googleapis.com/css2?family=Press+Start+2P&family=Bebas+Neue&display=block" rel="stylesheet">
<style>html,body{margin:0;background:#070512}svg{display:block;width:${w}px;height:${h}px}</style></head><body>${svg}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: outPath, type: 'jpeg', quality: 88 });
  await browser.close();
  console.log(`${outPath} : ${w}x${h}`);
})();
