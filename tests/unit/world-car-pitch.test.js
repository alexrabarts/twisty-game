/**
 * @jest-environment node
 */
// A world car lies along its road: on a climb the body is pitched by the road's grade, nose up going up and nose down going
// down, in either direction of travel, with the yaw applied first (the owner, 2026-12-13: a car on a sloped road only yawed,
// so its wheels sank into the road at one end and stood proud at the other). The route here is a straight lane line of a
// known grade, so the pitch to expect is exact.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const game = loadGame(undefined, []);
const { THREE, Car } = game;

// A lane line running along +z in 10 m units, rising `grade` metres a metre
const route = grade => ({
    laneCurve(u, direction, extra, rate, out) {
        out.x = 3;
        out.z = u * 10;
        out.y = grade * out.z;
        out.heading = 0;
        out.metres = 10;
        return out;
    }
});

// A car's nose direction in the world, from the group's rotation
function nose(grade, direction) {
    const carGroup = new THREE.Group();
    const car = { environment: { route: route(grade) }, currentSegment: 5, segmentProgress: 0.5, direction, carGroup, spec: { wheelbase: 2.7 } };
    Car.prototype.updatePosition.call(car);
    carGroup.updateMatrixWorld(true);
    return new THREE.Vector3(0, 0, 1).applyQuaternion(carGroup.quaternion);
}

describe('a world car on a known slope', () => {
    test.each([0.1, 0.2, -0.15])('going up the road on a grade of %f its nose follows the grade', grade => {
        const n = nose(grade, 1);
        expect(n.y / Math.hypot(n.x, n.z)).toBeCloseTo(grade, 3);
        expect(n.z).toBeGreaterThan(0);
    });

    test.each([0.1, 0.2, -0.15])('coming down the road on a grade of %f its nose follows the grade the other way', grade => {
        const n = nose(grade, -1);
        // (it faces back along the road: down the slope where the grade is up)
        expect(n.y / Math.hypot(n.x, n.z)).toBeCloseTo(-grade, 3);
        expect(n.z).toBeLessThan(0);
    });

    test('on the flat it is level, and its sides stay level on a slope (no roll)', () => {
        expect(nose(0, 1).y).toBeCloseTo(0, 6);
        const carGroup = new THREE.Group();
        Car.prototype.updatePosition.call({ environment: { route: route(0.2) }, currentSegment: 5, segmentProgress: 0.5, direction: 1, carGroup, spec: { wheelbase: 2.7 } });
        carGroup.updateMatrixWorld(true);
        expect(new THREE.Vector3(1, 0, 0).applyQuaternion(carGroup.quaternion).y).toBeCloseTo(0, 6);
    });
});
