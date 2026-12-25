// The game account on the server (lib/accounts.js through the handlers): a run needs an account, the session is the
// account's, runs are counted per account, a Google account's rows are verified, no email or name is kept, a Google
// account keeps its bests, and deleteMyData leaves nothing of the account. On the memory database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHandlers } = require('../lib/handlers.js');
const { HOURLY, BESTS_PER_CALL } = require('../lib/accounts.js');
const { createMemoryDb } = require('./support/memory-db.js');
const { BOARD, WORLDS, COURSES, ride, payload, HttpsError, GhostTrace } = require('./support/ghost-ride.js');
const { ANON, GOOGLE, playerContext, withProfile } = require('./support/players.js');

function setup() {
    const db = createMemoryDb();
    const clock = { t: 1_800_000_000_000 };
    const deleted = [];
    const pictures = new Map([[GOOGLE.auth.uid, 'https://lh3.googleusercontent.com/a/ACg8-x_1=s96-c']]);
    const handlers = createHandlers({ db, HttpsError, now: () => clock.t, worlds: WORLDS, courses: COURSES, deleteUser: async uid => { deleted.push(uid); }, pictureOf: async uid => pictures.get(uid) || null });
    // A world run of `made` sent by the player of `context`
    const submit = async (context, made = ride(), name = 'ANNA', fingerprint = 'fp') => {
        const session = await handlers.startRun({ legId: BOARD, deviceFingerprint: fingerprint }, context);
        clock.t += 1000;
        return handlers.submitRun(payload(session, BOARD, made, name, made.trace.bike), context);
    };
    return { db, clock, deleted, pictures, handlers, submit };
}

// A best as the game sends it: the trace of a ride, its board, bike and time
const bestOf = made => ({ boardId: BOARD, bike: made.trace.bike, timeMs: made.finishTime, trace: made.text });

test('startRun and submitRun refuse a call without a game account', async () => {
    const { handlers } = setup();
    await assert.rejects(handlers.startRun({ legId: BOARD, deviceFingerprint: 'fp' }), { code: 'unauthenticated' });
    await assert.rejects(handlers.startRun({ legId: BOARD, deviceFingerprint: 'fp' }, { auth: null }), { code: 'unauthenticated' });
    await assert.rejects(handlers.submitRun({ sessionId: 'x', playerName: 'ANNA' }, {}), { code: 'unauthenticated' });
});

test('the session keeps its account, and another account cannot send its run', async () => {
    const { db, handlers } = setup();
    const session = await handlers.startRun({ legId: BOARD, deviceFingerprint: 'fp' }, ANON);
    assert.equal(db.read(`sessions/${session.sessionId}`).uid, ANON.auth.uid);
    await assert.rejects(handlers.submitRun(payload(session, BOARD, ride(), 'ANNA', 'cb500'), GOOGLE), { code: 'permission-denied' });
    // A session made before accounts has no uid: refused too
    db.write(`sessions/${session.sessionId}/uid`, null);
    await assert.rejects(handlers.submitRun(payload(session, BOARD, ride(), 'ANNA', 'cb500'), ANON), { code: 'permission-denied' });
});

test('runs are counted per account: the limit refuses that account only, and an hour later it rides again', async () => {
    const { handlers, clock } = setup();
    for (let i = 0; i < HOURLY; i++) await handlers.startRun({ legId: BOARD, deviceFingerprint: `fp-${i}` }, ANON);
    await assert.rejects(handlers.startRun({ legId: BOARD, deviceFingerprint: 'fp-new' }, ANON), { code: 'resource-exhausted', message: /per hour for one account/ });
    await handlers.startRun({ legId: BOARD, deviceFingerprint: 'fp-other' }, GOOGLE);
    clock.t += 60 * 60 * 1000 + 1;
    await handlers.startRun({ legId: BOARD, deviceFingerprint: 'fp-later' }, ANON);
});

