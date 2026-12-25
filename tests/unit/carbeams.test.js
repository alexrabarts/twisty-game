/**
 * @jest-environment node
 */
// The light other vehicles' headlamps lay on the road (js/carbeams.js)
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'fs';
import { loadGame } from '../helpers/load-game.js';

const { THREE } = loadGame();
const { CarBeams } = new Function('THREE', 'document', 'const module = { exports: {} };' + readFileSync(new URL('../../js/carbeams.js', import.meta.url), 'utf8') + '\nreturn module.exports;')(THREE, undefined);
CarBeams.shared = new THREE.Texture();
const car = (key, z, gain = 1) => ({ key, x: 0, y: 10, z, yaw: 0, gain });

describe('the light of the other vehicles headlamps', () => {
    test('none by day or at the half strength of rain, full in the dark', () => {
        expect(CarBeams.gainAt(0)).toBe(0);
        expect(CarBeams.gainAt(0.5)).toBe(0);
        expect(CarBeams.gainAt(1)).toBe(CarBeams.GAIN);
    });

    test('over a verge below the road the patch stays on the road, and it ends at a wall or a drop', () => {
        const heights = CarBeams.read(car('a', 0), x => (Math.abs(x) > 1.5 ? 9 : 10));
        for (const h of heights) expect(h).toBeGreaterThanOrEqual(0);
        const cut = CarBeams.read(car('a', 0), (x, z) => (z > 10 ? 2 : 10));
        CarBeams.ROWS_M.forEach((d, k) => expect(Number.isFinite(cut[k * 3 + 1])).toBe(d <= 10));
    });

    test('the nearest vehicles are lit, no more than MOST, none past SEEN_M, and one that goes leaves nothing', () => {
        const scene = new THREE.Scene(), beams = new CarBeams(scene), eye = { x: 0, y: 11, z: 0 };
        const list = Array.from({ length: 12 }, (_, i) => car(i, 10 + i * 10)).concat(car('far', CarBeams.SEEN_M + 1), car('off', 5, 0));
        let drawn = 0;
        for (let i = 0; i < 12; i++) drawn = beams.update(list, eye, () => 10);
        expect(drawn).toBe(CarBeams.MOST);
        expect([...beams.kept.keys()].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        for (const v of beams.mesh.geometry.attributes.position.array) expect(Number.isFinite(v)).toBe(true);
        expect(beams.update([], eye, () => 10)).toBe(0);
        expect(beams.mesh.geometry.drawRange.count).toBe(0);
        beams.dispose();
        expect(scene.children.length).toBe(0);
    });
});
