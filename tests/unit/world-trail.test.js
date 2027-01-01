/**
 * @jest-environment node
 */
// The mountain bike trail (js/world/trail.js): what is built on it, where, and that the bicycle rides what is drawn.
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const { THREE, WorldEnvironment, TrailWorks, BIKE_MODELS, CHARACTERS, TourSystem } = loadGame();
let env, trail;
beforeAll(async () => {
    env = await WorldEnvironment.load(new THREE.Scene(), { id: 'oberalp-trail', fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
    trail = env.trail;
}, 60000);

describe('the Oberalp trail', () => {
    test('it has every kind of thing the owner asked for', () => {
        const count = kind => trail.list.filter(f => f.kind === kind).length;
        for (const kind of ['rollers', 'boards', 'table', 'drop', 'kicker', 'long', 'berm']) expect([kind, count(kind) >= 5]).toEqual([kind, true]);
        expect(trail.list.filter(f => f.wooden).length).toBeGreaterThanOrEqual(2);
        expect(trail.banners().map(b => b[1])).toEqual(['start', 'mid', 'finish']);
    });

    test('nothing that lifts the bicycle stands on a road or on a bridge', () => {
        for (const f of trail.list) {
            for (let s = f.s0; s <= f.s1; s += 2) {
                const p = env.route.points[env.route.indexAt(s)];
                expect([f.kind, Math.round(s), !!p.trail && !(p.bits & 2)]).toEqual([f.kind, Math.round(s), true]);
            }
        }
    });

    test('the jumps and decks do not run into each other', () => {
        const own = trail.list.filter(f => f.kind !== 'berm').sort((a, b) => a.s0 - b.s0);
        for (let k = 1; k < own.length; k++) expect(own[k].s0).toBeGreaterThanOrEqual(own[k - 1].s1);
    });

    test('a fall puts the rider back on the middle of the trail, before what is built there', () => {
        for (let s = 80; s < trail.to; s += 37) {
            const at = trail.restartPose({ s, lateral: 1 }, 5), back = env.route.project(at.x, at.z, null, {});
            expect(back.s).toBeLessThanOrEqual(s - 5 + 0.5);
            expect(Math.abs(back.lateral)).toBeLessThan(0.2);
            expect(trail.list.some(f => back.s > f.s0 + 0.5 && back.s < f.s1)).toBe(false);
            expect(Number.isFinite(at.y)).toBe(true);
        }
        expect(trail.restartPose({ s: 500, lateral: 80 }, 5)).toBe(null);
    });

    test('a marker gives way at once and costs no fall, and a new ride stands it up again', () => {
        const w = trail.solid(9000, -3000, 0, 0.14, 0.6, 'marker post', { group: null, solids: [] });
        const hit = trail.at(9000, -3000);
        expect(hit).toBe(w);
        expect(hit.gives({ position: { x: 9000, z: -3001 }, velocity: { x: 0, z: 8 } }, 0)).toBe(true);
        expect(trail.at(9000, -3000)).toBe(null);
        trail.mend();
        expect(trail.at(9000, -3000)).toBe(w);
    });

    test('the worn line draws a bicycle back to it, more out on a bank, and lets go of one that leaves or crosses', () => {
        const s = trail.from + 300, mid = trail.place(s), at = (lateral, turn = 0, speed = 9) => {
            const p = trail.place(s, lateral);
            return trail.draws({ speed, yawAngle: mid.heading + turn, leanAngle: 0, position: p }, env.route.project(p.x, p.z, null, {}));
        };
        expect(at(0, 0.3)).toBeLessThan(-0.05);
        expect(at(0, -0.3)).toBeGreaterThan(0.05);
        expect(Math.abs(at(0, 0.3))).toBeLessThanOrEqual(0.8);
        expect(Math.abs(at(5))).toBe(0);
        expect(Math.abs(at(0, 1.4))).toBe(0);
        expect(Math.abs(at(0, 0.3, 1))).toBe(0);
    });

    test('timber stops a wheel at its side and its end, and never one on top of it', () => {
        const at = (kind) => trail.list.find(f => f.kind === kind && !f.earth);
        for (const kind of ['boards', 'drop']) {
            const f = at(kind), s = f.s1 - 1.5, road = trail.place(s), top = road.y + f.h(s - f.s0, road.y);
            for (const side of [-1, 1]) {
                const hit = trail.edgeAt(s, side * f.half, road.y), left = { x: Math.cos(road.heading), z: -Math.sin(road.heading) };
                expect(hit.nx * left.x + hit.nz * left.z).toBeCloseTo(side, 5);
                expect(trail.edgeAt(s, side * f.half, top)).toBe(null);
                expect(trail.edgeAt(s, side * (f.half + 0.5), road.y)).toBe(null);
            }
        }
        const drop = at('drop'), s = drop.s1 - 0.1, road = trail.place(s), face = trail.edgeAt(s, 0, road.y);
        expect(face.nx * Math.sin(road.heading) + face.nz * Math.cos(road.heading)).toBeCloseTo(1, 5);
        const [from, to] = trail.bridges()[0], mid = (from + to) / 2, deck = trail.place(mid), out = { x: Math.cos(deck.heading), z: -Math.sin(deck.heading) };
        const rail = (u, up = 0) => trail.edgeAt(mid, u, deck.y + up), way = (hit) => Math.sign(hit.nx * out.x + hit.nz * out.z);
        expect([way(rail(1)), way(rail(-1)), way(rail(1.3)), rail(0.5), rail(1, 1.2)]).toEqual([-1, 1, 1, null, null]);
        const table = trail.list.find(f => f.kind === 'table');
        expect(trail.edgeAt((table.s0 + table.s1) / 2, table.half, trail.place((table.s0 + table.s1) / 2).y)).toBe(null);
    });

    test('a berm turns a rider who runs up it back down, harder the faster, and the flat turns nobody', () => {
        const f = trail.list.find(k => k.kind === 'berm'), s = (f.s0 + f.s1) / 2, yaw = trail.place(s).heading;
        const loc = (lateral) => { const p = trail.place(s, lateral); return env.route.project(p.x, p.z, null, {}); };
        const on = loc(f.outer * 1.8), slow = trail.turnAt(on, 6, yaw + f.outer * 0.3) * f.outer, fast = trail.turnAt(on, 12, yaw + f.outer * 0.3) * f.outer;
        expect(slow).toBeLessThan(-0.5);
        expect(fast).toBeLessThan(slow);
        expect(trail.turnAt(loc(0), 12, yaw)).toBeCloseTo(0, 5);
        expect(trail.turnAt(on, 12, yaw)).toBeCloseTo(0, 1);
    });

    test('no road leg has a trail', () => {
        expect(TrailWorks.row({ id: 'airolo-lookout' })).toBe(null);
    });
});

describe('who rides it', () => {
    test('nobody before a rider with a trail bicycle is open; then that rider on that bicycle', () => {
        const tour = new TourSystem({ unlockAll: false });
        expect(tour.trailRider()).toBe(null);
        const owner = CHARACTERS.find(c => c.bikes.some(id => BIKE_MODELS[id].cls === 'trail'));
        tour.earnedRiders.push(owner.id);
        expect(tour.trailRider().character).toBe(owner);
        expect(BIKE_MODELS[tour.trailRider().bike].cls).toBe('trail');
    });
});
