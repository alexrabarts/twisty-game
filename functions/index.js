// firebase-functions 6+ exports the 2nd gen API from its root; these stay
// 1st gen through the /v1 path, so names, URLs and the schedule do not move.
const functions = require('firebase-functions/v1');
const { initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const { createHandlers } = require('./lib/handlers');

initializeApp();

// The rules live in lib/ so they run without Firebase; this file only wires
// them to the real database and the callable and schedule triggers.
const handlers = createHandlers({
    db: getDatabase(),
    HttpsError: functions.https.HttpsError
});

exports.startRun = functions.https.onCall((data, context) => handlers.startRun(data, context));

exports.submitRun = functions.https.onCall((data, context) => handlers.submitRun(data, context));

exports.getLeaderboard = functions.https.onCall((data, context) => handlers.getLeaderboard(data, context));

// The trace of one world board row's ghost (functions/lib/ghosts.js)
exports.getGhost = functions.https.onCall((data, context) => handlers.getGhost(data, context));

// Scheduled function to clean up expired sessions. Runs every hour
exports.cleanupExpiredSessions = functions.pubsub
    .schedule('every 1 hours')
    .onRun(context => handlers.cleanupExpiredSessions(context));
