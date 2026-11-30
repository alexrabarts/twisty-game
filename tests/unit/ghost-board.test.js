/**
 * @jest-environment node
 */
// The world boards the ghosts belong to: the game names each leg's board as the server's table does (WorldTour.boardId,
// BOARD_VERSIONS equal to tools/world/boards.json, every built leg a row of functions/world-courses.json), and the
// timing lines the server judges a ghost by (functions/world-gates.json) are the ride's own. After an import or
// tools/world/tour.mjs moves a station, this fails until `node tools/world/ghost-gates.mjs` writes the file again.
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { stageGates, boardStage } from '../helpers/world-gates.js';
import { stagesFor, ALL_STAGES } from '../helpers/world-stages.js';

const read = path => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
const WorldTour = new Function(`${loadScript('world/tour.js')}\nreturn WorldTour;`)();
const courses = read('functions/world-courses.json');
const gates = read('functions/world-gates.json');
const game = loadGame(undefined, []);

describe('the world boards of the ghosts', () => {
    test('the game\'s board versions are tools/world/boards.json\'s, and every leg\'s board is a row of the server\'s table', () => {
        const versions = Object.fromEntries(Object.entries(read('tools/world/boards.json')).map(([id, row]) => [id, row.version]));
        expect({ ...WorldTour.BOARD_VERSIONS }).toEqual(versions);
        for (const id of ALL_STAGES) {
            const row = courses[WorldTour.boardId(id)];
            expect([id, row && row.kind]).toEqual([id, 'stage']);
        }
        // Each version the best times read is the board's (WorldTour.BOARDS is a part of BOARD_VERSIONS)
        for (const [id, v] of Object.entries(WorldTour.BOARDS)) expect(WorldTour.BOARD_VERSIONS[id]).toBe(v);
    });

    test.each(stagesFor().map(id => [id]))('%s: the timing lines in world-gates.json are the ride\'s', async (id) => {
        const boardId = WorldTour.boardId(id);
        expect(boardStage(boardId)).toBe(id);
        const now = await stageGates(game, id);
        expect(now.gates.length).toBe(courses[boardId].gates);
        expect(gates[boardId]).toEqual(now);
    }, 300000);
});