test('a Google account\'s row is verified and an anonymous one is not; the board shows the mark but never the uid', async () => {
    const { db, handlers, submit } = setup();
    const google = await submit(GOOGLE, ride({ speed: 32 }), 'ALEX');
    const anon = await submit(ANON, ride({ speed: 30 }), 'BEN');
    assert.equal(google.verified, true);
    assert.equal(anon.verified, false);
    assert.equal(db.read(`courseBoards/${BOARD}/${google.entryId}`).uid, GOOGLE.auth.uid);
    assert.equal(db.read(`courseBoards/${BOARD}/${google.entryId}`).verified, true);
    assert.equal(db.read(`ghosts/${BOARD}/${google.entryId}`).uid, GOOGLE.auth.uid);
    const board = await handlers.getLeaderboard({ legId: BOARD });
    assert.deepEqual(board.entries.map(e => [e.playerName, e.verified]), [['ALEX', true], ['BEN', false]]);
    assert.deepEqual(board.ghosts.map(g => [g.playerName, g.verified]), [['ALEX', true], ['BEN', false]]);
    const ghost = await handlers.getGhost({ legId: BOARD, entryId: google.entryId });
    const shown = JSON.stringify([board, ghost]);
    for (const hidden of [GOOGLE.auth.uid, ANON.auth.uid, 'deviceFingerprint', '"uid"']) assert.equal(shown.includes(hidden), false, hidden);
});

test('an account linked from anonymous to Google (the token\'s identities name Google) is verified too', async () => {
    const { submit } = setup();
    const linked = { auth: { uid: 'linked-1', token: { firebase: { sign_in_provider: 'anonymous', identities: { 'google.com': ['g-1'] } } } } };
    assert.equal((await submit(linked)).verified, true);
});

test('no email and no name from the token is ever stored', async () => {
    const { db, submit, handlers } = setup();
    const context = withProfile(GOOGLE, 'rider@example.invalid', 'Some Rider');
    await submit(context);
    await handlers.saveBests({ bests: [bestOf(ride({ speed: 31 }))] }, context);
    const everything = JSON.stringify(db.read(''));
    for (const word of ['rider@example.invalid', 'Some Rider', 'example.invalid', 'picture', 'email']) assert.equal(everything.includes(word), false, word);
});

test('a Google account keeps its best of each stage and bike; a slower one or another ride\'s trace is not kept', async () => {
    const { handlers } = setup();
    await assert.rejects(handlers.saveBests({ bests: [bestOf(ride())] }, ANON), { code: 'failed-precondition' });
    const fast = ride({ speed: 32 }), slow = ride({ speed: 28 }), other = ride({ speed: 30, bike: 'gs1250' });
    assert.equal((await handlers.saveBests({ bests: [bestOf(slow)] }, GOOGLE)).kept, 1);
    assert.equal((await handlers.saveBests({ bests: [bestOf(fast)] }, GOOGLE)).kept, 1);
    assert.equal((await handlers.saveBests({ bests: [bestOf(slow)] }, GOOGLE)).kept, 0);
    const wrong = await handlers.saveBests({ bests: [{ ...bestOf(other), bike: 'cb500' }, { ...bestOf(fast), timeMs: 1000 }, { ...bestOf(fast), boardId: 'mountain-dawn-v3' }] }, GOOGLE);
    assert.equal(wrong.kept, 0);
    assert.equal(wrong.refused.length, 3);
    assert.equal((await handlers.saveBests({ bests: [bestOf(other)] }, GOOGLE)).kept, 1);
    await assert.rejects(handlers.saveBests({ bests: new Array(BESTS_PER_CALL + 1).fill(bestOf(fast)) }, GOOGLE), { code: 'invalid-argument' });
    const { bests } = await handlers.getMyBests({}, GOOGLE);
    assert.deepEqual(bests.map(b => [b.bike, b.timeMs]).sort(), [['cb500', fast.finishTime], ['gs1250', other.finishTime]].sort());
    assert.equal(GhostTrace.unpack(GhostTrace.fromBase64(bests.find(b => b.bike === 'cb500').trace)).timeMs, fast.finishTime);
    // Another account sees none of them
    assert.deepEqual((await handlers.getMyBests({}, playerContext('google-player-2', true))).bests, []);
});

