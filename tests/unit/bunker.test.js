import { readFileSync } from 'node:fs';
import { loadScript, realThree } from '../helpers/load-game.js';

// The bunker under the fake chalet (js/world/bunker.js): its plan can be walked from the chalet's door to the hall's, each
// door holds until it is opened, and the vault takes all four numbers
const THREE = realThree();
const plan = () => JSON.parse(readFileSync(new URL('../../assets/places/bunker.json', import.meta.url), 'utf8'));
const { WorldSights } = new Function('THREE', `${loadScript('world/sights.js')}\nreturn { WorldSights };`)(THREE);
const { OnFoot } = new Function('THREE', 'WorldSights', `${loadScript('world/onfoot.js')}\nreturn { OnFoot };`)(THREE, WorldSights);
const { Bunker } = new Function('THREE', 'WorldSights', `${loadScript('world/bunker.js')}\nreturn { Bunker };`)(THREE, WorldSights);

const shelf = () => { const kept = new Map(); return { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }; };
const place = (store = null) => new Bunker(plan(), null, store);
const walker = (b, at) => new OnFoot({ x: at.x, z: at.z, heading: 0 }, { ground: (x, z) => b.ground(x, z), blocked: (p, q, r) => b.blocked(p, q, r) });
// Toward a point of the plan (u, w), until he is there or for `s` seconds
const go = (b, w, u, z, s = 30) => {
    for (let t = 0; t < s && Math.hypot(-u - w.x, z - w.z) > 0.35; t += 1 / 30) {
        w.step(1 / 30, { ahead: 1, side: 0, turn: 0, tilt: 0, run: false }, Math.atan2(-u - w.x, z - w.z));
        b.step(1 / 30, w.x, w.z);
    }
    return Math.hypot(-u - w.x, z - w.z) <= 0.35;
};
const wait = (b, w, s) => { for (let t = 0; t < s; t += 1 / 30) b.step(1 / 30, w.x, w.z); };
const open = (b, w, id) => { const o = b.offer(w.x, w.z); expect(o).toMatchObject({ act: 'open', id }); b.act(o); wait(b, w, 2.5); };

describe('the way through the bunker', () => {
    test('from the chalet down to the tunnel, and out by the hall; a shut door holds him', () => {
        const b = place(), at = b.enter('house'), w = walker(b, at);
        expect(at.y).toBe(8);
        expect(go(b, w, -26.4, 44)).toBe(true);
        expect(go(b, w, -20, 44, 4)).toBe(false);
        go(b, w, -26.2, 44);
        open(b, w, 'woodpile');
        expect(go(b, w, -8, 44)).toBe(true);
        expect(b.ground(w.x, w.z)).toBeCloseTo(0, 6);
        expect(go(b, w, -3.6, 44)).toBe(true);
        expect(go(b, w, 0, 44, 4)).toBe(false);
        go(b, w, -3.6, 44);
        open(b, w, 'blast');
        expect(go(b, w, 0, 44)).toBe(true);
        expect(go(b, w, 0, 18)).toBe(true);
        expect(go(b, w, 2.2, 15.5)).toBe(true);
        expect(go(b, w, 2.2, 2)).toBe(true);
        expect(go(b, w, 0, 1.4)).toBe(true);
        expect(b.offer(w.x, w.z)).toMatchObject({ act: 'out', id: 'hall' });
    });

    test('each room can be walked into, and what lies there can be reached and read', () => {
        const p = plan();
        for (const id of Object.keys(p.finds)) {
            const b = place(), [u0, u1, w0, w1] = p.doorways[`tunnel-${id}`], w = walker(b, { x: 0, z: (w0 + w1) / 2 });
            expect(go(b, w, u0 + (u0 < 0 ? -0.6 : 1), (w0 + w1) / 2)).toBe(true);
            go(b, w, p.finds[id][0], p.finds[id][1], 12);
            const o = b.offer(w.x, w.z);
            expect([id, o && o.act]).toEqual([id, 'find']);
            expect(b.act(o).title).toBe(p.finds[id][2]);
            expect(u1 > u0).toBe(true);
        }
    });

    test('the vault opens with all four numbers and not with three, and what he found is kept', () => {
        const store = shelf(), b = place(store), ids = Object.keys(b.plan.finds), w = walker(b, { x: 0, z: 46.2 });
        ids.slice(0, 3).forEach(id => b.act({ act: 'find', id }));
        expect(b.offer(w.x, w.z).act).toBeNull();
        expect(b.offer(w.x, w.z).text).toContain('You have 3');
        b.act({ act: 'find', id: ids[3] });
        const again = place(store);
        expect(again.code()).toEqual(ids.map(id => b.plan.finds[id][4]));
        const v = walker(again, { x: 0, z: 46.2 });
        open(again, v, 'vaultdoor');
        expect(go(again, v, 0, 50)).toBe(true);
    });

    test('the rooms are dark until their lamps come on, one stretch of the tunnel after another', () => {
        const b = place(), w = walker(b, { x: 3.4, z: 44 });
        expect(b.levelOf('tunnel0')).toBeCloseTo(Bunker.DARK, 6);
        b.act(b.offer(w.x, w.z));
        wait(b, w, 2);
        expect(b.levelOf('tunnel3')).toBe(1);
        expect(b.levelOf('tunnel0')).toBeCloseTo(Bunker.DARK, 6);
        wait(b, w, 3);
        expect(b.levelOf('tunnel0')).toBe(1);
    });

    test('its doors outside are on the last leg alone', () => {
        expect(Bunker.doorsOf('disentis-bunker').map(d => d.id)).toEqual(['house', 'hall']);
        expect(Bunker.doorsOf('furka-hospental')).toEqual([]);
    });
});
