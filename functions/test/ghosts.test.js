// The ghosts of a world board (lib/ghosts.js): a trace that matches its run is kept for the board's 10 best runs and
// the best on each bike, a ghost that is neither any more is deleted, a trace that fails costs the run nothing, and
// the board lists its ghosts. On the memory database; test/emulator/ runs the same against the Firebase emulator.
const test = require('node:test');
const assert = require('node:assert/strict');
const boards = require('../lib/boards.js');
const { createHandlers } = require('../lib/handlers.js');
const { createMemoryDb } = require('./support/memory-db.js');
const { BOARD, WORLDS, COURSES, ride, payload, HttpsError } = require('./support/ghost-ride.js');
const { asPlayer } = require('./support/players.js');

function setup() {
    const db = createMemoryDb();
    let clock = 1_800_000_000_000;
    const handlers = asPlayer(createHandlers({ db, HttpsError, now: () => clock, worlds: WORLDS, courses: COURSES }));
    const submit = async (made, name, bike, withTrace = true) => {
        const session = await handlers.startRun({ legId: BOARD, deviceFingerprint: 'fp' });
        clock += 1000;
        return handlers.submitRun(payload(session, BOARD, made, name, bike, withTrace));
    };
    return { db, handlers, submit };
}

test('every world row of world-courses.json is a protocol 2 board with its floors, and has its timing lines', () => {
    const gates = require('../world-gates.json');
    for (const [id, row] of Object.entries(boards.worlds).filter(([, row]) => row.kind === 'stage')) {
        const rule = boards.ruleFor(id);
        assert.equal(rule.protocol, 2, id);
        assert.equal(rule.gates, row.gates, id);
        assert.equal(rule.minTotalMs, row.floorMs, id);
        assert.equal(boards.storePath(id), `courseBoards/${id}`);
        assert.ok(gates[id], `${id} has no timing lines in world-gates.json`);
        assert.equal(gates[id].gates.length, row.gates, id);
    }
});

test('a world board states protocol 2 and its gate count', async () => {
    const { handlers } = setup();
    const reply = await handlers.startRun({ legId: BOARD, deviceFingerprint: 'fp' });
    assert.equal(reply.protocol, 2);
    assert.equal(reply.gates, 2);
    // A board with no ghost yet has no leg record to give
    await assert.rejects(handlers.getGhost({ legId: BOARD, record: true }), { code: 'not-found' });
});

test('a run with its trace keeps its ghost: listed with its bike, fetched by entry or by bike', async () => {
    const { db, handlers, submit } = setup();
    const result = await submit(ride({ speed: 30 }), 'ANNA', 'cb500');
    assert.deepEqual(result.ghost, { state: 'stored' });
    const row = db.read(`courseBoards/${BOARD}/${result.entryId}`);
    assert.equal(row.bike, 'cb500');
    assert.equal(row.ghost, true);
    const board = await handlers.getLeaderboard({ legId: BOARD });
    assert.equal(board.entries[0].ghost, true);
    assert.equal(board.entries[0].entryId, result.entryId);
    assert.equal(board.entries[0].bike, 'cb500');
    assert.deepEqual(board.ghosts.map(g => [g.playerName, g.bike]), [['ANNA', 'cb500']]);
    const byEntry = await handlers.getGhost({ legId: BOARD, entryId: result.entryId });
    const byBike = await handlers.getGhost({ legId: BOARD, bike: 'cb500' });
    assert.equal(byEntry.trace, byBike.trace);
    assert.equal(byEntry.trace.length > 100, true);
    await assert.rejects(handlers.getGhost({ legId: BOARD, bike: 'gs1250' }), { code: 'not-found' });
    // The leg record: the fastest ghost on any bike
    const record = await handlers.getGhost({ legId: BOARD, record: true });
    assert.equal(record.entryId, result.entryId);
    assert.equal(record.trace, byEntry.trace);
    await assert.rejects(handlers.getGhost({ legId: 'mountain-dawn-v3', entryId: result.entryId }), { code: 'invalid-argument' });
    await assert.rejects(handlers.getGhost({ legId: BOARD, entryId: '../x' }), { code: 'invalid-argument' });
});

test('a run with restarts keeps its ghost', async () => {
    const { submit } = setup();
    const result = await submit(ride({ speed: 30, restartsAt: [20000, 60000] }), 'BEN', 'cb500');
    assert.deepEqual(result.ghost, { state: 'stored' });
});

test('a trace that fails is dropped and the run stands', async () => {
    const { db, submit } = setup();
    const teleport = ride({ change: t => { for (let i = 400; i < t.x.length; i++) t.x[i] += 80; } });
    const result = await submit(teleport, 'CAT', 'cb500');
    assert.equal(result.ghost.state, 'rejected');
    assert.match(result.ghost.reason, /moves/);
    assert.equal(db.read(`courseBoards/${BOARD}/${result.entryId}`).validated, true);
    assert.equal(db.read(`ghosts/${BOARD}`), null);
    // A trace of another bike than the run names
    const other = await submit(ride(), 'DAN', 'gs1250');
    assert.equal(other.ghost.state, 'rejected');
    assert.match(other.ghost.reason, /bike/);
    // A run without a trace has no ghost and says nothing of one
    const none = await submit(ride(), 'EVE', 'cb500', false);
    assert.equal(none.ghost, undefined);
});

