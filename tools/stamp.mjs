#!/usr/bin/env node
// Stamps the page's own files: writes into index.html a short hash of the content behind each address, which the page
// adds to it as ?v=. The site's cache tells a browser to keep a script, a style sheet, a picture or a .bin for four hours,
// so without a new address a player's page went on with the old files after a release, or with some old and some new.
// index.html itself is kept for ten minutes only. Run it before a release; tests/unit/stamp.test.js fails until then.
//
//   node tools/stamp.mjs [--check]
//
// A script or a style sheet has its own stamp, in its tag. What the game loads later (`window.FILE_STAMPS`, read by
// `window.stamped`) has one for each folder: a data folder's files belong together.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const short = hash => hash.digest('hex').slice(0, 8);

const files = dir => readdirSync(dir, { withFileTypes: true })
    // (a work file kept beside the shipped ones, by its name, is not part of the site)
    .filter(entry => !/^(\.|sweep)/.test(entry.name))
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap(entry => (entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]));

const ofFile = file => short(createHash('sha256').update(readFileSync(file)));

const ofFolder = (dir) => {
    const hash = createHash('sha256');
    for (const file of files(dir)) hash.update(file.slice(dir.length)).update('\0').update(readFileSync(file));
    return short(hash);
};

// The page with every stamp as the files are now
export function stamp(page, root = ROOT) {
    const folders = ['world', ...['worlds', 'assets'].flatMap(dir => readdirSync(join(root, dir), { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => `${dir}/${entry.name}`)), 'js/vendor', 'js/gpu', 'js/audio'];
    const table = Object.fromEntries(folders.sort().map(dir => [`${dir}/`, ofFolder(join(root, dir))]));
    const lines = Object.entries(table).map(([dir, value]) => `            '${dir}': '${value}'`).join(',\n');
    const marked = /(window\.FILE_STAMPS = \{\n)[^}]*(\n {8}\};)/;
    if (!marked.test(page)) throw new Error('index.html has no window.FILE_STAMPS');
    return page
        .replace(marked, (all, open, close) => `${open}${lines}${close}`)
        .replace(/(<script src="|<link rel="stylesheet" href=")((?:js|css)\/[^"?]+)(?:\?v=[0-9a-f]+)?"/g, (all, tag, file) => `${tag}${file}?v=${ofFile(join(root, file))}"`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const file = join(ROOT, 'index.html'), page = readFileSync(file, 'utf8'), next = stamp(page);
    if (process.argv.includes('--check')) {
        if (page !== next) {
            console.error('index.html: stamps out of date, run node tools/stamp.mjs');
            process.exit(1);
        }
    } else if (page !== next) writeFileSync(file, next);
    console.log(`index.html: ${page === next ? 'stamps as they were' : 'stamped'}`);
}
