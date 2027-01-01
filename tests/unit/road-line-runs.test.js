// The ride's lines do not stop for a short narrow stretch, nor start for a short wide one (RoadSurface.evenClasses)
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const { RoadSurface } = loadGame();
const road = parts => { let s = 0; return parts.flatMap(([m, cls, width = 10]) => Array.from({ length: m / 10 }, () => ({ s: (s += 10), width, cls }))); };
const shareOf = (rows, cls) => RoadSurface.evenClasses(rows).filter(c => c === cls).length * 10;

describe('the lines along a ride', () => {
    test('a short stretch without lines takes them, a long one and a narrow one do not', () => {
        const wide = '6m Strasse', slim = '4m Strasse';
        expect(shareOf(road([[2000, wide], [800, slim], [2000, wide]]), slim)).toBe(0);
        expect(shareOf(road([[2000, wide], [3000, slim], [2000, wide]]), slim)).toBe(3000);
        expect(shareOf(road([[2000, wide], [800, slim, 6.4], [2000, wide]]), slim)).toBe(800);
    });

    test('a short stretch with lines between two long ones without has none', () => {
        expect(shareOf(road([[2000, '4m Strasse'], [200, '6m Strasse'], [2000, '4m Strasse']]), '6m Strasse')).toBe(0);
    });
});
