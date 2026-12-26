/**
 * Draws the icons of the app from the mark in src/ui/common/logoArt.ts:
 *   npm run icons
 */
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { appIcon } from '../src/ui/common/logoArt';

writeFileSync('public/icon.svg', `${appIcon('rounded', 0.8)}\n`);
// Phones cut their own shape out of the full plates, so the mark keeps clear of the edge there.
const FILES: [file: string, plate: 'rounded' | 'full', scale: number, size: number][] = [
  ['icon-180.png', 'full', 0.76, 180], ['icon-192.png', 'rounded', 0.8, 192], ['icon-512.png', 'rounded', 0.8, 512], ['icon-maskable-512.png', 'full', 0.62, 512],
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, plate, scale, size] of FILES) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${appIcon(plate, scale, size)}`);
  await page.screenshot({ path: `public/${file}`, omitBackground: true });
}
await browser.close();
console.log(['icon.svg', ...FILES.map(([file]) => file)].join(', '));
