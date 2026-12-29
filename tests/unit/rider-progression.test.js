/**
 * One progression for the whole game: a finished leg of the world's tour counts toward the riders, each leg once. A
 * world finish records its leg in the store that opens the next one (WorldLegs), opens the rider's next bike, and its
 * card shows the UNLOCKED panel. Only a real finish counts. A save from before 2026-11-27 keeps what its old
 * procedural legs earned: its riders, and its finished old legs in the count.
 */

import { jest } from '@jest/globals';
import { existsSync, readFileSync } from 'fs';

const read = name => readFileSync(new URL(`../../js/${name}`, import.meta.url), 'utf8');

const vehicleSource = read('vehicle.js');
const end = 'keepFileColours: true }));';
const charactersSource = vehicleSource.slice(0, vehicleSource.indexOf(end) + end.length);
const rulesSource = `class Vehicle {}\nVehicle.BIKES = {};\n${vehicleSource.slice(vehicleSource.indexOf('const knownBike ='))}`;
(0, eval)(`${read('modals.js')}\n${charactersSource}\n${rulesSource}\n${read('garage.js')}\n${read('tours.js')}\n${read('world/tour.js')}\n${read('world/legs.js')}\nglobalThis.TourSystem = TourSystem; globalThis.CHARACTERS = CHARACTERS; globalThis.BIKE_MODELS = BIKE_MODELS; globalThis.WorldLegs = WorldLegs; globalThis.WorldTour = WorldTour;`);

(0, eval)(`${read('leaderboard.js').split('class LeaderboardService')[0].replace(/\/\*\*[^/]*$/, '')}\nglobalThis.RunSession = RunSession;`);

// Game's own finish methods, run against a plain object (as tests/unit/restart.test.js does)
const main = read('main.js');
const classSource = main.slice(0, main.indexOf('Game.RESTART_CLEAR_SEGMENTS = 6;') + 'Game.RESTART_CLEAR_SEGMENTS = 6;'.length);
const Game = new Function('showCallout', `${classSource}\nreturn Game;`)(() => {});

// The first two built legs of the tour, in ride order
const [leg1, leg2] = WorldTour.built();
// The old procedural legs a save from before 2026-11-27 can hold in twistyProgress `completedLegs`
const OLD = ['mountain-dawn', 'valley-run', 'coastal-descent', 'foggy-gorge', 'high-pass', 'storm-valley'];

const fresh = () => {
    localStorage.clear();
    document.body.innerHTML = '';
    WorldLegs.cached = null;
    return new TourSystem();
};

afterEach(() => Modals.reset());

