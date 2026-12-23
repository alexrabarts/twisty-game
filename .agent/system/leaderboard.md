# Run flow and leaderboard

Where the code is: `js/main.js` (run flow), `js/leaderboard.js` (client), `functions/lib/` (server rules), `functions/courses.json` (server table). Setup and deploy: `LEADERBOARD_SETUP.md`.

## The board table: one shape

The game no longer rides the old procedural legs, and no client posts to their boards. The server (functions/) still holds them, as below, until it is deployed without them. `functions/courses.json` was a copy of `Course.boardTable()` (js/course.js): one row per converted board, `{ "<board id>": { gates, segments } }`. After the leg 1 pilot it holds `mountain-dawn-v3: { gates: 14, segments: 700 }`. The server derives its limits from these two numbers (`functions/lib/boards.js`: the time floor from `segments * SEGMENT_M` at `FLOOR_SPEED`). Table boards are stored under `courseBoards/<id>`; the start-run handshake is protocol 2 with a signed finish-line time and the restart count; boards not in the table behave as before.

The plan for long legs disagrees with itself here: its run-flow section speaks of `{ gates, lengthM }` rows and a `Terrain.LEGS[].long` field. Neither exists. The code above is the contract; follow it. `functions/test/courses.test.js` holds the server's side.

## World boards

A world stage's board is a row of `functions/world-courses.json` (`kind: 'stage'`): protocol 2 with a floor for each link, its own session for each ride (`Game.beginGhostRide`, `RunSession` through `LeaderboardService.openSession`), and the ghosts of its best runs and of the best on each bike. The rules: `LEADERBOARD_SETUP.md`, "World boards and ghosts", and `.agent/system/ui.md`, "Ghosts".

## Accounts (2026-12-02)

Every player has a Firebase Authentication account: anonymous on load (`js/account.js`, `PlayerAccount`), Google on request (`linkWithPopup`, the uid stays the same). `startRun` and `submitRun` refuse a call without `context.auth`; the session, the row and the ghost keep the uid, and a row from a Google account has `verified: true`, shown as a ✓ beside the initials (`AccountPanel.mark`). Initials stay the only name shown; the server never keeps an email or a name. A Google account's best of each world stage and bike is kept on the server (`personalBests`, `BestSync`); the browser's `GhostStore` stays the fallback. `deleteMyData` removes the account's rows, ghosts, bests and the account. The rules and the owner's console steps: `LEADERBOARD_SETUP.md`, "Accounts". The server's side: `functions/lib/accounts.js`.

## Restart on a world ride

- `C` and the automatic restart after a crash put the bike down stationary, normally 6 m back from the last accepted road position (`WorldRun.restartPlace`). Repeated crashes can move it further back. The hidden track has its own restart place.
- It adds no time (2026-12-01; before, 5 s). A restart only ever puts the rider back, so its cost is the time ridden again, and a crash's is its pick-up (`Vehicle.PICKUP`), all of it on the clock. `LONG.penaltyMs` and `WORLD.penaltyMs` in `functions/lib/boards.js` are 0, and `tests/unit/board-contract.test.js` fails when the game, the server or the ghost trace adds time for a restart. The hill ride keeps its own (`.agent/system/hill.md`).
- The run stays valid. The leaderboard session is not cancelled; `recordRestart()` counts it. Timing gates keep their times. A restart cannot advance the rider.
- `Traffic.clearAround()` clears the restart place. `Roadworks.rejoin()` leaves knocked markers down until a new ride, and `Roadworks.admit()` gives the rider the lights in a single lane.
- All race time goes through `Game.now()`, so a probe can step the clock.

## Which time a board ranks

