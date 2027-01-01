/**
 * @jest-environment node
 */
// The world's legs on the menu (js/world/legs.js) and the data folder of each (WorldData.baseFor): the order, the
// unlocks, the saved progress, and that every leg names a stage its folder's manifest holds.
import { describe, test, expect } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadScript } from '../helpers/load-game.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { WorldLegs, WorldData, WorldTour } = new Function(`${loadScript('world/tour.js')}\n${loadScript('world/data.js')}\n${loadScript('world/legs.js')}\nreturn { WorldLegs, WorldData, WorldTour };`)();

const store = (initial = null) => {
    const map = new Map(initial === null ? [] : [[WorldLegs.STORE, initial]]);
    return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, v), map };
};

describe('the legs and their folders', () => {
    test('the tour is the list: its legs in ride order, then the legs shipped before it', () => {
        expect(WorldLegs.LIST.filter(l => l.n).map(l => l.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
        expect(WorldLegs.LIST.filter(l => !l.planned && l.n).map(l => l.id)).toEqual(['airolo-lookout', 'lookout-andermatt', 'andermatt-goeschenen', 'goeschenen-susten', 'susten-gadmen', 'gadmen-innertkirchen', 'innertkirchen-iseltwald', 'iseltwald-lauterbrunnen', 'lauterbrunnen-grindelwald', 'grindelwald-scheidegg', 'scheidegg-innertkirchen', 'innertkirchen-guttannen', 'guttannen-grimsel', 'grimsel-furka', 'furka-hospental', 'hospental-oberalp', 'oberalp-disentis', 'disentis-bunker']);
        expect(WorldLegs.LIST.slice(-3).map(l => l.id)).toEqual(['gotthard-north', 'tremola', 'oberalp-trail']);
        expect(WorldLegs.groups().map(g => g.pass)).toEqual(['Gotthard', 'Schöllenen', 'Susten', 'Bernese Oberland', 'Grimsel', 'Furka', 'Oberalp', 'Val Medel', 'Earlier legs', 'Mountain bike trails']);
    });

    test('every built leg is a stage of the manifest in its own folder, and the Tremola stays in world/', () => {
        expect(WorldData.baseFor('tremola')).toBe('world/');
        expect(WorldData.baseFor('airolo-lookout')).toBe('worlds/airolo/');
        expect(WorldData.baseFor('all')).toBe('world/');
        for (const leg of WorldLegs.LIST.filter(l => !l.planned)) {
            const base = WorldData.baseFor(leg.id);
            const manifest = JSON.parse(fs.readFileSync(path.join(REPO, base, 'manifest.json'), 'utf8'));
            expect(manifest.stages.map(s => s.id)).toContain(leg.id);
        }
    });

    test('a mountain bike trail opens with the trail bicycle alone, and is never the leg offered next', () => {
        const all = store(JSON.stringify(WorldLegs.LIST.filter(l => l.id !== 'oberalp-trail').map(l => l.id)));
        expect(WorldLegs.isOpen('oberalp-trail', { storage: all })).toBe(false);
        const was = WorldLegs.trailsOpen;
        WorldLegs.trailsOpen = () => true;
        expect(WorldLegs.isOpen('oberalp-trail', { storage: store() })).toBe(true);
        expect(WorldLegs.suggested({ storage: all })).toBe('airolo-lookout');
        expect(WorldLegs.after('oberalp-trail', { storage: store() })).toBe('airolo-lookout');
        WorldLegs.trailsOpen = was;
    });

    test('each leg of the tour starts at the stop where the built leg before it ended', () => {
        const stopOf = (leg, role) => {
            const manifest = JSON.parse(fs.readFileSync(path.join(REPO, leg.folder, 'manifest.json'), 'utf8'));
            const stage = manifest.stages.find(s => s.id === leg.id);
            const id = role === 'start' ? (stage.startStop || manifest.stops.find(s => s.stage === leg.id && s.at === 'start').id) : (stage.endStop || manifest.stops.find(s => s.stage === leg.id && s.at === 'end').id);
            return manifest.stops.find(s => s.id === id);
        };
        const built = WorldTour.built();
        // (the tour does not end where it starts: leg 1 has no leg before it)
        for (let k = 1; k < built.length; k++) {
            const before = built[k - 1], leg = built[k];
            if (before.n + 1 !== leg.n) continue;
            const a = stopOf(before, 'end'), b = stopOf(leg, 'start');
            expect([leg.id, Math.hypot(a.x - b.x, a.z - b.z) < 30]).toEqual([leg.id, true]);
        }
    });

    test('leg 15 ends at the car park at Hospental on the Furka road, the stop of worlds/gotthard leg 2 rides past', () => {
        const built = WorldTour.built();
        const last = built.find(l => l.n === 15);
        const own = JSON.parse(fs.readFileSync(path.join(REPO, last.folder, 'manifest.json'), 'utf8'));
        const end = own.stops.find(s => s.id === last.end);
        const gotthard = JSON.parse(fs.readFileSync(path.join(REPO, 'worlds/gotthard/manifest.json'), 'utf8'));
        const hospental = gotthard.stops.find(s => s.at === 'via' && Math.hypot(s.x - end.x, s.z - end.z) < 30);
        expect(hospental).toBeTruthy();
        expect(end.slots.map(t => [t.x, t.z])).toEqual(hospental.slots.map(t => [t.x, t.z]));
    });

    test('a shipped folder read by its stage is not overridden, so it may be trusted; a folder elsewhere is not', () => {
        expect(WorldData.resolveBase(null, 'gotthard-north')).toEqual({ base: 'worlds/gotthard/', overridden: false });
        expect(WorldData.resolveBase('worlds/gotthard')).toEqual({ base: 'worlds/gotthard/', overridden: false });
        expect(WorldData.resolveBase('worlds/other')).toEqual({ base: 'worlds/other/', overridden: true });
        expect(WorldData.resolveBase('worlds/../world')).toMatchObject({ error: expect.any(String) });
    });
});

describe('which legs are open', () => {
    test('a new rider: leg 1 and the earlier legs are open; leg 1 finished, leg 2 is offered next', () => {
        const s = store();
        expect(WorldLegs.isOpen('airolo-lookout', { storage: s })).toBe(true);
        expect(WorldLegs.isOpen('lookout-andermatt', { storage: s })).toBe(false);
        expect(WorldLegs.isOpen('gotthard-north', { storage: s })).toBe(true);
        expect(WorldLegs.isOpen('tremola', { storage: s })).toBe(true);
        expect(WorldLegs.isOpen('tour-3', { unlockAll: true, storage: s })).toBe(false);
        expect(WorldLegs.suggested({ storage: s })).toBe('airolo-lookout');
        expect(WorldLegs.markFinished('airolo-lookout', s)).toBe(true);
        expect(WorldLegs.markFinished('airolo-lookout', s)).toBe(false);
        expect(WorldLegs.suggested({ storage: s })).toBe('lookout-andermatt');
        expect(WorldLegs.find('andermatt-goeschenen').opensAfter).toBe('lookout-andermatt');
        expect(WorldLegs.find('susten-gadmen').opensAfter).toBe('goeschenen-susten');
        expect(WorldLegs.find('gadmen-innertkirchen').opensAfter).toBe('susten-gadmen');
    });

    test('a leg that opens after another stays shut until that leg is finished', () => {
        const leg = { id: 'later', pass: 'Gotthard', name: 'Later', km: 1, note: '', from: 'A', to: 'B', opensAfter: 'gotthard-north' };
        const list = WorldLegs.LIST;
        WorldLegs.cached = [...list, leg];
        try {
            const s = store();
            expect(WorldLegs.isOpen('later', { storage: s })).toBe(false);
            WorldLegs.markFinished('gotthard-north', s);
            expect(WorldLegs.isOpen('later', { storage: s })).toBe(true);
            expect(WorldLegs.isOpen('later', { unlockAll: true, storage: store() })).toBe(true);
        } finally { WorldLegs.cached = list; }
    });

    test('debug mode opens every leg and saves nothing; unreadable progress starts from leg 1', () => {
        expect(WorldLegs.isOpen('gotthard-north', { unlockAll: true, storage: store() })).toBe(true);
        expect(WorldLegs.finished(store('not json'))).toEqual([]);
        expect(WorldLegs.markFinished('nowhere', store())).toBe(false);
    });
});
