import { readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const ROOT = new URL('../', import.meta.url).pathname;
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/home/k0me1j1fan/.npm-global/lib/node_modules/@playwright/cli/node_modules/playwright/index.mjs');
const executablePath = process.env.CHROME_PATH || '/home/k0me1j1fan/.cache/ms-playwright/chromium-1237/chrome-linux64/chrome';
const svg = await readFile(join(ROOT, 'icon.svg'), 'utf8');
const sized = svg.replace(/width="\d+"/, 'width="100%"').replace(/height="\d+"/, 'height="100%"');

const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage();
await mkdir(join(ROOT, 'icons'), { recursive: true });
for (const size of [192, 512]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    '<style>html,body{margin:0;width:100%;height:100%;background:#14161a}svg{display:block;width:100%;height:100%}</style>' + sized,
  );
  await page.screenshot({ path: join(ROOT, 'icons', 'icon-' + size + '.png'), omitBackground: false });
}
await browser.close();
console.log('icons written');