- A board on the shared course (protocol 1): the last gate time, 5 gates, as before.
- A converted leg (protocol 2, a row in `Course.boardTable()`): the finish-line time with a signed finish link (`legId:F:finishTime:restarts:lastGateProof`) and the restart count. The board shows the count.
- On protocol 1 a restart keeps the run valid too, but the server cannot see the count.
- **Rows from before 2026-12-01** hold 5 s for each restart. They stay on their boards (no board's version moved): the penalty only ever made a time slower, so no old row is faster than the ride it records, and a new version would have emptied every board and its ghosts. Their ghosts are version 1 traces and replay with their 5 s stops (`GhostTrace.penaltyOf`).

## Handshake and the `not-submitted` state

`LeaderboardService.startRun(boardId, { protocol, gates })`: the client keeps the session only when the server states the same protocol and gate count. A reply without the fields counts as protocol 1 with 5 gates. On a mismatch (old server, table that disagrees, leg that built another gate count) `unsupported` is set, nothing is sent, no name form shows, and the finish card says the time is saved on this device.

## Player names

- The server owns the limit: `startRun` replies `nameMax: 5` on every board (`NAME_MAX` in `functions/lib/handlers.js`). `submitRun` trims, NFC-normalises, requires 1 to `NAME_MAX` characters, rejects control and format characters (`\p{C}`), and stores the name uppercased. The old 4-character rows stay valid.
- `LeaderboardService.nameRule()` is the one client rule: `{ min: 1, max: nameMax }` when the reply stated a positive safe integer `nameMax`, else `{ min: 4, max: 4 }` (a server that predates the change still rejects anything but 4). `submitRun` and the name form in `main.js` (`showLeaderboardEntryUI`) both use `RunSession.playerName` to check the length after NFC normalisation, trimming and uppercasing. HTML input length alone would cut off combining accents. `nameMax` is forgotten with the session.
- The `protocol` field does not gate the name rule: a protocol 2 server can still demand exactly 4. Only `nameMax` does.

## Server

- `functions/lib/boards.js`: the rules of a board from the table. `functions/lib/handlers.js`: the handlers (the runs, the boards, the ghosts, and the account callables of `functions/lib/accounts.js`) with the database, clock, error class and `deleteUser` injected, so they run without Firebase. `functions/index.js` only wires them.
- The functions are 1st gen on Node 22: firebase-functions 7 through `firebase-functions/v1`, firebase-admin 14 through `firebase-admin/app` and `firebase-admin/database` (14 has no `admin.database()`). The root of firebase-functions 6+ is the 2nd gen API; moving a deployed function from 1st to 2nd gen means deleting it and deploying it again, with new callable code and a Cloud Scheduler job of its own. `tests/unit/functions-rules.test.js` fails when `functions/index.js` requires any other Firebase path.
- A board in the table is stored under `courseBoards/<id>` and a board not in it under `leaderboards/<id>`. The path comes from the server table. This keeps a forged entry written by an old server out of a converted board.
- `restarts` is self-reported; it raises no floor (a restart adds no time), so a count changes nothing a board ranks. On the hill ride the floor rises by its penalty per restart, so a lower count never helps.
- What a call may hold: a board id is one key (`boards.isBoardId`: letters, digits, `_`, `-`, 64 at most), and a board read asks for 1 to 100 rows (`ROWS_MAX`). A session gives one row: `submitRun` takes it in a transaction before it writes, and gives it back when the write fails. `functions/test/inputs.test.js` holds all three.
- Entries left under `courseBoards/<id>` after a rollback are deliberately unread. They are not orphans to clean up.

## Tests and probes

- `functions/test/accounts.test.js`, `tests/unit/account.test.js`, `tools/account-check.mjs` (the page on the Authentication emulator), `tests/unit/functions-rules.test.js`, `tests/unit/leaderboard.test.js`, `tests/unit/board-contract.test.js`, `tests/unit/restart.test.js`, `tests/integration/leaderboard-flow.test.js`. None needs Firebase.
- `node tools/terrain-check.mjs submit --legs <leg>` finishes a leg in the real page against a server it answers itself (nothing leaves the machine). `--reply new` adds `protocol` and `gates` for a board in the table; `--reply names` adds `nameMax: 5` too; `--name <text>` is the name typed (default `TEST`) and the probe checks the form's `maxLength`, placeholder, subtitle and clipping against the rule; `--mutate names-always` forces a 1 to 5 rule on the client and must fail the probe against a reply without `nameMax`; `--mutate ready-always` makes the handshake pass whatever the reply says, and must make the probe fail on a converted leg against an old reply.
