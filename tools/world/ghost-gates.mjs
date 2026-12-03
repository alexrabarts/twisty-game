#!/usr/bin/env node
// Writes functions/world-gates.json: the timing lines of every world board in functions/world-courses.json (the
// start line, each checkpoint, the finish; the ride's centre at each station, in the world's metres), which the
// server holds a ghost's trace to (functions/lib/ghosts.js, GhostTrace.validate). Run it after an import or
// `tools/world/tour.mjs` moves a stage's stations or makes a board; tests/unit/ghost-board.test.js fails until then.
//
//   node tools/world/ghost-gates.mjs [--check]
//
// --check writes nothing and exits 1 when the file differs from the data.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadGame } from '../../tests/helpers/load-game.js';
import { stageGates, boardStage } from '../../tests/helpers/world-gates.js';

const root = new URL('../../', import.meta.url);
const file = new URL('functions/world-gates.json', root);
const courses = JSON.parse(readFileSync(new URL('functions/world-courses.json', root), 'utf8'));
const game = loadGame(undefined, []);

const out = {};
for (const [boardId, row] of Object.entries(courses).sort(([a], [b]) => a.localeCompare(b))) {
    if (row.kind !== 'stage') continue;
    const id = boardStage(boardId);
    try {
        const gates = await stageGates(game, id);
        if (gates.gates.length !== row.gates) throw new Error(`the stage has ${gates.gates.length} checkpoints, the board row ${row.gates}`);
        out[boardId] = gates;
    } catch (error) {
        console.warn(`${boardId}: left out (${error.message})`);
    }
}
const text = `${JSON.stringify(out, null, 1)}\n`;
if (process.argv.includes('--check')) {
    const now = readFileSync(file, 'utf8');
    if (now !== text) {
        console.error('functions/world-gates.json differs from the data: run node tools/world/ghost-gates.mjs');
        process.exit(1);
    }
    console.log('functions/world-gates.json matches the data');
} else {
    writeFileSync(file, text);
    console.log(`functions/world-gates.json: ${Object.keys(out).length} boards`);
}
