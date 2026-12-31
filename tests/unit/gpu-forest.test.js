// The trees GpuForest keeps for the graphics card (js/gpu/forest.js): the woods it fills and the tiles it follows
import { loadGame, loadScript } from '../helpers/load-game.js';

const cut = f => loadScript(f).replace(/if \(typeof module[\s\S]*$/, '');
const { THREE } = new Function('self', `${loadScript('vendor/three-gpu.js')}\nreturn { THREE };`)(globalThis);
const { Scenery, WorldData, TerrainMesh } = loadGame(undefined, []);
const { GpuForest } = new Function('THREE', 'Scenery', 'WorldData', 'TerrainMesh', `const Roadside = {};\n${cut('gpu/stock.js')}\n${cut('world/leaves.js')}\n${cut('gpu/forest.js')}\nreturn { GpuForest };`)(THREE, Scenery, WorldData, TerrainMesh);

const F = GpuForest.FLOATS;
const shape = (kind, name) => ({ kind, name, share: 1, high: 1 });
const land = (high = 1200, clear = () => true) => ({
    shapesOf: kind => [shape(kind, kind)],
    ground: { tileHeight: () => high },
    clear
});
const grown = (scenery, cls) => {
    const { planRadius } = Scenery;
    Scenery.planRadius = () => 2;
    try { return Scenery.drain(GpuForest.grow(scenery, { tx: 3, tz: -2 }, new Uint8Array(WorldData.COVER_N ** 2).fill(cls))); } finally { Scenery.planRadius = planRadius; }
};
const count = wood => [...wood.values()].reduce((n, list) => n + list.length / F, 0);

describe('the trees of a wood', () => {
    test('a closed wood holds several times an open one, and grass none', () => {
        const closed = count(grown(land(), 1)), open = count(grown(land(), 2));
        expect(closed).toBeGreaterThan(3 * open);
        expect(open).toBeGreaterThan(0);
        expect(count(grown(land(), 5))).toBe(0);
    });

    test('a tile has the same trees each time it is built, all of them on it', () => {
        const a = grown(land(), 1), b = grown(land(), 1), M = WorldData.TILE_M;
        expect([...a]).toEqual([...b]);
        for (const list of a.values()) for (let i = 0; i < list.length; i += F) {
            expect(Math.floor(list[i + 12] / M)).toBe(3);
            expect(Math.floor(list[i + 14] / M)).toBe(-2);
        }
    });

    test('alder scrub, the open wood high up, keeps SCRUB_TREES of its trees', () => {
        const share = count(grown(land(1700), 2)) / count(grown(land(1200), 2));
        expect(Math.abs(share - Scenery.SCRUB_TREES)).toBeLessThan(0.15);
    });

    test('none stands above the tree line, nor where the road or a house is', () => {
        expect(count(grown(land(2400), 1))).toBe(0);
        expect(count(grown(land(1200, () => false), 1))).toBe(0);
    });
});

describe('the tiles the forest follows', () => {
    const site = x => ({ x, y: 0, z: 0, turn: 0, scale: 1, width: 1, tint: [1, 1, 1], shape: { name: 'spruce' } });
    const setup = () => {
        const part = { geometry: new THREE.BoxGeometry(2, 10, 2), material: new THREE.MeshStandardMaterial() };
        const spruce = { name: 'spruce', kind: 'conifer', parts: [part], lods: { near: [part], mid: [part], far: [part] } };
        const scenery = { forest: new THREE.Group(), perTile: new Map(), set: () => ({ trees: [spruce] }) };
        return { scenery, s: GpuForest.open(scenery) };
    };
    const shown = s => { const { array, room } = s.lists.get('spruce'), out = []; for (let i = 0; i < room; i++) if (array[i * F + 15] === 1) out.push(array[i * F + 12]); return out.sort((a, b) => a - b); };

    test('a tile let go of takes its trees with it, and one built again has only its new ones', () => {
        const { scenery, s } = setup();
        scenery.perTile.set('a', { treeSites: [site(1), site(2)] });
        scenery.perTile.set('b', { treeSites: [site(10)] });
        GpuForest.sync(s, true);
        expect(shown(s)).toEqual([1, 2, 10]);
        scenery.perTile.set('a', { treeSites: [site(3)] });
        GpuForest.sync(s, false);
        expect(shown(s)).toEqual([3, 10]);
        scenery.perTile.delete('b');
        GpuForest.sync(s, false);
        expect(shown(s)).toEqual([3]);
    });

    test('a new tile fades in, and a tile built again does not', () => {
        const { scenery, s } = setup();
        const born = x => { const { array, room } = s.lists.get('spruce'); for (let i = 0; i < room; i++) if (array[i * F + 15] === 1 && array[i * F + 12] === x) return array[i * F + 19]; return null; };
        scenery.perTile.set('a', { treeSites: [site(1)] });
        GpuForest.sync(s, true);
        scenery.perTile.set('a', { treeSites: [site(2)] });
        scenery.perTile.set('b', { treeSites: [site(10)] });
        GpuForest.sync(s, false);
        expect(born(2)).toBeLessThan(-GpuForest.FADE_MS);
        expect(born(10)).toBeGreaterThanOrEqual(0);
    });
});

describe('the plain shape of a tree far off', () => {
    // A crown of `low` to `top` on a red-brown trunk down to the ground, coloured as the models are
    const tree = (crown, low) => {
        const trunk = new THREE.CylinderGeometry(0.3, 0.3, low + 1, 5).toNonIndexed(), parts = [[trunk.translate(0, (low + 1) / 2, 0), [0.05, 0.03, 0.02]], [crown.toNonIndexed(), [0.04, 0.08, 0.06]]];
        const pos = [], hues = [];
        for (const [g, c] of parts) { pos.push(...g.attributes.position.array); for (let i = 0; i < g.attributes.position.count; i++) hues.push(...c.map(q => Math.round(q * 65535))); }
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        out.setAttribute('color', new THREE.BufferAttribute(new Uint16Array(hues), 3, true));
        return out;
    };
    // How much of the view a shape covers from the side, over the turns
    const cover = geometry => {
        geometry.computeBoundingBox();
        const { position } = geometry.attributes, index = geometry.index, n = index ? index.count : position.count, { min, max } = geometry.boundingBox;
        let sum = 0;
        for (let k = 0; k < 200; k++) {
            const y = min.y + (max.y - min.y) * (k + 0.5) / 200;
            for (let a = 0; a < 8; a++) {
                const c = Math.cos(a / 8 * Math.PI), s = Math.sin(a / 8 * Math.PI);
                let most = 0;
                for (let i = 0; i < n; i += 3) for (let e = 0; e < 3; e++) {
                    const p = [i + e, i + (e + 1) % 3].map(j => (index ? index.getX(j) : j)), y0 = position.getY(p[0]), y1 = position.getY(p[1]);
                    if ((y0 - y) * (y1 - y) >= 0) continue;
                    const t = (y - y0) / (y1 - y0), x = position.getX(p[0]) * (1 - t) + position.getX(p[1]) * t, z = position.getZ(p[0]) * (1 - t) + position.getZ(p[1]) * t;
                    most = Math.max(most, Math.abs(x * c + z * s));
                }
                sum += 2 * most * (max.y - min.y) / 1600;
            }
        }
        return sum;
    };

    test.each([
        ['conifer', () => new THREE.ConeGeometry(3, 8, 9).translate(0, 6, 0)],
        ['broadleaf', () => new THREE.IcosahedronGeometry(3, 1).translate(0, 5, 0)]
    ])('a %s covers as much of the view, with at most 16 faces, all turned outward, and none of its trunk', (kind, crown) => {
        const g = GpuForest.speck({ kind }, tree(crown(), 2)), { position, color } = g.attributes;
        expect(g.index.count / 3).toBeLessThanOrEqual(16);
        expect(cover(g) / cover(crown())).toBeGreaterThan(0.9);
        expect(cover(g) / cover(crown())).toBeLessThan(1.1);
        expect(g.boundingBox.min.y).toBeCloseTo(2, 5);
        for (let i = 0; i < color.count; i++) expect(color.getY(i)).toBeCloseTo(0.08, 3);
        expect(color.array.constructor).toBe(Uint16Array);
        const middle = new THREE.Vector3(0, 5, 0), v = [0, 1, 2].map(() => new THREE.Vector3());
        for (let i = 0; i < g.index.count; i += 3) {
            v.forEach((q, k) => q.fromBufferAttribute(position, g.index.getX(i + k)));
            const normal = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
            expect(normal.dot(v[0].clone().add(v[1]).add(v[2]).divideScalar(3).sub(middle))).toBeGreaterThan(0);
        }
    });
});