describe('a finished leg of the tour counts toward the riders', () => {
    test('the rider dialog and both rider arrows have names', () => {
        const tour = fresh();
        tour.createMenu(document.body, () => {});
        const menu = document.querySelector('.tour-selector-overlay');
        expect(menu.getAttribute('aria-label')).toBe('Choose your rider');
        expect(menu.querySelector('#riderPrevBtn').getAttribute('aria-label')).toBe('Previous rider');
        expect(menu.querySelector('#riderNextBtn').getAttribute('aria-label')).toBe('Next rider');
    });

    test('Space on the next rider button steps the rider without starting a ride', () => {
        const tour = fresh();
        const ride = jest.fn();
        tour.createMenu(document.body, ride);
        const next = document.getElementById('riderNextBtn');
        next.focus();
        const before = tour.riderFocusIndex;
        next.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }));
        expect(ride).not.toHaveBeenCalled();
        expect(tour.riderFocusIndex).toBe(before + 1);
        expect(document.activeElement).toBe(next);
    });

    test('at either end of the bike list the keyboard stays on the way back', () => {
        fresh();
        const tour = new TourSystem({ unlockAll: true });
        // Tim has two bikes: one step is an end
        tour.selectCharacter('tim');
        tour.createMenu(document.body, () => {});
        const next = document.getElementById('bikeNextBtn');
        next.focus();
        next.click();
        expect(document.activeElement.id).toBe('bikePrevBtn');
        document.activeElement.click();
        expect(document.activeElement.id).toBe('bikeNextBtn');
    });

    test('blocked storage leaves the rider selection and high score usable for the page', () => {
        const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('Blocked', 'SecurityError'); } });
            const tour = new TourSystem({ unlockAll: true });
            expect(tour.selectedCharacterId).toBe('alex');
            tour.selectCharacter('lucy');
            expect(tour.selectedCharacterId).toBe('lucy');
            const game = { score: 0, highScore: Game.readHighScore(), updateScoreDisplay() {} };
            expect(game.highScore).toBe(0);
            Game.prototype.addScore.call(game, 100);
            expect(game.highScore).toBe(100);
            expect(warn).toHaveBeenCalled();
        } finally {
            Object.defineProperty(window, 'localStorage', descriptor);
            warn.mockRestore();
        }
    });

    test('a full store does not break the next score or retry every award', () => {
        const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError'); });
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const game = { score: 0, highScore: 0, updateScoreDisplay() {} };
            Game.prototype.addScore.call(game, 100);
            Game.prototype.addScore.call(game, 50);
            expect(game.highScore).toBe(150);
            expect(set).toHaveBeenCalledTimes(1);
            expect(warn).toHaveBeenCalledTimes(1);
        } finally {
            set.mockRestore();
            warn.mockRestore();
        }
    });

    test('a null save and a damaged high score start from zero', () => {
        fresh();
        localStorage.setItem('twistyProgress', 'null');
        localStorage.setItem('motorcycleHighScore', 'bad');
        expect(new TourSystem().completedLegs).toEqual([]);
        expect(Game.readHighScore()).toBe(0);
    });

    test('a player who rides only the tour opens Tim with leg 1, and leg 2 with it', () => {
        const tour = fresh();
        expect(tour.isCharacterUnlocked('tim')).toBe(false);
        const unlocks = tour.markWorldLegFinished(leg1.id);
        expect(unlocks.characters.map(c => c.id)).toEqual(['tim']);
        expect(unlocks.legs.map(l => l.id)).toEqual([leg2.id]);
        expect(unlocks.legs[0]).toMatchObject({ name: leg2.name, description: leg2.note });
        expect(tour.isCharacterUnlocked('tim')).toBe(true);
        expect(tour.isRiderFresh('tim')).toBe(true);
        // In the store that opens the next leg, so the menu and the riders agree
        expect(WorldLegs.finished()).toEqual([leg1.id]);
        expect(WorldLegs.isOpen(leg2.id)).toBe(true);
        // Kept for the next visit
        expect(new TourSystem().isCharacterUnlocked('tim')).toBe(true);
    });

    test('the thresholds open the riders in order on the tour\'s legs alone: Alex, Tim, Lucy, Shane, Guy, Steve', () => {
        const tour = fresh();
        const ids = WorldTour.built().map(l => l.id);
        expect(ids.length).toBeGreaterThanOrEqual(7);
        const opened = ids.slice(0, 7).map(id => tour.markWorldLegFinished(id).characters.map(c => c.id).join(','));
        expect(opened).toEqual(['tim', 'lucy', 'shane', '', 'guy', '', 'steve']);
        expect(tour.legsFinished()).toBe(7);
        expect(TourSystem.RIDER_UNLOCKS).toEqual({ alex: 0, tim: 1, lucy: 2, shane: 3, guy: 5, steve: 7 });
    });

    test('a leg finished again counts nothing more', () => {
        const tour = fresh();
        tour.markWorldLegFinished(leg1.id);
        tour.markWorldLegFinished(leg2.id);
        expect(tour.legsFinished()).toBe(2);
        expect(tour.isCharacterUnlocked('lucy')).toBe(true);
        expect(tour.markWorldLegFinished(leg1.id).characters).toEqual([]);
        expect(tour.legsFinished()).toBe(2);
        expect(tour.isCharacterUnlocked('shane')).toBe(false);
        expect(tour.unlockProgressText()).toBe("1 more leg to unlock Shane's Light naked single");
    });

    test('the menu\'s locked rider reads the count', () => {
        const tour = fresh();
        tour.markWorldLegFinished(leg1.id);
        tour.createMenu(document.body, () => {});
        while (tour.riderDisplayOrder()[tour.riderFocusIndex].id !== 'lucy') document.getElementById('riderNextBtn').click();
        expect(document.getElementById('riderInfoCard').textContent).toContain('Finish 1 more leg to unlock (1/2 legs finished)');
    });

    test('nothing finishes an old procedural leg any more', () => {
        const tour = fresh();
        expect(tour.markLegCompleted).toBeUndefined();
        expect(tour.legs).toBeUndefined();
    });

    test('debug mode opens everything and saves nothing', () => {
        localStorage.clear();
        WorldLegs.cached = null;
        const debug = new TourSystem({ unlockAll: true });
        expect(debug.markWorldLegFinished(leg1.id)).toMatchObject({ characters: [], legs: [] });
        expect(localStorage.getItem(WorldLegs.STORE)).toBeNull();
        expect(localStorage.getItem('twistyProgress')).toBeNull();
    });
});

