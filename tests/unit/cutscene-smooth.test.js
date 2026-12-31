// The bike the game rides at a leg's end rides smoothly (the owner, 2026-12-31: "the bike is wobbly when the game takes
// over for the cut scenes"): its lean goes over and back no more often than its way does, whatever lean, place and
// heading it is taken over with, and it still ends on its place
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';

const DEG = 180 / Math.PI;
let EndShot, game;
beforeAll(() => {
    game = loadGame(undefined, []);
    EndShot = new Function('THREE', 'Vehicle', 'WorldPhysics', 'CHARACTERS', `${loadScript('world/endshot.js')}\n${loadScript('world/lanepilot.js')}\nreturn EndShot;`)(game.THREE, game.Vehicle, game.WorldPhysics, game.CHARACTERS);
});

// A road 7 m wide through straights and bends ([metres, radius: + to the left, 0 straight]), with the ride's sample(s)
function road(parts) {
    const rows = [{ x: 0, z: 0, heading: 0.3 }];
    for (const [metres, radius] of parts) {
        for (let d = 0; d < metres; d += 0.5) {
            const a = rows[rows.length - 1], heading = a.heading + (radius ? 0.5 / radius : 0);
            rows.push({ x: a.x + Math.sin((a.heading + heading) / 2) * 0.5, z: a.z + Math.cos((a.heading + heading) / 2) * 0.5, heading });
        }
    }
    const length = (rows.length - 1) * 0.5;
    return {
        length,
        sample(s, out) {
            const f = Math.max(0, Math.min(rows.length - 1.001, s * 2)), i = Math.floor(f), u = f - i, a = rows[i], b = rows[i + 1];
            return Object.assign(out, { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, y: 0, heading: a.heading + (b.heading - a.heading) * u, width: 7 });
        }
    };
}

const ROADS = {
    straight: [[90, 0]],
    bend: [[20, 0], [60, 40], [20, 0]],
    'into a lot': [[40, 0], [8, 6], [25, 0], [6, -5], [12, 0]],
    'round a block': [[25, 0], [7, 5], [20, 0], [7, 5], [20, 0], [7, 5], [15, 0]]
};
const ENTRIES = {
    'on its lane': { lane: 0, yaw: 0, lean: 0, speed: 18 },
    'leaned left': { lane: 0.8, yaw: 0.04, lean: -0.25, speed: 18 },
    'leaned right': { lane: -0.6, yaw: -0.04, lean: 0.25, speed: 20 },
    'over the middle': { lane: 2.5, yaw: -0.05, lean: 0.1, speed: 16 },
    slow: { lane: 0, yaw: 0, lean: 0, speed: 9 }
};

// How often a run of values goes over and back by more than `least`
function reversals(values, least) {
    let count = 0, side = 0, end = values[0];
    for (const v of values) {
        if ((side >= 0 && v > end) || (side <= 0 && v < end)) { side = v > end ? 1 : -1; end = v; } else if (Math.abs(v - end) > least) { count++; side = -side; end = v; }
    }
    return count;
}

function ride(parts, entry) {
    const route = road(parts), stop = { s: route.length, path: [] };
    const p = route.sample(0, {}), lane = -p.width / 4 + entry.lane, yaw = p.heading + entry.yaw;
    const from = { x: p.x + lane * Math.cos(p.heading), z: p.z - lane * Math.sin(p.heading), yaw };
    const way = EndShot.smoothWay(EndShot.roadPart(stop, route, 0, from));
    const snaps = EndShot.snaps.length;
    const out = EndShot.rideByPhysics([{ way, v0: entry.speed, cruise: EndShot.TUNING.fastMs, h0: yaw, lean0: entry.lean }], game.WorldPhysics);
    const S = EndShot.STRIDE, t = out.tracks[0], n = t.length / S, lean = [];
    let offM = 0, sum = 0;
    for (let i = 0; i < n; i++) {
        lean.push(t[i * S + 4] * DEG);
        const at = EndShot.wayAt(way, t[i * S + 5], {});
        offM = Math.max(offM, Math.hypot(at.x - t[i * S], at.z - t[i * S + 1]));
        if (i) sum += ((lean[i] - lean[i - 1]) * 60) ** 2;
    }
    return { way, lean, offM, rate: Math.sqrt(sum / n), snaps: EndShot.snaps.length - snaps, trips: out.trips, late: out.late, end: Math.hypot(t[(n - 1) * S] - way.x[way.n - 1], t[(n - 1) * S + 1] - way.z[way.n - 1]) };
}

describe('the bike the game takes over rides smoothly', () => {
    // (each bend is one lean over and one back, twice at walking pace where the handlebar takes over in it, and the way over
    // to the lane adds up to three. Before, a way round a block went over and back 23 to 27 times)
    for (const [name, parts] of Object.entries(ROADS)) {
        for (const [how, entry] of Object.entries(ENTRIES)) {
            test(`${name}, ${how}`, () => {
                const r = ride(parts, entry), bends = parts.filter(([, radius]) => radius).length;
                expect(reversals(r.lean, 1.5)).toBeLessThanOrEqual(3 + 4 * bends);
                expect(r.rate).toBeLessThan(30);
                expect(r.offM).toBeLessThan(1.2);
                expect([r.snaps, r.trips, r.late]).toEqual([0, 0, 0]);
                expect(r.end).toBeLessThan(0.3);
            });
        }
    }

    test('the way over to the lane follows the road round a bend, with no corner in it', () => {
        const route = road([[80, 40]]), p = route.sample(0, {}), lane = -1.75 + 1.5;
        const way = EndShot.smoothWay(EndShot.roadPart({ s: 80, path: [] }, route, 0, { x: p.x + lane * Math.cos(p.heading), z: p.z - lane * Math.sin(p.heading), yaw: p.heading }));
        let most = 0;
        for (let i = 0; i < way.n; i++) most = Math.max(most, Math.abs(way.k[i]));
        expect(most).toBeLessThan(0.1);
    });
});
