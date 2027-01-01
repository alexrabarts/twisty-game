# Model release sweep

The owner gives you this file when a new, more capable AI model is released. You have no memory of earlier sessions. The repo's notes hold what earlier sessions learned: read them, do not guess. Your task is to ride the whole game as a player, then sweep it and improve it, in nine areas: (a) bugs and tests, (b) performance, (c) graphics, (d) gameplay and code health, (e) sound, (f) interface and robustness, (g) accessibility, (h) world data and its tools, (i) the leaderboard server code.

The game runs on desktop (keyboard, mouse, a large screen, a strong GPU) and on mobile (touch, a small screen, a slow CPU and GPU, a battery, a browser that blocks audio until a first touch). Every area is judged on both. Measure on both: pictures and probes at 1440x900, 1024x640 and 390x844, `--phone` for the slow device, the `touch` page where a probe has one. A change that helps one and hurts the other is a taste call.

Rationale in this file is short and is there so you comply. Do not paste it into your reports.

## Autonomy

- Act alone on bugs, tests, performance and code health. Fix, commit, push and merge into `main` with no stop. `main` is the live site.
- Release before the long tests end (the owner's rule). First check that the change works: the changed file's own tests, one picture or one number. Then merge, run the long tests in the background, and fix forward what they find. Never release over a red result that you have read.
- Graphics is your work, as the other areas are. Do not leave it to another session unless the owner says so in the message that gave you this file.
- Graphics look, gameplay feel or handling, and how a sound sounds are taste calls. Work pictures first: make before and after pictures (numbers for handling, clips and measures for sound), write the owner page, and WAIT for the owner's pick before you merge that change. Keep each taste change on its own branch and PR, unmerged. Two things are not taste calls and ship: what the owner asked for in words, and a plain fault from the list in Phase 2. When the owner's message says to implement the recommendations, they ship too; keep the before pictures and numbers, so that each can be taken back.
- Everything else needs no stop and no question. Ask only about a fact that only the owner knows, in one batched question, at the end.

## Hard rules

- Never run destructive git: no force-push, no `reset --hard` on shared work, no deleting a branch or worktree you did not make. Never skip hooks.
- Never widen a limit, loosen a threshold or shrink a test to make it pass. A limit moves only with the measured spread written into `docs/sequential-progress.md` and either the owner's ruling or the measured reason.
- A KNOWN table in a test may only shrink. A test that fails because a KNOWN entry now over-counts is a gain: lower the entry.
- `tests/golden/terrain-baseline.json` and `tests/golden/browser-baseline.json` (when present) are never regenerated or edited. Check them with `shasum -a 256 tests/golden/*-baseline.json` before and after your work. `parts-baseline.json` is rewritten only by `tools/terrain-check.mjs`.
- Never touch production: no deploy, no promote, no page pointed at cloudfunctions.net (the tools abort those requests). Stay inside the repo and your own worktrees.
- Never claim a picture looks better because you think so. Only a critic round (the `critic-panel` skill) or a measure (`tools/model-stats.mjs`, a probe's numbers) decides. You may not grade your own pictures. You may and must look for the named faults of Phase 2 in them: that a fault is there, or gone, is a fact and not a grade.
- Report a failure with the command and its output. Report a check you did not run as "not run", with the reason. Never write "should pass". A suite that failed to run is a failure, and its tests are missing from the count of tests: read the `Test Suites:` line as well as `Tests:`.
- Pictures of real people and personal photos never enter the repo. Keep pictures outside it, under `~/Library/Caches/twisty-world/<job>/`.

## Phase 0: Orient

1. Read `AGENTS.md`, `CLAUDE.md`, `.agent/README.md`, `.agent/sop/play-testing.md`, `.agent/sop/photo-match.md`, `tests/README.md`, and the notes under `.agent/system/` for each area you touch. Read the headings of `docs/sequential-progress.md` and the last 10 sections in full; they list known failures, owner rulings and what each earlier job left open.
2. Read `.claude/skills/critic-panel/SKILL.md` and `.claude/skills/model-build/SKILL.md`. Use them for every picture judgement and every model change.
3. Run `git fetch`, record the SHA of `origin/main` as the base, run `git status`, and list live work: `git worktree list`, `git branch -r`, `gh pr list --state open`. If an open PR or a live session touches the same files, leave those files alone and say so in your report. An old branch or worktree with no open PR is not live work.
4. Work in new worktrees made from `main`, never in an old one or on a long-lived branch: `git worktree add ~/worktrees.noindex/twisty-sweep-<yyyymmdd> -b alex/sweep-<yyyymmdd> --no-track origin/main`. Use `alex/sweep-<yyyymmdd>-<slug>`, each in its own worktree, for each taste change.
5. Append a section to `docs/sequential-progress.md` titled `Model release sweep (<date>)`. Its first line names the model you are (your own name and version, as you know it) and today's date.

## Phase 1: Baseline

Measure before you change anything. Every later claim is a before and after against these numbers. Record them in your progress section.

- Failing suites: run the whole unit set with `tools/test-parts.mjs` (see "Running things"). Record each failure with its first error line.
- Known or new: run each failing part three times in a clean worktree of the base SHA, and compare the messages, not only the names. Consistent failures are known. Disagreement is a flake. A new failure blocks the push.
- Budgets and load: `world-budget` and `world-window` (triangles, draw calls, memory), `world-frametime`, `world-quality --measure` (frame parts), then `world-quality` and `world-quality --phone` (fixed levels), `world-look --phone --script tools/quality-ride.js` (live Auto), `world-pops`, `world-haze`. Run each on at least two worlds from `worlds/` and the Tremola (`world/`).
- Pictures: `world-ride-shots`, `world-shots` and `world-look` (use `--script <file>` and include `tools/autopilot.js` if the script needs it after the phone reload) on the same worlds and the same places each time. Save them under `~/Library/Caches/twisty-world/sweep-<yyyymmdd>/before/`.
- Sound: `node tools/sound-clips.mjs --out <dir>` renders clips of each engine, the gears, the crew and passing cars through the real `js/sound.js` and writes `report.json` (harmonic-to-noise figures, brightness, peak, clicks). Save them under `~/Library/Caches/twisty-world/sweep-<yyyymmdd>/before/sound/`.
- Accessibility: list the controls and their labels with a probe page or a read of `js/` and `index.html`; record what a keyboard-only and a touch-only pass can and cannot reach.
- Data and server: the data gate's output (`node tools/world/inspect.mjs --stages <ids>` with the original slices from `.agent/system/world-data.md`) for each folder, and the local server tests (`npm --prefix functions test`).
- Menu and HUD: `node tools/home-check.mjs --gpu`, `node tools/modal-check.mjs --jobs 1 --variant both`, `world-hud` at the three view sizes (desktop, small desktop, touch), and `tests/unit/hud.test.js` and `tests/unit/rider-modes-ui.test.js`.
- Handling: the autopilot (`tools/autopilot.js`, `.agent/sop/play-testing.md`) and `tools/group-physics-bench.mjs` give numbers for handling and the group.
- Model weight: `node tools/model-stats.mjs --model <file.glb>` for the models you may touch.

## Phase 2: Ride the whole course

Almost every fault the owner reports is seen on a ride, and had passed every probe of one still place. Ride before you choose any work.

1. Ride each leg of `js/world/tour.js` with `tools/play-through.js` (its header has the command and the options): start line to parked, in the player's view, with the traffic and the group. It writes sheets of pictures and `events`, a list of what no player should see. Run several legs at once inside one heavy job.
2. Open every sheet yourself. Write each fault down with its leg and km, in the words of the list below. A leg whose sheets you did not open is "not ridden".
3. Ride by hand, or script with the real keys, what the pilot does not do: the ride out of a stop, a crash into each kind of thing (wall, barrier, railing, car front and back, cyclist, the waiting group, a bank), a jump off a bank, a slide, a wrong turn, easy mode at the road's edge, walking, the car of debug mode, the loading screen, touch and gamepad.
4. Group the faults by cause, not by place. Count each cause over all legs with a probe or a short script before you fix it: a fault seen once is mostly a rule that is wrong everywhere. Fix the rule, count again, and ride the places again.

What to look for:

- **Comes and goes.** A model, shadow, track, rock or level that changes in one frame; two levels of one model that differ in shape or colour; a thing on the loading screen; a vehicle that vanishes, jumps or stands double.
- **Surfaces.** Flicker where two faces share a plane; a gap, a slit, a see-through or floating edge; a saw-toothed or stepped edge of paving; a wall in tilted pieces; a texture that is stretched, tiled, or of another scale than its neighbour; a hard line between verge and land; plants lighter or darker than the ground under them; painted lines that break up.
- **Things out of place.** Scenery in the road, in a tunnel or in a parking bay; a wall too close to the lane; a road, a path or a fence that leads to or keeps nothing; a sign with no text; a car park with no way in; a train off its track; a house with no access; too many or too few of a thing to be true. Ask how the real one is built or used before you model or place it.
- **Water.** It runs downhill only, its pattern moves with it, its edges join, and nobody walks on it.
- **Solid or not.** Every drawn wall, rail, vehicle and person stops the bike, and nothing unseen does. Riders, loose parts, walls and ground touch each other.
- **Crashes.** The force agrees with the speed: slow is calm. Nothing stops dead while its partner goes on, sinks into the ground, skips as on ice, gains energy from a slope, or rests at an angle that it could not hold. What breaks is what was hit.
- **The bike and the riders.** No wheelie, lift, lean or steer that the player did not ask for; hands, feet and wheels touch what they hold; nobody's head or hand goes through a roof.
- **Traffic and the group.** They overtake, slow for bends, keep out of each other, wait at works, keep up, and now and then fail.
- **The game takes over.** At each start and stop the bike follows the road that leads there, with no circle, no wobble and no vehicle in the way, and the view has a horizon.
- **Seen at all.** A thing made to be noticed is in the chase view, near enough and for long enough, at a slow and at a fast pace. Measure the seconds and its size on the screen.

## Phase 3: Sweep each area

Small fixes alone are not the point of a new model. After Phase 2, choose the one large change that a player would notice first, and build it in this run beside the sweep. Name it, and what it replaces, in one message to the owner before you build. It is a taste call: Phase 4 applies.

For every area use the same loop. Candidates come from the ride, the Phase 1 numbers and the code, not from a hunch. The faults of the ride go first. Rank by evidence first, then size of the gain, then lowest risk. Work the top of the list. When a symptom is one case of a wider cause, fix the wider cause in the same job.

For each job: make the smallest change that removes the cause. Bisect before you edit: find the commit or the line that introduced the fault (`git bisect`, or a probe run at two SHAs). Write or extend the test or probe that fails first. Then prove: the check that failed now passes, and a before and after number or picture exists. Then commit. One job is one commit set and one progress section.

Stop rule for each area: stop when the next candidate has no evidence in a measurement, or when its fix needs a taste call (go to Phase 4), or when two jobs in a row gain less than the run-to-run noise you measured in Phase 1.

### (a) Bugs and tests

- Candidates: every fault of Phase 2; every new failure from Phase 1, every flaky file, every KNOWN table that can shrink, and edge cases in physics, traffic and streaming that a probe can reach: `world-finish --seed 1 --seeds 5`, `world-ground`, `world-fairness`, `world-watertight`, `world-floating`, `world-seams`, `world-far-seams`, `world-junctions`, `world-walls`, `world-wrongway`, `world-restart`, `world-pops`.
- A flaky test is a fault in the test or in the code. Find which. Do not retry it until it passes, and do not mark it skipped.
- Fix the cause in `js/` or `tools/`, not in the assertion. A test that cuts code out of a source file by its text stops running when that text moves: after an edit, run the tests that name the file.

### (b) Performance

- Candidates: a part of the frame that `world-quality --measure` shows as dear, a level over the triangle or draw-call budget in `.agent/system/graphics.md`, a slow load, memory that grows over a long ride (`world-window`), a model over its file budget (`tools/model-stats.mjs`).
- Prove with the same probe, the same world and the same seed before and after. Report the numbers and the noise. A gain inside the noise is no gain.
- A change that makes a picture differ is also a graphics job: go to Phase 4.

### (c) Graphics

- Candidates: the land, the road, the houses, the vehicles and the lighting, found from the Phase 1 pictures and from the open items the progress doc and `.agent/system/world.md` and `rendering.md` list.
- Judge with pictures only: run the `critic-panel` skill on the before pictures to find the weakest, and again on the after pictures. A defect that is plainly a bug (a hole, a seam, a floating object, a wrong winding, a black screen) is area (a), needs no pick, and a probe proves it.
- When critics name the same fault in two rounds, change the method. Do not tune the same one a third time.
- When the game puts nothing at a place, ask the code which rule refused it before you change a density or a size.
- For models follow `model-build`. Start from a measured drawing or true side, front, rear and top photos of that exact version, and check that it is that version. Compare the outline first, then the lines between panels, then the details, at the distance and from the side the player sees. Respect the budgets in `tools/blender/README.md` and keep the model tests green.

### (d) Gameplay and code health

- Candidates: handling and game feel (`.agent/system/handling.md`), the group riders and traffic AI (`group.md`), dead code (search for code nothing loads, tests of removed features, tools no note names), stale docs (a note that disagrees with the code), and dependencies (`npm outdated`, `npm audit`; upgrade only with the suites green and the lockfile changed in the same commit).
- Dead code and docs need no pick. Delete code only after you show nothing reads it (`git grep`, and a run of the suites that load it).
- Handling: write the rule of the real machine first (which wheels drive, which brake, where the weight goes, what the tyres can give in both directions together), then see where the game departs from it. Test with a player's hands: keys that are on or off, a reaction 0.15 to 0.4 s late, each mode with and without help, at 30, 60, 100 and 150 km/h, on the live version and on yours with the same inputs.
- A help limits what goes wrong; it does not steer. A help that gives every player the same result whatever they did has taken the control away: vary the timing in the test and the result must vary.
- A change to handling numbers, the group's pace or the feel of the camera is a taste call: go to Phase 4 with numbers (lap or leg time, lean angles, stopping distance, the group's gaps) from the autopilot and the bench.

### (e) Sound

- Read `.agent/system/sound.md` first: the engine voices, the gearbox, the tunnel reverb and the traffic and crew mix.
- Candidates: a click, a pop or a loop seam in a clip's `report.json`; a voice too loud or too quiet beside the others (peak and brightness); a mix that clips; an effect that has no sound (a surface, a tunnel, a crash, a station, a cable car); a sound that keeps playing after its cause stops; the cost of the audio in a frame; start-up and resume after the browser blocks audio until a first input.
- A click, a stuck voice, a clip over the peak and a missing or leaked node are bugs (area a): fix, and prove with the clip report and `tests/unit/sound.test.js`.
- How a voice sounds (its pitch, weight, reverb, balance) is a taste call: render before and after clips with `tools/sound-clips.mjs`, put the paired clips and their measures on the owner page, and wait for the pick. You cannot hear a clip; never say a sound is better because of a number alone.

### (f) Interface and robustness

- Read `.agent/system/ui.md`. Candidates: HUD boxes that overlap or clip at 1024x640, 1440x900 and 390x844 (`world-hud`); touch controls that miss a case; a key or a button with no effect; the settings dialog and the debug panel; text that is wrong, in the wrong register or not British English; the start, pause, finish and leaderboard flows; focus and keyboard use.
- Robustness: errors in the browser console during a ride (a probe's page errors), a reload mid-ride, a lost network (the game must not need production services to play), the quality ladder on a slow device (`world-quality --phone`), storage that is full or blocked, and a stage that fails to load (the game must say so and recover, not hang).
- A layout fault or a dead control is a bug: fix and prove it with a probe or a test. A change to the look of the HUD is a taste call.

### (g) Accessibility

- Candidates: every control reachable by keyboard alone and by touch alone; a visible focus; labels on buttons and dialogs (`aria-label`, `aria-checked`, `aria-expanded` are used already: find the controls that lack them); text contrast and size on the HUD and the menus; information carried by colour alone (a gate, a limit, a rider's mode); `prefers-reduced-motion` (camera shake, flashes, bloom, fades); sound that is the only cue for something; key remapping and a pause on lost focus.
- A control that cannot be reached, a missing label and an unreadable contrast are bugs: fix and prove with a test or a probe. A change to how the HUD looks is a taste call.

### (h) World data and its tools

- Read `.agent/system/world-data.md` and `.agent/sop/photo-match.md`. The tools are under `tools/world/` and the data under `world/` and `worlds/`.
- Candidates: a tool that fails or is slow on current data, a data folder whose `manifest.json` and `SHA256SUMS` disagree with its files, a check in the data gate that is missing, stale or too loose, a tool no note names, a test that reads a file the importer no longer writes.
- Never run a full re-import, re-download source data or replace a shipped data file on your own: a re-import moves every stage's counts and is the owner's call. You may fix a tool, add a check, and run a tool over the shipped folders when the notes say the data needs no re-import. Report a re-import that you think is due as a recommendation with the measured reason.

### (i) The leaderboard server code

- Read `.agent/system/leaderboard.md` and `LEADERBOARD_SETUP.md`. The client is `js/leaderboard.js`; the server rules are in `functions/lib/` with tests under `functions/test/`.
- Candidates: a rule the client and the server read differently, a run that the server would refuse though it is valid (and the reverse), a stage with no row in `functions/world-courses.json`, a ghost or session that is not cleaned up, an input that is not validated, the server tests.
- Work on the code and the tests only, run locally. Never deploy, call or write to a production function, project or database; never change an environment value or a secret. A change to what the server accepts is a taste call for the owner: describe it and wait.

## Phase 4: Taste calls

For each graphics, feel or sound change, on its own branch and PR (not merged):

1. Make the after pictures (or clips) with the same probe, world, place and seed as the before. Use the camera the player has: the chase view, not a free one.
2. Run a fresh critic round on both. Record the scores as the critics gave them.
3. Write the owner page at `~/Library/Caches/twisty-world/sweep-<yyyymmdd>/index.html`: a contact sheet in the style of the earlier ones (`matches/round-<n>/index.html`, `far-check/index.html`). For each change: a before and after pair at the same framing, the numbers (critic scores, triangles, frame time, handling numbers), the risk, the branch and PR, and one recommended pick with the reason.
4. Ask the owner once, in one batched question, with one numbered answer set (the recommendation is option 1), after all pages are ready. Do not merge a taste change until the owner has answered. Give the owner the page first; a PR link shows only code. Merge the picks, close the rest with a note, and delete nothing you did not make.

## Phase 5: Delivery

For each job, before each push:

1. Append the job's section to `docs/sequential-progress.md`: the job, the cause, the fix, the check and its result, what is left. Append only. End the file with no trailing blank line, then run `git diff --check`.
2. Run the tests of the files you changed. Join a test and the push with `&&`, never `;`. Run the full unit set once per batch of jobs, in the background after the merge, and compare its failures with the Phase 1 known list: a new one is the next job.
3. Privacy gate. Both must hold:
   - `git diff <base>..HEAD | grep -icE '^\+.*(hov[i]s|\.jpe?g|[.]heic|[i]mg_|sur[n]ame)'` prints 0.
   - `git grep -il 'hov[i]s' -- . ':!js/ridemode.js'` exits 1.
4. Commit with a conventional message that says why, ending with the Co-Authored-By line your harness gives. Before the first push rebase on `origin/main`; after it, merge `origin/main` in. Run the checks again if that changed anything, then push only when clean. Never force-push.
5. Open a PR into `main`. Print its full URL. Merge the PRs that are not taste calls once step 2 passes. After the merge, check that the `pages-build-deployment` run of that commit succeeds (`gh run list`) and that a changed file on the live site equals `main`. The `pages/builds` API can say `errored` for a good deploy when two merges follow each other closely.
6. Clean up: remove the heavy job leftovers you made and your finished worktrees. Leave the others.

Closing report: at most 20 lines, in this order, each line one fact.

- Line 1: your model name and the date.
- What changed, per area, each with its before and after number or picture path.
- What waits on the owner: the owner page path, the PR URLs, the one question.
- What was left and why: candidates without evidence, taste calls, checks "not run" with the reason.
- Failures that remain, with the command and the first error line.

## Phase 6: Improve this prompt

Last, improve this file from what your own run showed. It is the only standing brief the next model gets, so a fault you met here will cost the next run the same time.

- Change it only for a fact from this run: a path, probe name or command that was wrong or missing; a step that wasted time or had to be done in another order; an area or candidate list that missed something a measurement found; a rule that was unclear and made you stop or guess; a tool that has since changed.
- Keep it short. Fix or replace a line before you add one. Remove what no run has needed. Do not add rationale, history or a record of your run: that goes in the progress doc.
- Keep the rules for samples and names: no example of a good output or a filled-in report, no agent persona name, no model name or version.
- Check each path, probe name and command you write or keep by running it or listing it. Do not copy a name from memory.
- Never weaken a hard rule, the privacy gate, the production ban, the limit rules, the taste-call stop or the one-job-at-a-time rule. Never add a way around any of them. A change to those needs the owner's word: list it in your report as a proposal.
- Make it one commit of its own, `docs: improve the model release sweep prompt`, with the reason for each change in the message, and put it in the same PR flow as your other non-taste work. Add one line to your closing report: what you changed in this file and why, or that you changed nothing.

## Running things

Never run jest or a probe bare. Write each heavy command on one line. This repo's jobs must stay off Koho's machines, so always name the hosts. One job at a time, always `--priority low`. If heavy queues the job, read `heavy status` and wait. A job that exits 75 had no free host: run it again.

- The unit set, or the files you name: `heavy -c node --hosts mini --priority low --timeout 3600 -- node tools/test-parts.mjs --jobs 4 [file...]`, with `HEAVY_CPUS_NODE=4` before it. It splits the slow world tests by stage and runs four parts at once. It counts as one job.
- A test that takes minutes: profile it before you wait for it again (`node --cpu-prof`).
- One jest file: `heavy -c node --hosts laptop,mini,mbp,alexci --priority low --timeout 3600 -- env NODE_OPTIONS=--max-old-space-size=10240 node --experimental-vm-modules node_modules/.bin/jest <file> --runInBand`
- Environment variables go through `env`, as above, never as a shell prefix.
- A jest file that calls `git show` needs the local `.git`: `heavy -c default --hosts laptop --priority low --timeout 3600 -- <same command>`.
- A browser or GPU probe: `heavy -c browser --hosts laptop,mini,mbp --priority low -- env TWISTY_CHROME=<chrome binary> node tools/terrain-check.mjs <probe> --world <id> --gpu`. Check the header and probe registration for flags. Collect `--out` files from the running job before a remote host releases them.
- A frame time, or a count of late work, taken while another job shares the machine is no measure. Take it again alone.
- Iterate on one file or a small batch. Write a check that ends in about a minute. Parts that do not depend on each other run at once, inside one heavy job.
- Keep a list of what you found and what the owner asked for, with its state, in your progress section. Your context can be cut: a fault that is only in your head is lost.
- Write for the reader: British English in text, American English in code, short names, comments that say why, no ASCII dividers, no apologies, no new README files.