test('the 10 best and the best on each bike keep a ghost; a faster run on a bike deletes the slower one', async () => {
    const { db, handlers, submit } = setup();
    // 12 runs on one bike, fastest first, then a slow run on another
    for (let k = 0; k < 12; k++) await submit(ride({ speed: 40 - k }), `A${k}`, 'cb500');
    const slow = await submit(ride({ speed: 28, bike: 'gs1250' }), 'SLOW', 'gs1250');
    assert.deepEqual(slow.ghost, { state: 'stored' });
    let ghosts = (await handlers.getLeaderboard({ legId: BOARD, limit: 20 })).ghosts;
    assert.equal(ghosts.length, 11);
    assert.deepEqual(ghosts.map(g => g.playerName), ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'SLOW']);
    // A slower run on cb500 out of the top 10 keeps none
    const late = await submit(ride({ speed: 27 }), 'LATE', 'cb500');
    assert.equal(late.ghost.state, 'dropped');
    // A faster run on gs1250 (still out of the top 10) replaces SLOW's ghost, which is deleted
    const faster = await submit(ride({ speed: 29.5, bike: 'gs1250' }), 'FAST', 'gs1250');
    assert.deepEqual(faster.ghost, { state: 'stored' });
    ghosts = (await handlers.getLeaderboard({ legId: BOARD, limit: 20 })).ghosts;
    assert.deepEqual(ghosts.map(g => g.playerName).slice(-1), ['FAST']);
    assert.equal(ghosts.length, 11);
    assert.equal(db.read(`ghosts/${BOARD}/${slow.entryId}`), null);
    assert.equal(db.read(`courseBoards/${BOARD}/${slow.entryId}`).ghost, undefined);
    // A new best on gs1250 into the top 10 pushes A9 out: the top 10 now hold gs1250's best, so FAST goes too
    const best = await submit(ride({ speed: 41, bike: 'gs1250' }), 'TOP', 'gs1250');
    assert.deepEqual(best.ghost, { state: 'stored' });
    ghosts = (await handlers.getLeaderboard({ legId: BOARD, limit: 20 })).ghosts;
    assert.deepEqual(ghosts.map(g => g.playerName), ['TOP', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8']);
    // The leg record is the fastest ghost whatever its bike
    assert.equal((await handlers.getGhost({ legId: BOARD, record: true })).entryId, best.entryId);
    // The store holds as many ghosts as the index says
    assert.equal(Object.keys(db.read(`ghosts/${BOARD}`)).length, 10);
});

test('a board the server no longer has loses its ghosts in the hourly clean-up', async () => {
    const { db, handlers } = setup();
    db.write('ghostIndex/world-gone-v1/x', { totalTime: 1, bike: 'cb500', playerName: 'OLD' });
    db.write('ghosts/world-gone-v1/x', { trace: 'AA==' });
    db.write(`ghostIndex/${BOARD}/y`, { totalTime: 1, bike: 'cb500', playerName: 'NEW' });
    await handlers.cleanupExpiredSessions();
    assert.equal(db.read('ghosts/world-gone-v1'), null);
    assert.equal(db.read('ghostIndex/world-gone-v1'), null);
    assert.ok(db.read(`ghostIndex/${BOARD}/y`));
});

test('a board that keeps no ghosts drops a trace', async () => {
    const db = createMemoryDb();
    const handlers = asPlayer(createHandlers({ db, HttpsError, worlds: WORLDS, courses: COURSES }));
    const session = await handlers.startRun({ legId: 'some-leg', deviceFingerprint: 'fp' });
    const { createHmac } = require('node:crypto');
    const times = [10000, 20000, 30000, 40000, 50000];
    let prev = '';
    const proofChain = times.map((t, i) => (prev = createHmac('sha256', session.sessionToken).update(`some-leg:${i}:${t}:${prev}`).digest('hex')));
    const result = await handlers.submitRun({ sessionId: session.sessionId, playerName: 'ZED', checkpointTimes: times, proofChain, trace: ride().text, bike: 'cb500' });
    assert.equal(result.ghost.state, 'dropped');
});

test('a bike that goes where it likes may leave timing lines out, and is held to the straight way; no other bike is', async () => {
    const { submit } = setup();
    // Both lines passed at once, with the last piece of road: the times of the lines are one time
    const skip = made => { made.checkpointTimes = [made.checkpointTimes[1], made.checkpointTimes[1]]; return made; };
    const free = speed => skip(ride({ speed, bike: 'bike21_trail', change: trace => { trace.gates = [trace.gates[1], trace.gates[1]]; } }));
    assert.deepEqual((await submit(free(20), 'STEVE', 'bike21_trail')).ghost, { state: 'stored' });
    // 3000 m at 40 m/s is under the floor of 24 m/s and a fifth
    await assert.rejects(submit(free(40), 'STEVE', 'bike21_trail'), /Finish too fast/);
    await assert.rejects(submit(skip(ride({ speed: 20 })), 'ANNA', 'cb500'), /Checkpoint 1 too fast/);
});

test('every world board knows the straight way of a bike that goes where it likes', () => {
    for (const id of Object.keys(boards.worlds).filter(id => boards.isWorld(id))) {
        const rule = boards.roamRule(id, 'bike21_trail');
        assert.ok(rule.minTotalMs > 60000 && rule.roams, `${id} ${rule.minTotalMs}`);
        assert.ok(rule.gateFloorsMs.every(ms => ms === 0), id);
    }
});
