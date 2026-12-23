// The ground texture effect (js/world/groundtex.js), a prototype: the near ground drawn per pixel from textures made
// at load. Held here:
//   - the textures are the same on every page, and each layer's colour is stored as its ratio to its own mean (a mean
//     of 1 in each channel), so far off, where the mipmaps average it, the land keeps the colours the photos matched
//   - every layer tiles without a seam
//   - the shader goes in at all three places and off it takes no branch of its own; the land detail's grain is held
//     off while the texture set is drawn and comes back after
import { describe, test, expect, jest } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';

const three = realThree();
const { LandDetail } = new Function('THREE', `${loadScript('world/landdetail.js')}\nreturn { LandDetail };`)(three);
const { GroundTex } = new Function('THREE', 'LandDetail', `${loadScript('world/groundtex.js')}\nreturn { GroundTex };`)(three, LandDetail);

describe('the textures', () => {
    const set = GroundTex.layers();
    const n = GroundTex.SIZE, count = GroundTex.LAYERS.length;

    test('the same every time', () => {
        const again = GroundTex.layers();
        expect(Buffer.compare(Buffer.from(set.albedo), Buffer.from(again.albedo))).toBe(0);
        expect(Buffer.compare(Buffer.from(set.normal), Buffer.from(again.normal))).toBe(0);
        expect(set.albedo.length).toBe(n * n * 4 * count);
    });

    test('each layer\'s colour has a mean ratio of 1 in each channel', () => {
        for (let layer = 0; layer < count; layer++) {
            const sums = [0, 0, 0];
            for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) sums[c] += set.albedo[(layer * n * n + i) * 4 + c] / 255 * 2;
            for (const sum of sums) expect(Math.abs(sum / (n * n) - 1)).toBeLessThan(0.01);
        }
    });

    test('every layer tiles without a seam', () => {
        for (let layer = 0; layer < count; layer++) {
            const at = (x, y) => set.albedo[(layer * n * n + y * n + x) * 4 + 3];
            let inside = 0, edge = 0;
            for (let y = 0; y < n; y++) {
                for (let x = 1; x < n; x++) inside += Math.abs(at(x, y) - at(x - 1, y));
                edge += Math.abs(at(0, y) - at(n - 1, y));
            }
            // The mean step across the edge is about the mean step inside
            expect(edge / n).toBeLessThan((inside / (n * (n - 1))) * 2 + 2);
        }
    });

    test('the memory it takes', () => {
        expect(GroundTex.bytes()).toBeLessThan(16 * 1024 * 1024);
    });
});

