// The ghosts of a world board's best runs: the trace of each run it keeps (lib/ghosttrace.js, a copy of the game's
// js/world/ghosttrace.js), apart from the board's rows so a read of the board never carries them.
//
// Which runs keep a ghost: the board's TOP fastest, and the fastest on each bike (so a rider can race a ghost of a bike
// like their own). A ghost that is neither any more (a faster run on the same bike, or one that left the top) is
// deleted, so a board holds at most TOP + one per bike. No ghost is kept per player: the player's own best stays in
// their browser (js/world/ghost.js, GhostStore).
//
//   ghosts/<board id>/<entry id>      { trace (base64), totalTime, playerName, bike }
//   ghostIndex/<board id>/<entry id>  { totalTime, playerName, bike }: the small list the pruning and the board read
//   <board path>/<entry id>.ghost     true while the row's ghost is kept
//
// A trace is judged against the run it came with (GhostTrace.validate: the board, the bike, the times, the restarts)
// and the board's timing lines (functions/world-gates.json, written by tools/world/ghost-gates.mjs). A trace that
// fails is dropped and the run stands: the run's own times are judged by the board's rules as before. A ghost belongs
// to its board id, which holds the board's version: a new version starts with no ghosts, and the hourly clean-up
// removes those of a board the server no longer has.
const GhostTrace = require('./ghosttrace');
const boards = require('./boards');
const gates = require('../world-gates.json');

// The fastest runs of a board that keep their ghost, whatever their bike
const TOP = 10;

// The longest trace text taken: base64 of the most bytes a trace may be
const MAX_TEXT = Math.ceil(GhostTrace.MAX_BYTES / 3) * 4;

const ENTRY_ID = /^[A-Za-z0-9_-]{1,64}$/;

// A bike id as the game names its bikes (BIKE_MODELS keys)
const BIKE_ID = /^[a-z0-9_-]{1,32}$/;

