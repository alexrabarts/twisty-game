// The buildings a world draws are boxes and slopes: each face is lit by its own normal, so the wall away from the sun
// is drawn darker than the wall in it (.agent/system/graphics.md, "A house's shaded side"). A corner normal averaged
// over a box's corner points out on the diagonal and lights both walls alike. The models are read through the game's
// own reader (js/sceneassets.js), as tests/unit/village-files.test.js reads them
import { readFileSync } from 'node:fs';
import { Blob } from 'node:buffer';
import { TextDecoder } from 'node:util';
import { canvasStub, loadGame, loadScript, realThree } from '../helpers/load-game.js';

const root = new URL('../../', import.meta.url);
// The buildings' files, the meshes of each that are buildings and the share of their area that must be lit by its
// own face's normal: a fort's granite is rubble in part (97% in the pit)
const FILES = [
    { file: 'assets/village/houses.glb', take: name => !name.includes(':'), flat: 0.98 },
    { file: 'assets/village/oberland.glb', take: name => !name.includes(':'), flat: 0.95 },
    { file: 'assets/village/uri.glb', take: name => !name.includes(':'), flat: 0.95 },
    { file: 'assets/village/modern.glb', take: name => !name.includes(':'), flat: 0.95 },
    { file: 'assets/village/hospiz.glb', take: name => !name.includes(':'), flat: 0.98 },
    { file: 'assets/forts/forts.glb', take: name => !name.includes(':'), flat: 0.95 },
    { file: 'assets/places/restaurant.glb', take: name => name.startsWith('hotel'), flat: 0.98 }
];
// Parts that are not boxy, smooth by design: a fort's turf cover (85 to 88% flat)
const SOFT = ['turf'];
// A corner's normal within this many degrees of its face's is the face's own
const SAME_DEG = 5;

function load() {
    const THREE = realThree();
    const fetch = async url => {
        const bytes = readFileSync(new URL(url, root));
        return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
    };
    const factory = new Function('THREE', 'document', 'fetch', 'Blob', 'TextDecoder', `${loadScript('sceneassets.js')}\nreturn { SceneAssets };`);
    return { THREE, ...factory(THREE, canvasStub(), fetch, Blob, TextDecoder) };
}

// The share of a geometry's area whose corners' normals are its faces' own, and of its upright area (walls) alone
function flatShare(THREE, geometry) {
    const pos = geometry.attributes.position, nor = geometry.attributes.normal, index = geometry.index;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), v = new THREE.Vector3();
    const cos = Math.cos(SAME_DEG * Math.PI / 180);
    const sum = { area: 0, flat: 0, wall: 0, wallFlat: 0 };
    const count = (index ? index.count : pos.count) / 3;
    for (let t = 0; t < count; t++) {
        const k = [0, 1, 2].map(i => (index ? index.getX(t * 3 + i) : t * 3 + i));
        a.fromBufferAttribute(pos, k[0]);
        b.fromBufferAttribute(pos, k[1]);
        c.fromBufferAttribute(pos, k[2]);
        n.subVectors(b, a).cross(c.clone().sub(a));
        const area = n.length() / 2;
        if (!(area > 1e-6)) continue;
        n.normalize();
        const own = nor ? k.every(i => v.fromBufferAttribute(nor, i).normalize().dot(n) > cos) : false;
        sum.area += area;
        if (own) sum.flat += area;
        if (Math.abs(n.y) < 0.3) {
            sum.wall += area;
            if (own) sum.wallFlat += area;
        }
    }
    return sum;
}

describe('the buildings are lit face by face', () => {
    const game = load();
    const models = new Map();

    beforeAll(async () => {
        for (const { file } of FILES) models.set(file, await game.SceneAssets.loadModel(file));
    });

    test.each(FILES.map(f => [f.file, f]))('%s: every building is lit by its faces\' own normals', (file, { take, flat }) => {
        const model = models.get(file);
        const failures = [];
        let read = 0;
        for (const [name, parts] of model.meshes) {
            if (!take(name)) continue;
            const sum = { area: 0, flat: 0, wall: 0, wallFlat: 0 };
            for (const part of parts) {
                if (part.material && SOFT.includes(part.material.name)) continue;
                const s = flatShare(game.THREE, part.geometry);
                for (const key of Object.keys(sum)) sum[key] += s[key];
            }
            if (!sum.area) continue;
            read++;
            const share = sum.flat / sum.area, walls = sum.wall ? sum.wallFlat / sum.wall : 1;
            if (share < flat || walls < flat) failures.push(`${name}: ${(share * 100).toFixed(1)}% of its area and ${(walls * 100).toFixed(1)}% of its walls lit by their own normals (${parts.map(p => { const q = flatShare(game.THREE, p.geometry); return `${p.material && p.material.name}: ${Math.round(q.area)} m2 at ${(q.flat / (q.area || 1) * 100).toFixed(0)}%`; }).join(', ')})`);
        }
        expect(read).toBeGreaterThan(0);
        expect(failures).toEqual([]);
    });
});

describe('a building takes the sky once', () => {
    const { THREE, LandShade } = loadGame(undefined, []);

    test('a building\'s copy takes the environment map at BUILDING.sky and its colour lifted in its shader; its glass and the legs\' material keep theirs', () => {
        const wall = new THREE.MeshStandardMaterial({ name: 'body' });
        const glass = new THREE.MeshStandardMaterial({ name: 'glass' });
        const [w, g] = LandShade.adopt([{ geometry: null, material: wall }, { geometry: null, material: glass }], { building: true });
        expect(w.material.envMapIntensity).toBe(LandShade.BUILDING.sky);
        expect(g.material.envMapIntensity).toBe(1);
        expect(wall.envMapIntensity).toBe(1);
        // (a plain world copy of the same material is another copy, not lit as a building)
        const [plain] = LandShade.adopt([{ geometry: null, material: wall }]);
        expect(plain.material).not.toBe(w.material);
        expect(plain.material.envMapIntensity).toBe(1);
        expect(w.material.userData.haze).toBe(true);
        const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <fog_fragment>' };
        w.material.onBeforeCompile(shader, null);
        expect(shader.fragmentShader).toContain(`diffuseColor.rgb *= ${LandShade.BUILDING.lift.toFixed(4)};`);
        expect(shader.fragmentShader).toContain('worldHaze(');
        expect(w.material.customProgramCacheKey()).toContain('|building');
        // (the colour a far level reads is the model's own)
        expect(w.material.color.getHex()).toBe(wall.color.getHex());
        // Once only
        LandShade.building(w.material);
        const again = { uniforms: {}, vertexShader: shader.vertexShader, fragmentShader: '#include <common>\n#include <color_fragment>\n#include <fog_fragment>' };
        w.material.onBeforeCompile(again, null);
        expect(again.fragmentShader.split('diffuseColor.rgb *=').length).toBe(2);
    });
});