describe('migration', () => {
    test('a save from before keeps every rider the old thresholds gave it, and none locks again', () => {
        localStorage.clear();
        WorldLegs.cached = null;
        // Six old legs opened Steve under the old table (6); the new one asks seven
        localStorage.setItem('twistyProgress', JSON.stringify({ completedLegs: OLD }));
        const tour = new TourSystem();
        expect(CHARACTERS.every(c => tour.isCharacterUnlocked(c.id))).toBe(true);
        // The earned riders are written with the next finish and read back from then on
        tour.markWorldLegFinished(leg1.id);
        expect(JSON.parse(localStorage.getItem('twistyProgress')).riders.sort()).toEqual(CHARACTERS.map(c => c.id).sort());
        expect(CHARACTERS.every(c => new TourSystem().isCharacterUnlocked(c.id))).toBe(true);
    });

    test('a saved old leg still counts toward the new thresholds, and is kept with the next save', () => {
        localStorage.clear();
        WorldLegs.cached = null;
        localStorage.setItem('twistyProgress', JSON.stringify({ completedLegs: ['mountain-dawn'] }));
        const tour = new TourSystem();
        // Lucy needed one leg while the game started on Tim: a save from then keeps her, and Tim
        expect(tour.isCharacterUnlocked('tim')).toBe(true);
        expect(tour.isCharacterUnlocked('lucy')).toBe(true);
        expect(tour.isCharacterUnlocked('shane')).toBe(false);
        expect(tour.markWorldLegFinished(leg1.id).characters).toEqual([]);
        expect(tour.legsFinished()).toBe(2);
        expect(JSON.parse(localStorage.getItem('twistyProgress')).completedLegs).toEqual(['mountain-dawn']);
        expect(new TourSystem().legsFinished()).toBe(2);
    });

    test('an old leg and a tour leg of the same save each count once', () => {
        localStorage.clear();
        WorldLegs.cached = null;
        localStorage.setItem('twistyProgress', JSON.stringify({ completedLegs: ['mountain-dawn', 'mountain-dawn', 'valley-run'], riders: ['tim', 'shane'] }));
        const tour = new TourSystem();
        tour.markWorldLegFinished(leg1.id);
        expect(tour.legsFinished()).toBe(3);
        expect(tour.isCharacterUnlocked('shane')).toBe(true);
        expect(tour.isCharacterUnlocked('guy')).toBe(false);
    });

    test('an earned rider stays open when the count it was earned by is gone', () => {
        localStorage.clear();
        WorldLegs.cached = null;
        localStorage.setItem('twistyProgress', JSON.stringify({ completedLegs: [], riders: ['tim', 'guy'] }));
        const tour = new TourSystem();
        expect(tour.isCharacterUnlocked('guy')).toBe(true);
        expect(tour.isCharacterUnlocked('lucy')).toBe(false);
    });
});

