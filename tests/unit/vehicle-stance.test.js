// How a body on four wheels stands on the ground (WorldGround.stand): tilted with it across as well as along, for the
// cars alone. A bike stays upright on a side slope (world-ground-contact.test.js has that on the real land)
import { loadGame } from '../helpers/load-game.js';

const { WorldGround, THREE } = loadGame();

const plane = (gx, gz) => (x, z) => 100 + gx * x + gz * z;

describe('a car on the ground', () => {
    test.each([[0.2, 0, 0], [0, 0.15, 0], [0.12, -0.1, 0.7], [-0.25, 0.1, -2.4]])('slope %f, %f, heading %f: it lies in the plane of the ground', (gx, gz, heading) => {
        const at = WorldGround.stand(plane(gx, gz), 3, -4, heading, 2.7, 1.5);
        const up = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(at.pitch, heading, at.roll, 'YXZ'));
        const normal = new THREE.Vector3(-gx, 1, -gz).normalize();
        expect(up.distanceTo(normal)).toBeLessThan(1e-6);
        expect(at.y).toBeCloseTo(plane(gx, gz)(3, -4), 9);
    });

    test('a wheel over a drop or against a wall does not tip it', () => {
        for (const step of [-40, 6]) {
            const at = WorldGround.stand((x, z) => 100 + 0.1 * z + (x > 0.5 ? step : 0), 0, 0, 0, 2.7, 1.5);
            expect(at.roll).toBeCloseTo(0, 9);
            expect(at.pitch).toBeCloseTo(-Math.atan(0.1), 9);
        }
    });

    test('no ground read is no stance', () => {
        expect(WorldGround.stand(() => NaN, 0, 0, 0, 2.7, 1.5)).toBeNull();
    });
});
