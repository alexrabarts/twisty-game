// The player's game account on the server: who may start and send a run, how often, the Google account's bests, and
// the deletion of everything an account sent. No dependencies on Firebase, so the rules run in the tests.
//
// Every run comes from a Firebase Authentication account (js/account.js): anonymous for every player, Google when the
// player links it. The callable's context carries the uid and the ID token's claims. The game reads only the uid and
// the sign-in provider, and the picture's address when the player asks to show it; it never reads, stores or returns an
// email or a display name.
//
//   sessions/<id>.uid                     the account that started the run; submitRun takes it from that account only
//   <board path>/<entry id>.uid           whose row it is (never sent); .verified true when it came from Google
//   ghosts/<board id>/<entry id>.uid      whose ghost it is (never sent)
//   userRows/<uid>/<entry id>             the board path of each row the account sent: deleteMyData's list
//   rateLimits/<uid>                      {hourStart, hourCount, dayStart, dayCount}: runs started per account
//   personalBests/<uid>/<board id>/<bike> {timeMs, trace, at}: a Google account's best of each world stage and bike
//   pictures/<uid>                        the address of a Google account's picture, only while its player shows it on the
//                                         boards (myPicture)
const GhostTrace = require('./ghosttrace');
const boards = require('./boards');
const { MAX_TEXT, BIKE_ID } = require('./ghosts');

// Runs one account may start: about one every 15 s for an hour, and a long day's riding. The device limit
// (handlers.js) stays, as a new anonymous account is free to make
const HOURLY = 240;
const DAILY = 2000;

