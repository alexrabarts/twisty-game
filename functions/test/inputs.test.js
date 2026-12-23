// What the callables refuse before they touch the database, and the one row a session gives. Runs with `npm test`.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { createHandlers } = require('../lib/handlers');
const { createMemoryDb } = require('./support/memory-db');
const { asPlayer } = require('./support/players');

class HttpsError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}
const setup = (db = createMemoryDb()) => ({ db, api: asPlayer(createHandlers({ db, HttpsError })) });
const refused = code => error => error.code === code;

// A run of a shared board, signed as the game signs it
function signed(session, legId, playerName = 'TEST') {
    const checkpointTimes = [10000, 20000, 30000, 40000, 50000];
    let last = '';
    const proofChain = checkpointTimes.map((time, i) => (last = createHmac('sha256', session.sessionToken).update(`${legId}:${i}:${time}:${last}`).digest('hex')));
    return { sessionId: session.sessionId, playerName, checkpointTimes, proofChain };
}

test('a board id is one key: a path or a character the database refuses is not one', async () => {
    const { db, api } = setup();
    for (const legId of ['some-leg/-k000001', '/', 'a.b', 'a#b', 'a$b', 'a[0]', 'x'.repeat(65), '', 7, null]) {
        await assert.rejects(api.startRun({ legId, deviceFingerprint: 'd' }), refused('invalid-argument'), String(legId));
        await assert.rejects(api.getLeaderboard({ legId }), refused('invalid-argument'), String(legId));
    }
    assert.equal(db.read('sessions'), null);
});

test('every board the server has is a board id', () => {
    const boards = require('../lib/boards');
    for (const id of [boards.courses, boards.hills, boards.worlds].flatMap(Object.keys)) assert.ok(boards.isBoardId(id), id);
});

test('a board read asks for 1 to 100 rows', async () => {
    const { api } = setup();
    for (const limit of [0, -1, 1.5, 101, '10', null]) {
        await assert.rejects(api.getLeaderboard({ legId: 'some-leg', limit }), refused('invalid-argument'), String(limit));
    }
    assert.deepEqual((await api.getLeaderboard({ legId: 'some-leg', limit: 100 })).entries, []);
    assert.deepEqual((await api.getLeaderboard({ legId: 'some-leg' })).entries, []);
});

test('two sends of one run at the same time make one row', async () => {
    const { db, api } = setup();
    const session = await api.startRun({ legId: 'some-leg', deviceFingerprint: 'd' });
    const run = signed(session, 'some-leg');
    const results = await Promise.allSettled([api.submitRun(run), api.submitRun(run)]);
    assert.deepEqual(results.map(r => r.status).sort(), ['fulfilled', 'rejected']);
    assert.equal(results.find(r => r.status === 'rejected').reason.code, 'not-found');
    assert.equal(Object.keys(db.read('leaderboards/some-leg')).length, 1);
    assert.equal(Object.keys(db.read('sessions') || {}).length, 0);
});

test('a row that could not be written leaves the run to be sent again', async () => {
    const memory = createMemoryDb();
    let broken = true;
    const db = {
        ...memory,
        ref: path => {
            const ref = memory.ref(path);
            if (path !== 'leaderboards/some-leg') return ref;
            return { ...ref, push: () => {
                const entry = ref.push();
                return { ...entry, set: async value => {
                    if (broken) throw new Error('the database is away');
                    return entry.set(value);
                } };
            } };
        }
    };
    const { api } = setup(db);
    const session = await api.startRun({ legId: 'some-leg', deviceFingerprint: 'd' });
    const run = signed(session, 'some-leg');
    await assert.rejects(api.submitRun(run), /the database is away/);
    broken = false;
    assert.ok((await api.submitRun(run)).entryId);
    assert.equal(Object.keys(memory.read('leaderboards/some-leg')).length, 1);
});
