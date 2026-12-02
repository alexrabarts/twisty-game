// The ghosts end to end on the Firebase emulator: the real index.js wired to the database emulator, called as the
// game calls it (the callable protocol over HTTP), on a real world board (world-tremola-v1) and its timing lines.
// Run by `npm run test:emulator` (firebase emulators:exec, project demo-twisty: nothing leaves the machine). The player's
// game account comes from the Authentication emulator: an anonymous account, and one linked to a made-up Google id.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const GhostTrace = require('../../lib/ghosttrace');
const worlds = require('../../world-courses.json');
const gates = require('../../world-gates.json');

const PROJECT = process.env.GCLOUD_PROJECT || 'demo-twisty';
const HOST = process.env.FUNCTIONS_EMULATOR_HOST || '127.0.0.1:5001';
const BOARD = 'world-tremola-v1';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';

if (!/^127\.0\.0\.1|^localhost/.test(HOST)) throw new Error(`refusing a functions host that is not this machine: ${HOST}`);
if (!/^127\.0\.0\.1|^localhost/.test(AUTH)) throw new Error(`refusing an auth host that is not this machine: ${AUTH}`);

// The emulator's REST (the Identity Toolkit API at the emulator): an anonymous account's ID token
async function identity(path, body) {
    const response = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/${path}?key=demo-key`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const reply = await response.json();
    if (reply.error) throw new Error(`${path}: ${reply.error.message}`);
    return reply;
}
const anonymous = async () => (await identity('accounts:signUp', { returnSecureToken: true })).idToken;
// An anonymous account linked to a made-up Google id (the emulator takes an unsigned id_token)
async function google(sub) {
    const anon = await anonymous();
    const reply = await identity('accounts:signInWithIdp', {
        idToken: anon,
        postBody: `id_token=${encodeURIComponent(JSON.stringify({ sub, email_verified: true }))}&providerId=google.com`,
        requestUri: 'http://localhost',
        returnSecureToken: true
    });
    return reply.idToken;
}

let player = null;

async function call(name, data, token = player) {
    const response = await fetch(`http://${HOST}/${PROJECT}/us-central1/${name}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ data })
    });
    const body = await response.json();
    if (body.error) {
        const error = new Error(body.error.message);
        error.code = body.error.status;
        throw error;
    }
    return body.result;
}

// A ride of the board's timing lines in straight runs, each link at 1.3 times its floor; `bike`, and `shift` metres
// added to every x from sample `from` (a teleport)
function ride(bike, { slow = 1.3, shift = 0, from = Infinity } = {}) {
    const row = worlds[BOARD], course = gates[BOARD];
    const points = [course.start, ...course.gates, course.finish];
    const rec = new GhostTrace.Recorder({ boardId: BOARD, rider: 'tim', bike });
    let ms = 0;
    const times = [];
    const at = (a, b, f) => ({ x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, z: a[2] + (b[2] - a[2]) * f, yaw: Math.atan2(b[0] - a[0], b[2] - a[2]), pitch: 0, roll: 0 });
    rec.step(0, at(points[0], points[1], 0));
    for (let k = 0; k + 1 < points.length; k++) {
        const span = row.gateFloorsMs[k] * slow;
        const begin = ms;
        while (ms < begin + span) {
            ms = Math.min(begin + span, ms + 1000 / 60);
            if (ms >= begin + span) break;
            rec.step(ms, at(points[k], points[k + 1], (ms - begin) / span));
        }
        if (k + 1 < points.length - 1) {
            rec.step(ms, at(points[k], points[k + 1], 1));
            times.push(Math.round(ms));
        }
    }
    const last = points[points.length - 1];
    const trace = rec.finish(ms, { x: last[0], y: last[1], z: last[2], yaw: 0, pitch: 0, roll: 0 }, { timeMs: Math.round(ms), gates: times });
    for (let i = 0; i < trace.x.length; i++) if (i >= from) trace.x[i] += shift;
    return { trace, finishTime: Math.round(ms), checkpointTimes: times };
}

