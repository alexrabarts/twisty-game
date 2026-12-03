// A world board for the ghost tests, and a ride on it: a straight course of two checkpoints, a trace recorded by the
// game's own recorder (lib/ghosttrace.js is the game's file) and the signed submit of the run, as the game sends it.
const { createHmac } = require('node:crypto');
const GhostTrace = require('../../lib/ghosttrace');

const BOARD = 'world-test-v1';
const WORLDS = { [BOARD]: { kind: 'stage', gates: 2, metres: 3000, floorMs: 30000, gateFloorsMs: [10000, 10000, 10000] } };
const COURSES = { [BOARD]: { start: [0, 100, 0], gates: [[1000, 100, 0], [2000, 100, 0]], finish: [3000, 100, 0] } };
// The race clock's ms a restart adds in a trace the game records now: none (a crash's pick-up is in the samples)
const PENALTY = GhostTrace.PENALTY_MS[GhostTrace.VERSION];

// A ride of the course at `speed` m/s on `bike`; `restartsAt` (ride-clock ms) puts the bike back 30 m each time
function ride({ speed = 30, bike = 'cb500', restartsAt = [], change = null } = {}) {
    const rec = new GhostTrace.Recorder({ boardId: BOARD, rider: 'tim', bike });
    let ms = 0, x = 0, restarts = 0;
    const gates = [];
    const pose = () => ({ x, y: 100, z: 0, yaw: Math.PI / 2, pitch: 0, roll: 0.1 * Math.sin(x / 40) });
    rec.step(0, pose());
    for (;;) {
        ms += 1000 / 60;
        x += speed / 60;
        let restarted = false;
        if (restarts < restartsAt.length && ms >= restartsAt[restarts]) {
            x -= 30;
            restarts++;
            restarted = true;
        }
        for (const g of [1000, 2000]) if (x >= g && gates.length < 2 && g === [1000, 2000][gates.length]) gates.push(Math.round(ms + restarts * PENALTY));
        if (x >= 3000) break;
        rec.step(ms, pose(), restarted);
    }
    x = 3000;
    const finishTime = Math.round(ms + restarts * PENALTY);
    const trace = rec.finish(ms, pose(), { timeMs: finishTime, gates });
    if (change) change(trace);
    return { trace, text: GhostTrace.toBase64(GhostTrace.pack(trace)), finishTime, restarts, checkpointTimes: gates };
}

const hmac = (token, data) => createHmac('sha256', token).update(data).digest('hex');

// The submit of a ride, signed with the session's token as the game's RunSession signs it
function payload(session, legId, made, name, bike, withTrace = true) {
    const proofChain = [];
    let previous = '';
    made.checkpointTimes.forEach((time, i) => {
        previous = hmac(session.sessionToken, `${legId}:${i}:${time}:${previous}`);
        proofChain.push(previous);
    });
    const finishProof = hmac(session.sessionToken, `${legId}:F:${made.finishTime}:${made.restarts}:${previous}`);
    const data = { sessionId: session.sessionId, playerName: name, checkpointTimes: made.checkpointTimes, proofChain, finishTime: made.finishTime, finishProof, restarts: made.restarts, bike };
    if (withTrace) data.trace = made.text;
    return data;
}

class HttpsError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}

module.exports = { BOARD, WORLDS, COURSES, PENALTY, ride, payload, HttpsError, GhostTrace };
