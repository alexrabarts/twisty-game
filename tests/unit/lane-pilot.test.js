/**
 * @jest-environment node
 */
// LanePilot (js/world/lanepilot.js): a path's heading and curvature are its own, and a real Vehicle under the pilot
// rides the Tremola's lane line through its first hairpins at the group's pace on the line and stops where it is told
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const LanePilot = new Function(`${loadScript('world/lanepilot.js')}\nreturn LanePilot;`)();
const DT = 1 / 60;

describe('a path', () => {
    test('a polyline round a circle has its heading and curvature', () => {
        const r = 20, pts = [];
        // Round from +z toward -x: the heading (atan2(dx, dz)) falls, so the curvature is -1/r
        for (let a = 0; a <= Math.PI; a += 0.02) pts.push({ x: r * Math.cos(a) - r, z: r * Math.sin(a) });
        const path = LanePilot.polyline(pts), out = {};
        path.at(path.length / 2, out);
        expect(Math.abs(Math.hypot(out.x + r, out.z) - r)).toBeLessThan(0.01);
        expect(Math.abs(out.curvature * r + 1)).toBeLessThan(0.02);
        const tangent = Math.atan2(-Math.sin(Math.PI / 2), Math.cos(Math.PI / 2));
        expect(Math.abs(Math.atan2(Math.sin(out.heading - tangent), Math.cos(out.heading - tangent)))).toBeLessThan(0.02);
    });

    test('off to its left the pilot steers right, and it brakes to a stop point', () => {
        const pts = [{ x: 0, z: 0 }, { x: 0, z: 100 }];
        const pilot = new LanePilot(LanePilot.polyline(pts));
        // Heading 0 is +z; the rider's left of a path along +z is +x
        const bike = { position: { x: 1, z: 10 }, yawAngle: 0, speed: 10, leanAngle: 0, projection: { index: -1 } };
        const out = pilot.drive(bike, { speed: 10 });
        expect(pilot.offM).toBeCloseTo(1, 5);
        // A positive steer leans the bike negative and turns it to a larger yaw (toward +x): to come back it is negative
        expect(out.steer).toBeLessThan(0);
        const stop = pilot.drive(bike, { speed: 10, stopAt: 14 });
        expect(stop.brake).toBeGreaterThan(0);
        expect(stop.throttle).toBe(0);
    });
});

describe('a real bike on the Tremola lane line', () => {
    const game = loadGame();
    const { THREE, WorldEnvironment, Vehicle, CHARACTERS } = game;
    let env;
    beforeAll(async () => {
        const { fetchFn } = diskFetch();
        env = await WorldEnvironment.load(new THREE.Scene(), { id: 'tremola', fetchFn, models: null, digest: async () => '0' });
        env.scenery.buildTile = () => null;
    }, 600000);

    test('through the first hairpins on its line, no fall, and a stop where told', async () => {
        const route = env.route, s0 = env.startS + 60;
        const v = new Vehicle(new THREE.Scene(), null, CHARACTERS[0], null);
        v.environment = env;
        v.assistLevel = 'off';
        const at = route.laneCurve(route.toUnits(s0), 1, 0, 0, {});
        v.position.set(at.x, route.sample(s0, {}).y, at.z);
        v.yawAngle = at.heading;
        v.findNearestRoadSegment();
        v.speed = 8;
        const pilot = new LanePilot(LanePilot.lane(route, 1));
        const line = {}, order = { speed: 0 }, out = {};
        let settled = -Infinity, most = 0, hairpins = 0, inBend = false;
        for (let tick = 0; tick < 60 * 150 && v.projection.s < s0 + 1800; tick++) {
            const s = v.projection.s;
            if (Math.abs(s - settled) > 80) { env.update(v.position, s, null, Infinity); await env.streamer.settle({ x: v.position.x, z: v.position.z }, s); settled = s; }
            // The group's bend speed at 1 g, braked for ahead at 7.35 m/s^2
            let speed = 20;
            for (let d = 0; d <= 100; d += 4) speed = Math.min(speed, Math.sqrt(Math.min(20 ** 2, 9.8 / Math.max(1e-4, Math.abs(route.laneCurve(route.toUnits(s + d), 1, 0, 0, line).curvature))) + 2 * 7.35 * d));
            order.speed = speed;
            pilot.drive(v, order, out);
            v.update(DT, out.steer, out.throttle, out.brake, 0);
            expect(v.crashed).toBe(false);
            most = Math.max(most, Math.abs(pilot.offM));
            // (a hairpin: its lane line under 20 m of radius. 15 m counted the first two hairpins while the lane was out
            // at 0.42 of the width; on the lane's centre the wider of them is 15 to 20 m on the inside lane)
            const tight = Math.abs(route.laneCurve(route.toUnits(v.projection.s), 1, 0, 0, line).curvature) > 1 / 20;
            if (tight && !inBend) hairpins++;
            inBend = tight;
        }
        expect(v.projection.s).toBeGreaterThan(s0 + 1800);
        expect(hairpins).toBeGreaterThanOrEqual(2);
        expect(most).toBeLessThan(0.5);
        // A stop 40 m on: it comes to rest within 1.5 m of it
        const t = pilot.t + route.toUnits(v.projection.s + 40) - route.toUnits(v.projection.s);
        for (let tick = 0; tick < 60 * 20; tick++) {
            pilot.drive(v, { speed: 12, stopAt: t }, out);
            v.update(DT, out.steer, out.throttle, out.brake, 0);
            if (v.speed < 0.05 && tick > 60) break;
        }
        expect(v.crashed).toBe(false);
        expect(v.speed).toBeLessThan(0.3);
        expect(Math.abs(pilot.toStopM)).toBeLessThan(1.5);
    }, 600000);
});
