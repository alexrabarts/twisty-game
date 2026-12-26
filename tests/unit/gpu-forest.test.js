// The trees GpuForest keeps for the graphics card (js/gpu/forest.js): the woods it fills and the tiles it follows
import { loadGame, loadScript } from '../helpers/load-game.js';

const cut = f => loadScript(f).replace(/if \(typeof module[\s\S]*$/, '');
const { THREE } = new Function('self', `${loadScript('vendor/three-gpu.js')}\nreturn { THREE };`)(globalThis);
const { Scenery, WorldData } = loadGame(undefined, []);
const { GpuForest } = new Function('THREE', 'Scenery', 'WorldData', `const Roadside = {};\n${cut('gpu/stock.js')}\n${cut('gpu/leaves.js')}\n${cut('gpu/forest.js')}\nreturn { GpuForest };`)(THREE, Scenery, WorldData);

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
