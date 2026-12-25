// Writes js/vendor/three.js: the pinned three.js as one classic script that sets the global THREE. three ships only ES
// modules now, and the game's scripts are classic ones that read THREE as they load. Run it after the version in
// package.json changes: node tools/three-bundle.mjs
import { build } from 'esbuild';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), out = `${root}js/vendor/three.js`;
// The scene's sky light as the game's materials are tuned for it: on the standard materials only, each by its own
// envMapIntensity. Since then three lights the matte ones with it too, and gives every one the scene's single intensity
const kinds = '( material.isMeshStandardMaterial || material.isMeshLambertMaterial || material.isMeshPhongMaterial )';
const SKY = [
    [`${kinds} ? scene.environment : null`, 'material.isMeshStandardMaterial ? scene.environment : null', 3],
    [`${kinds} && material.envMap === null && scene.environment !== null`, 'material.isMeshStandardMaterial && material.envMap === null && scene.environment !== null', 1],
    ['m_uniforms.envMapIntensity.value = scene.environmentIntensity;', 'm_uniforms.envMapIntensity.value = material.envMapIntensity * scene.environmentIntensity;', 1],
    // (what is drawn back to front is sorted by its geometry too, as below)
    ['if ( object.boundingSphere !== undefined ) {', 'if ( object.boundingSphere !== undefined && ! object.isInstancedMesh ) {', 1]
];
// Whether an instanced mesh is in view is read from the bounds the game gives its geometry. three reads its instances' own
// bounds now, worked out the first time it is drawn and never again: grass laid anew as the bike moved went undrawn
const BOUNDS = [['if ( object.boundingSphere !== undefined ) {', 'if ( object.boundingSphere !== undefined && ! object.isInstancedMesh ) {', 1]];
const swapped = (filter, swaps) => build => build.onLoad({ filter }, ({ path }) => {
    let contents = readFileSync(path, 'utf8');
    for (const [from, to, times] of swaps) {
        const parts = contents.split(from);
        if (parts.length !== times + 1) throw new Error(`three.js ${version}: found ${parts.length - 1} of ${times}: ${from}`);
        contents = parts.join(to);
    }
    return { contents, loader: 'js' };
});
const { version } = JSON.parse(readFileSync(`${root}node_modules/three/package.json`, 'utf8'));
await build({
    stdin: { contents: "export * from 'three';", resolveDir: root },
    bundle: true, minify: true, format: 'iife', globalName: 'THREE', target: 'es2020', legalComments: 'none',
    banner: { js: `// three.js ${version}, MIT licence, Copyright 2010-2026 Three.js Authors. Made by tools/three-bundle.mjs` },
    plugins: [
        { name: 'sky-light', setup: swapped(/three\.module\.js$/, SKY) },
        { name: 'bounds', setup: swapped(/three\.core\.js$/, BOUNDS) }
    ],
    // (the exports as plain values that can be replaced, as three's own script build had them: the unit tests count and
    // stub its classes)
    footer: { js: 'THREE=Object.assign({},THREE);' },
    outfile: out
});
console.log(`three.js ${version}: ${(statSync(out).size / 1024).toFixed(0)} KB`);
// The WebGPU build of the same version (js/gpu/): its renderer and nodes, with the shader texts of the WebGL one, which
// the game's materials are written into
const gpu = `${root}js/vendor/three-gpu.js`;
await build({
    stdin: { contents: "export * from 'three/webgpu'; export { TSL } from 'three/webgpu'; export { ShaderLib, ShaderChunk, UniformsLib, UniformsUtils } from './node_modules/three/src/Three.js'; export { getDFGLUT } from './node_modules/three/src/renderers/shaders/DFGLUTData.js';", resolveDir: root },
    bundle: true, minify: true, format: 'iife', globalName: 'THREE', target: 'es2022', legalComments: 'none',
    banner: { js: `// three.js ${version} (WebGPU), MIT licence, Copyright 2010-2026 Three.js Authors. Made by tools/three-bundle.mjs` },
    plugins: [{ name: 'bounds', setup: swapped(/three\.core\.js$/, BOUNDS) }],
    footer: { js: 'THREE=Object.assign({},THREE);THREE.WebGLRenderTarget=THREE.RenderTarget;' },
    outfile: gpu
});
console.log(`three.js ${version}, WebGPU: ${(statSync(gpu).size / 1024).toFixed(0)} KB`);