// saveBests: bests in one call, and bests one account may hold (the world's stages times its bikes, with room)
const BESTS_PER_CALL = 10;
const MAX_BESTS = 400;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function createAccounts({ db, now = Date.now, HttpsError, worlds = boards.worlds, deleteUser = async () => {}, pictureOf = async () => null, hourly = HOURLY, daily = DAILY }) {
    // The caller's account: {uid, google}. A call without one is refused
    function player(context) {
        const auth = context && context.auth;
        const uid = auth && typeof auth.uid === 'string' ? auth.uid : '';
        if (!uid) throw new HttpsError('unauthenticated', 'A game account is needed to send a time');
        const claims = (auth.token && auth.token.firebase) || {};
        const identities = claims.identities && typeof claims.identities === 'object' ? claims.identities : {};
        const google = claims.sign_in_provider === 'google.com' || Object.prototype.hasOwnProperty.call(identities, 'google.com');
        return { uid, google };
    }

    // A Google account only (the bests that follow the player)
    function googlePlayer(context) {
        const p = player(context);
        if (!p.google) throw new HttpsError('failed-precondition', 'Bests are kept on the server for a Google account only');
        return p;
    }

    // A picture's address as Google gives it, in one size, or null: the boards show no picture from anywhere else
    function pictureUrl(text) {
        const found = typeof text === 'string' && text.length <= 500 ? /^https:\/\/lh\d+\.googleusercontent\.com\/[A-Za-z0-9_\-./]+/.exec(text) : null;
        return found ? `${found[0]}=s96-c` : null;
    }

    // myPicture({show}): whether the account's picture stands beside its rows on the boards, for every player to see.
    // Off until the player turns it on (true), and off again takes the address away (false); without `show` it only
    // says. The address comes from the account itself (pictureOf), never from the request. {shown}
    async function myPicture(data, context) {
        const { uid } = googlePlayer(context);
        const ref = db.ref(`pictures/${uid}`);
        const show = data ? data.show : undefined;
        if (show === false) {
            await ref.remove();
            return { shown: false };
        }
        if (show !== true) return { shown: (await ref.once('value')).exists() };
        const url = pictureUrl(await pictureOf(uid));
        if (!url) throw new HttpsError('failed-precondition', 'This Google account has no picture');
        await ref.set(url);
        return { shown: true };
    }

    // The pictures shown of these accounts: a Map of uid to address
    async function picturesOf(uids) {
        const found = new Map();
        await Promise.all([...new Set(uids)].filter(uid => typeof uid === 'string' && uid).map(async (uid) => {
            const snapshot = await db.ref(`pictures/${uid}`).once('value');
            const url = snapshot.exists() ? pictureUrl(snapshot.val()) : null;
            if (url) found.set(uid, url);
        }));
        return found;
    }

    // Counts a run against the account's hour and day; refuses it past either limit
    async function checkRate(uid) {
        const ref = db.ref(`rateLimits/${uid}`);
        const snapshot = await ref.once('value');
        const t = now();
        const kept = snapshot.exists() ? snapshot.val() : {};
        const hourNew = !(kept.hourStart > t - HOUR_MS);
        const dayNew = !(kept.dayStart > t - DAY_MS);
        const next = {
            hourStart: hourNew ? t : kept.hourStart,
            hourCount: (hourNew ? 0 : kept.hourCount || 0) + 1,
            dayStart: dayNew ? t : kept.dayStart,
            dayCount: (dayNew ? 0 : kept.dayCount || 0) + 1
        };
        if (next.hourCount > hourly) throw new HttpsError('resource-exhausted', `Rate limit exceeded: ${hourly} runs per hour for one account`);
        if (next.dayCount > daily) throw new HttpsError('resource-exhausted', `Rate limit exceeded: ${daily} runs per day for one account`);
        await ref.set(next);
    }

    async function ownRow(uid, boardPath, entryId) {
        await db.ref(`userRows/${uid}/${entryId}`).set(boardPath);
    }

    // Why one best from the client cannot be kept, or null. A best is the player's own and never on a board, but the
    // server keeps only a trace of a world stage that is that stage's, that bike's and that time, at or over its floor
    function judgeBest(best) {
        if (!best || typeof best !== 'object') return 'not a best';
        const { boardId, bike, timeMs, trace } = best;
        if (typeof boardId !== 'string' || !boards.isWorld(boardId, worlds)) return 'not a world stage';
        if (typeof bike !== 'string' || !BIKE_ID.test(bike)) return 'no bike';
        if (!Number.isSafeInteger(timeMs) || timeMs <= 0) return 'no time';
        if (typeof trace !== 'string' || trace.length > MAX_TEXT) return `a trace is text of ${MAX_TEXT} characters at most`;
        let unpacked;
        try {
            unpacked = GhostTrace.unpack(GhostTrace.fromBase64(trace));
        } catch (error) {
            return error.message;
        }
        if (unpacked.boardId !== boardId || unpacked.bike !== bike || unpacked.timeMs !== timeMs) return 'the trace is of another ride';
        const r = boards.roams(boardId, bike, worlds) ? boards.roamRule(boardId, bike, worlds) : boards.ruleFor(boardId, undefined, undefined, worlds);
        if (timeMs < r.minTotalMs || timeMs > r.maxTotalMs) return 'the time is outside the stage\'s limits';
        return null;
    }

    // saveBests({bests: [{boardId, bike, timeMs, trace}]}): each kept where it beats the one kept. {kept, refused}
    async function saveBests(data, context) {
        const { uid } = googlePlayer(context);
        const list = data && Array.isArray(data.bests) ? data.bests : null;
        if (!list || list.length > BESTS_PER_CALL) throw new HttpsError('invalid-argument', `Send 0 to ${BESTS_PER_CALL} bests`);
        const ref = db.ref(`personalBests/${uid}`);
        const snapshot = await ref.once('value');
        const held = snapshot.exists() ? snapshot.val() : {};
        let count = Object.values(held).reduce((n, byBike) => n + Object.keys(byBike || {}).length, 0);
        let kept = 0;
        const refused = [];
        for (const best of list) {
            const reason = judgeBest(best);
            if (reason) {
                refused.push(reason);
                continue;
            }
            const old = held[best.boardId] && held[best.boardId][best.bike];
            if (old && old.timeMs <= best.timeMs) continue;
            if (!old && count >= MAX_BESTS) {
                refused.push(`an account keeps ${MAX_BESTS} bests at most`);
                continue;
            }
            const row = { timeMs: best.timeMs, trace: best.trace, at: now() };
            await db.ref(`personalBests/${uid}/${best.boardId}/${best.bike}`).set(row);
            held[best.boardId] = { ...(held[best.boardId] || {}), [best.bike]: row };
            if (!old) count++;
            kept++;
        }
        return { kept, refused };
    }

    // getMyBests: the account's bests of the stages the server still has: [{boardId, bike, timeMs, trace}]
    async function getMyBests(context) {
        const { uid } = player(context);
        const snapshot = await db.ref(`personalBests/${uid}`).once('value');
        const bests = [];
        for (const [boardId, byBike] of Object.entries(snapshot.exists() ? snapshot.val() : {})) {
            if (!boards.isWorld(boardId, worlds)) continue;
            for (const [bike, row] of Object.entries(byBike || {})) {
                if (row && typeof row.trace === 'string') bests.push({ boardId, bike, timeMs: row.timeMs, trace: row.trace });
            }
        }
        return { bests };
    }

    // deleteMyData: every row the account sent leaves its board, with its ghost (removeRow), then its sessions, its
    // rate count, its bests and the account itself. Rows are removed, not kept without the uid: initials, a time and
    // a date can still point at a person in a small group of riders, and "delete my data" should leave nothing.
    // Rows sent before accounts carry no uid and cannot be found
    async function deleteMyData(context, removeRow) {
        const { uid } = player(context);
        const owned = await db.ref(`userRows/${uid}`).once('value');
        let rows = 0;
        for (const [entryId, boardPath] of Object.entries(owned.exists() ? owned.val() : {})) {
            if (typeof boardPath !== 'string' || !/^(courseBoards|leaderboards)\//.test(boardPath)) continue;
            const row = await db.ref(`${boardPath}/${entryId}`).once('value');
            if (row.exists() && row.val().uid !== uid) continue;
            await removeRow(boardPath, entryId);
            rows++;
        }
        const sessions = await db.ref('sessions').orderByChild('uid').equalTo(uid).once('value');
        for (const sessionId of Object.keys(sessions.exists() ? sessions.val() : {})) await db.ref(`sessions/${sessionId}`).remove();
        const bests = await db.ref(`personalBests/${uid}`).once('value');
        const bestCount = Object.values(bests.exists() ? bests.val() : {}).reduce((n, byBike) => n + Object.keys(byBike || {}).length, 0);
        await db.ref(`personalBests/${uid}`).remove();
        await db.ref(`pictures/${uid}`).remove();
        await db.ref(`userRows/${uid}`).remove();
        await db.ref(`rateLimits/${uid}`).remove();
        try {
            await deleteUser(uid);
        } catch (error) {
            if (!error || error.code !== 'auth/user-not-found') throw new HttpsError('internal', 'The data is deleted, but the account could not be');
        }
        return { rows, bests: bestCount };
    }

    return { player, checkRate, ownRow, saveBests, getMyBests, deleteMyData, judgeBest, myPicture, picturesOf };
}

module.exports = { createAccounts, HOURLY, DAILY, BESTS_PER_CALL, MAX_BESTS };