describe('a save from while the game started on Tim', () => {
    const save = stores => {
        localStorage.clear();
        document.body.innerHTML = '';
        WorldLegs.cached = null;
        for (const [key, value] of Object.entries(stores)) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
        return new TourSystem();
    };
    const open = tour => tour.unlockedRiderIds().sort();

    test('a new player has Alex alone, on the 125, and stays a new player at the next visit', () => {
        for (const tour of [save({}), new TourSystem()]) {
            expect(open(tour)).toEqual(['alex']);
            expect(tour.selectedCharacterId).toBe('alex');
            expect(tour.getSelectedBike('alex')).toBe('bike18_ybr125');
            expect(tour.openBikes('alex')).toEqual(['bike18_ybr125']);
        }
        // Choosing Alex writes a store, which must not pass for an old save
        new TourSystem().selectCharacter('alex');
        expect(open(new TourSystem())).toEqual(['alex']);
        expect(new TourSystem().openBikes('alex')).toHaveLength(1);
    });

    test('a player who had only picked Tim keeps Tim, picked, and gets Alex on the 125', () => {
        const tour = save({ twistyCharacter: 'tim', twistyBikeUnlocks: { tim: 2 } });
        expect(open(tour)).toEqual(['alex', 'tim']);
        expect(tour.selectedCharacterId).toBe('tim');
        expect(tour.openBikes('tim')).toHaveLength(2);
        expect(tour.openBikes('alex')).toEqual(['bike18_ybr125']);
    });

    test.each([[1, ['lucy']], [2, ['lucy', 'shane']], [3, ['guy', 'lucy', 'shane']], [5, ['guy', 'lucy', 'shane', 'steve']]])('%i legs keep the riders they had opened', (legs, riders) => {
        save({});
        const ids = WorldTour.built().slice(0, legs).map(l => l.id);
        const first = new TourSystem();
        ids.forEach(id => first.markWorldLegFinished(id));
        // As the store was then: no `start`, and Tim never written, since he was open from the first
        localStorage.setItem('twistyProgress', JSON.stringify({ completedLegs: [], riders }));
        WorldLegs.cached = null;
        expect(open(new TourSystem())).toEqual(['alex', 'tim', ...riders].sort());
        // And at every later visit
        expect(open(new TourSystem())).toEqual(['alex', 'tim', ...riders].sort());
    });

    test('Alex\'s open bikes stay open with the 125 and the red naked four before them, moved over once', () => {
        const stores = { twistyProgress: { completedLegs: OLD, riders: ['lucy', 'shane', 'guy', 'steve', 'alex'] }, twistyBikes: { alex: 'bike10_tiger900' }, twistyBikeUnlocks: { alex: 2 } };
        for (const tour of [save(stores), new TourSystem(), new TourSystem()]) {
            expect(tour.openBikes('alex')).toEqual(['bike18_ybr125', 'bike19_hornet600', 'bike02_speed_triple', 'bike10_tiger900']);
            expect(tour.getSelectedBike('alex')).toBe('bike10_tiger900');
            expect(tour.bikeUnlocks.alex).toBe(4);
        }
        // Alex open with no ride finished on him: the triple Alex had, and the two before it
        const one = save({ twistyProgress: { completedLegs: OLD, riders: ['alex'] } });
        expect(one.openBikes('alex')).toEqual(['bike18_ybr125', 'bike19_hornet600', 'bike02_speed_triple']);
        // A save of 2026-12-24, after the 125 and before the four: the triple stays open, and the 125 alone opens nothing
        const today = open => ({ twistyProgress: { completedLegs: [], riders: [], start: 'alex', lucy125: true }, twistyBikeUnlocks: { alex: open } });
        for (const tour of [save(today(2)), new TourSystem()]) expect(tour.openBikes('alex')).toEqual(['bike18_ybr125', 'bike19_hornet600', 'bike02_speed_triple']);
        for (const tour of [save(today(1)), new TourSystem()]) expect(tour.openBikes('alex')).toEqual(['bike18_ybr125']);
    });

    test('Lucy\'s open bikes stay open with the red 125 before them, moved over once', () => {
        // A save of the morning of 2026-12-24: it has its `start`, and no `lucy125`
        const stores = { twistyProgress: { completedLegs: [], riders: ['tim', 'lucy'], start: 'alex' }, twistyBikes: { lucy: 'bike01_z650' }, twistyBikeUnlocks: { alex: 2, lucy: 2 } };
        for (const tour of [save(stores), new TourSystem(), new TourSystem()]) {
            expect(tour.openBikes('lucy')).toEqual(['bike18_ybr125_red', 'bike15_crf250', 'bike01_z650']);
            expect(tour.getSelectedBike('lucy')).toBe('bike01_z650');
            expect(tour.openBikes('alex')).toEqual(['bike18_ybr125', 'bike19_hornet600', 'bike02_speed_triple']);
        }
        // Open with no ride finished: the red 125 and the trail bike it had. An older save too
        for (const progress of [{ completedLegs: [], riders: ['lucy'], start: 'alex' }, { completedLegs: [], riders: ['lucy'] }]) {
            expect(save({ twistyProgress: progress }).openBikes('lucy')).toEqual(['bike18_ybr125_red', 'bike15_crf250']);
        }
        // Still locked: opened later, on the red 125 alone
        const later = save({ twistyProgress: { completedLegs: [], riders: [], start: 'alex' } });
        WorldTour.built().slice(0, 2).forEach(leg => later.markWorldLegFinished(leg.id));
        expect(new TourSystem().openBikes('lucy')).toEqual(['bike18_ybr125_red']);
    });

    test('debug mode moves nothing over', () => {
        save({});
        localStorage.clear();
        localStorage.setItem('twistyBikeUnlocks', JSON.stringify({ alex: 1 }));
        new TourSystem({ unlockAll: true });
        expect(localStorage.getItem('twistyProgress')).toBeNull();
        expect(JSON.parse(localStorage.getItem('twistyBikeUnlocks'))).toEqual({ alex: 1 });
    });
});

