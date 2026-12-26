// The game on a phone's home screen: what index.html and app.webmanifest name is there, and each icon is the size it says
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const page = new DOMParser().parseFromString(readFileSync(join(root, 'index.html'), 'utf8'), 'text/html');
const manifest = JSON.parse(readFileSync(join(root, page.querySelector('link[rel="manifest"]').getAttribute('href')), 'utf8'));
// A PNG's size and colour type stand at fixed places in its first bytes
const png = (file) => {
    const bytes = readFileSync(join(root, file));
    expect(bytes.toString('latin1', 1, 4)).toBe('PNG');
    return { size: `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`, colorType: bytes[25] };
};

test('iOS gets a name, the whole screen and an icon with no clear parts, which it would draw black', () => {
    const meta = name => page.querySelector(`meta[name="${name}"]`).content;
    expect(meta('apple-mobile-web-app-title')).toBe('Twisty');
    expect(meta('apple-mobile-web-app-capable')).toBe('yes');
    expect(meta('viewport')).toContain('viewport-fit=cover');
    const icon = page.querySelector('link[rel="apple-touch-icon"]');
    expect(png(icon.getAttribute('href'))).toEqual({ size: icon.getAttribute('sizes'), colorType: 2 });
});

test('the manifest opens the menu, and its icons are the sizes it names', () => {
    expect(manifest.short_name).toBe('Twisty');
    expect(manifest.start_url).toBe('/');
    expect(manifest.icons.map(icon => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    for (const icon of manifest.icons) expect(png(icon.src).size).toBe(icon.sizes);
});
