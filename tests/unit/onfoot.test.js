import { loadScript, realThree } from '../helpers/load-game.js';

// Off the bike and on foot (js/world/onfoot.js): the walk, the feet
const { OnFoot } = new Function('THREE', `${loadScript('world/onfoot.js')}\nreturn { OnFoot };`)(realThree);

const still = { ahead: 0, side: 0, turn: 0, tilt: 0, run: false };
const ahead = { ...still, ahead: 1 };
const walkFor = (w, s, c, view = 0, dt = 1 / 60) => { for (let t = 0; t < s; t += dt) w.step(dt, c, view); };
const field = (ground = () => 0, blocked = () => null) => ({ ground, blocked });

describe('the walk', () => {
    test('he goes where the stick points from the camera, at a walk and at a run, and stops when it is let go', () => {
        const w = new OnFoot({ x: 0, z: 0, heading: 0 }, field());
        walkFor(w, 4, ahead, Math.PI / 2);
        expect(w.x).toBeGreaterThan(4.5);
        expect(Math.abs(w.z)).toBeLessThan(0.6);
        expect(w.speed).toBeCloseTo(OnFoot.WALK.walkMs, 1);
        walkFor(w, 2, { ...ahead, run: true }, Math.PI / 2);
        expect(w.speed).toBeCloseTo(OnFoot.WALK.runMs, 1);
        walkFor(w, 1.5, still);
        expect(w.speed).toBe(0);
    });

    test('the right of the stick is the right of the camera', () => {
        // (a heading of 0 looks along +z, whose right is -x)
        const w = new OnFoot({ x: 0, z: 0, heading: 0 }, field());
        walkFor(w, 2, { ...still, side: 1 });
        expect(w.x).toBeLessThan(-2);
    });

    test('a wall holds him, and he goes on along it', () => {
        const wall = (a, b, r) => (b.z > 3 - r ? 'a wall' : null);
        const w = new OnFoot({ x: 0, z: 0, heading: 0 }, field(() => 0, wall));
        walkFor(w, 6, ahead);
        expect(w.z).toBeLessThanOrEqual(3 - OnFoot.WALK.radiusM);
        expect(w.stop).toBe('a wall');
        const x = w.x;
        walkFor(w, 4, { ...ahead, side: 1 });
        expect(w.x).toBeLessThan(x - 2);
    });

    test('he who starts in a wall walks out of it', () => {
        const w = new OnFoot({ x: 0, z: 0, heading: 0 }, field(() => 0, (a, b) => (b.z < 0.4 ? 'a wall' : null)));
        walkFor(w, 2, ahead);
        expect(w.z).toBeGreaterThan(1);
    });

    test('a hill is climbed, a cliff is not, up or down, nor land that is not there', () => {
        const at = slope => { const w = new OnFoot({ x: 0, z: 0, heading: 0 }, field((x, z) => Math.max(0, z - 2) * slope)); walkFor(w, 5, ahead); return w; };
        expect(at(0.7).z).toBeGreaterThan(5);
        expect(at(3).z).toBeLessThan(2.6);
        expect(at(-3).z).toBeLessThan(2.8);
        const edge = new OnFoot({ x: 0, z: 0, heading: 0 }, field((x, z) => (z > 2 ? NaN : 0)));
        walkFor(edge, 5, ahead);
        expect(edge.z).toBeLessThanOrEqual(2);
    });

    test('he goes no further than the reach from the bike, and can come back', () => {
        const w = new OnFoot({ x: 0, z: OnFoot.WALK.reachM - 1, heading: 0 }, field(), { x: 0, z: 0 });
        walkFor(w, 4, ahead);
        expect(w.z).toBeLessThanOrEqual(OnFoot.WALK.reachM + 0.1);
        expect(w.stop).toBe('far');
        walkFor(w, 4, ahead, Math.PI);
        expect(w.z).toBeLessThan(OnFoot.WALK.reachM - 2);
    });

    test('a foot on the ground does not slide: it goes back under him as fast as he goes on', () => {
        for (const speed of [0.5, 1.5, 2.4, 4.2]) {
            const g = OnFoot.gait(speed), turns = OnFoot.turnsPerS(speed), dt = 1e-3;
            for (const q of [0.05, 0.45, 0.9]) {
                const u = q * g.duty, a = OnFoot.foot(u, g), b = OnFoot.foot(u + turns * dt, g);
                expect((b.ahead - a.ahead) / dt).toBeCloseTo(-speed, 4);
                expect(a.up).toBe(0);
            }
        }
    });

    test('a foot leaves the ground and lands on it with no jump in place or pitch, and no part of the boot goes under', () => {
        const boot = { heel: 0.05, toe: 0.13, high: 0.1 };
        for (const speed of [0.5, 1.5, 2.4, 4.2]) {
            const g = OnFoot.gait(speed), e = 1e-6;
            for (const u of [0, g.duty]) {
                const a = OnFoot.foot((u - e + 1) % 1, g), b = OnFoot.foot(u + e, g);
                for (const key of ['ahead', 'up', 'pitch']) expect(Math.abs(a[key] - b[key])).toBeLessThan(1e-3);
            }
            for (let u = 0; u < 1; u += 0.01) {
                const f = OnFoot.foot(u, g), a = OnFoot.ankle(f.pitch, boot), c = Math.cos(f.pitch), n = Math.sin(f.pitch);
                expect(f.up).toBeGreaterThanOrEqual(0);
                // the heel and the ball of the foot, from the ankle
                for (const along of [-boot.heel, boot.toe]) expect(a.up + f.up - boot.high * c + along * n).toBeGreaterThan(-1e-9);
            }
        }
    });

    test('at a walk one foot is always on the ground, at a run neither is for a part of each step', () => {
        const both = speed => { const g = OnFoot.gait(speed); let air = 0; for (let u = 0; u < 1; u += 0.01) if (u >= g.duty && (u + 0.5) % 1 >= g.duty) air++; return air; };
        expect(both(1.5)).toBe(0);
        expect(both(4.2)).toBeGreaterThan(20);
    });

    test('the hips are never higher than the leg on the ground reaches', () => {
        const boot = { heel: 0.05, toe: 0.13, high: 0.1 };
        for (const speed of [0.3, 1, 1.5, 3, 4.2]) {
            const g = OnFoot.gait(speed), hips = OnFoot.hipHeight(g, 0.83, boot);
            for (let q = 0; q <= 1; q += 0.02) {
                const u = q * g.duty, f = OnFoot.foot(u, g), a = OnFoot.ankle(f.pitch, boot);
                expect(Math.hypot(f.ahead + a.on, hips + OnFoot.bob(u, g) - a.up)).toBeLessThan(0.84);
            }
        }
    });
});

