// firebase-functions 6+ exports the 2nd gen API from its root; these stay
// 1st gen through the /v1 path, so names, URLs and the schedule do not move.
const functions = require('firebase-functions/v1');
const { initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const { getAuth } = require('firebase-admin/auth');
const { createHandlers } = require('./lib/handlers');

initializeApp();

// The rules live in lib/ so they run without Firebase; this file only wires
// them to the real database and the callable and schedule triggers.
const handlers = createHandlers({
    db: getDatabase(),
    HttpsError: functions.https.HttpsError,
    // deleteMyData removes the player's Firebase Authentication account last
    deleteUser: uid => getAuth().deleteUser(uid),
    // (the Google provider's own: an account linked from an anonymous one has none at its top level)
    pictureOf: async (uid) => {
        const user = await getAuth().getUser(uid);
        const google = user.providerData.find(p => p.providerId === 'google.com');
        return (google && google.photoURL) || user.photoURL || null;
    }
});

exports.startRun = functions.https.onCall((data, context) => handlers.startRun(data, context));

exports.submitRun = functions.https.onCall((data, context) => handlers.submitRun(data, context));

exports.getLeaderboard = functions.https.onCall((data, context) => handlers.getLeaderboard(data, context));

// The trace of one world board row's ghost (functions/lib/ghosts.js)
exports.getGhost = functions.https.onCall((data, context) => handlers.getGhost(data, context));

// The player's game account (lib/accounts.js): a Google account's bests, and the deletion of all an account sent.
// The callables read context.auth; startRun and submitRun refuse a call without it
exports.getMyBests = functions.https.onCall((data, context) => handlers.getMyBests(data, context));

exports.saveBests = functions.https.onCall((data, context) => handlers.saveBests(data, context));

// Whether the player's Google picture stands beside their rows on the boards (the player's own switch)
exports.myPicture = functions.https.onCall((data, context) => handlers.myPicture(data, context));

exports.deleteMyData = functions.https.onCall((data, context) => handlers.deleteMyData(data, context));

// Scheduled function to clean up expired sessions. Runs every hour
exports.cleanupExpiredSessions = functions.pubsub
    .schedule('every 1 hours')
    .onRun(context => handlers.cleanupExpiredSessions(context));