async function submit(made, name, bike) {
    const session = await call('startRun', { legId: BOARD, deviceFingerprint: 'emulator' });
    assert.equal(session.protocol, 2);
    assert.equal(session.gates, worlds[BOARD].gates);
    const hmac = data => createHmac('sha256', session.sessionToken).update(data).digest('hex');
    let previous = '';
    const proofChain = made.checkpointTimes.map((t, i) => (previous = hmac(`${BOARD}:${i}:${t}:${previous}`)));
    return call('submitRun', {
        sessionId: session.sessionId,
        playerName: name,
        checkpointTimes: made.checkpointTimes,
        proofChain,
        finishTime: made.finishTime,
        finishProof: hmac(`${BOARD}:F:${made.finishTime}:0:${previous}`),
        restarts: 0,
        bike,
        trace: GhostTrace.toBase64(GhostTrace.pack(made.trace))
    });
}

test.before(async () => {
    player = await anonymous();
});

test('a run without a game account is refused', async () => {
    await assert.rejects(call('startRun', { legId: BOARD, deviceFingerprint: 'emulator' }, null), { code: 'UNAUTHENTICATED' });
});

test('a Google account\'s run is verified; its best is kept; Delete my data removes its row and the account', async () => {
    const token = await google('emulator-google-1');
    const made = ride('cb500', { slow: 1.25 });
    const result = await (async () => {
        const saved = player;
        player = token;
        try { return await submit(made, 'GOO', 'cb500'); } finally { player = saved; }
    })();
    assert.equal(result.verified, true);
    const board = await call('getLeaderboard', { legId: BOARD });
    const row = board.entries.find(e => e.playerName === 'GOO');
    assert.equal(row.verified, true);
    assert.equal(JSON.stringify(board).includes('"uid"'), false);
    const best = { boardId: BOARD, bike: 'cb500', timeMs: made.finishTime, trace: GhostTrace.toBase64(GhostTrace.pack(made.trace)) };
    assert.equal((await call('saveBests', { bests: [best] }, token)).kept, 1);
    assert.equal((await call('getMyBests', {}, token)).bests.length, 1);
    await assert.rejects(call('saveBests', { bests: [best] }), { code: 'FAILED_PRECONDITION' });
    assert.deepEqual(await call('deleteMyData', {}, token), { rows: 1, bests: 1 });
    const after = await call('getLeaderboard', { legId: BOARD });
    assert.equal(after.entries.some(e => e.playerName === 'GOO'), false);
    assert.deepEqual((await call('getMyBests', {}, token)).bests, []);
    // The account itself is gone from Authentication
    const uid = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).user_id;
    const lookup = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId: [uid] })
    });
    assert.equal((await lookup.json()).users, undefined);
});

test('a world run sends its ghost; the board lists it and gives it back', async () => {
    const good = await submit(ride('cb500'), 'EMU', 'cb500');
    assert.deepEqual(good.ghost, { state: 'stored' });
    const board = await call('getLeaderboard', { legId: BOARD });
    const row = board.entries.find(e => e.entryId === good.entryId);
    assert.ok(row && row.ghost && row.bike === 'cb500');
    assert.ok(board.ghosts.some(g => g.entryId === good.entryId && g.bike === 'cb500'));
    const ghost = await call('getGhost', { legId: BOARD, bike: 'cb500' });
    const trace = GhostTrace.unpack(GhostTrace.fromBase64(ghost.trace));
    assert.equal(trace.timeMs, row.totalTime);
    assert.equal(trace.bike, 'cb500');
});

test('a teleporting trace is rejected and its run stands', async () => {
    const bad = await submit(ride('gs1250', { shift: 200, from: 900 }), 'TELE', 'gs1250');
    assert.equal(bad.ghost.state, 'rejected');
    const board = await call('getLeaderboard', { legId: BOARD });
    // (a row names its entry only while it keeps a ghost: the rejected run is found by its name)
    const rows = board.entries.filter(e => e.playerName === 'TELE');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].ghost, undefined);
    assert.equal(rows[0].entryId, undefined);
    await assert.rejects(call('getGhost', { legId: BOARD, bike: 'gs1250' }), { code: 'NOT_FOUND' });
});
