// The leaderboard rules, with every outside thing injected so they run
// without Firebase: the database, the clock, the random source and the error
// class. functions/index.js wires the real ones; the tests wire a memory
// database.
const crypto = require('crypto');
const boards = require('./boards');
const { createGhosts, BIKE_ID } = require('./ghosts');

const { createAccounts } = require('./accounts');

const NAME_MIN = 1;
// (a Google profile's first name goes on the board as it is: 5 cut most of them)
const NAME_MAX = 12;

// The most rows one read of a board returns (the game asks for 10)
const ROWS_MAX = 100;

// deleteUser(uid): removes the Firebase Authentication account (functions/index.js wires firebase-admin/auth); the
// tests wire a stand-in
function createHandlers({ db, now = Date.now, randomBytes = crypto.randomBytes, HttpsError, table = boards.courses, hills = boards.hills, worlds = boards.worlds, courses, deleteUser = async () => {}, pictureOf = async () => null }) {
    const rule = boardId => boards.ruleFor(boardId, table, hills, worlds);
    const path = boardId => boards.storePath(boardId, table, hills, worlds);
    const isTable = boardId => boards.isTable(boardId, table, hills, worlds);
    const ghosts = createGhosts({ db, HttpsError, worlds, picturesOf: uids => accounts.picturesOf(uids), ...(courses ? { courses } : {}) });
    const accounts = createAccounts({ db, now, HttpsError, worlds, deleteUser, pictureOf });

    async function checkRateLimit(deviceFingerprint, hourlyLimit = 500, dailyLimit = 5000) {
        const hourAgo = now() - (60 * 60 * 1000);
        const dayAgo = now() - (24 * 60 * 60 * 1000);

        const snapshot = await db.ref('sessions')
            .orderByChild('deviceFingerprint')
            .equalTo(deviceFingerprint)
            .once('value');

        if (!snapshot.exists()) return;

        let hourlyCount = 0;
        let dailyCount = 0;
        Object.values(snapshot.val()).forEach(session => {
            if (session.startTime > hourAgo) hourlyCount++;
            if (session.startTime > dayAgo) dailyCount++;
        });

        if (hourlyCount >= hourlyLimit) {
            throw new HttpsError('resource-exhausted', `Rate limit exceeded: ${hourlyLimit} runs per hour`);
        }
        if (dailyCount >= dailyLimit) {
            throw new HttpsError('resource-exhausted', `Rate limit exceeded: ${dailyLimit} runs per day`);
        }
    }

    function hmac(token, data) {
        return crypto.createHmac('sha256', token).update(data).digest('hex');
    }

    // HMAC(sessionToken, legId:index:time:previousHash), one link per gate
    function validateProofChain(legId, gates, checkpointTimes, proofChain, sessionToken) {
        let previousHash = '';
        for (let i = 0; i < gates; i++) {
            const expectedProof = hmac(sessionToken, `${legId}:${i}:${checkpointTimes[i]}:${previousHash}`);
            if (proofChain[i] !== expectedProof) {
                throw new HttpsError('permission-denied', `Invalid proof chain at checkpoint ${i}`);
            }
            previousHash = proofChain[i];
        }
        return previousHash;
    }

    // Protocol 1: cumulative times between 2 s and 5 min, each later than the last
    function validateLegacyPhysics(checkpointTimes) {
        for (let i = 0; i < checkpointTimes.length; i++) {
            const time = checkpointTimes[i];
            if (time < boards.LEGACY.minTimeMs) {
                throw new HttpsError('invalid-argument', `Checkpoint ${i} too fast: ${time}ms (min: ${boards.LEGACY.minTimeMs}ms)`);
            }
            if (time > boards.LEGACY.maxTimeMs) {
                throw new HttpsError('invalid-argument', `Checkpoint ${i} too slow: ${time}ms (max: ${boards.LEGACY.maxTimeMs}ms)`);
            }
            if (i > 0 && time <= checkpointTimes[i - 1]) {
                throw new HttpsError('invalid-argument', `Checkpoint times must be monotonically increasing at checkpoint ${i}`);
            }
        }
    }

    // Protocol 2: each gap between gates (the first from 0) inside the gate
    // limits, and the finish inside the board's floor and the total cap. A
    // restart adds the board's penaltyMs to the signed times (a hill ride's;
    // none on a world or converted board), so the floor rises with it. A
    // hill ride's row gives each part its own floor and ceiling, the last part
    // (the last gate to the finish) too, and each restart raises every ceiling.
    function validateLongPhysics(r, checkpointTimes, finishTime, restarts) {
        const least = i => (r.gateFloorsMs ? r.gateFloorsMs[i] : r.minGateMs);
        const most = i => (r.gateCeilsMs ? r.gateCeilsMs[i] + r.restartMs * restarts : r.maxGateMs);
        let previous = 0;
        for (let i = 0; i < checkpointTimes.length; i++) {
            const delta = checkpointTimes[i] - previous;
            if (!Number.isFinite(checkpointTimes[i]) || delta < least(i)) {
                throw new HttpsError('invalid-argument', `Checkpoint ${i} too fast: ${delta}ms since the last (min: ${least(i)}ms)`);
            }
            if (delta > most(i)) {
                throw new HttpsError('invalid-argument', `Checkpoint ${i} too slow: ${delta}ms since the last (max: ${most(i)}ms)`);
            }
            previous = checkpointTimes[i];
        }
        if (finishTime <= previous) {
            throw new HttpsError('invalid-argument', 'Finish time must be after the last checkpoint');
        }
        if (r.gateFloorsMs) {
            const last = finishTime - previous, at = checkpointTimes.length;
            if (last < least(at)) {
                throw new HttpsError('invalid-argument', `Finish too fast: ${last}ms since the last checkpoint (min: ${least(at)}ms)`);
            }
            if (last > most(at)) {
                throw new HttpsError('invalid-argument', `Finish too slow: ${last}ms since the last checkpoint (max: ${most(at)}ms)`);
            }
        }
        const floor = r.minTotalMs + r.penaltyMs * restarts;
        if (finishTime < floor) {
            throw new HttpsError('invalid-argument', `Finish too fast: ${finishTime}ms (min: ${floor}ms)`);
        }
        if (finishTime > r.maxTotalMs) {
            throw new HttpsError('invalid-argument', `Finish too slow: ${finishTime}ms (max: ${r.maxTotalMs}ms)`);
        }
    }

    async function checkAnomalies(legId, totalTime) {
        const snapshot = await db.ref(path(legId))
            .orderByChild('validated')
            .equalTo(true)
            .once('value');

        if (!snapshot.exists()) return false;

        const times = Object.values(snapshot.val()).map(entry => entry.totalTime);
        if (times.length < 10) return false; // Not enough data for statistical analysis

        const mean = times.reduce((a, b) => a + b, 0) / times.length;
        const variance = times.reduce((sum, time) => sum + Math.pow(time - mean, 2), 0) / times.length;
        const zScore = Math.abs((totalTime - mean) / Math.sqrt(variance));
        return zScore > 3;
    }

    // Returns a session ID and a server-side secret for the proof chain. A
    // table board also states its protocol and gate count: the client submits
    // only when both match the leg it built.
    async function startRun(data, context) {
        // Only a game account (anonymous or Google) may start a run: its uid is kept on the session
        const player = accounts.player(context);
        const { legId, deviceFingerprint } = data || {};
        if (!boards.isBoardId(legId)) {
            throw new HttpsError('invalid-argument', 'Invalid leg ID');
        }
        if (!deviceFingerprint || typeof deviceFingerprint !== 'string') {
            throw new HttpsError('invalid-argument', 'Invalid device fingerprint');
        }

        await checkRateLimit(deviceFingerprint);
        await accounts.checkRate(player.uid);

        const r = rule(legId);
        const sessionToken = randomBytes(32).toString('hex');
        const sessionRef = db.ref('sessions').push();
        const startTime = now();
        const session = {
            legId,
            startTime,
            token: sessionToken,
            deviceFingerprint,
            uid: player.uid,
            expiresAt: startTime + r.ttlMs
        };
        if (isTable(legId)) {
            session.protocol = r.protocol;
            session.gates = r.gates;
        }
        await sessionRef.set(session);

        console.log(`Session created: ${sessionRef.key} for leg ${legId}`);

        // The server owns the name limit; a client that gets no nameMax keeps exactly 4
        const reply = { sessionId: sessionRef.key, sessionToken, nameMax: NAME_MAX };
        if (isTable(legId)) {
            reply.protocol = r.protocol;
            reply.gates = r.gates;
        }
        return reply;
    }

    async function submitRun(data, context) {
        const player = accounts.player(context);
        data = data || {};
        const { sessionId, playerName, checkpointTimes, proofChain } = data;

        if (!sessionId || typeof sessionId !== 'string') {
            throw new HttpsError('invalid-argument', 'Invalid session ID');
        }
        const name = typeof playerName === 'string' ? playerName.normalize('NFC').trim().toUpperCase() : '';
        // Case mapping can grow a name ('ß' becomes 'SS'), so the length is checked on the name that is stored
        if (name.length < NAME_MIN || name.length > NAME_MAX) {
            throw new HttpsError('invalid-argument', `Player name must be ${NAME_MIN} to ${NAME_MAX} characters`);
        }
        // Control and format characters (zero-width, bidi) would make a name invisible or flip its display
        if (/\p{C}/u.test(name)) {
            throw new HttpsError('invalid-argument', 'Player name must not contain control characters');
        }

        const sessionRef = db.ref(`sessions/${sessionId}`);
        const sessionSnapshot = await sessionRef.once('value');
        if (!sessionSnapshot.exists()) {
            throw new HttpsError('not-found', 'Session not found or expired');
        }
        const session = sessionSnapshot.val();
        if (session.expiresAt < now()) {
            await sessionRef.remove();
            throw new HttpsError('deadline-exceeded', 'Session expired');
        }
        // A session is the account's that started it (a session from before accounts has no uid and is refused too)
        if (session.uid !== player.uid) {
            throw new HttpsError('permission-denied', 'This run was started by another game account');
        }

        // The board, its rules and its store come from the server's table
        // for the leg the session was opened for, never from this request
        const r = rule(session.legId);
        const long = r.protocol === 2;
        if (!Array.isArray(checkpointTimes) || checkpointTimes.length !== r.gates) {
            throw new HttpsError('invalid-argument', `Must have exactly ${r.gates} checkpoint times`);
        }
        if (!Array.isArray(proofChain) || proofChain.length !== r.gates) {
            throw new HttpsError('invalid-argument', `Must have exactly ${r.gates} proofs`);
        }

        const lastProof = validateProofChain(session.legId, r.gates, checkpointTimes, proofChain, session.token);

        // The bike the run was ridden on (a world board keeps the best ghost of each bike): a bike id, else none
        const bike = typeof data.bike === 'string' && BIKE_ID.test(data.bike) ? data.bike : null;
        const roaming = boards.roams(session.legId, bike, worlds);

        let totalTime;
        let extra = {};
        if (long) {
            const { finishTime, finishProof, restarts } = data;
            if (!Number.isFinite(finishTime) || typeof finishProof !== 'string') {
                throw new HttpsError('invalid-argument', 'Missing finish time or finish proof');
            }
            if (!Number.isInteger(restarts) || restarts < 0 || restarts > r.maxRestarts) {
                throw new HttpsError('invalid-argument', `Restarts must be a whole number from 0 to ${r.maxRestarts}`);
            }
            if (finishProof !== hmac(session.token, `${session.legId}:F:${finishTime}:${restarts}:${lastProof}`)) {
                throw new HttpsError('permission-denied', 'Invalid finish proof');
            }
            // (a bike that goes where it likes is held to its own rules: boards.roamRule)
            validateLongPhysics(roaming ? boards.roamRule(session.legId, bike, worlds, courses || boards.lines) : r, checkpointTimes, finishTime, restarts);
            totalTime = finishTime;
            extra = { protocol: 2, finishTime, restarts };
        } else {
            validateLegacyPhysics(checkpointTimes);
            totalTime = checkpointTimes[checkpointTimes.length - 1];
        }

        if (bike) extra.bike = bike;

        const flagged = await checkAnomalies(session.legId, totalTime);

        // A world board's run may bring its trace (the ghost): judged against this run, kept only for the board's
        // best runs. A trace that fails costs the run nothing
        let ghost = ghosts.judge(data.trace, {
            boardId: session.legId,
            finishTime: totalTime,
            restarts: extra.restarts || 0,
            checkpointTimes,
            bike: bike || undefined,
            roams: roaming
        });
        if (ghost.state === 'valid' && flagged) ghost = { state: 'dropped', reason: 'the run is flagged' };
        if (ghost.state === 'rejected') console.warn(`Ghost rejected for leg ${session.legId}: ${ghost.reason}`);

        // A session gives one row. Two sends of one run at the same time both read the session above, so the one that
        // takes it here writes the row. The first call of a transaction can see null for a session that is there:
        // null is returned as it is, and the database then calls again with what it holds
        const taken = await sessionRef.transaction(held => {
            if (held === null) return null;
            return held.taken ? undefined : { ...held, taken: true };
        });
        if (!taken.committed || !taken.snapshot.exists()) {
            throw new HttpsError('not-found', 'Session not found or expired');
        }

        const boardPath = path(session.legId);
        const entryRef = db.ref(boardPath).push();
        try {
            await entryRef.set({
                playerName: name,
                totalTime,
                checkpointTimes,
                ...extra,
                finishTimestamp: now(),
                deviceFingerprint: session.deviceFingerprint,
                // Never sent to a client: whose row it is (for deleteMyData) and whether it came from a Google account
                uid: player.uid,
                verified: player.google,
                validated: true,
                flagged
            });
        } catch (error) {
            // No row was written, so the player may send the run again
            await sessionRef.update({ taken: null });
            throw error;
        }
        await accounts.ownRow(player.uid, boardPath, entryRef.key);

        // Delete session (one-time use)
        await sessionRef.remove();

        console.log(`Run submitted: ${entryRef.key} for leg ${session.legId}, time: ${totalTime}ms, flagged: ${flagged}`);

        const leaderboardSnapshot = await db.ref(boardPath).orderByChild('totalTime').once('value');
        let rank = 1;
        if (leaderboardSnapshot.exists()) {
            Object.values(leaderboardSnapshot.val()).forEach(entry => {
                if (entry.validated && entry.totalTime < totalTime) rank++;
            });
        }

        const reply = { entryId: entryRef.key, rank, flagged, verified: player.google };
        if (ghost.state === 'valid') ghost = await ghosts.keep(session.legId, boardPath, entryRef.key, { totalTime, playerName: name, bike, uid: player.uid, verified: player.google }, data.trace);
        if (ghost.state !== 'none') reply.ghost = ghost.reason ? { state: ghost.state, reason: ghost.reason } : { state: ghost.state };
        return reply;
    }

    async function getLeaderboard(data) {
        const { legId, limit = 10 } = data || {};
        if (!boards.isBoardId(legId)) {
            throw new HttpsError('invalid-argument', 'Invalid leg ID');
        }

        if (!Number.isInteger(limit) || limit < 1 || limit > ROWS_MAX) {
            throw new HttpsError('invalid-argument', `The limit must be a whole number from 1 to ${ROWS_MAX}`);
        }

        const snapshot = await db.ref(path(legId))
            .orderByChild('totalTime')
            .limitToFirst(limit)
            .once('value');

        // A world board also lists its ghosts (the best runs and the best on each bike), each with its bike
        const ghostList = boards.isWorld(legId, worlds) ? { ghosts: await ghosts.list(legId) } : {};
        // (`pictures`: this server can show them, so the game offers the switch: myPicture)
        if (!snapshot.exists()) return { entries: [], pictures: true, ...ghostList };
        const pictures = await accounts.picturesOf(Object.values(snapshot.val()).filter(entry => entry.verified === true).map(entry => entry.uid));

        const entries = Object.entries(snapshot.val())
            .filter(([, entry]) => entry.validated)
            .sort((a, b) => a[1].totalTime - b[1].totalTime)
            .slice(0, limit)
            .map(([id, entry], index) => ({
                rank: index + 1,
                playerName: entry.playerName,
                totalTime: entry.totalTime,
                // Lets the client show the rider's gap to the record at each gate
                checkpointTimes: Array.isArray(entry.checkpointTimes) ? entry.checkpointTimes : null,
                restarts: Number.isInteger(entry.restarts) ? entry.restarts : 0,
                flagged: entry.flagged || false,
                // Sent from a Google account: the board marks the initials. The uid is never sent
                verified: entry.verified === true,
                ...(entry.verified === true && pictures.has(entry.uid) ? { picture: pictures.get(entry.uid) } : {}),
                ...(typeof entry.bike === 'string' ? { bike: entry.bike } : {}),
                // A world board's row with its ghost kept: the game fetches it by the entry (getGhost)
                ...(entry.ghost === true ? { ghost: true, entryId: id } : {})
            }));

        return { entries, pictures: true, ...ghostList };
    }

    async function cleanupExpiredSessions() {
        const sessionsRef = db.ref('sessions');
        const snapshot = await sessionsRef.once('value');

        const updates = {};
        let count = 0;
        Object.entries(snapshot.exists() ? snapshot.val() : {}).forEach(([sessionId, session]) => {
            if (session.expiresAt < now()) {
                updates[sessionId] = null;
                count++;
            }
        });

        if (count > 0) {
            await sessionsRef.update(updates);
            console.log(`Cleaned up ${count} expired sessions`);
        } else {
            console.log('No expired sessions to clean up');
        }
        const boardsGone = await ghosts.cleanup();
        if (boardsGone > 0) console.log(`Removed the ghosts of ${boardsGone} boards the server no longer has`);
        return null;
    }

    // deleteMyData: the account's rows and their ghosts, its sessions, its bests and the account itself
    async function deleteMyData(data, context) {
        return accounts.deleteMyData(context, async (boardPath, entryId) => {
            const boardId = boardPath.split('/').slice(1).join('/');
            await db.ref(`${boardPath}/${entryId}`).remove();
            await ghosts.forget(boardId, entryId);
        });
    }

    return {
        startRun,
        submitRun,
        getLeaderboard,
        getGhost: ghosts.getGhost,
        myPicture: accounts.myPicture,
        cleanupExpiredSessions,
        getMyBests: (data, context) => accounts.getMyBests(context),
        saveBests: (data, context) => accounts.saveBests(data, context),
        deleteMyData
    };
}

module.exports = { createHandlers };