describe('a world finish records the leg and the bike, and its card shows them', () => {
    beforeAll(() => {
        globalThis.RaceTiming = { formatTime: ms => `${ms} ms` };
        globalThis.HudRules = { number: n => String(n) };
        globalThis.UiIcons = { svg: name => `<i data-icon="${name}"></i>` };
    });
    afterAll(() => { for (const name of ['RaceTiming', 'HudRules', 'UiIcons']) delete globalThis[name]; });

    const worldGame = (tour, env = {}) => {
        const alex = CHARACTERS.find(c => c.id === 'alex');
        return Object.assign(Object.create(Game.prototype), {
            tourSystem: tour,
            environment: { isWorld: true, stage: { id: leg1.id, from: 0 }, submitAllowed: true, endS: 1000, ...env },
            selectedCharacter: alex,
            selectedBike: () => tour.getSelectedBike('alex'),
            freeRoam: false,
            rideTuned: false,
            restarts: 0,
            finishTime: 600000,
            worldRun: { lastS: 1000 },
            hud: null,
            input: null
        });
    };

    test('a trusted finish records the tour leg, opens Tim and Alex\'s next bike, and the card shows the panel', () => {
        const tour = fresh();
        const game = worldGame(tour);
        game.worldUnlocks = game.recordWorldFinish();
        expect(WorldLegs.finished()).toEqual([leg1.id]);
        expect(tour.openBikes('alex')).toEqual(CHARACTERS.find(c => c.id === 'alex').bikes.slice(0, 2));
        expect(game.worldUnlocks.bikes.map(b => b.id)).toEqual([CHARACTERS.find(c => c.id === 'alex').bikes[1]]);
        game.showWorldFinish();
        const banner = document.getElementById('finishBanner');
        expect(banner.querySelector('.finish-title').textContent).toBe('STAGE COMPLETE');
        const panel = banner.querySelector('.unlock-panel');
        expect(panel).not.toBeNull();
        expect([...panel.querySelectorAll('.unlock-kind')].map(k => k.textContent)).toEqual(['NEW RIDER', 'NEW BIKE', 'NEW LEG']);
        expect(panel.textContent).toContain('Tim');
        expect(panel.textContent).toContain(leg2.name);
        // A new rider is in hand, so no line says how far the next one is
        expect(banner.querySelector('.finish-progress')).toBeNull();
        // The way to the garage first, where what was won is shown
        expect([...banner.querySelectorAll('.finish-btn')].map(b => b.id)).toEqual(['finishGarageBtn', 'restartLegBtn', 'returnToMenuBtn']);
        expect(document.activeElement.id).toBe('finishGarageBtn');
        expect(new TourSystem().reveals).toEqual([{ rider: 'tim', bike: 'bike14_forza' }, { rider: 'alex', bike: 'bike19_hornet600' }]);
        game.stopGarageCount();
    });

    const wonGame = () => {
        const game = worldGame(fresh());
        game.worldUnlocks = game.recordWorldFinish();
        game.returnToMenu = jest.fn();
        return game;
    };

    test('a finish that won a bike goes to the garage by itself, and any move of the player\'s stops that', () => {
        jest.useFakeTimers();
        try {
            const left = wonGame();
            left.showWorldFinish();
            jest.advanceTimersByTime(Game.GARAGE_AFTER_S * 1000 - 1);
            expect(left.returnToMenu).not.toHaveBeenCalled();
            jest.advanceTimersByTime(1);
            expect(left.returnToMenu).toHaveBeenCalledTimes(1);
            Modals.reset();

            const stays = wonGame();
            stays.showWorldFinish();
            document.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft', bubbles: true }));
            expect(document.querySelector('.garage-count')).toBeNull();
            jest.advanceTimersByTime(60000);
            expect(stays.returnToMenu).not.toHaveBeenCalled();
            document.getElementById('finishGarageBtn').click();
            expect(stays.returnToMenu).toHaveBeenCalledTimes(1);
        } finally {
            jest.useRealTimers();
        }
    });

    test('a time that beats the board is called the leg record, can be posted from the card, and holds the count', async () => {
        const board = entries => ({ fetchLeaderboard: jest.fn(async () => ({ success: true, entries })) });
        const session = { isActive: () => true, pendingFinish: 600000, nameRule: () => ({ min: 1, max: 12 }), submit: jest.fn() };
        let name = null;
        const post = async (entries, extra = {}) => {
            Modals.reset();
            const game = Object.assign(wonGame(), { leaderboardService: board(entries), worldSession: session, worldBoardId: () => 'world-x-v1', ghostButton: () => '', ...extra });
            game.showLeaderboardEntryUI = jest.fn();
            // (wonGame clears the store)
            if (name) localStorage.setItem('twistyBoardName', name);
            game.showWorldFinish();
            await new Promise(done => setTimeout(done, 0));
            return game;
        };
        const slower = await post([{ totalTime: 500000 }]);
        expect(document.querySelector('.finish-record')).toBeNull();
        expect(document.querySelector('.garage-count')).not.toBeNull();
        document.getElementById('finishPostBtn').click();
        expect(slower.showLeaderboardEntryUI).toHaveBeenCalledTimes(1);
        expect(slower.finishRecord).toBe(false);
        slower.stopGarageCount();
        for (const entries of [[], [{ totalTime: 600001 }]]) {
            const record = await post(entries);
            expect(record.finishRecord).toBe(true);
            expect(document.querySelector('.finish-record').textContent).toContain('NEW LEG RECORD');
            expect(document.querySelector('.garage-count')).toBeNull();
            // (no name is known: the name entry opens by itself, and nothing is sent without one)
            expect(record.showLeaderboardEntryUI).toHaveBeenCalledTimes(1);
            expect(session.submit).not.toHaveBeenCalled();
        }
        // The owner: "post records automatically"
        name = 'ANNA';
        session.submit.mockResolvedValueOnce({ success: true, rank: 1, flagged: false, verified: false });
        const sent = await post([{ totalTime: 600001 }]);
        expect(session.submit.mock.calls).toEqual([['ANNA']]);
        expect(sent.showLeaderboardEntryUI).not.toHaveBeenCalled();
        expect(document.querySelector('.finish-posted').textContent).toBe('Posted as ANNA · #1');
        expect(document.getElementById('finishPostBtn')).toBeNull();
        // One that did not go keeps its button, and a slower time is never sent by itself
        session.submit.mockResolvedValueOnce({ success: false, error: 'offline' });
        const lost = await post([]);
        expect(document.querySelector('.finish-posted').textContent).toBe('The time was not posted');
        expect(document.getElementById('finishPostBtn').disabled).toBe(false);
        document.getElementById('finishPostBtn').click();
        expect(lost.showLeaderboardEntryUI).toHaveBeenCalledTimes(1);
        (await post([{ totalTime: 500000 }])).stopGarageCount();
        expect(session.submit).toHaveBeenCalledTimes(2);
        // A signed-in player's name is their Google profile's ("rather than asking them to type something in"): a slower
        // time goes on the button with no name entry
        session.submit.mockResolvedValueOnce({ success: true, rank: 3, flagged: false, verified: false });
        const account = { boardName: () => 'MARIA', status: () => ({ state: 'google' }) };
        const signed = await post([{ totalTime: 500000 }], { leaderboardService: { ...board([{ totalTime: 500000 }]), account } });
        document.getElementById('finishPostBtn').click();
        await new Promise(done => setTimeout(done, 0));
        expect(signed.showLeaderboardEntryUI).not.toHaveBeenCalled();
        expect(session.submit.mock.calls.at(-1)).toEqual(['MARIA']);
        expect(document.querySelector('.finish-posted').textContent).toBe('Posted as MARIA · #3');
        await post([], { worldSession: { ...session, isActive: () => false } });
        expect(document.getElementById('finishPostBtn')).toBeNull();
    });

    test('a finish that opens no rider says how far the next one is', () => {
        const tour = fresh();
        tour.markWorldLegFinished(leg1.id);
        const game = worldGame(tour, { stage: { id: leg2.id, from: 0 } });
        game.worldUnlocks = game.recordWorldFinish();
        expect(game.worldUnlocks.characters.map(c => c.id)).toEqual(['lucy']);
        tour.markWorldLegFinished(WorldTour.built()[2].id);
        game.worldUnlocks = { legs: [], characters: [] };
        game.showWorldFinish();
        expect(document.querySelector('#finishBanner .unlock-panel')).toBeNull();
        // (three legs finished: Shane is open, and Guy wants five)
        expect(document.querySelector('#finishBanner .finish-progress').textContent).toContain("2 more legs to unlock Guy's Retro scrambler");
    });

    test.each([
        ['skipped or flown (the world is no longer trusted)', { env: { submitAllowed: false } }],
        ['tuned', { rideTuned: true }],
        ['in free roam', { freeRoam: true }]
    ])('a ride %s unlocks nothing and records no leg', (why, { env, ...flags }) => {
        const tour = fresh();
        const game = Object.assign(worldGame(tour, env), flags);
        expect(game.progressCounts()).toBe(false);
        expect(game.recordWorldFinish()).toBeNull();
        expect(WorldLegs.finished()).toEqual([]);
        expect(tour.isCharacterUnlocked('tim')).toBe(false);
        expect(tour.openBikes('alex')).toHaveLength(1);
        game.worldUnlocks = null;
        game.showWorldFinish();
        expect(document.querySelector('#finishBanner .unlock-panel')).toBeNull();
    });

    test('finishRun records a world finish once, through recordWorldFinish', () => {
        const tour = fresh();
        const game = worldGame(tour);
        game.vehicle = {};
        game.raceElapsed = () => 600000;
        game.startStopScene = () => false;
        game.showFinishScreen = jest.fn();
        game.finishRun();
        expect(WorldLegs.finished()).toEqual([leg1.id]);
        expect(game.worldUnlocks.characters.map(c => c.id)).toEqual(['tim']);
        expect(game.showFinishScreen).toHaveBeenCalledTimes(1);
    });
});

