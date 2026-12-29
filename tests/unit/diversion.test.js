// The closed roads where the ride turns off the way a rider would take (js/world/diversion.js): which junctions get one,
// that the barrier stands on the closed road and never on the ride, and that the arrow points the way the ride goes.
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const { THREE, WorldEnvironment, Diversion, Roadworks } = loadGame();

// Each leg and its closed roads: the junction's place on the ride and the arrow it shows
const LEGS = [
    ['airolo-lookout', [[2050, 'divert-it-left'], [5006, 'divert-it-left']]],
    ['innertkirchen-guttannen', [[11844, 'divert-de-left']]]
];

describe.each(LEGS)('the closed roads of %s', (id, expected) => {
    let env, closed;
    beforeAll(async () => {
        env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
        await env.data.ensureChunks(env.data.manifest.chunks.map((_, k) => k));
        for (const site of env.roadworks.diversions) Diversion.settle(env.roadworks, site);
        closed = env.roadworks.diversions.filter(site => site.plan && site.s >= env.startS && site.s <= env.endS);
    }, 120000);

    const arrow = site => site.elements.find(e => Roadworks.DIVERTS.includes(e.kind));

    test('stand where the ride turns off a two-lane road, and nowhere else', () => {
        expect(closed.map(site => [Math.round(site.s), arrow(site).kind])).toEqual(expected);
    });

    test('have nothing on the ride, and planks across the whole of the closed road', () => {
        for (const site of closed) {
            const shown = site.elements.filter(e => !e.hidden);
            for (const e of shown) {
                const on = env.route.project(e.x, e.z, null);
                expect(Math.abs(on.distance)).toBeGreaterThan(on.width / 2 + 0.5);
            }
            const planks = shown.filter(e => e.kind === 'planks'), width = Diversion.at(site.plan.rows, site.plan.run).width;
            expect(planks.length * Diversion.RULE.plankM).toBeGreaterThan(width - Diversion.RULE.plankM / 2);
            // the works stand behind the planks
            expect(shown.some(e => e.kind === 'digger')).toBe(true);
        }
    });

    test('face the rider, and the arrow\'s point is on the side the ride turns to', () => {
        const faces = Diversion.faces();
        for (const site of closed) {
            const e = arrow(site), { into, turn } = Diversion.bend(env.route, site.s);
            expect(Math.cos(e.yaw - into)).toBeGreaterThan(0.99);
            // (the point is the plate's corner at half its height; the element's +x is the rider's left)
            const tip = faces[e.kind].flatMap(([corners]) => corners).find(p => Math.abs(p[1] - 1.36) < 1e-6);
            expect(Math.sign(tip[0])).toBe(Math.sign(turn));
        }
    });

    test('stop a bike: the barrier falls, and the sign and the plant do not', () => {
        for (const site of closed) {
            const near = env.roadworks.nearElements(arrow(site).x, arrow(site).z);
            expect(near).toContain(arrow(site));
            expect(near.every(e => !e.hidden || !site.elements.includes(e))).toBe(true);
            expect(arrow(site).role).toBe('heavy');
        }
    });

    // (the owner: "the road should run into the roadworks", "temporary (yellow??) markings to show the route around")
    test('have the closed road\'s white lines run on into the works, and the ride\'s own round the corner temporary', () => {
        for (const site of closed) {
            const mouth = Diversion.mouth(site.plan), box = site.lines.geometry.getAttribute('position'), from = Diversion.corner(env.route, site.s).from, start = env.route.sample(from, {});
            let first = Infinity, past = 0;
            for (let i = 0; i < box.count; i++) {
                const x = box.getX(i), z = box.getZ(i);
                expect(Number.isFinite(box.getY(i))).toBe(true);
                first = Math.min(first, Math.hypot(x - start.x, z - start.z));
                past = Math.max(past, Math.hypot(x - mouth.x, z - mouth.z) * (site.plan.rows.some(q => q.run > site.plan.run && Math.hypot(q.x - x, q.z - z) < q.width / 2 + 0.5) ? 1 : 0));
            }
            // from the ride's own centre line to where the closed road's own paint starts again
            expect(first).toBeLessThan(0.5);
            expect(past).toBeGreaterThan(mouth.radius - 0.5);
            const marks = Diversion.markings(env.roadworks, [site], site.x, site.z);
            expect(marks.from).toBeLessThan(site.s);
            expect(marks.to).toBeGreaterThan(site.s);
        }
    });
});
