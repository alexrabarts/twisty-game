/**
 * @jest-environment node
 */
// The quality ladder (js/quality.js): one table of graphics levels, stepped by the frame time. Held here:
//   - every level is a valid set of settings, and a lower level never has more of a setting than a higher one
//   - the full level is the game as it was drawn before the ladder; the levels over it add only effects (effectMs)
//   - under a slow frame-time trace the ladder steps down, and under a fast one it steps back up, slower than down
//   - a noisy trace round the budget never makes it go up and down in a loop; a hitch or a hold never counts
//   - a fixed level holds whatever the frame time, and a release goes on from it
//   - a phone-like device starts below the top; a desktop starts at the top
import { describe, test, expect } from '@jest/globals';
import { gameMethods, loadScript } from '../helpers/load-game.js';

const { Quality, QualityLadder, Sharpness } = new Function(`${loadScript('quality.js')}\nreturn { Quality, QualityLadder, Sharpness };`)();
const R = Quality.RULES;
const TOP = Quality.LEVELS.length - 1;

// Feeds `seconds` of frames of `frameMs(t)` (t in ms from the trace's start) to a ladder; returns the time it ended
function ride(ladder, from, seconds, frameMs, workMs = () => null) {
    let t = from;
    const end = from + seconds * 1000;
    while (t < end) {
        const ms = frameMs(t);
        t += ms;
        ladder.sample(ms, workMs(t), t);
    }
    return t;
}