test('deleteMyData removes the account\'s rows, ghosts, sessions, bests, rate count and the account; others stay', async () => {
    const { db, deleted, handlers, submit } = setup();
    const mine = await submit(GOOGLE, ride({ speed: 33 }), 'ALEX');
    const theirs = await submit(ANON, ride({ speed: 30 }), 'BEN');
    // A row from before accounts (no uid) stays
    db.write(`courseBoards/${BOARD}/-old`, { playerName: 'OLD', totalTime: 200000, validated: true });
    await handlers.saveBests({ bests: [bestOf(ride({ speed: 33 }))] }, GOOGLE);
    await handlers.startRun({ legId: BOARD, deviceFingerprint: 'fp' }, GOOGLE);
    const result = await handlers.deleteMyData({}, GOOGLE);
    assert.deepEqual(result, { rows: 1, bests: 1 });
    assert.deepEqual(deleted, [GOOGLE.auth.uid]);
    assert.equal(db.read(`courseBoards/${BOARD}/${mine.entryId}`), null);
    assert.equal(db.read(`ghosts/${BOARD}/${mine.entryId}`), null);
    assert.equal(db.read(`ghostIndex/${BOARD}/${mine.entryId}`), null);
    assert.notEqual(db.read(`courseBoards/${BOARD}/${theirs.entryId}`), null);
    assert.notEqual(db.read(`ghosts/${BOARD}/${theirs.entryId}`), null);
    assert.notEqual(db.read(`courseBoards/${BOARD}/-old`), null);
    for (const path of [`personalBests/${GOOGLE.auth.uid}`, `userRows/${GOOGLE.auth.uid}`, `rateLimits/${GOOGLE.auth.uid}`]) assert.equal(db.read(path), null, path);
    assert.equal(Object.values(db.read('sessions') || {}).some(s => s.uid === GOOGLE.auth.uid), false);
    assert.equal(JSON.stringify(db.read('')).includes(GOOGLE.auth.uid), false);
    const board = await handlers.getLeaderboard({ legId: BOARD });
    assert.deepEqual(board.entries.map(e => e.playerName), ['BEN', 'OLD']);
    await assert.rejects(handlers.deleteMyData({}, {}), { code: 'unauthenticated' });
});

test('deleteMyData does not touch a row another account holds, whatever the list says', async () => {
    const { db, handlers, submit } = setup();
    const theirs = await submit(ANON, ride(), 'BEN');
    db.write(`userRows/${GOOGLE.auth.uid}/${theirs.entryId}`, `courseBoards/${BOARD}`);
    db.write(`userRows/${GOOGLE.auth.uid}/-x`, 'sessions');
    assert.deepEqual(await handlers.deleteMyData({}, GOOGLE), { rows: 0, bests: 0 });
    assert.notEqual(db.read(`courseBoards/${BOARD}/${theirs.entryId}`), null);
});

test('a Google picture is on the boards only while its player shows it, on every row of theirs', async () => {
    const { db, handlers, submit } = setup();
    const row = await submit(GOOGLE, ride({ speed: 32 }), 'ALEX');
    await submit(ANON, ride({ speed: 30 }), 'BEN');
    const shown = async () => (await handlers.getLeaderboard({ legId: BOARD })).entries.map(e => e.picture);
    assert.deepEqual(await shown(), [undefined, undefined]);
    assert.deepEqual(await handlers.myPicture({}, GOOGLE), { shown: false });
    assert.deepEqual(await handlers.myPicture({ show: true }, GOOGLE), { shown: true });
    assert.deepEqual(await handlers.myPicture({}, GOOGLE), { shown: true });
    const url = 'https://lh3.googleusercontent.com/a/ACg8-x_1=s96-c';
    assert.deepEqual(await shown(), [url, undefined]);
    assert.equal((await handlers.getGhost({ legId: BOARD, entryId: row.entryId })).picture, url);
    await handlers.myPicture({ show: false }, GOOGLE);
    assert.deepEqual(await shown(), [undefined, undefined]);
    assert.equal(db.read(`pictures/${GOOGLE.auth.uid}`), null);
});

test('no picture for a guest, from a request, or from anywhere but Google; deleteMyData takes it away', async () => {
    const { db, handlers, pictures } = setup();
    await assert.rejects(handlers.myPicture({ show: true }, ANON), { code: 'failed-precondition' });
    for (const bad of [null, 'http://lh3.googleusercontent.com/a/x', 'https://evil.example/lh3.googleusercontent.com/x', 'https://lh3.googleusercontent.com.evil.example/x', 'javascript:alert(1)']) {
        pictures.set(GOOGLE.auth.uid, bad);
        await assert.rejects(handlers.myPicture({ show: true, picture: 'https://lh3.googleusercontent.com/a/other', url: 'x' }, GOOGLE), { code: 'failed-precondition' }, String(bad));
    }
    pictures.set(GOOGLE.auth.uid, 'https://lh3.googleusercontent.com/a/x"onerror=1');
    await handlers.myPicture({ show: true }, GOOGLE);
    assert.equal(db.read(`pictures/${GOOGLE.auth.uid}`), 'https://lh3.googleusercontent.com/a/x=s96-c');
    await handlers.deleteMyData({}, GOOGLE);
    assert.equal(db.read(`pictures/${GOOGLE.auth.uid}`), null);
});
