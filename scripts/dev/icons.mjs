// Renders the app icon as PNG files for home screens. Run it again after changing public/icon.svg.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const out = new URL('../../public/', import.meta.url).pathname;
const icon = readFileSync(`${out}icon.svg`, 'utf8');
// Phones cut their own shape, so these fill the whole square.
const square = icon.replace(' rx="22"', '');
const padded = square.replace('translate(9 9) scale(.82)', 'translate(19 19) scale(.62)');
const browser = await chromium.launch();
for (const [name, size, svg] of [['icon-180.png', 180, square], ['icon-192.png', 192, icon], ['icon-512.png', 512, icon], ['icon-maskable-512.png', 512, padded]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: out + name, omitBackground: true });
  await page.close();
}
await browser.close();
