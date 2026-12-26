// Draws the home screen's icons from assets/icons/app.svg: node tools/app-icons.mjs (TWISTY_CHROME names the browser)
import puppeteer from 'puppeteer';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'icons');
const art = readFileSync(join(dir, 'app.svg'), 'utf8');
const browser = await puppeteer.launch({ headless: true, ...(process.env.TWISTY_CHROME ? { executablePath: process.env.TWISTY_CHROME } : {}) });
try {
    const page = await browser.newPage();
    for (const size of [180, 192, 512]) {
        await page.setViewport({ width: size, height: size });
        await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${art}`);
        await page.screenshot({ path: join(dir, `app-${size}.png`) });
    }
} finally {
    await browser.close();
}
