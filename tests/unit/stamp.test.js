// The page's own files carry a stamp of their content in their address (tools/stamp.mjs), so a release reaches a player
// whose browser still keeps the files of the one before
import { describe, test, expect } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { stamp } from '../../tools/stamp.mjs';

const page = readFileSync('index.html', 'utf8');

describe('the stamps of the page\'s files', () => {
    test('are those of the files as they are now (node tools/stamp.mjs)', () => {
        expect(page === stamp(page)).toBe(true);
    });

    test('are on every script and style sheet of ours, and each is a file', () => {
        const ours = [...page.matchAll(/(?:<script src|<link rel="stylesheet" href)="((?:js|css)\/[^"]+)"/g)].map(m => m[1]);
        expect(ours.length).toBeGreaterThan(100);
        for (const url of ours) {
            expect(url).toMatch(/\?v=[0-9a-f]{8}$/);
            expect(existsSync(url.split('?')[0])).toBe(true);
        }
    });

    test('window.stamped adds the longest folder\'s stamp and leaves other addresses alone', () => {
        const window = {};
        new Function('window', page.match(/window\.FILE_STAMPS = [\s\S]*?\n {8}\};\n[\s\S]*?\n {8}\};/)[0])(window);
        const stamps = window.FILE_STAMPS;
        expect(window.stamped('worlds/susten/graph/nodes.bin')).toBe(`worlds/susten/graph/nodes.bin?v=${stamps['worlds/susten/']}`);
        expect(window.stamped('assets/cars/van.glb')).toBe(`assets/cars/van.glb?v=${stamps['assets/cars/']}`);
        for (const url of ['blob:x', 'https://example.com/a.bin', 'nowhere/a.bin']) expect(window.stamped(url)).toBe(url);
    });
});
