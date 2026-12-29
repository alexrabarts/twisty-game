import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = name => readFileSync(new URL(name, root), 'utf8');

function make() {
    const store = new Map();
    const localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
    const Boards = new Function('localStorage', 'console', `${read('js/world/tour.js')}\n${read('js/boards.js')}\nreturn Boards;`)(localStorage, { warn() {} });
    return { Boards, store };
}
const row = (name, time) => ({ name, time });
const entry = (playerName, totalTime) => ({ playerName, totalTime });

describe('the podium', () => {
    test('a rider scores once a leg, for their fastest row, by their place among the riders', () => {
        const { Boards } = make();
        const list = Boards.standings({ a: [row('AB', 100), row('AB', 101), row('CD', 102)], b: [row('CD', 90), row('EF', 95)] });
        expect(list).toEqual([
            { name: 'CD', points: 43, records: 1, legs: 2 },
            { name: 'AB', points: 25, records: 1, legs: 1 },
            { name: 'EF', points: 18, records: 0, legs: 1 }
        ]);
    });

    test('the eleventh rider of a leg scores nothing, and the order of the rows does not matter', () => {
        const { Boards } = make();
        const rows = Array.from({ length: 11 }, (_, i) => row(`R${i}`, 100 + i)).reverse();
        const list = Boards.standings({ a: rows });
        expect(list[0]).toMatchObject({ name: 'R0', points: 25 });
        expect(list[10]).toMatchObject({ name: 'R10', points: 0, legs: 1 });
    });

    test('equal points: the one with more records is ahead', () => {
        const { Boards } = make();
        Boards.POINTS = [2, 1, 1];
        const list = Boards.standings({ a: [row('ZZ', 1), row('AA', 2)], b: [row('BB', 1), row('AA', 2)] });
        expect(list.map(r => r.name)).toEqual(['BB', 'ZZ', 'AA']);
    });
});

describe('a rider\'s picture', () => {
    test('a row keeps the picture the server sends, and the rider has it on the podium', () => {
        const { Boards } = make(), picture = 'https://lh3.googleusercontent.com/a/x=s96-c';
        const kept = Boards.row({ playerName: 'AB', totalTime: 5, picture });
        expect(kept.picture).toBe(picture);
        expect('picture' in Boards.row({ playerName: 'CD', totalTime: 6 })).toBe(false);
        const list = Boards.standings({ a: [kept, row('CD', 6)], b: [row('AB', 7)] });
        expect(list.map(r => [r.name, r.picture])).toEqual([['AB', picture], ['CD', undefined]]);
    });
});

describe('the rows', () => {
    test('every built leg is asked for on its own board, and not again until a time is sent', async () => {
        const { Boards } = make();
        const asked = [];
        const service = { fetchLeaderboard: async (id, limit) => { asked.push(id); expect(limit).toBeLessThanOrEqual(100); return { success: true, entries: [entry('AB', 5000)] }; } };
        const first = await Boards.load(service);
        expect(new Set(asked).size).toBe(Boards.legs().length);
        expect(asked).toContain('world-susten-gadmen-v2');
        expect(first.missing).toBe(0);
        expect((await Boards.load(service)).rows).toEqual(first.rows);
        expect(asked).toHaveLength(Boards.legs().length);
        Boards.forget();
        await Boards.load(service);
        expect(asked).toHaveLength(2 * Boards.legs().length);
    });

    test('a board that does not answer is counted and nothing is kept', async () => {
        const { Boards, store } = make();
        const service = { fetchLeaderboard: async id => (id.includes('tremola') || id.includes('airolo') ? { success: false } : { success: true, entries: [] }) };
        expect((await Boards.load(service)).missing).toBe(1);
        expect(store.size).toBe(0);
        expect((await Boards.load(null)).missing).toBe(Boards.legs().length);
    });

    test('a leg the service does not know yet is an empty board, and the others still count', async () => {
        const { Boards } = make();
        const service = { fetchLeaderboard: async id => (id.includes('bunker') ? { success: false, unknown: true } : { success: true, entries: [entry('AB', 5000)] }) };
        const { rows, missing } = await Boards.load(service);
        expect(missing).toBe(0);
        expect(rows['disentis-bunker']).toEqual([]);
        expect(Boards.standings(rows)[0].name).toBe('AB');
    });

    test('old rows are asked for again', () => {
        const { Boards } = make();
        Boards.keep({ a: [] }, 1000);
        expect(Boards.kept(1000 + Boards.FRESH_MS - 1)).toEqual({ a: [] });
        expect(Boards.kept(1000 + Boards.FRESH_MS)).toBeNull();
    });
});
