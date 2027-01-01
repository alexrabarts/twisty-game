// What the view held at a leg's end may count on: the sight the weather leaves, the vehicles and masts that stand
// before it, and a stop's car park free of an older roadside place's bin and lines.
import { describe, test, expect } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { samplesOf, straight } from '../helpers/world-synthetic.js';

const { PlaceMesh, WorldPlaces, WorldRoute } = loadGame();
const StopScene = new Function(`${loadScript('world/stopscene.js')}\nreturn StopScene;`)();

describe('the view at a leg\'s end', () => {
    test('a cable car\'s mast by the stop is kept out of the view as a parked vehicle is, one far off is not', () => {
        const mast = x => ({ x, z: 0, heading: 0, along: 1.6, across: 1.6, label: 'pylon' });
        const env = { ground: { landY: () => 5 } }, stop = { slots: [{ x: 0, z: 0 }] };
        const found = StopScene.carsOf(env, stop, { solids: [mast(20), mast(500), { ...mast(10), label: 'cable car station' }] });
        expect(found.map(c => [c.x, c.y, c.high])).toEqual([[20, 5, 16]]);
        expect(StopScene.carsOf(env, stop, null)).toBeNull();
    });

    test('no bin and no bay line of a roadside place lies on a stop\'s own car park', () => {
        const route = new WorldRoute(samplesOf(straight(1000)), {});
        const row = { id: 'p0', kind: 'carpark', source: 'map', s: 200, side: -1, length: 40, depth: 4, taper: 6, surface: 'asphalt', name: null };
        const made = areas => {
            const mesh = new PlaceMesh(new WorldPlaces([row], route), route, areas);
            mesh.update(route.sample(215, {}));
            return mesh.solids.filter(s => s.label === 'waste bin').length;
        };
        const at = route.sample(215, {}), r = 60;
        expect(made([])).toBe(1);
        expect(made([{ ring: [[at.x - r, at.z - r], [at.x + r, at.z - r], [at.x + r, at.z + r], [at.x - r, at.z + r]] }])).toBe(0);
    });
});