describe('the reveal of what a ride won', () => {
    test('the menu opens on it once: the new rider, then the bike, each put in its rider\'s hands; RIDE IT NOW rides the last', () => {
        const won = fresh();
        won.markWorldLegFinished(leg1.id);
        won.markRideFinished('alex', 'bike18_ybr125');
        const tour = new TourSystem(), shown = [], ride = jest.fn();
        tour.onReveal = id => shown.push([id, tour.getSelectedBike(id)]);
        tour.createMenu(document.body, ride);
        const text = () => ['kind', 'name', 'sub'].map(name => document.querySelector(`.reveal-${name}`).textContent);
        expect(text()).toEqual(['NEW RIDER UNLOCKED', 'Tim', `rides the ${TourSystem.bikeTitle('bike14_forza')}`]);
        const go = document.querySelector('[data-reveal-go]');
        expect(document.activeElement).toBe(go);
        go.click();
        expect(text()).toEqual(['NEW BIKE UNLOCKED', TourSystem.bikeTitle('bike19_hornet600'), 'for Alex']);
        expect(shown).toEqual([['tim', 'bike14_forza'], ['alex', 'bike19_hornet600']]);
        go.click();
        expect(document.getElementById('unlockReveal')).toBeNull();
        expect(ride).toHaveBeenCalledTimes(1);
        expect(tour.selectedCharacterId).toBe('alex');
        expect(tour.getSelectedBike('alex')).toBe('bike19_hornet600');
        // Shown once
        expect(new TourSystem().reveals).toEqual([]);
    });

    test('left early, the garage has the rest, the new rider marked NEW', () => {
        const won = fresh();
        won.markWorldLegFinished(leg1.id);
        won.markRideFinished('alex', 'bike18_ybr125');
        const tour = new TourSystem(), ride = jest.fn();
        tour.createMenu(document.body, ride);
        document.querySelector('[data-reveal-later]').click();
        expect(ride).not.toHaveBeenCalled();
        expect(document.body.classList.contains('home-reveal')).toBe(false);
        expect(tour.getSelectedBike('alex')).toBe('bike19_hornet600');
        expect(document.querySelector('#riderTile-tim .new-badge')).not.toBeNull();
        expect(document.querySelector('.rider-tile.on').dataset.characterId).toBe('alex');
    });

    test('every rider has a tile that says what opens them, and a tap on one shows them', () => {
        const tour = fresh();
        tour.createMenu(document.body, () => {});
        const tiles = [...document.querySelectorAll('.rider-tile')];
        expect(tiles.map(t => t.dataset.characterId)).toEqual(['alex', 'tim', 'lucy', 'shane', 'guy', 'steve']);
        expect(tiles.map(t => t.querySelector('.rider-tile-state').textContent.trim())).toEqual(['1 of 4 bikes', '1 more leg', '2 more legs', '3 more legs', '5 more legs', '7 more legs']);
        document.getElementById('riderTile-steve').click();
        expect(document.getElementById('riderInfoCard').textContent).toContain('Steve');
        expect(document.getElementById('riderContinueBtn').disabled).toBe(true);
        expect(document.querySelectorAll('.bike-tile')).toHaveLength(0);
        document.getElementById('riderTile-alex').click();
        expect([...document.querySelectorAll('.bike-tile')].map(t => t.disabled)).toEqual([false, true, true, true]);
    });

    test('every bike of every rider has its picture', () => {
        for (const c of CHARACTERS) for (const bike of c.bikes) expect(existsSync(new URL(`../../${Garage.picture(c.id, bike)}`, import.meta.url))).toBe(true);
    });
});
