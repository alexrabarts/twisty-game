// What grows beside the road is coloured from the ground as it is drawn: GroundTex.toneAt works out in JavaScript what the
// shader's groundTone gives, and a shrub's leaves keep that ground's light
import { test, expect, beforeAll } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';

const { THREE, LandShade } = loadGame(undefined, []);
const { GroundCover, GroundTex, Roadside } = new Function('THREE', 'LandShade', `${['groundcover', 'groundtex', 'roadside'].map(f => loadScript(`world/${f}.js`)).join('\n')}\nreturn { GroundCover, GroundTex, Roadside };`)(THREE, LandShade);

const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const land = [0.12, 0.13, 0.05];

beforeAll(() => {
    GroundTex.uniforms.tGroundPatch.value = { image: { data: GroundTex.patch(), width: GroundTex.PATCH_SIZE } };
    GroundTex.uniforms.uGround.value = 2;
    GroundCover.uniforms.uGroundCover.value = 1;
    LandShade.uniforms.uDetail.value = 1;
});

const mean = (tone, n = 60) => {
    const sum = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) tone(i * 7.3 + 1000, j * 5.9 - 4000).forEach((v, k) => { sum[k] += v / (n * n); });
    return sum;
};

test('the ground on the whole keeps about the light of the land\'s own colour', () => {
    const all = mean((x, z) => GroundTex.toneAt(land, x, z, 0.02));
    expect(lum(all) / lum(land)).toBeGreaterThan(0.8);
    expect(lum(all) / lum(land)).toBeLessThan(1.15);
});

test('it follows the fields: dark and light places a few metres apart', () => {
    const lights = [];
    for (let i = 0; i < 400; i++) lights.push(lum(GroundTex.toneAt(land, i * 1.7, 300, 0.02)));
    expect(Math.max(...lights) / Math.min(...lights)).toBeGreaterThan(1.5);
});

test('it holds the numbers of the shader\'s sum', () => {
    const glsl = GroundTex.tone({ uniforms: {} }), code = GroundTex.toneAt.toString();
    for (const n of ['0.23', '0.071', '0.61', '0.45', '0.11', '0.029', '0.006', '0.234', '0.427', '33.33', '0.1031', '1.3', '0.35', '0.75', '0.85', '0.78']) {
        expect(glsl).toContain(n);
        expect(code).toContain(n);
    }
});

test('a shrub\'s leaves stand in the light of the ground under them, near its hue', () => {
    for (const ground of [[0.12, 0.13, 0.05], [0.05, 0.055, 0.02], [0.2, 0.17, 0.08]]) for (const leaf of Object.values(Roadside.LEAF)) {
        const c = Roadside.leafColour(ground, leaf, 1);
        expect(lum(c) / lum(ground)).toBeCloseTo(1.35, 5);
        expect(Math.abs(c[1] / c[0] - ground[1] / ground[0])).toBeLessThan(0.4);
    }
});
