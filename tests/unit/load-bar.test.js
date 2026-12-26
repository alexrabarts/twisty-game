// The loading screen's bar (js/world/loadbar.js, WorldStreamer.settleShown). (the owner, 2026-12-26: "the road loading
// progress bar doesn't do a great job at actually showing progress")
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { jest } from '@jest/globals';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = file => readFileSync(join(root, 'js', 'world', file), 'utf8');
const { LoadBar, WorldStreamer } = new Function('WorldData', `${read('loadbar.js')}\n${read('streamer.js')}\nreturn { LoadBar, WorldStreamer };`)({ TILE_M: 256 });

describe('the bar', () => {
    test('its steps fill it once', () => {
        expect(LoadBar.STEPS.reduce((sum, step) => sum + step.share, 0)).toBeCloseTo(1, 9);
        expect(LoadBar.of('files', 0)).toBe(0);
        expect(LoadBar.of('finish', 1)).toBeCloseTo(1, 9);
        expect(() => LoadBar.of('nothing', 0)).toThrow('unknown load step');
    });

    test('says how far the load is in the fill, the figure and the value read out, and never goes back', () => {
        const bar = new LoadBar();
        expect(bar.bar.getAttribute('role')).toBe('progressbar');
        expect(bar.bar.getAttribute('aria-valuenow')).toBe('0');
        bar.at('build', 0.5);
        const percent = Math.round(LoadBar.of('build', 0.5) * 100);
        expect(bar.bar.getAttribute('aria-valuenow')).toBe(String(percent));
        expect(bar.line.textContent).toBe(`Building the road${percent}%`);
        expect(bar.fill.style.transform).toBe(`scaleX(${LoadBar.of('build', 0.5).toFixed(4)})`);
        bar.at('files', 1);
        bar.at('build', 0.2);
        expect(bar.bar.getAttribute('aria-valuenow')).toBe(String(percent));
        bar.at('finish', 1);
        expect(bar.share.textContent).toBe('100%');
    });

    test('a page out of sight, which draws no frames, still loads', async () => {
        const real = globalThis.requestAnimationFrame;
        globalThis.requestAnimationFrame = () => 0;
        try {
            await LoadBar.frame();
        } finally {
            globalThis.requestAnimationFrame = real;
        }
    });
});

describe('the land built behind it', () => {
    // A streamer whose loads and builds are the test's own: `builds` of [id, steps], put in the queue once the load is in
    const rig = (builds, late = 0) => {
        const streamer = Object.create(WorldStreamer.prototype), log = [];
        let clock = 0, landed = false;
        Object.assign(streamer, { queue: [], queued: new Set(), active: null, loading: new Set(), loads: new Set(), now: () => clock, stats: { maxStepMs: 0, maxStepByKind: {}, frameBuildMs: 0, maxFrameBuildMs: 0 } });
        const load = new Promise(resolve => setTimeout(resolve, late)).then(() => { landed = true; streamer.loads.delete(load); });
        streamer.loads.add(load);
        let asked = false;
        streamer.update = jest.fn(() => {
            if (!landed || asked) return;
            asked = true;
            builds.forEach(([id, steps], k) => streamer.enqueue(id, k, function* () {
                for (let i = 0; i < steps; i++) { clock += 10; yield; }
                log.push(id);
            }));
        });
        return { streamer, log };
    };
    const builds = [['tile:a', 3], ['road:0', 20], ['scenery:a', 40], ['side:1', 12]];

    test('is built in the same order as without the bar, and only once the loads are in', async () => {
        const shown = rig(builds, 20), plain = rig(builds, 20);
        await shown.streamer.settleShown({ x: 0, z: 0 }, 0, () => {}, async () => {}, 50);
        await plain.streamer.settle({ x: 0, z: 0 }, 0);
        expect(shown.log).toEqual(builds.map(([id]) => id));
        expect(shown.log).toEqual(plain.log);
        expect(shown.streamer.busy).toBe(false);
    });

    test('draws a frame after each slice, and the share goes up to the whole', async () => {
        const { streamer } = rig(builds), told = [];
        let frames = 0;
        await streamer.settleShown({ x: 0, z: 0 }, 0, (step, share) => told.push([step, share]), async () => { frames++; }, 50);
        const shares = told.filter(([step]) => step === 'build').map(([, share]) => share);
        expect(frames).toBe(shares.length);
        // 75 steps of 10 ms in slices of 50 ms
        expect(frames).toBeGreaterThanOrEqual(15);
        shares.forEach((share, i) => { expect(share).toBeGreaterThanOrEqual(i ? shares[i - 1] : 0); });
        expect(shares[shares.length - 1]).toBe(1);
        expect(told[0]).toEqual(['land', 0]);
    });

    test('a load that never comes is left to settle', async () => {
        const { streamer } = rig([]);
        streamer.loads.add(new Promise(() => {}));
        const waits = jest.spyOn(WorldStreamer, 'SHOWN_WAITS', 'get').mockReturnValue(2), wait = jest.spyOn(WorldStreamer, 'SETTLE_WAIT_MS', 'get').mockReturnValue(5);
        streamer.settle = jest.fn(async () => 7);
        expect(await streamer.settleShown({ x: 0, z: 0 }, 0, () => {}, async () => {}, 50)).toBe(7);
        waits.mockRestore(); wait.mockRestore();
    });
});
