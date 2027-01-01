// Which board is which, and the rules each one runs under. No dependencies,
// so the rules run without Firebase.
//
// functions/courses.json is the server's copy of Course.boardTable()
// (js/course.js): one row per converted board id, { gates, segments }.
// tests/unit/board-contract.test.js fails when the copy and the game differ.
// A board id that is not in the table is a board on the shared course: five
// gates, today's limits, stored at leaderboards/<id>.
//
// functions/hill-courses.json is the server's copy of HillBoard.row() (js/hill/board.js):
// the short rides of their own, each { kind: 'hill', gates, metres, gateFloorsMs,
// gateCeilsMs, restartMs, penaltyMs }. tests/unit/hill-board.test.js fails when the copy
// and the game differ. Each part of the course (the start to the first gate, gate to
// gate, the last gate to the finish) has its own least and most time.
//
// functions/world-courses.json holds the world stages' boards (tools/world/tour.mjs and the importer write it): each
// `world-<stage>-v<version>` row { kind: 'stage', gates, metres, floorMs, gateFloorsMs }, a floor for each link from
// the start through the checkpoints to the finish. A world board also keeps the ghosts of its best runs
// (functions/lib/ghosts.js), judged against its timing lines (functions/world-gates.json).
const courses = require('../courses.json');
const hills = require('../hill-courses.json');
const worlds = require('../world-courses.json');
const lines = require('../world-gates.json');

const LEGACY = Object.freeze({
    protocol: 1,
    gates: 5,
    ttlMs: 15 * 60 * 1000,
    minTimeMs: 2000,
    maxTimeMs: 5 * 60 * 1000
});

// Metres of road in one segment of a converted leg
const SEGMENT_M = 20;

// The fastest bike tops out at 74.8 m/s (js/vehicle.js); 82.28 is 10% above
// that. Used only as a floor: no honest run can beat it.
const FLOOR_SPEED = 82.28;

const LONG = Object.freeze({
    protocol: 2,
    ttlMs: 45 * 60 * 1000,
    minGateMs: 6000,
    maxGateMs: 8 * 60 * 1000,
    maxTotalMs: 40 * 60 * 1000,
    // A restart adds nothing to the clock: a crash costs the time the rider is seen to spend picking the bike up, and
    // every other restart puts him back where he left the ride. The game's clock holds no penalty either
    // (tests/unit/board-contract.test.js)
    penaltyMs: 0,
    maxRestarts: 99
});

// A hill ride's session: the rider can sit on the end card a while before the name
const HILL = Object.freeze({
    protocol: 2,
    ttlMs: 30 * 60 * 1000,
    maxTotalMs: 15 * 60 * 1000,
    maxRestarts: 99
});

// A world stage's session: a leg of the tour runs to about 10 minutes, and its finish card can stand a while
const WORLD = Object.freeze({
    protocol: 2,
    ttlMs: 60 * 60 * 1000,
    maxGateMs: 15 * 60 * 1000,
    maxTotalMs: 60 * 60 * 1000,
    // (as LONG: a restart adds nothing, so a board time is the ride time its ghost shows)
    penaltyMs: 0,
    maxRestarts: 99
});

// A board id as the game names its boards: one key of the database. A slash in it would name a path inside another
// board's row, and the database throws on . # $ [ ]
const BOARD_ID = /^[A-Za-z0-9_-]{1,64}$/;
const isBoardId = boardId => typeof boardId === 'string' && BOARD_ID.test(boardId);

const has = (table, boardId) => Object.prototype.hasOwnProperty.call(table, boardId);

function isWorld(boardId, worldTable = worlds) {
    return has(worldTable, boardId) && worldTable[boardId].kind === 'stage';
}

function isTable(boardId, table = courses, hillTable = hills, worldTable = worlds) {
    return has(table, boardId) || has(hillTable, boardId) || isWorld(boardId, worldTable);
}

// The rules of a world stage's row: a floor for each link, the whole floor, and no ceiling but the session's
function worldRule(row) {
    return {
        ...WORLD,
        kind: 'stage',
        gates: row.gates,
        gateFloorsMs: row.gateFloorsMs,
        minTotalMs: row.floorMs,
        ghosts: true
    };
}

// The bikes that go where they like on a world stage (js/main.js, Game.roaming): they may leave timing lines out, so a
// line has no least time of its own, and the whole may be no faster than the straight way from start to finish at a
// fifth over the bike's top speed (js/vehicle.js topMs). tests/unit/board-contract.test.js holds the two to the game
const ROAMS = Object.freeze({ bike21_trail: 24 });

function roams(boardId, bike, worldTable = worlds) {
    return isWorld(boardId, worldTable) && typeof bike === 'string' && has(ROAMS, bike);
}

// The rules of such a ride on a world stage's board
function roamRule(boardId, bike, worldTable = worlds, lineTable = lines) {
    const rule = worldRule(worldTable[boardId]), line = has(lineTable, boardId) ? lineTable[boardId] : null;
    if (!line) return rule;
    const metres = Math.hypot(...line.finish.map((v, i) => v - line.start[i]));
    return { ...rule, roams: true, gateFloorsMs: rule.gateFloorsMs.map(() => 0), minTotalMs: Math.ceil(metres / (ROAMS[bike] * 1.2) * 1000) };
}

// The rules of a hill ride's row: a floor and a ceiling for each part, and for the whole
function hillRule(row) {
    return {
        ...HILL,
        gates: row.gates,
        gateFloorsMs: row.gateFloorsMs,
        gateCeilsMs: row.gateCeilsMs,
        restartMs: row.restartMs,
        penaltyMs: row.penaltyMs,
        minTotalMs: row.gateFloorsMs.reduce((a, b) => a + b, 0)
    };
}

// The rules of one board. An unknown id gets today's behaviour.
function ruleFor(boardId, table = courses, hillTable = hills, worldTable = worlds) {
    if (has(hillTable, boardId)) return hillRule(hillTable[boardId]);
    if (isWorld(boardId, worldTable)) return worldRule(worldTable[boardId]);
    if (!has(table, boardId)) return LEGACY;
    const row = table[boardId];
    return {
        ...LONG,
        gates: row.gates,
        segments: row.segments,
        minTotalMs: Math.ceil(row.segments * SEGMENT_M / FLOOR_SPEED * 1000)
    };
}

// Table boards have their own store, chosen here from the server table and
// never from a client field. An entry written under leaderboards/<id> by a
// server that did not know the row can thus never become part of the board.
function storePath(boardId, table = courses, hillTable = hills, worldTable = worlds) {
    return `${isTable(boardId, table, hillTable, worldTable) ? 'courseBoards' : 'leaderboards'}/${boardId}`;
}

module.exports = { LEGACY, LONG, HILL, WORLD, SEGMENT_M, FLOOR_SPEED, courses, hills, worlds, lines, ROAMS, roams, roamRule, isBoardId, isTable, isWorld, ruleFor, storePath };
