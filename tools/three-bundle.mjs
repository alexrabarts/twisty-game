// Writes js/vendor/three.js: the pinned three.js as one classic script that sets the global THREE. three ships only ES
// modules now, and the game's scripts are classic ones that read THREE as they load. Run it after the version in
// package.json changes: node tools/three-bundle.mjs
import { build } from 'esbuild';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), out = `${root}js/vendor/three.js`;
const { version } = JSON.parse(readFileSync(`${root}node_modules/three/package.json`, 'utf8'));
await build({
    stdin: { contents: "export * from 'three';", resolveDir: root },
    bundle: true, minify: true, format: 'iife', globalName: 'THREE', target: 'es2020', legalComments: 'none',
    banner: { js: `// three.js ${version}, MIT licence, Copyright 2010-2026 Three.js Authors. Made by tools/three-bundle.mjs` },
    outfile: out
});
console.log(`three.js ${version}: ${(statSync(out).size / 1024).toFixed(0)} KB`);
