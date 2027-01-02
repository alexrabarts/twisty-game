/**
 * The riders' own cars (js/world/ridercars.js): each belongs to one rider, has what the game reads of it
 */
import { describe, test, expect } from '@jest/globals';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { loadGame } from '../helpers/load-game.js';

const at = (path) => new URL(`../../${path}`, import.meta.url);
const { RiderCars } = new Function(`${readFileSync(at('js/world/ridercars.js'), 'utf8')}\nreturn { RiderCars };`)();
const { CarPhysics } = new Function(`${readFileSync(at('js/world/cartumble.js'), 'utf8')}\n${readFileSync(at('js/world/drivecar.js'), 'utf8')}\nreturn { CarPhysics };`)();

describe('the riders\' cars', () => {
    const { CHARACTERS } = loadGame();

    test('every car has one owner, a picture, wheels that exist and numbers of its own', () => {
        const owned = CHARACTERS.flatMap(c => (c.cars || []).map(id => [c.id, id]));
        expect(owned.map(([, id]) => id).sort()).toEqual(Object.keys(RiderCars.LIST).sort());
        for (const [rider, id] of owned) {
            const row = RiderCars.LIST[id];
            expect(existsSync(at(`assets/garage/${rider}-${id}.webp`))).toBe(true);
            expect(row.kind === 'flatsix' || !!CarPhysics.KINDS[row.kind]).toBe(true);
            expect(Object.keys(row.stats)).toEqual(['speed', 'accel', 'handling', 'jump', 'comfort']);
            if (row.wheels) expect(statSync(at(RiderCars.file(row.wheels))).size).toBeLessThan(52 * 1024);
        }
    });
});
