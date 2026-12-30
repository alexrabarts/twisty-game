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
        for (const speed of [0.5, 1.5, 4.2]) {
            const stride = OnFoot.stride(speed), turns = OnFoot.turnsPerS(speed), dt = 1e-3;
            for (const u of [0.05, 0.25, 0.45]) {
                const a = OnFoot.foot(u, stride, 0.1), b = OnFoot.foot(u + turns * dt, stride, 0.1);
                expect((b.ahead - a.ahead) / dt).toBeCloseTo(-speed, 4);
                expect(a.up).toBe(0);
            }
            expect(OnFoot.foot(0.75, stride, 0.1).up).toBeCloseTo(0.1);
            expect(OnFoot.foot(0.999999, stride, 0.1).ahead).toBeCloseTo(OnFoot.foot(0, stride, 0.1).ahead, 3);
        }
    });
});
