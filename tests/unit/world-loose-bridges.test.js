/**
 * @jest-environment node
 */
// The importer keeps no bridge whose end is a dead end (tools/world/graph.mjs looseKept): in the source an old road's
// bridge is a motor road while the paths that lead to it stay out, and the bridge alone was drawn as a deck in the air.
// A tube (tunnel or gallery) goes the same way where its dead end leads on only as a path (leg 3's footpath underpass
// under the hairpin at s 2 988), and stays where its line simply ends or its road goes on past the corridor
import { describe, test, expect } from '@jest/globals';
import { looseKept } from '../../tools/world/graph.mjs';

const ride = [{ a: 0, b: 1 }, { a: 1, b: 2 }];
const e = (a, b, structure = 'Keine') => ({ a, b, structure });

describe('looseKept', () => {
    test('a bridge with a dead end goes; a bridge between two roads and a dead-end road stay', () => {
        const side = [e(1, 3), e(3, 4, 'Bruecke'), e(4, 7), e(5, 6, 'Bruecke')];
        expect(looseKept(ride, side, 10)).toEqual([e(1, 3), e(3, 4, 'Bruecke'), e(4, 7)]);
    });

    test('a bridge ending in the air goes and the road before it stays', () => {
        const side = [e(2, 10), e(10, 11, 'Bruecke'), e(11, 12), e(12, 13, 'Bruecke')];
        const kept = looseKept(ride, side, 14);
        expect(kept).toEqual([e(2, 10), e(10, 11, 'Bruecke'), e(11, 12)]);
    });

    test('a chain of bridges ending in the air goes whole; a road the corridor cut off stays', () => {
        const side = [e(2, 20, 'Bruecke'), e(20, 21, 'Bruecke'), e(30, 31)];
        expect(looseKept(ride, side, 32)).toEqual([e(30, 31)]);
    });

    test('a tube whose dead end leads on as a path goes; a tube that ends or goes on past the corridor stays', () => {
        // (40 and 41: the underpass between two paths; 42 to 43 a gallery off the ride, then a path at 43; 44 to 45 a
        // tunnel cut by the corridor at 45; 46 to 47 a tunnel whose line ends at 47)
        const side = [e(40, 41, 'Unterfuehrung'), e(2, 42), e(42, 43, 'Galerie'), e(1, 44), e(44, 45, 'Tunnel'), e(0, 46), e(46, 47, 'Tunnel')];
        const paths = new Set([40, 41, 43]);
        expect(looseKept(ride, side, 48, paths)).toEqual([e(2, 42), e(1, 44), e(44, 45, 'Tunnel'), e(0, 46), e(46, 47, 'Tunnel')]);
    });

    test('a chain of tubes to a path goes whole, and a tube between two kept roads stays', () => {
        const side = [e(2, 50, 'Tunnel'), e(50, 51, 'Galerie'), e(1, 52), e(52, 53, 'Tunnel'), e(53, 0)];
        const paths = new Set([51, 52, 53]);
        expect(looseKept(ride, side, 54, paths)).toEqual([e(1, 52), e(52, 53, 'Tunnel'), e(53, 0)]);
    });

    test('with no paths named, no tube goes', () => {
        const side = [e(40, 41, 'Unterfuehrung'), e(2, 42), e(42, 43, 'Galerie')];
        expect(looseKept(ride, side, 44)).toEqual(side);
    });

    test('a short dead-end spur off the ride goes; a longer one, one that leads on and one off a side road stay', () => {
        const at = (a, b, length) => ({ ...e(a, b), length });
        const side = [at(1, 60, 6.8), at(2, 61, 12), at(0, 62, 5), at(62, 63, 40), at(62, 64, 3)];
        expect(looseKept(ride, side, 70)).toEqual([at(2, 61, 12), at(0, 62, 5), at(62, 63, 40), at(62, 64, 3)]);
    });
});