// The owner: "stop the player from being able to walk on water"
describe('the water', () => {
    const { OnFootSession, WorldData, Streams } = new Function('THREE', `${['world/data.js', 'world/streams.js', 'world/onfoot.js'].map(loadScript).join('\n')}\nreturn { OnFootSession, WorldData, Streams };`)(realThree);
    // A lake over z = 40, a road across it at x = 100, and two streams along z at x = 20 (3 m wide) and x = 30 (1 m)
    const run = (x, w) => ({ n: 2, x: [x, x], z: [-30, 30], width: [w, w], slope: [0, 0] }), runs = [run(20, 3), run(30, 1)];
    const env = {
        ground: { tileZone: (x, z) => (z >= 40 ? WorldData.ZONE.water : WorldData.ZONE.terrain), kindAt: x => (Math.abs(x - 100) < 3 ? 'road' : 'runoff') },
        data: { streams: { runs, hash: Streams.hashOf(runs) } }, stopAreas: []
    };
    const world = { ground: () => 0, blocked: (a, b) => (OnFootSession.inWater(env, b.x, b.z) ? 'the water' : null) };

    test('holds him at the shore of a lake, and he can go back', () => {
        const w = new OnFoot({ x: 0, z: 25, heading: 0 }, world, { x: 0, z: 25 });
        walkFor(w, 20, ahead);
        expect(w.z).toBeGreaterThan(34);
        expect(w.z).toBeLessThan(37);
        expect(w.stop).toBe('the water');
        walkFor(w, 4, { ...ahead, ahead: -1 });
        expect(w.z).toBeLessThan(33);
    });

    test('holds him at a stream, not at a brook he steps over, nor on a bridge', () => {
        expect(OnFootSession.inWater(env, 20, 0)).toBe(true);
        expect(OnFootSession.inWater(env, 22, 0)).toBe(false);
        expect(OnFootSession.inWater(env, 30, 0)).toBe(false);
        expect(OnFootSession.inWater(env, 100, 60)).toBe(false);
        expect(OnFootSession.inWater(env, 110, 60)).toBe(true);
    });

    test('a deck the land does not know as road is dry where the road is drawn, and the water beside it is not', () => {
        const over = { ...env, ground: { ...env.ground, kindAt: () => 'runoff' }, route: { project: (x, z) => ({ index: 4, lateral: x - 100, width: 7, distance: Math.abs(x - 100) }) } };
        expect(OnFootSession.inWater(over, 100, 60)).toBe(false);
        expect(OnFootSession.inWater(over, 103, 60)).toBe(false);
        expect(OnFootSession.inWater(over, 106, 60)).toBe(true);
    });
});