describe('the shader and the switch', () => {
    // What the pictures of 2026-12-22 were judged on (docs/sequential-progress.md)
    test('a steep face is read on the planes it faces, and its ledges lie on grey rock away from the eye alone', () => {
        const shader = { uniforms: {}, fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>' };
        GroundTex.inject(shader);
        const text = shader.fragmentShader;
        // (the pattern is read in groundField and nowhere else, by the shares of the three planes)
        const field = text.slice(text.indexOf('vec4 groundField('), text.indexOf('float groundHeight('));
        for (const plane of ['q.xz', 'q.zy', 'q.xy']) expect(field).toContain(plane);
        expect(text.split('textureGrad(tGroundPatch').length - 1).toBe(3);
        expect(text).toMatch(/float ledges = steep \* grey \* smoothstep\(25\.0, 90\.0, groundDist\);/);
        expect(text).not.toMatch(/\$\{|NaN/);
        // Rock and scree are grey by the measure, the grasses and the woods are not
        const { LandShade } = new Function('THREE', `${loadScript('world/landshade.js')}\nreturn { LandShade };`)(three);
        const saturation = name => { const c = GroundTex.linear(LandShade.PALETTE[name]); return (Math.max(...c) - Math.min(...c)) / Math.max(...c); };
        for (const name of ['rock', 'scree']) expect(saturation(name)).toBeLessThan(GroundTex.ROCK_GREY[0]);
        for (const name of ['grass', 'dry', 'forest', 'openForest']) expect(saturation(name)).toBeGreaterThan(GroundTex.ROCK_GREY[1]);
    });

    test('touch screens start with the two-dimensional terrain shader, even on WebGL 2', () => {
        const { LandShade } = new Function('THREE', 'LandDetail', 'GroundTex',
            `${loadScript('world/landshade.js')}\nreturn { LandShade };`)(three, LandDetail, GroundTex);
        LandShade.compact = true;
        for (const edge of [true, false]) {
            const material = LandShade.patch(new three.MeshLambertMaterial({ vertexColors: true }), { detail: true, edge, curvature: !edge });
            const shader = { ...three.ShaderLib.lambert, uniforms: {} };
            material.onBeforeCompile(shader, { capabilities: { isWebGL2: true } });
            expect(shader.fragmentShader.includes('sampler2DArray')).toBe(false);
            expect(shader.fragmentShader).toContain('tLandGrass');
            expect(shader.fragmentShader).toContain('worldHaze');
            expect(shader.uniforms.tGroundNormal).toBeUndefined();
            expect(material.transparent).toBe(false);
            expect(material.depthWrite).toBe(true);
        }
    });

    test.each([false, true])('the tile and horizon only use texture arrays with WebGL 2 (%s)', isWebGL2 => {
        const { LandShade } = new Function('THREE', 'LandDetail', 'GroundTex', 'TownGround',
            `${loadScript('world/landshade.js')}\nreturn { LandShade };`)(three, LandDetail, GroundTex, {
            inject(shader) { shader.fragmentShader += ' /* town paving */'; }
        });
        for (const edge of [false, true]) {
            const material = LandShade.patch(new three.MeshLambertMaterial({ vertexColors: true }), { detail: true, edge, curvature: !edge });
            const shader = { ...three.ShaderLib.lambert, uniforms: {} };
            material.onBeforeCompile(shader, { capabilities: { isWebGL2 } });
            expect(shader.fragmentShader.includes('sampler2DArray')).toBe(isWebGL2);
            expect(shader.fragmentShader.includes('town paving')).toBe(isWebGL2 && edge);
            if (!isWebGL2 && edge) {
                const supported = { ...three.ShaderLib.lambert, uniforms: {} };
                material.onBeforeCompile(supported, { capabilities: { isWebGL2 }, extensions: { has: name => name === 'OES_standard_derivatives' } });
                expect(supported.fragmentShader).toContain('town paving');
                expect(supported.fragmentShader).not.toContain('sampler2DArray');
            }
            expect(shader.fragmentShader).toContain('tLandGrass');
            expect(shader.fragmentShader).toContain('worldHaze');
            if (!isWebGL2) expect(shader.vertexShader).not.toContain('transpose(');
            expect(material.transparent).toBe(false);
            expect(material.depthWrite).toBe(true);
        }
    });

    test('a rejected terrain program retries once with the opaque base and no array samplers', () => {
        const { LandShade } = new Function('THREE', 'LandDetail', 'GroundTex',
            `${loadScript('world/landshade.js')}\nreturn { LandShade };`)(three, LandDetail, GroundTex);
        const material = LandShade.patch(new three.MeshLambertMaterial({ vertexColors: true }), { detail: true });
        const version = material.version;
        const diagnostics = { runnable: true, programLog: 'Too many samplers' };
        const renderer = { capabilities: { isWebGL2: true }, properties: { get: () => ({ currentProgram: { diagnostics } }) } };
        material.onBeforeRender(renderer);
        expect(material.version).toBe(version);
        diagnostics.runnable = false;
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            material.onBeforeRender(renderer);
            material.onBeforeRender(renderer);
            expect(warn).toHaveBeenCalledTimes(1);
        } finally {
            warn.mockRestore();
        }
        expect(material.version).toBe(version + 1);
        const shader = { ...three.ShaderLib.lambert, uniforms: {} };
        material.onBeforeCompile(shader, renderer);
        expect(shader.fragmentShader).not.toContain('sampler2DArray');
        expect(shader.fragmentShader).toContain('landNoise');
        expect(shader.fragmentShader).toContain('tLandGrass');
    });

    test('it goes in at all three places, and off it takes no branch of its own', () => {
        const shader = { uniforms: {}, fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>\n' };
        GroundTex.inject(shader);
        expect(shader.uniforms.uGround).toBe(GroundTex.uniforms.uGround);
        expect(shader.fragmentShader).toMatch(/uniform sampler2DArray tGroundAlbedo/);
        expect(shader.fragmentShader).toMatch(/if \(uGround > 0\.0\) \{/);
        expect(shader.fragmentShader).toMatch(/if \(uGround > 1\.5 && dot\(groundBend, groundBend\) > 0\.0\)/);
    });

    test('the textures are made once, before a level needs them; until then the land is drawn as off', () => {
        const u = GroundTex.uniforms;
        LandDetail.set(true);
        expect(GroundTex.state).toBeUndefined();
        // No worker here: prepare makes them at once, as the settings are read
        GroundTex.prepare(null);
        expect(GroundTex.state).toBe('ready');
        const made = u.tGroundAlbedo.value;
        expect(made.isDataArrayTexture).toBe(true);
        GroundTex.set(null, 'low');
        expect(u.uGround.value).toBe(1);
        expect(LandDetail.uniforms.uLandDetail.value).toBe(1);
        GroundTex.set(null, 'medium');
        expect(LandDetail.uniforms.uLandDetail.value).toBe(0);
        GroundTex.set(null, 'high');
        GroundTex.set(null, 'off');
        expect(u.uGround.value).toBe(0);
        expect(LandDetail.uniforms.uLandDetail.value).toBe(1);
        // A step never makes them again
        GroundTex.set(null, 'medium');
        expect(u.tGroundAlbedo.value).toBe(made);
        LandDetail.set(false);
        GroundTex.set(null, 'off');
    });

    test('the fields\' means the shader divides by are the pattern\'s own', () => {
        GroundTex.patch();
        GroundTex.patchMean.forEach((mean, c) => expect(Math.abs(mean - GroundTex.PATCH_MEAN[c])).toBeLessThan(0.0005));
    });

    test('the land\'s program is the same at every level, so a change mid-ride never compiles', () => {
        const { LandShade } = new Function('THREE', 'LandDetail', 'GroundTex', `${loadScript('world/landshade.js')}\nreturn { LandShade };`)(three, LandDetail, GroundTex);
        const material = LandShade.patch(new three.MeshLambertMaterial({ vertexColors: true }), { detail: true });
        const key = material.customProgramCacheKey();
        expect(key).toMatch(/-ground$/);
        const version = material.version;
        for (const level of ['low', 'medium', 'high', 'off', 'high', 'low']) {
            GroundTex.set(null, level);
            expect(material.customProgramCacheKey()).toBe(key);
        }
        expect(material.version).toBe(version);
        GroundTex.set(null, 'off');
    });
});
