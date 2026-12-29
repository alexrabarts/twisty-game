// The lakes past the detailed tiles (js/world/farlakes.js, assets/farlakes): each is cut into the world's tiles and
// loses nothing by it, faces up, leaves out the tiles that are drawn, and every world folder has its file.
import { describe, test, expect } from '@jest/globals';
import fs from 'node:fs';
import { TextDecoder, TextEncoder } from 'node:util';
import { loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const uFade = { value: new THREE.Vector2() };
const Water = { LIFT_M: 0.03, FADE_M: [1800, 2600], uniforms: { uFade }, material: () => new THREE.MeshBasicMaterial(), siltOf: p => new Float32Array(p.length / 3 * 4), beforeRender: () => {} };
const FarLakes = new Function('THREE', 'WorldData', 'Water', 'TextDecoder', `${loadScript('world/farlakes.js')}\nreturn FarLakes;`)(THREE, { TILE_M: 512 }, Water, TextDecoder);
const FOLDERS = ['world', ...fs.readdirSync('worlds').filter(f => fs.existsSync(`worlds/${f}/manifest.json`)).map(f => `worlds/${f}`)];
const read = base => FarLakes.decode(JSON.parse(fs.readFileSync(FarLakes.fileOf(base), 'utf8')));
const area = ring => Math.abs(ring.reduce((sum, a, i) => { const b = ring[(i + 1) % ring.length]; return sum + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
const turned = (points, [a, b, c]) => ((points[b].x - points[a].x) * (points[c].y - points[a].y) - (points[b].y - points[a].y) * (points[c].x - points[a].x)) / 2;

describe('the rest of a lake', () => {
    test.each(FOLDERS)('%s: its lakes keep their area when cut into tiles, and every piece faces up inside its tile', base => {
        const lakes = read(base);
        expect(lakes.length).toBeGreaterThan(0);
        const bad = [];
        for (const lake of lakes) {
            const whole = lake.rings.reduce((sum, ring, k) => sum + (k ? -1 : 1) * area(ring), 0);
            let sum = 0;
            for (const p of FarLakes.pieces([lake])) {
                for (const t of p.tris) { const a = turned(p.points, t); if (a > 1e-6) bad.push(`${p.key}: a triangle faces down`); sum -= a; }
                if (p.points.some(q => Math.abs(q.x - p.x) > 256.01 || Math.abs(q.y - p.z) > 256.01)) bad.push(`${p.key}: past its tile`);
            }
            if (Math.abs(sum - whole) > whole * 0.02 + 50) bad.push(`the lake at ${lake.y} m: ${Math.round(sum)} m2 of ${Math.round(whole)}`);
        }
        expect(bad).toEqual([]);
    });

    test('a tile that is drawn is left to the near water, one that goes is drawn again, and none past the reach', async () => {
        const json = { lakes: [{ y: 500, p: [[0, 0, 2048, 0, 0, 512, -2048, 0]] }, { y: 400, p: [[90000, 0, 500, 0, 0, 500]] }] };
        const env = { group: new THREE.Group(), tileMeshes: new Map([['1,0', 1]]), data: { base: 'worlds/x/', fetchBuffer: async () => new TextEncoder().encode(JSON.stringify(json)) } };
        const far = new FarLakes(env), eye = { x: 100, z: 100 };
        await new Promise(resolve => setTimeout(resolve, 10));
        for (let k = 0; k < 20; k++) far.update(eye);
        expect(far.report().triangles).toBe(6); // (the first, third and fourth tile, two each)
        expect(uFade.value.x).toBeGreaterThan(5000);
        env.tileMeshes.clear();
        far.update(eye);
        expect(far.report().triangles).toBe(8);
        far.dispose();
        expect(env.group.children.length).toBe(0);
        expect(uFade.value.toArray()).toEqual(Water.FADE_M);
    });
});
