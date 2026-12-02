/**
 * @jest-environment jsdom
 */
// The ghosts a ride races (js/world/ghost.js, GhostLineup and GhostPick): by default the leg record (LR, the board's
// fastest ghost on any bike) and the player's own best on this bike (PB), the PB fainter and once only; offline or on
// an empty board the PB alone; a choice in the picker wins over the default. And the gaps the split popup and the
// finish card show, from the ghosts' gate times.
import { describe, test, expect, beforeEach } from '@jest/globals';
import { loadScript } from '../helpers/load-game.js';
import { loadGhostTrace } from '../helpers/ghost.js';

const RaceTiming = new Function(`${loadScript('race.js')}\nreturn RaceTiming;`)();
const { GhostLineup, GhostPick, GhostRider } = new Function('RaceTiming', `${loadScript('world/ghost.js')}\nreturn { GhostLineup, GhostPick, GhostRider };`)(RaceTiming);

const trace = (timeMs, { bike = 'cb500', rider = 'tim', gates = [] } = {}) => ({ boardId: 'world-test-v1', timeMs, bike, rider, gates });
const RECORD = { trace: trace(252340, { bike: 'gs1250', rider: 'guy', gates: [60000, 130000] }), text: 'record-bytes', playerName: 'Alex R' };
const MINE = { trace: trace(255020, { gates: [61000, 129620] }), text: 'my-bytes' };

// The reads GhostLineup.resolve is given: the own best, and the board's ghosts by request (null where none answers)
function reads({ own = MINE, record = RECORD, onBike = null, row = null } = {}) {
    const asked = [];
    return {
        asked,
        bike: 'cb500',
        own: async () => own,
        board: async (which) => {
            asked.push(which);
            if (which.record) return record;
            if (which.bike) return onBike;
            if (which.entryId) return row;
            return null;
        }
    };
}

const roles = list => list.map(g => g.role);

describe('the default ghosts', () => {
    beforeEach(() => localStorage.clear());

    test('a player who has not chosen races the leg record and their own best', () => {
        expect(GhostPick.get('world-test-v1')).toBe('record-own');
    });

    test('online: the leg record first, labelled with its initials and time, then the own best', async () => {
        const io = reads();
        const list = await GhostLineup.resolve(GhostPick.get('world-test-v1'), io);
        expect(roles(list)).toEqual(['lr', 'pb']);
        expect(list.map(g => g.label)).toEqual(['LR AR 4:12.34', 'PB 4:15.02']);
        expect(io.asked).toEqual([{ record: true }]);
    });

    test('offline or on a board with no ghost: the own best alone', async () => {
        const list = await GhostLineup.resolve('record-own', reads({ record: null }));
        expect(roles(list)).toEqual(['pb']);
        expect(list[0].trace).toBe(MINE.trace);
    });

    test('an own best that is the leg record\'s run rides once, as the LR', async () => {
        const same = await GhostLineup.resolve('record-own', reads({ own: { trace: RECORD.trace, text: RECORD.text } }));
        expect(roles(same)).toEqual(['lr']);
        // (the same rider, bike and time to the millisecond is the same run, whatever the text)
        const copy = { trace: { ...RECORD.trace }, text: 'other-bytes' };
        expect(roles(await GhostLineup.resolve('record-own', reads({ own: copy })))).toEqual(['lr']);
        // (a run as fast on another bike is not)
        const other = { trace: { ...RECORD.trace, bike: 'cb500' }, text: 'other-bytes' };
        expect(roles(await GhostLineup.resolve('record-own', reads({ own: other })))).toEqual(['lr', 'pb']);
    });

    test('no own best: the leg record alone; neither: no ghost', async () => {
        expect(roles(await GhostLineup.resolve('record-own', reads({ own: null })))).toEqual(['lr']);
        expect(await GhostLineup.resolve('record-own', reads({ own: null, record: null }))).toEqual([]);
    });
});

describe('a choice in the picker wins over the default', () => {
    beforeEach(() => localStorage.clear());

    test('a stored choice is read back for its board only', () => {
        GhostPick.set('world-test-v1', 'bike');
        expect(GhostPick.get('world-test-v1')).toBe('bike');
        expect(GhostPick.get('world-other-v1')).toBe('record-own');
    });

    test('the leg record alone; the own best when the board has none', async () => {
        expect(roles(await GhostLineup.resolve('record', reads()))).toEqual(['lr']);
        expect(roles(await GhostLineup.resolve('record', reads({ record: null })))).toEqual(['pb']);
    });

    test('the best on the player\'s bike, else the own best; the own best; a row; none', async () => {
        const fast = { trace: trace(253000), text: 'bike-bytes', playerName: 'Lucy' };
        const io = reads({ onBike: fast });
        const bike = await GhostLineup.resolve('bike', io);
        expect(bike.map(g => [g.role, g.label])).toEqual([['ghost', 'Lucy 4:13.00']]);
        expect(io.asked).toEqual([{ bike: 'cb500' }]);
        expect(roles(await GhostLineup.resolve('bike', reads()))).toEqual(['pb']);
        expect(roles(await GhostLineup.resolve('own', reads()))).toEqual(['pb']);
        const row = await GhostLineup.resolve({ entryId: 'e1', name: 'Shane', time: 260000 }, reads({ row: { trace: trace(260000), text: 'x' } }));
        expect(row.map(g => [g.role, g.label])).toEqual([['ghost', 'Shane 4:20.00']]);
        expect(await GhostLineup.resolve('off', reads())).toEqual([]);
    });

    test('initials: a short tag of the record holder\'s name', () => {
        expect(GhostLineup.initials('Alex R')).toBe('AR');
        expect(GhostLineup.initials('steve')).toBe('STE');
        expect(GhostLineup.initials('a_b_c_d')).toBe('ABC');
        expect(GhostLineup.initials('  ')).toBe('');
        expect(GhostLineup.label('lr', '', 61000)).toBe('LR 1:01.00');
    });
});

