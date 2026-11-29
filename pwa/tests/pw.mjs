const DEFAULT_MODULE = '/home/k0me1j1fan/.npm-global/lib/node_modules/@playwright/cli/node_modules/playwright/index.mjs';
const DEFAULT_CHROME = '/home/k0me1j1fan/.cache/ms-playwright/chromium-1237/chrome-linux64/chrome';

export async function launchBrowser() {
  const modulePath = process.env.PLAYWRIGHT_MODULE || DEFAULT_MODULE;
  const executablePath = process.env.CHROME_PATH || DEFAULT_CHROME;
  const { chromium } = await import(modulePath);
  return chromium.launch({ executablePath, headless: true });
}
