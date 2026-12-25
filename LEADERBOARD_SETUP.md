# Leaderboard Setup Guide

This guide explains how to set up the Firebase Realtime Database leaderboard for Twisty Game.

## Overview

The leaderboard system uses:
- **Firebase Realtime Database** for data storage
- **Firebase Cloud Functions** for server-side validation and anti-cheat
- **HMAC-based cryptographic proofs** to prevent cheating
- **Physics validation** to reject impossible times
- **Statistical anomaly detection** to flag outliers

## Prerequisites

1. Node.js 22 installed (the functions' runtime; firebase-admin 14 needs it)
2. Firebase CLI installed: `npm install -g firebase-tools`
3. Firebase project created

## Step 1: Create Firebase Project

1. Go to https://console.firebase.google.com/
2. Click "Add project"
3. Name it `twisty-game-leaderboard`
4. Disable Google Analytics (optional)
5. Create project

## Step 2: Enable Realtime Database

1. In Firebase Console, go to "Realtime Database"
2. Click "Create Database"
3. Choose location (e.g., `us-central1`)
4. Start in **test mode** (we'll deploy rules later)

## Step 3: Get Firebase Config

1. Go to Project Settings (gear icon)
2. Scroll to "Your apps"
3. Click "Add app" → Web app
4. Register app with nickname "twisty-game-web"
5. Copy the `firebaseConfig` object

## Step 4: Update Firebase Config

Edit `js/firebase-config.js` and replace the placeholder config:

```javascript
const firebaseConfig = {
    apiKey: "YOUR_API_KEY",
    authDomain: "twisty-game-leaderboard.firebaseapp.com",
    databaseURL: "https://twisty-game-leaderboard-default-rtdb.firebaseio.com",
    projectId: "twisty-game-leaderboard",
    storageBucket: "twisty-game-leaderboard.appspot.com",
    messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
    appId: "YOUR_APP_ID"
};
```

## Step 5: Initialize Firebase CLI

```bash
firebase login
firebase use --add
# Select your project: twisty-game-leaderboard
# Set alias: default
```

## Step 6: Install Cloud Functions Dependencies

```bash
cd functions
npm install
```

## Step 7: Deploy to Firebase

```bash
# Deploy database rules
firebase deploy --only database

# Deploy cloud functions
firebase deploy --only functions

# Deploy hosting (optional)
firebase deploy --only hosting
```

## Step 8: Verify Deployment

1. Go to Firebase Console → Realtime Database
2. You should see the security rules deployed
3. Go to Functions → you should see 8 functions:
   - `startRun`
   - `submitRun`
   - `getLeaderboard`
   - `getGhost`
   - `getMyBests`
   - `saveBests`
   - `deleteMyData`
   - `cleanupExpiredSessions`

## Step 9: Test Locally (Optional)

To test with Firebase emulators before deploying:

```bash
# Install emulator
firebase init emulators
# Select: Functions, Database

# Start emulators
firebase emulators:start

# In js/firebase-config.js, the code uses the emulators only when the
# page URL has ?emulator
```

## Step 10: Run Tests

None of these need Firebase, the emulator or `functions/node_modules`:

```bash
# Server rules (handlers on an in-memory database), client service, the
# client against the real handlers, and the table contract
npm test -- tests/unit/functions-rules.test.js tests/unit/leaderboard.test.js tests/unit/board-contract.test.js tests/integration/leaderboard-flow.test.js

# The table of boards in functions/, with node's own test runner
cd functions && npm test
```

## Boards on the shared course and converted legs

`functions/courses.json` is the server's copy of `Course.boardTable()` (js/course.js):
one row per converted leg, `{ "<board id>": { "gates": 14, "segments": 700 } }`.
`tests/unit/board-contract.test.js` fails when the copy and the game differ.
It holds one row per converted leg (today `mountain-dawn-v3`).

| | Board not in the table | Board in the table |
|---|---|---|
| Protocol | 1 (today) | 2 |
| Store | `/leaderboards/{boardId}` | `/courseBoards/{boardId}` |
| Gates | exactly 5 | exactly the row's `gates` |
| Ranks on | the last gate time | the finish-line time (a restart adds no time: `penaltyMs` 0) |
| Limits | 2 s to 5 min cumulative per gate; session 15 min | 6 s to 8 min between gates; finish from `segments x 20 m / 82.28 m/s`, up to 40 min; session 45 min |
| `startRun` reply | `sessionId`, `sessionToken`, `nameMax` | also `protocol: 2` and `gates` |

The store path comes from the server's table, never from the client. An entry
written under `/leaderboards/{id}` by a server that did not know the row can
never become part of that board. Entries left under `/courseBoards/{id}` after
a rollback are deliberately unread; do not clean them up as orphans.

### Player names

A name is 1 to 5 characters on every board. `submitRun` trims it, counts it after
Unicode NFC normalisation, rejects control and format characters (zero-width and
bidi marks), and stores it uppercased. Names already on the boards (4 characters)
stay valid. The limit lives in the server (`NAME_MAX` in `functions/lib/handlers.js`)
and `startRun` states it as `nameMax`. A client that gets no `nameMax` keeps the
old rule of exactly 4 characters, so the client and the functions can deploy in
either order. The 1 to 5 rule reaches players only after
`firebase deploy --only functions`.

The client submits only when the server states the protocol and gate count of
the leg it built. A reply without those fields means a server that knows no
long boards. The client then shows "Time saved on this device. Online board
opens soon." and sends nothing.

`restarts` is self-reported. That is safe because a restart adds no time on a
converted or a world board (`penaltyMs` 0 in `functions/lib/boards.js`, since
2026-12-01: a crash costs the pick-up the rider is seen to play, so a board time
is the ride its ghost shows), so the count changes nothing a board ranks. Rows
from before then hold 5 s for each restart and stay on their boards: that only
ever made them slower. On the hill ride the floor still rises by its penalty for
each restart, so a lower count never helps there. A very stubborn run (many
restarts inside one gate gap) can push that gap past 8 min and be refused.

Deploy (the user's step; an agent never runs it):

```bash
cd functions && npm ci && npm test && firebase deploy --only functions
```

Effect check: `startRun` returns `nameMax: 5`, and for a board in the table
also `protocol` and `gates`.
Rollback: redeploy the previous commit's functions. `database.rules.json` needs
no change: `courseBoards` is closed to clients by default, and functions use the
admin SDK.

## The hill ride's board

`functions/hill-courses.json` is the server's copy of `HillBoard.row()` (js/hill/board.js).
`tests/unit/hill-board.test.js` fails when the copy and the game differ.
It holds one row, `village-hill-v1`: 3 gates, and a floor and a ceiling for each of the 4 parts of the course.

| | The hill board |
|---|---|
| Protocol | 2 |
| Store | `/courseBoards/village-hill-v1` |
| Gates | exactly 3 |
| Ranks on | the finish-line time, which includes 5 s per fall and 5 s per door missed (both signed in the proof chain) |
| Limits | each part at most 30 m/s and at least 0.5 m/s (plus 15 s per restart); the whole at least the sum of the floors plus 5 s per restart, at most 15 min; session 30 min |

Deploy (the user's step; an agent never runs it):

```bash
cd functions && npm ci && npm test && firebase deploy --only functions
```

Effect check: `startRun` with `legId: "village-hill-v1"` returns `protocol: 2` and `gates: 3`.
Until the deploy, the server has no row for the board. The client then sends nothing: the end card shows the time, the best and "Board unavailable: the online board for this ride is not open yet".
`database.rules.json` needs no change: `courseBoards` is closed to clients, and functions use the admin SDK.

## Database Structure

```
/leaderboards
  /{legId}
    /{entryId}
      playerName: "ALEX"
      totalTime: 50000
      checkpointTimes: [5000, 10000, ..., 50000]
      finishTimestamp: 1234567890
      deviceFingerprint: "abc123..."
      uid: "<the account's uid>"      (never sent to a client)
      verified: true                  (sent from a Google account)
      validated: true
      flagged: false

/sessions
  /{sessionId}
    legId: "mountain-dawn"
    startTime: 1234567890
    token: "secret-token-abc123"
    deviceFingerprint: "abc123..."
    uid: "<the account's uid>"
    expiresAt: 1234567890

/userRows/{uid}/{entryId}: "<board path>"         (deleteMyData's list)
/rateLimits/{uid}: {hourStart, hourCount, dayStart, dayCount}
/personalBests/{uid}/{boardId}/{bike}: {timeMs, trace, at}   (a Google account only)
```

Every path is closed to clients (`database.rules.json`): the functions read and write with the admin SDK, and `getLeaderboard` is the public read. Before accounts `leaderboards` was readable by anyone; it is closed now because a row holds its account's uid.

## Anti-Cheat Features

1. **Session Tokens**: Server generates 32-byte secret token per run
2. **Proof Chain**: Each checkpoint has HMAC proof chaining to previous
3. **Physics Validation** (board on the shared course; converted legs: see above):
   - Min checkpoint time: 2 seconds
   - Max checkpoint time: 5 minutes
   - Monotonic increase required
4. **Statistical Detection**: Flags times > 3σ from mean
5. **Rate Limiting**: 500 runs/hour and 5 000 runs/day per device fingerprint, and 240 runs/hour and 2 000 runs/day per game account (`functions/lib/accounts.js`)
6. **Game account**: `startRun` and `submitRun` need a Firebase Authentication account (see "Accounts"); a session is sent only by the account that started it

## Monitoring

### Check Leaderboard Data
```bash
# View database in console
firebase console:database

# Export data
firebase database:get /leaderboards/mountain-dawn
```

### View Logs
```bash
# Stream function logs
firebase functions:log --only startRun,submitRun

# View all logs
firebase functions:log
```

### Check Flagged Entries
Flagged entries have `flagged: true`. Review them manually:
```bash
firebase database:get /leaderboards/mountain-dawn | grep "flagged"
```

## Cost Estimates

Based on 1000 players, 10 runs each per month:

- **Realtime Database**:
  - Storage: ~$1/GB (minimal)
  - Bandwidth: ~$1/GB downloaded
  - **Est: $2-3/month**

- **Cloud Functions**:
  - Invocations: $0.40/million
  - 30,000 invocations = $0.01
  - **Est: $1-2/month**

**Total: ~$3-5/month**

## Troubleshooting

### "Firebase not initialized"
- Check that Firebase SDK scripts are loaded in `index.html`
- Verify firebaseConfig is correct in `js/firebase-config.js`

### "Permission denied"
- Ensure database rules are deployed: `firebase deploy --only database`
- Sessions and leaderboards should only be writable via Cloud Functions

### "Function not found"
- Deploy functions: `firebase deploy --only functions`
- Check function names match in code

### "Rate limit exceeded"
- This is expected behavior for anti-cheat
- Wait 1 hour or adjust limits in `functions/lib/handlers.js` (device) and `functions/lib/accounts.js` (account)

### "The online board needs a game account"
- The page could not sign in. Check that the Anonymous provider is on (Authentication → Sign-in method) and that the site's domain is under Authentication → Settings → Authorized domains

## World boards and ghosts

The server reads `functions/world-courses.json`: each `world-<stage>-v<version>` row with `kind: 'stage'` is a board of protocol 2 (the signed gate and finish times, the restart count), with a floor for each link (`gateFloorsMs`) and for the whole (`floorMs`), stored under `courseBoards/<id>` (`functions/lib/boards.js`, `WORLD`). A board's new version is a new id, so its times and its ghosts start empty.

A world run may send its trace (`trace`, base64 of `GhostTrace.pack`, at most 96 000 characters) and the bike it was ridden on (`bike`). The server judges the trace against the run (`GhostTrace.validate` in `functions/lib/ghosttrace.js`, a copy of `js/world/ghosttrace.js`): the board, the bike, the finish time, the restarts and the gate times are the run's; the trace's clock and the finish time agree within 50 ms (a version 2 trace adds nothing for a restart; a version 1 trace, recorded before 2026-12-01, adds the 5 s each restart then cost: `GhostTrace.penaltyOf`); it starts within 250 m of the start line; at each gate's time the bike is within 30 m of the gate (`functions/world-gates.json`); it ends within 30 m of the finish; and between two samples the bike never moves faster than 85 m/s, except where a restart put it down (3 km at most). A trace that fails is dropped with its reason in the reply (`ghost: {state: 'rejected', reason}`) and in the log; the run stands. A flagged run keeps no ghost.

The ghosts kept (`functions/lib/ghosts.js`): the board's 10 best runs, and the best run on each bike. A ghost that is neither any more is deleted (`ghosts/<id>/<entry>`, `ghostIndex/<id>/<entry>`, and the row's `ghost` flag). A board thus holds at most 10 + one per bike: with 10 boards, 19 bikes and a trace of about 6 bytes a sample (a 7-minute leg about 25 KB, a 10-minute one about 36 KB), at most 10 x 29 x 36 KB, about 10 MB. The hourly clean-up removes the ghosts of a board the server no longer has. Nothing about a player is kept with a ghost but the board row's own name (1 to 5 letters) and time.

`getLeaderboard` adds each row's `bike`, and for a world board `ghosts`: [{entryId, playerName, totalTime, bike}]. `getGhost({legId, entryId})`, `getGhost({legId, bike})` or `getGhost({legId, record: true})` (the leg record: the board's fastest ghost on any bike) gives one ghost's trace.

After an import or `tools/world/tour.mjs` moves a stage's stations or makes a board, run `node tools/world/ghost-gates.mjs` (it writes `functions/world-gates.json`; `tests/unit/ghost-board.test.js` fails until then), and deploy.

Tests: `npm --prefix functions test` (the memory database) and `npm --prefix functions run test:emulator` (the real `index.js` on the Functions and Database emulators, project `demo-twisty`: nothing leaves the machine; the Database emulator needs Java, e.g. `JAVA_HOME=/opt/homebrew/opt/openjdk@17`).

Deploy (the owner's): `firebase deploy --only functions,database --project twisty-game-leaderboard` (the functions, and the rules that close `ghosts` and `ghostIndex` to clients).

## Accounts

Every player has a Firebase Authentication account (`js/account.js`, `PlayerAccount`). On load the page signs in anonymously, with no screen and without holding up the ride. A run's `startRun` waits for the account (at most 10 s); without one the run is not started, the time stays on the device, and the name entry says why (`RunSession.noAccount`). The compat Functions SDK sends the account's ID token with every callable, so the server reads `context.auth`.

- **Sign in with Google** (Settings → Account, and the line on the name entry) links Google to the anonymous account with `linkWithPopup`, so the uid stays the same. A phone that blocks the window uses `linkWithRedirect`. When the Google account already has a game account (`auth/credential-already-in-use`), the page signs in to it, and this browser's own bests go to it.
- **Sign out** goes back to a new anonymous account. **Delete my data** calls `deleteMyData`, then the page gets a new anonymous account.
- **What the server keeps**: the uid on each session, row and ghost, and `verified: true` on a row sent from a Google account (the token's `sign_in_provider` is `google.com`, or its `identities` name Google). The boards show a ✓ beside those initials. The server never reads, stores or returns an email or a display name; `getLeaderboard` and `getGhost` never return a uid. Rows from before accounts have no uid and stay.
- **The Google picture** (`Avatar`, `AccountPanel.pictureSwitch`): the player's own page shows it while they are signed in (the front page, Settings, the name entry, their dot on the HUD's progress bar and ghost strip). Other players see it on the boards, the podium, the ghost list and the strip only when the player turns on "Show my Google picture on the boards" (off at first). `myPicture({show})` reads the address from the account itself, keeps it under `pictures/<uid>`, and `getLeaderboard` and `getGhost` send it with that account's rows; off, or Delete my data, removes it. Only `https://lh<n>.googleusercontent.com` addresses are kept or loaded. The switch stays hidden until the server says it can (`pictures: true` in `getLeaderboard`'s reply), so the page may go live before the functions.
- **Bests that follow the player**: for a Google account, the best of each world stage and bike is kept under `personalBests/<uid>` (`saveBests`, `getMyBests`). The server keeps a best only when its trace is of that stage, bike and time, and the time is within the stage's limits; at most 400 an account, 10 a call. The browser's `GhostStore` stays the anonymous fallback and the copy the ghost rides from; a Google sign-in takes the server's faster bests into it and sends its faster ones (`BestSync`).
- **Delete my data** removes the account's rows (and their ghosts), sessions, bests, rate count and list of rows, then the Authentication account (firebase-admin `deleteUser`), which is the only place a Google email is held. Rows are removed rather than kept without a uid: initials, a time and a date can still point at a person among a small group of riders.
- **Owner steps** (Firebase console, project `twisty-game-leaderboard`): Authentication → Sign-in method → enable **Anonymous** and **Google** (Google asks for a support email); Authentication → Settings → Authorized domains → add `twisty.cc` (and `localhost` for local play; the `firebaseapp.com` domain is there already).
- **Deploy order**: the functions refuse a run without an account, so the live game (twisty.cc) must load `js/account.js` and the auth SDK before the functions go out; until then twisty.cc can read the boards but not send a time. Deploy: `firebase deploy --only functions,database --project twisty-game-leaderboard`.
- **Checks**: `functions/test/accounts.test.js` (memory database), `tests/unit/account.test.js` (the client), `tests/integration/leaderboard-flow.test.js` ("the game account"), `npm --prefix functions run test:emulator` (needs Java 21 for the Database emulator), and `node tools/account-check.mjs --out <dir>` (the real page on the Authentication emulator, project `demo-twisty`; it starts the emulator, answers the callables with the real handlers, and aborts every request to the live project).

## Next Steps

1. ✅ Deploy to Firebase
2. ✅ Test with a complete run
3. TODO: Build leaderboard UI to display rankings
4. TODO: Add admin panel to review flagged entries
5. TODO: Consider adding authentication for admin features

## Support

For issues, check:
- Firebase Console logs
- Browser console for client errors
- Cloud Functions logs: `firebase functions:log`