describe('the gaps to the ghosts', () => {
    const riders = [{ role: 'lr', trace: RECORD.trace }, { role: 'pb', trace: MINE.trace }];

    test('at a gate: the player\'s race clock less each ghost\'s gate time, plus behind, in the lineup\'s order', () => {
        expect(GhostLineup.gaps(riders, 0, 61420)).toEqual([
            { role: 'lr', tag: 'LR', ms: 1420 },
            { role: 'pb', tag: 'PB', ms: 420 }
        ]);
        expect(GhostLineup.gaps(riders, 1, 129240).map(g => g.ms)).toEqual([-760, -380]);
        // (a gate a ghost's trace has no time for gives no gap for it)
        expect(GhostLineup.gaps([{ role: 'lr', trace: trace(1, { gates: [null] }) }], 0, 5000)).toEqual([]);
        expect(GhostLineup.gaps(riders, 5, 5000)).toEqual([]);
    });

    test('the split shows them as "LR +1.42" and "PB -0.38", green ahead and red behind', () => {
        const [lr, pb] = GhostLineup.gaps(riders, 0, 61420).map((g, i) => (i ? { ...g, ms: -380 } : g));
        expect(`${lr.tag} ${RaceTiming.formatDelta(lr.ms)}`).toBe('LR +1.42');
        expect(`${pb.tag} ${RaceTiming.formatDelta(pb.ms)}`).toBe('PB -0.38');
        expect(RaceTiming.deltaClass(lr.ms)).toBe('behind');
        expect(RaceTiming.deltaClass(pb.ms)).toBe('ahead');
    });

    test('at the line: the finish time less each ghost\'s time', () => {
        expect(GhostLineup.finishGaps(riders, 253000.4)).toEqual([
            { role: 'lr', tag: 'LR', ms: 660 },
            { role: 'pb', tag: 'PB', ms: -2020 }
        ]);
        expect(GhostRider.gapText(660, 'LR')).toBe('LR +0.66 s');
        expect(GhostRider.gapText(-2020, 'PB')).toBe('PB -2.02 s');
        expect(GhostLineup.finishGaps(riders, NaN)).toEqual([]);
    });
});

// A Google account's best on the server (BestSync, js/account.js) is the PB when it beats this browser's: the sync takes
// it into the browser's store, and the own best's read waits for a sync that is running (GhostLineup.settle)
describe('the PB of a Google account', () => {
    const GhostTraceCodec = loadGhostTrace();
    const { BestSync } = new Function('GhostTrace', `${loadScript('account.js')}\nreturn { BestSync };`)(GhostTraceCodec);
    const packed = (timeMs) => {
        const t = GhostTraceCodec.create({ boardId: 'world-test-v1', rider: 'tim', bike: 'cb500' });
        for (const key of ['x', 'y', 'z', 'yaw', 'pitch', 'roll']) t[key].push(0, 0);
        t.endMs = timeMs;
        t.timeMs = timeMs;
        return GhostTraceCodec.pack(t);
    };
    // The browser's store (GhostStore's interface): one best per key, kept when faster
    const store = () => {
        const rows = new Map();
        return {
            key: (boardId, bike) => `${boardId}|${bike || ''}`,
            async get(key) { return rows.get(key) || null; },
            async all() { return [...rows.values()]; },
            async keep(key, bytes, timeMs) {
                const old = rows.get(key);
                if (old && old.timeMs <= timeMs) return false;
                rows.set(key, { boardId: key, timeMs, bytes });
                return true;
            }
        };
    };
    const own = (local, wait) => async () => {
        await wait;
        const best = await local.get(local.key('world-test-v1', 'cb500'));
        return best ? { trace: GhostTraceCodec.unpack(best.bytes), text: GhostTraceCodec.toBase64(best.bytes) } : null;
    };

    test.each([[250000, 'PB 4:10.00'], [270000, 'PB 4:15.02']])('a server best of %i ms against a local one of 255 020 ms rides as %s', async (serverMs, label) => {
        const local = store();
        await local.keep(local.key('world-test-v1', 'cb500'), packed(255020), 255020);
        const functions = { httpsCallable: name => async () => (name === 'getMyBests'
            ? { data: { bests: [{ boardId: 'world-test-v1', bike: 'cb500', timeMs: serverMs, trace: GhostTraceCodec.toBase64(packed(serverMs)) }] } }
            : { data: { kept: 1 } }) };
        const sync = new BestSync({ status: () => ({ google: true }) }, functions, () => local);
        // (the ride starts while the sync runs: the read waits for it)
        const running = new Promise(resolve => setTimeout(resolve, 20)).then(() => sync.sync());
        const list = await GhostLineup.resolve('record-own', { bike: 'cb500', own: own(local, GhostLineup.settle(running, GhostLineup.SYNC_WAIT_MS)), board: async () => RECORD });
        expect(list.map(g => g.label)).toEqual(['LR AR 4:12.34', label]);
    });

    test('a sync that hangs or fails holds the read no longer than its wait', async () => {
        const start = Date.now();
        await GhostLineup.settle(new Promise(() => {}), 50);
        expect(Date.now() - start).toBeLessThan(1000);
        await expect(GhostLineup.settle(Promise.reject(new Error('offline')), 50)).resolves.toBeUndefined();
        await expect(GhostLineup.settle(null, 50)).resolves.toBeUndefined();
    });
});