function createGhosts({ db, HttpsError, worlds = boards.worlds, courses = gates, top = TOP, picturesOf = async () => new Map() }) {
    const isWorld = boardId => boards.isWorld(boardId, worlds);

    // Whether `text` is the trace of this run: {state: 'valid', trace} when it is, {state, reason} when not
    function judge(text, run) {
        if (text === undefined || text === null) return { state: 'none' };
        if (!isWorld(run.boardId)) return { state: 'dropped', reason: 'this board keeps no ghosts' };
        if (typeof run.bike !== 'string' || !BIKE_ID.test(run.bike)) return { state: 'rejected', reason: 'the run names no bike' };
        if (typeof text !== 'string' || text.length > MAX_TEXT) return { state: 'rejected', reason: `a trace is text of ${MAX_TEXT} characters at most` };
        let trace;
        try {
            trace = GhostTrace.unpack(GhostTrace.fromBase64(text));
        } catch (error) {
            return { state: 'rejected', reason: error.message };
        }
        const course = courses[run.boardId];
        if (!course) return { state: 'dropped', reason: 'no timing lines are known for this board' };
        const reason = GhostTrace.validate(trace, run, course);
        if (reason) return { state: 'rejected', reason };
        return { state: 'valid', trace };
    }

    // The entries that keep a ghost, of rows [entryId, {totalTime, bike}]: the TOP fastest and the fastest on each bike
    // (the earlier entry on a tie: the order of the list)
    function kept(rows) {
        const sorted = rows.slice().sort((a, b) => a[1].totalTime - b[1].totalTime);
        const keep = new Set(sorted.slice(0, top).map(([id]) => id));
        const bikes = new Set();
        for (const [id, row] of sorted) {
            if (bikes.has(row.bike)) continue;
            bikes.add(row.bike);
            keep.add(id);
        }
        return keep;
    }

    // The board's ghosts as the index holds them: [entryId, {totalTime, playerName, bike}]
    async function index(boardId) {
        const snapshot = await db.ref(`ghostIndex/${boardId}`).once('value');
        return snapshot.exists() ? Object.entries(snapshot.val()).filter(([, row]) => row && typeof row === 'object') : [];
    }

    // Keeps the ghost of entry `entryId` when the run is among those that keep one, and deletes the ghosts that no
    // longer are. `entry`: {totalTime, playerName, bike}
    async function keep(boardId, boardPath, entryId, entry, text) {
        const rows = await index(boardId);
        const row = { totalTime: entry.totalTime, playerName: entry.playerName, bike: entry.bike, verified: entry.verified === true };
        const keepers = kept([...rows, [entryId, row]]);
        if (!keepers.has(entryId)) return { state: 'dropped', reason: `only the ${top} best runs and the best on each bike keep a ghost` };
        // The ghost keeps its account's uid (never sent) so deleteMyData finds it; the index needs none
        await db.ref(`ghosts/${boardId}/${entryId}`).set({ trace: text, ...row, ...(entry.uid ? { uid: entry.uid } : {}) });
        await db.ref(`ghostIndex/${boardId}/${entryId}`).set(row);
        await db.ref(`${boardPath}/${entryId}/ghost`).set(true);
        for (const [id] of rows) {
            if (keepers.has(id)) continue;
            await db.ref(`ghosts/${boardId}/${id}`).remove();
            await db.ref(`ghostIndex/${boardId}/${id}`).remove();
            await db.ref(`${boardPath}/${id}/ghost`).remove();
        }
        return { state: 'stored' };
    }

    // The board's ghosts for its reply: fastest first, each with the bike it was ridden on
    async function list(boardId) {
        if (!isWorld(boardId)) return [];
        return (await index(boardId))
            .sort((a, b) => a[1].totalTime - b[1].totalTime)
            .map(([entryId, row]) => ({ entryId, playerName: row.playerName, totalTime: row.totalTime, bike: row.bike, verified: row.verified === true }));
    }

    // The callable: the trace of one ghost, by its entry, the fastest on a bike ({legId, bike}), or the leg record
    // ({legId, record: true}: the board's fastest ghost on any bike)
    async function getGhost(data) {
        const { legId, entryId, bike, record } = data || {};
        if (typeof legId !== 'string' || !isWorld(legId)) throw new HttpsError('invalid-argument', 'Invalid board');
        let id = entryId;
        if (id === undefined && record === true) {
            const best = (await list(legId))[0];
            if (!best) throw new HttpsError('not-found', 'No ghost on this board');
            id = best.entryId;
        } else if (id === undefined && typeof bike === 'string' && BIKE_ID.test(bike)) {
            const best = (await list(legId)).find(row => row.bike === bike);
            if (!best) throw new HttpsError('not-found', 'No ghost on this bike');
            id = best.entryId;
        }
        if (typeof id !== 'string' || !ENTRY_ID.test(id)) throw new HttpsError('invalid-argument', 'Invalid entry');
        const snapshot = await db.ref(`ghosts/${legId}/${id}`).once('value');
        if (!snapshot.exists()) throw new HttpsError('not-found', 'No ghost for this run');
        const ghost = snapshot.val();
        const picture = ghost.verified === true ? (await picturesOf([ghost.uid])).get(ghost.uid) : undefined;
        return { ...(picture ? { picture } : {}), entryId: id, trace: ghost.trace, totalTime: ghost.totalTime, playerName: ghost.playerName, bike: ghost.bike, verified: ghost.verified === true };
    }

    // The ghosts of boards the server no longer has (a board's new version): removed whole
    async function cleanup() {
        const snapshot = await db.ref('ghostIndex').once('value');
        if (!snapshot.exists()) return 0;
        let removed = 0;
        for (const boardId of Object.keys(snapshot.val())) {
            if (isWorld(boardId)) continue;
            await db.ref(`ghosts/${boardId}`).remove();
            await db.ref(`ghostIndex/${boardId}`).remove();
            removed++;
        }
        return removed;
    }

    // One row's ghost removed (deleteMyData). The next run that keeps a ghost prunes the board as before
    async function forget(boardId, entryId) {
        await db.ref(`ghosts/${boardId}/${entryId}`).remove();
        await db.ref(`ghostIndex/${boardId}/${entryId}`).remove();
    }

    return { judge, keep, kept, list, getGhost, cleanup, forget, TOP: top, MAX_TEXT };
}

module.exports = { createGhosts, TOP, MAX_TEXT, BIKE_ID };