// A seeded generator, so a noisy trace is the same every run
function seeded(seed) {
    let s = seed;
    return () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

describe('the levels', () => {
    test('every level is a valid set of settings', () => {
        expect(Quality.LEVELS.length).toBeGreaterThanOrEqual(3);
        for (const level of Quality.LEVELS) expect(Quality.problems(level)).toEqual([]);
        expect(new Set(Quality.LEVELS.map(l => l.id)).size).toBe(Quality.LEVELS.length);
    });

    test('two samples a pixel do for four on a dense screen', () => {
        // (but for Ultra, a screen that is not dense, and WebGPU)
        const of = (id, ratio, gpu) => Quality.samplesOf(Quality.LEVELS.find(l => l.id === id), ratio, gpu);
        expect([of('full', 2), of('rich', 2), of('ultra', 2), of('full', 1), of('full', 2, true), of('high', 1.5), of('low', 1)]).toEqual([2, 2, 4, 4, 4, 4, 0]);
    });

    test('the check finds a bad level', () => {
        const bad = { ...Quality.LEVELS[TOP], shadowMap: 300, msaa: 3, bloom: 'yes', pixelRatio: 9, extra: 1 };
        expect(Quality.problems(bad).length).toBe(5);
    });

    test('a lower level never has more of a setting, and each step down gives something up', () => {
        const rank = value => (typeof value === 'boolean' ? Number(value) : value);
        for (let i = 1; i < Quality.LEVELS.length; i++) {
            const lower = Quality.LEVELS[i - 1], higher = Quality.LEVELS[i];
            let less = 0;
            for (const name of Object.keys(Quality.FIELDS)) {
                expect(rank(lower[name])).toBeLessThanOrEqual(rank(higher[name]));
                if (rank(lower[name]) < rank(higher[name])) less++;
            }
            expect(less).toBeGreaterThan(0);
        }
    });

    test('the full level is the game as drawn before the ladder, and the levels over it add only effects', () => {
        // Graphics.setupPost: 4 samples; Game.setupLighting: a 2048 map; Game.init: the pixel ratio capped at 2
        const full = Quality.index('full');
        const before = { pixelRatio: 2, shadowMap: 2048, msaa: 4, bloom: true, treeShare: 1 };
        expect(Quality.LEVELS[full]).toMatchObject(before);
        for (let i = full + 1; i <= TOP; i++) expect(Quality.LEVELS[i]).toMatchObject(before);
    });

    test('a level\'s window: a phone\'s levels keep the base window or less, and the probe\'s budget follows it', () => {
        // (the levels a phone or a tablet starts at, Quality.START: Low, Medium and High, and Lowest under them)
        for (const id of ['lowest', 'low', 'medium', 'high']) expect(Quality.LEVELS[Quality.index(id)].window).toBeLessThanOrEqual(436000);
        expect(Quality.budgetOf({ window: 436000 })).toBe(450000);
        for (const level of Quality.LEVELS) expect(Quality.budgetOf(level) * Quality.WINDOW_SHARE).toBeGreaterThanOrEqual(level.window);
    });

    test('a level\'s instances: 1 400 at the base window, the window\'s share of it to the next 100 over', () => {
        for (const id of ['lowest', 'low', 'medium', 'high']) expect(Quality.LEVELS[Quality.index(id)].instances).toBe(1400);
        for (const level of Quality.LEVELS) expect(level.instances).toBe(Math.ceil(1400 * level.window / 436000 / 100) * 100);
    });

    test('the far houses\' atlas: half its side at the levels a phone starts at (Low, Medium) and under them', () => {
        for (const id of ['lowest', 'low', 'medium']) expect(Quality.LEVELS[Quality.index(id)].farAtlas).toBe(512);
        for (const id of ['high', 'full', 'rich', 'ultra']) expect(Quality.LEVELS[Quality.index(id)].farAtlas).toBe(1024);
    });

    test('every start row names a level', () => {
        for (const row of Quality.START) expect(Quality.index(row.level)).toBeGreaterThanOrEqual(0);
    });
});

describe('the start level', () => {
    const phone = { touch: true, shortSide: 390, longSide: 844, dpr: 3, cores: 6, memory: null };
    const desktop = { touch: false, shortSide: 1080, longSide: 1920, dpr: 1, cores: 10, memory: 8 };

    test('a phone starts below the top, a small one lower still', () => {
        expect(Quality.startLevel(phone)).toBeLessThan(TOP);
        expect(Quality.startLevel({ ...phone, cores: 4 })).toBeLessThan(Quality.startLevel(phone));
        expect(Quality.startLevel({ ...phone, shortSide: 800 })).toBeLessThan(TOP);
    });

    test('a desktop starts at the top, a weak one below it', () => {
        expect(Quality.startLevel(desktop)).toBe(TOP);
        expect(Quality.startLevel({ ...desktop, cores: 2 })).toBeLessThan(TOP);
    });

    test('the device is read from a window', () => {
        const win = { navigator: { maxTouchPoints: 5, hardwareConcurrency: 6 }, screen: { width: 390, height: 844 }, devicePixelRatio: 3, innerWidth: 390, innerHeight: 844 };
        expect(Quality.device(win)).toEqual({ touch: true, shortSide: 390, longSide: 844, dpr: 3, cores: 6, memory: null });
        expect(Quality.startLevel(Quality.device(win))).toBeLessThan(TOP);
        const mouse = { navigator: { maxTouchPoints: 0, hardwareConcurrency: 12 }, screen: { width: 2560, height: 1440 }, devicePixelRatio: 2, matchMedia: () => ({ matches: false }) };
        expect(Quality.startLevel(Quality.device(mouse))).toBe(TOP);
    });
});

describe('the stepping', () => {
    const make = (start = TOP) => {
        const applied = [];
        const ladder = new QualityLadder({ start, now: 0, apply: (level, index, reason) => applied.push({ index, reason }) });
        return { ladder, applied };
    };

    test('the start level is applied at once', () => {
        const { ladder, applied } = make(2);
        expect(ladder.level).toBe(2);
        expect(applied).toEqual([{ index: 2, reason: 'start' }]);
    });

    test('a slow trace steps down to the bottom, a level at a time, each after a grace', () => {
        const { ladder } = make();
        ride(ladder, 0, 60, () => 30);
        expect(ladder.level).toBe(0);
        const gaps = ladder.changes.slice(1).map((c, i) => c.at - ladder.changes[i].at);
        for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(R.changeGraceMs + R.downWindows * R.windowMs - 50);
        expect(ladder.changes.every(c => c.to === c.from - 1)).toBe(true);
    });

    test('the first step down comes within a few seconds', () => {
        const { ladder } = make();
        ride(ladder, 0, (R.changeGraceMs + (R.downWindows + 1) * R.windowMs) / 1000, () => 28);
        expect(ladder.level).toBe(TOP - 1);
    });

    test('a frame time at the budget holds the level, and a fast one with headroom steps back up', () => {
        const { ladder } = make();
        const t = ride(ladder, 0, 20, () => 30);
        const low = ladder.level;
        expect(low).toBeLessThan(TOP);
        // At the screen's rate with the work well under the budget
        ride(ladder, t, 120, () => 1000 / 60, () => 6);
        expect(ladder.level).toBe(TOP);
        // Up is slower than down: each step up waited its windows of headroom after the change before it
        const ups = ladder.changes.filter(c => c.to > c.from);
        expect(ups.length).toBe(TOP - Math.min(low, ...ladder.changes.map(c => c.to)));
        for (const up of ups) {
            const before = ladder.changes[ladder.changes.indexOf(up) - 1];
            expect(up.at - before.at).toBeGreaterThanOrEqual(R.changeGraceMs + R.upWindows * R.windowMs - 50);
        }
    });

    test('no headroom in the work, no step up', () => {
        const { ladder } = make();
        const t = ride(ladder, 0, 20, () => 30);
        expect(ladder.level).toBeLessThan(TOP);
        const before = ladder.changes.length;
        ride(ladder, t, 120, () => 1000 / 60, () => 15);
        expect(ladder.changes.slice(before).filter(c => c.to > c.from)).toEqual([]);
    });

    test('a noisy trace round the step-down line never goes up and down in a loop', () => {
        const random = seeded(7);
        const { ladder } = make();
        // Frames scattered round 16 to 24 ms with hitches: a phone at the edge of its budget for ten minutes
        ride(ladder, 0, 600, () => (random() < 0.02 ? 40 + random() * 40 : 16 + random() * 8), () => 8 + random() * 4);
        const flips = ladder.changes.filter((c, i) => i > 0 && Math.sign(c.to - c.from) !== Math.sign(ladder.changes[i - 1].to - ladder.changes[i - 1].from));
        expect(flips.length).toBeLessThanOrEqual(4);
        expect(ladder.changes.length).toBeLessThanOrEqual(8);
    });

    // A 60 Hz screen shows a frame for one refresh or two: `fps` is the share of each
    const screen60 = (fps) => { let owed = 0; return () => { owed += 60 / fps; const n = Math.floor(owed + 1e-9); owed -= n; return n * 1000 / 60; }; };

    test.each([[60, 0], [50, 0], [45, 0], [42, 0], [36, 1], [30, 1]])('on a 60 Hz screen %i frames a second: the level goes down only under 40', (fps, down) => {
        const { ladder } = make();
        ride(ladder, 0, 20, screen60(fps), () => 12);
        expect(ladder.level < TOP ? 1 : 0).toBe(down);
    });

    test('a steady 40 on a 120 Hz screen holds', () => {
        const { ladder } = make();
        const random = seeded(5);
        ride(ladder, 0, 60, () => 25 + 0.4 * (random() - 0.5), () => 12);
        expect(ladder.level).toBe(TOP);
    });

    test('a ride that is heavy for 30 s in every 90 settles instead of changing at each village', () => {
        const { ladder } = make();
        let t = 0;
        // (a level is 5 ms of a frame: the top is too slow in a village, the one under it is not)
        const frame = () => (t % 90000 < 30000 && ladder.level === TOP ? 31 : 1000 / 60);
        while (t < 900000) { const f = frame(); ladder.sample(f, 6, t += f); }
        // Fifteen minutes, ten villages: ten downs and ten ups under the old rules
        expect(ladder.changes.length).toBeLessThanOrEqual(8);
        // The sharper level is tried again more and more seldom
        const ups = ladder.changes.filter(c => c.to > c.from).map(c => c.at);
        for (let i = 2; i < ups.length; i++) expect(ups[i] - ups[i - 1]).toBeGreaterThan(ups[i - 1] - ups[i - 2]);
    });

    test('a level just too slow for the device is not tried again and again', () => {
        // The device holds 60 frames a second at level 1 and below, and 40 at level 2 and above
        const { ladder } = make(0);
        const frame = () => (ladder.level >= 2 ? 25 : 1000 / 60);
        ride(ladder, 0, 900, frame, () => 6);
        const toTwo = ladder.changes.filter(c => c.to === 2).length;
        // Tried once, then blocked for a minute, two, four, eight: four tries in fifteen minutes at the most
        expect(toTwo).toBeGreaterThan(0);
        expect(toTwo).toBeLessThanOrEqual(4);
        expect(ladder.level).toBeLessThanOrEqual(2);
    });

    test('a hitch (a tile load, a shader compile) never steps down', () => {
        const { ladder } = make();
        let k = 0;
        // A 16.7 ms ride with a 150 ms frame every two seconds
        ride(ladder, 0, 120, () => (k++ % 120 === 0 ? 150 : 1000 / 60), () => 6);
        expect(ladder.level).toBe(TOP);
    });

    test.each([
        ['regular tile work', i => 33, i => i % 25 ? 0 : 9],
        ['recurring stalls', i => i % 30 ? 33 : 130, () => 0],
        ['a sustained frame time over the hitch limit', () => 120, () => 0]
    ])('a slow phone steps down despite %s', (_, frame, build) => {
        const { ladder, applied } = make(Quality.index('medium'));
        const stats = { frameBuildMs: 0 };
        const game = { quality: ladder, renderer: {}, environment: { streamer: { stats } },
            graphics: {}, adaptGraceUntil: 4000, showQuality() {}, stepFade() {}, keepLevel() {} };
        const { adaptResolution } = gameMethods(['adaptResolution'], game, { Quality });
        for (let i = 0, t = 0; t < 18000; i++) {
            game.graphics.renderedAt = t + 22;
            stats.frameBuildMs = build(i);
            t += frame(i);
            adaptResolution(t);
        }
        expect(applied.map(a => a.index)).toEqual([2, 1, 0]);
        expect(ladder.changes[0].at).toBeGreaterThanOrEqual(game.adaptGraceUntil + R.downWindows * R.windowMs);
    });

    test('isolated tile builds on a smooth ride never cause a downgrade or a speculative upgrade', () => {
        const { ladder } = make(Quality.index('medium'));
        for (let i = 0, t = 0; t < 30000; i++) {
            const building = i % 60 === 0;
            const frame = building ? 50 : 1000 / 60;
            t += frame;
            ladder.sample(frame, 7, t, building ? 9 : 0);
        }
        expect(ladder.changes).toEqual([]);
    });

    test('a hold keeps the ladder still', () => {
        const { ladder } = make();
        let t = 0;
        for (let i = 0; i < 30; i++) {
            ladder.hold(t, 1000);
            t = ride(ladder, t, 0.9, () => 40);
        }
        expect(ladder.level).toBe(TOP);
    });

    test('a fixed level holds whatever the frame time, and a release goes on from it', () => {
        const { ladder, applied } = make();
        ladder.fix(1, 0);
        expect(ladder.level).toBe(1);
        expect(ladder.isFixed).toBe(true);
        expect(applied.at(-1)).toEqual({ index: 1, reason: 'fixed' });
        let t = ride(ladder, 0, 60, () => 40);
        expect(ladder.level).toBe(1);
        t = ride(ladder, t, 60, () => 1000 / 60, () => 5);
        expect(ladder.level).toBe(1);
        expect(ladder.release(t)).toBe(1);
        expect(ladder.isFixed).toBe(false);
        ride(ladder, t, 30, () => 40);
        expect(ladder.level).toBe(0);
        expect(() => ladder.fix(99)).toThrow();
        expect(ladder.fix('full')).toBe(Quality.index('full'));
    });

    test('the HUD text says the level and who chose it', () => {
        expect(Quality.describe(TOP, false)).toBe(`Q${TOP} ${Quality.LEVELS[TOP].label} (auto)`);
        expect(Quality.describe(0, true)).toBe(`Q0 ${Quality.LEVELS[0].label} (fixed)`);
    });
});

describe('what a ride on WebGPU changes', () => {
    const pixels = level => { const rest = { ...level }; for (const key of [...Quality.DEAR, 'id', 'label']) delete rest[key]; delete rest.dearMs; return rest; };

    test('a step by the frame time keeps every setting that needs new shaders, but for one drop at the bottom', () => {
        let held = Quality.dearLevel(undefined, TOP, 'start');
        const drops = [];
        // Down the whole ladder, up it and down again
        const ride = [...Array(TOP).keys()].reverse().concat([...Array(TOP).keys()].map(i => i + 1), [...Array(TOP).keys()].reverse());
        let last = TOP;
        for (const index of ride) {
            const next = Quality.dearLevel(held, index, index < last ? 'down' : 'up');
            if (next !== held) drops.push([held, next, index]);
            held = next;
            last = index;
            const drawn = Quality.withDear(index, held);
            for (const key of Quality.DEAR) expect(drawn[key]).toBe(Quality.LEVELS[held][key]);
            expect(drawn.dearMs).toBe(Quality.LEVELS[held].effectMs);
            expect(drawn.effectMs).toBe(Quality.LEVELS[index].effectMs);
            expect(pixels(drawn)).toEqual(pixels(Quality.LEVELS[index]));
            const { dearMs, ...settings } = drawn;
            expect(Quality.problems(settings)).toEqual([]);
        }
        expect(drops).toEqual([[TOP, Quality.DEAR_TO, Quality.DEAR_UNDER]]);
    });

    test("a rider's own choice and a new ride take the level whole", () => {
        for (const reason of ['fixed', 'start']) for (let index = 0; index <= TOP; index++) expect(Quality.dearLevel(2, index, reason)).toBe(index);
    });

    test('a ride that starts under the drop is never raised', () => {
        expect(Quality.dearLevel(0, 3, 'up')).toBe(0);
        expect(Quality.dearLevel(1, 0, 'down')).toBe(1);
    });
});

// The share of the pixels a frame is drawn at (Sharpness), on devices made of numbers: a frame takes the longer of the
// processor's work and the card's (`gpuMs` at a share of 1, by the pixels), and the screen shows it at the next 60th
describe('the sharpness', () => {
    const S = Quality.SHARPNESS;

    function device({ cpuMs = 5, gpuMs, noise = 0, floor = S.floorShare, level = 'medium', seconds = 60 }) {
        const sharp = new Sharpness(), random = seeded(3), shares = [], applied = [];
        const ladder = new QualityLadder({ start: Quality.index(level), apply: (l, index) => applied.push(index), now: 0 });
        sharp.setRange(floor, 1);
        let t = 0, late = 0, frames = 0;
        while (t < seconds * 1000) {
            const gpu = (typeof gpuMs === 'function' ? gpuMs(t, ladder.level) : gpuMs) * (0.25 + 0.75 * sharp.share ** 2) * (1 + noise * (random() - 0.5));
            const cpu = typeof cpuMs === 'function' ? cpuMs(ladder.level) : cpuMs;
            const frame = Math.max(1, Math.ceil(Math.max(cpu, gpu) / R.budgetMs - 1e-6)) * R.budgetMs;
            t += frame;
            if (sharp.sample(frame, cpu, t)) shares.push({ t, share: sharp.share });
            ladder.sample(frame, cpu, t, 0, sharp);
            if (t > seconds * 500) { frames++; late += frame > R.downMs; }
        }
        return { sharp, ladder, shares, applied, late: late / frames };
    }

    test('a card a little too slow gives up sharpness within two seconds, and no level', () => {
        const { sharp, ladder, shares, late } = device({ gpuMs: 21 });
        expect(shares[0].t).toBeLessThan(600);
        expect(sharp.share).toBeLessThan(0.9);
        expect(sharp.share).toBeGreaterThan(S.floorShare);
        expect(ladder.changes).toEqual([]);
        expect(late).toBeLessThan(0.05);
    });

    test('a heavy stretch of a ride is over: the sharpness comes back in small steps', () => {
        const { sharp, ladder, shares } = device({ gpuMs: t => (t > 5000 && t < 15000 ? 21 : 12), seconds: 60 });
        expect(Math.min(...shares.map(s => s.share))).toBeLessThan(0.9);
        expect(sharp.share).toBe(1);
        expect(ladder.level).toBeGreaterThanOrEqual(Quality.index('medium'));
        for (let i = 1; i < shares.length; i++) expect(shares[i].share / shares[i - 1].share).toBeLessThanOrEqual(S.up + 1e-9);
    });

    test('it settles: a share that failed is tried again more and more seldom', () => {
        const { shares } = device({ gpuMs: 21, noise: 0.05, seconds: 240 });
        const at = (from, to) => shares.filter(s => s.t >= from && s.t < to).length;
        expect(at(120000, 240000)).toBeLessThanOrEqual(16);
    });

    test('a slow processor keeps its sharpness and goes down the ladder instead', () => {
        const { sharp, ladder } = device({ cpuMs: level => 12 + level * 4, gpuMs: 8 });
        expect(sharp.share).toBe(1);
        expect(ladder.level).toBeLessThan(Quality.index('medium'));
    });

    test('a frame slow for a cause that is not the pixels gets its sharpness back', () => {
        // (a screen held at 30 Hz, a card slow on its triangles: the work is small and fewer pixels do not help)
        const sharp = new Sharpness();
        sharp.setRange(S.floorShare, 1);
        let t = 0, least = 1;
        while (t < 8000) {
            t += 100 / 3;
            sharp.sample(100 / 3, 6, t);
            least = Math.min(least, sharp.share);
        }
        expect(least).toBeLessThan(0.9);
        expect(sharp.share).toBe(1);
        expect(sharp.spent(t)).toBe(true);
    });

    test('a card far too slow gives up the sharpness first and then the levels', () => {
        const { sharp, ladder } = device({ gpuMs: (t, level) => 26 + level * 10, level: 'high' });
        expect(sharp.share).toBeLessThan(0.9);
        expect(ladder.level).toBeLessThan(Quality.index('high'));
    });

    test('frames of 120 ms, one after the other, still take it to its end', () => {
        const sharp = new Sharpness();
        sharp.setRange(S.floorShare, 1);
        let t = 0;
        while (t < 6000) sharp.sample(120, 20, t += 120);
        expect(sharp.spent(t)).toBe(true);
    });

    test('one hitch takes nothing off', () => {
        const sharp = new Sharpness();
        sharp.setRange(S.floorShare, 1);
        let t = 0, k = 0;
        while (t < 60000) {
            const frame = k++ % 120 === 0 ? 150 : R.budgetMs;
            sharp.sample(frame, 6, t += frame);
        }
        expect(sharp.share).toBe(1);
    });
});

// Game.setSharpness and the fades: what a change of level does to the picture
describe('a change of level', () => {
    function game(ratio = 1.5) {
        let canvas = ratio;
        const self = { quality: { isFixed: false }, graphics: { bloomOn: true }, directionalLight: { shadow: { intensity: 1 } }, distantLight: { shadow: { intensity: 1 } },
            renderer: { shadowMap: { enabled: true }, getPixelRatio: () => canvas, setPixelRatio: v => { canvas = v; } } };
        const methods = gameMethods(['setSharpness', 'fadeLook', 'fadeOut', 'stepFade', 'writeFade'], self, { Quality, Sharpness, window: { devicePixelRatio: 3 } });
        return Object.assign(self, methods, { drawn: () => canvas * self.graphics.sharpness });
    }
    const level = id => Quality.LEVELS[Quality.index(id)];

    test('a level down goes on at the pixels there were, on the same canvas', () => {
        const g = game();
        g.setSharpness(level('high'), 'start');
        g.sharp.share = 0.75;
        g.setSharpness(level('medium'), 'down');
        expect(g.renderer.getPixelRatio()).toBe(1.5);
        expect(g.drawn()).toBeCloseTo(1.125, 6);
        expect(g.sharp.ceiling * 1.5).toBeCloseTo(1.25, 6);
    });

    test('a level up that is sharper than the canvas makes it larger, and the picture climbs from where it was', () => {
        const g = game(1.25);
        g.setSharpness(level('medium'), 'start');
        g.setSharpness(level('high'), 'up');
        expect(g.renderer.getPixelRatio()).toBe(1.5);
        expect(g.drawn()).toBeCloseTo(1.25, 6);
        expect(g.sharp.full).toBe(false);
    });

    test('a level a rider fixes is drawn whole', () => {
        const g = game();
        g.setSharpness(level('high'), 'start');
        g.sharp.share = 0.7;
        g.quality.isFixed = true;
        g.setSharpness(level('full'), 'fixed');
        expect(g.drawn()).toBe(2);
    });

    test('the shadows go over half a second before the level without them is in force, and come in over one with them', () => {
        const g = game();
        let put = 0;
        g.fadeOut(level('low'), () => put++);
        const seen = [];
        for (let i = 0; i < 40 && !put; i++) { g.stepFade(1 / 60); seen.push(g.directionalLight.shadow.intensity); }
        expect(put).toBe(1);
        expect(seen.length).toBeGreaterThanOrEqual(29);
        expect(seen[seen.length - 1]).toBe(0);
        for (let i = 1; i < seen.length; i++) expect(seen[i - 1] - seen[i]).toBeLessThan(0.05);
        g.fadeLook(true, false);
        expect(g.distantLight.shadow.intensity).toBe(0);
        for (let i = 0; i < 40; i++) g.stepFade(1 / 60);
        expect(g.directionalLight.shadow.intensity).toBe(1);
    });
});

describe('the level kept for the next page', () => {
    const store = () => { const kept = new Map(); return { getItem: k => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, v) }; };
    test('is where that renderer starts again, on a screen of about the same pixels', () => {
        const s = store(), high = Quality.index('high'), top = Quality.LEVELS.length - 1;
        expect(Quality.recall(s, 'gpu', 5e6, top)).toBe(top);
        Quality.keep(s, 'gpu', 5e6, high);
        expect(Quality.recall(s, 'gpu', 5e6, top)).toBe(high);
        expect(Quality.recall(s, 'gpu', 4e6, top)).toBe(high);
        expect(Quality.recall(s, 'gpu', 2e6, top)).toBe(top);
        expect(Quality.recall(s, 'gl', 5e6, top)).toBe(top);
        Quality.keep(s, 'gl', 5e6, 2);
        expect(Quality.recall(s, 'gpu', 5e6, top)).toBe(high);
        expect(Quality.recall(s, 'gl', 5e6, top)).toBe(2);
    });
    test('a store that is broken or missing gives the device its own start level', () => {
        const quiet = console.warn; console.warn = () => {};
        try {
            expect(Quality.recall({ getItem: () => '{' }, 'gl', 5e6, 3)).toBe(3);
            expect(Quality.recall({ getItem: () => 'null' }, 'gl', 5e6, 3)).toBe(3);
            expect(Quality.recall(null, 'gl', 5e6, 3)).toBe(3);
            expect(() => Quality.keep(null, 'gl', 5e6, 3)).not.toThrow();
        } finally { console.warn = quiet; }
    });
});
