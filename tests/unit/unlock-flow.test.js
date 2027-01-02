/**
 * Unlock detection: a finished leg of the tour opens the next leg and, at its
 * count, the next rider, who is badged NEW on the rider screen; and the rider
 * screen's bike and outfit pickers.
 */

import { jest } from '@jest/globals';
import { readFileSync } from 'fs';

const read = name => readFileSync(new URL(`../../js/${name}`, import.meta.url), 'utf8');

// CHARACTERS and the bike catalogue live at the top of vehicle.js; take just those declarations
const vehicleSource = read('vehicle.js');
const end = 'keepFileColours: true }));';
const charactersSource = vehicleSource.slice(0, vehicleSource.indexOf(end) + end.length);
// The catalogue's rules are the statics at the end of the file (the bike a rider rides, its physics, the card's stars:
// the rider card shows Vehicle.statsOf); they need the class's name and nothing of the class itself
const rulesSource = `class Vehicle {}\nVehicle.BIKES = {};\n${vehicleSource.slice(vehicleSource.indexOf('const knownBike ='))}`;
(0, eval)(`${read('modals.js')}\n${charactersSource}\n${rulesSource}\n${read('world/ridercars.js')}\n${read('tours.js')}\n${read('world/tour.js')}\n${read('world/legs.js')}\nglobalThis.TourSystem = TourSystem; globalThis.CHARACTERS = CHARACTERS; globalThis.BIKE_MODELS = BIKE_MODELS; globalThis.WorldLegs = WorldLegs; globalThis.WorldTour = WorldTour;`);

// The legs of the tour, in ride order
const LEGS = WorldTour.built();

// The menu opened on rider `id` (TourSystem.createMenu), stepped to it with the rider arrows
function showRider(tour, id) {
    tour.createMenu(document.body, () => {});
    for (let i = 0; i < CHARACTERS.length && tour.riderDisplayOrder()[tour.riderFocusIndex].id !== id; i++) document.getElementById('riderNextBtn').click();
}

describe('unlock detection', () => {
    let tour;

    beforeEach(() => {
        localStorage.clear();
        WorldLegs.cached = null;
        document.body.innerHTML = '';
        tour = new TourSystem();
    });

    afterEach(() => Modals.reset());

    test('the first leg unlocks the next leg and Tim', () => {
        const unlocks = tour.markWorldLegFinished(LEGS[0].id);
        expect(unlocks.newLegs).toEqual([LEGS[1].name]);
        expect(unlocks.legs.map(l => l.id)).toEqual([LEGS[1].id]);
        expect(unlocks.characters.map(c => c.id)).toEqual(['tim']);
        expect(unlocks.newCharacters).toEqual(['Tim']);
        expect(tour.isRiderFresh('tim')).toBe(true);
    });

    test('a leg that opens no rider opens the next leg alone', () => {
        LEGS.slice(0, 3).forEach(leg => tour.markWorldLegFinished(leg.id));
        const leg4 = tour.markWorldLegFinished(LEGS[3].id);
        expect(leg4.characters).toEqual([]);
        expect(leg4.legs.map(l => l.id)).toEqual([LEGS[4].id]);
    });

    test('a repeat completion unlocks nothing', () => {
        tour.markWorldLegFinished(LEGS[0].id);
        const again = tour.markWorldLegFinished(LEGS[0].id);
        expect(again.legs).toEqual([]);
        expect(again.characters).toEqual([]);
    });

    test('progress names the next bike and the legs still needed', () => {
        expect(tour.unlockProgressText()).toBe("1 more leg to unlock Tim's Sports scooter");
        tour.markWorldLegFinished(LEGS[0].id);
        expect(tour.unlockProgressText()).toBe("1 more leg to unlock Lucy's Commuter 125");
        tour.markWorldLegFinished(LEGS[1].id);
        expect(tour.unlockProgressText()).toBe("1 more leg to unlock Shane's Light naked single");
        tour.markWorldLegFinished(LEGS[2].id);
        expect(tour.unlockProgressText()).toBe("2 more legs to unlock Guy's Retro scrambler");
    });

    test('the rider screen shows the new rider badged NEW, ready to ride', () => {
        LEGS.slice(0, 3).forEach(leg => tour.markWorldLegFinished(leg.id));
        const ride = jest.fn();
        showRider(tour, 'shane');
        tour.onRide = ride;

        const card = document.getElementById('riderInfoCard');
        expect(card.textContent).toContain('Shane');
        expect(card.querySelector('.new-badge')).not.toBeNull();
        expect(document.getElementById('riderContinueBtn').disabled).toBe(false);

        // Choosing it selects the rider, clears the NEW badge and rides
        document.getElementById('riderContinueBtn').click();
        expect(tour.selectedCharacterId).toBe('shane');
        expect(tour.isRiderFresh('shane')).toBe(false);
        expect(ride).toHaveBeenCalledTimes(1);
    });
});

describe('the riders\' unlock order', () => {
    test('Alex on the 125 is first, then Tim, and the rest by the power of their first bike', () => {
        localStorage.clear();
        const tour = new TourSystem();
        expect(tour.characterUnlocks).toEqual({ alex: 0, tim: 1, lucy: 2, shane: 3, guy: 5, steve: 7 });
        const order = tour.riderDisplayOrder().map(c => c.id);
        expect(order).toEqual(['alex', 'tim', 'lucy', 'shane', 'guy', 'steve']);
        // Each first bike after the scooter has more power than the one before it (`spare` x (kg + 80): about 1.75 x kW)
        const kw = id => { const m = BIKE_MODELS[CHARACTERS.find(c => c.id === id).bikes[0]]; return m.spare * (m.kg + 80) / 1.75; };
        // (Lucy starts on a 125 as Alex does, in red)
        expect(kw('lucy')).toBe(kw('alex'));
        for (let i = 3; i < order.length; i++) expect(kw(order[i])).toBeGreaterThan(kw(order[i - 1]));
        // Every rider opens within the ten legs of the tour, and no two at once
        const at = order.map(id => tour.characterUnlocks[id]);
        expect(Math.max(...at)).toBeLessThanOrEqual(10);
        expect(new Set(at).size).toBe(at.length);
    });
});

describe('the bike picker', () => {
    let tour;
    const done = ['mountain-dawn', 'valley-run', 'coastal-descent', 'foggy-gorge', 'high-pass', 'storm-valley'];

    beforeEach(() => {
        localStorage.clear();
        document.body.innerHTML = '';
        localStorage.setItem('twistyProgress', JSON.stringify({ completedLegs: done }));
        // Guy and Tim with every bike of theirs open: the picker's own tests (the unlock rule has its own, below)
        localStorage.setItem('twistyBikeUnlocks', JSON.stringify({ guy: 4, tim: 2 }));
        tour = new TourSystem();
    });

    afterEach(() => Modals.reset());

    test('each rider starts on their first bike', () => {
        CHARACTERS.forEach(c => expect(tour.getSelectedBike(c.id)).toBe(c.bikes[0]));
        expect(tour.getSelectedBike('tim')).toBe('bike14_forza');
    });

    test('steps the focused rider\'s bikes up and down with no wrap, shows each one and remembers the choice per rider', () => {
        const shown = [];
        tour.onBikeShowcase = id => shown.push([id, tour.getSelectedBike(id)]);
        showRider(tour, 'guy');
        const card = () => document.getElementById('riderInfoCard');
        const up = () => document.getElementById('bikePrevBtn'), down = () => document.getElementById('bikeNextBtn');
        expect(card().textContent).toContain('Retro scrambler twin (2017)');
        expect(card().textContent).toContain('1 / 4');
        // At the top of the list the up arrow is off, and up does nothing: the list does not wrap
        expect(up().disabled).toBe(true);
        expect(down().disabled).toBe(false);
        tour.moveBikeFocus(-1);
        expect(tour.getSelectedBike('guy')).toBe('bike04_scrambler');
        down().click();
        expect(tour.getSelectedBike('guy')).toBe('bike05_g310gs');
        expect(card().textContent).toContain('Small adventure single (2018)');
        expect(up().disabled).toBe(false);
        up().click();
        expect(tour.getSelectedBike('guy')).toBe('bike04_scrambler');
        down().click(); down().click(); down().click();
        expect(tour.getSelectedBike('guy')).toBe('bike12_tracer9gt');
        // At the bottom the down arrow is off, and down does nothing
        expect(down().disabled).toBe(true);
        tour.moveBikeFocus(1);
        expect(tour.getSelectedBike('guy')).toBe('bike12_tracer9gt');
        expect(shown.map(([, bike]) => bike)).toEqual(['bike05_g310gs', 'bike04_scrambler', 'bike05_g310gs', 'bike07_mt09_black', 'bike12_tracer9gt']);
        // The arrows stand one over the other
        expect(up().parentElement).toBe(down().parentElement);
        expect(up().parentElement.className).toBe('bike-arrows');
        // Kept for the next visit, and for Guy only
        expect(new TourSystem().getSelectedBike('guy')).toBe('bike12_tracer9gt');
        expect(new TourSystem().getSelectedBike('lucy')).toBe('bike18_ybr125_red');
        // The keyboard steps it too: up from the last bike, and no further down
        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown' }));
        expect(tour.getSelectedBike('guy')).toBe('bike12_tracer9gt');
        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp' }));
        expect(tour.getSelectedBike('guy')).toBe('bike07_mt09_black');
    });

    test('the five bars are the rider on the bike in the row, and change as the row steps', () => {
        const guy = CHARACTERS.find(c => c.id === 'guy');
        showRider(tour, 'guy');
        // The lit squares of each bar of the card, in the card's order
        const shown = () => [...document.querySelectorAll('#riderInfoCard .showcase-stats .stat-bar')].map(bar => bar.querySelectorAll('i.on').length);
        const stars = bike => Object.values(TourSystem.statsOf(guy, bike));
        const seen = [];
        guy.bikes.forEach((bike, i) => {
            if (i > 0) document.getElementById('bikeNextBtn').click();
            expect(tour.getSelectedBike('guy')).toBe(bike);
            expect(shown()).toEqual(stars(bike));
            expect(shown().length).toBe(5);
            seen.push(shown().join(' '));
        });
        // The bikes of one rider do not all read the same
        expect(new Set(seen).size).toBeGreaterThan(1);
        document.getElementById('bikePrevBtn').click();
        expect(shown()).toEqual(stars(guy.bikes[guy.bikes.length - 2]));
        expect(Object.keys(TourSystem.statsOf(guy, guy.bikes[0]))).toEqual(['speed', 'accel', 'handling', 'jump', 'comfort']);
    });

    test('shows a rider with one bike without arrows, and names no maker', () => {
        // (every rider has two bikes or more now: Tim with his scooter alone stands for a rider with one)
        const tim = CHARACTERS.find(c => c.id === 'tim'), { bikes, cars } = tim;
        tim.bikes = ['bike14_forza'];
        tim.cars = [];
        try {
            showRider(tour, 'tim');
            expect(document.getElementById('bikeNextBtn')).toBeNull();
            expect(document.getElementById('bikeName').textContent).toBe('Sports scooter, blue and silver (2019)');
        } finally {
            Object.assign(tim, { bikes, cars });
        }
    });

    test('ignores a saved bike the rider does not own, and a store it cannot read', () => {
        localStorage.setItem('twistyBikes', JSON.stringify({ guy: 'bike13_panigale' }));
        expect(new TourSystem().getSelectedBike('guy')).toBe('bike04_scrambler');
        localStorage.setItem('twistyBikes', '{not json');
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        expect(new TourSystem().getSelectedBike('guy')).toBe('bike04_scrambler');
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('saved bike choices could not be read'), expect.anything());
        warn.mockRestore();
    });

    test('a saved choice of a bike the catalogue no longer has falls back to the rider\'s first, with no error', () => {
        // Tim's scooter was `bike14_tmax` until it was remodelled from his photo
        localStorage.setItem('twistyBikes', JSON.stringify({ tim: 'bike14_tmax' }));
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        const error = jest.spyOn(console, 'error').mockImplementation(() => {});
        const later = new TourSystem();
        expect(later.getSelectedBike('tim')).toBe('bike14_forza');
        expect(BIKE_MODELS.bike14_tmax).toBeUndefined();
        expect(() => showRider(later, 'tim')).not.toThrow();
        expect(document.getElementById('bikeName').textContent).toContain('Sports scooter, blue and silver (2019)');
        // Choosing again writes the id the catalogue has
        later.selectBike('tim', 'bike06_z750');
        later.selectBike('tim', 'bike14_forza');
        expect(JSON.parse(localStorage.getItem('twistyBikes'))).toEqual({ tim: 'bike14_forza' });
        expect(warn).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
        warn.mockRestore();
        error.mockRestore();
    });

    test('each rider starts in their first outfit, and a chosen one is remembered per rider', () => {
        CHARACTERS.forEach(c => expect(tour.getSelectedOutfit(c.id)).toBe(c.outfits[0].id));
        expect(tour.getSelectedOutfit('nobody')).toBeNull();
        tour.selectOutfit('guy', 'tan-waxed');
        expect(tour.getSelectedOutfit('guy')).toBe('tan-waxed');
        expect(JSON.parse(localStorage.getItem('twistyOutfits'))).toEqual({ guy: 'tan-waxed' });
        // Kept for the next visit, and for Guy only
        expect(new TourSystem().getSelectedOutfit('guy')).toBe('tan-waxed');
        expect(new TourSystem().getSelectedOutfit('shane')).toBe('blue-orange');
        // An outfit the rider does not have changes nothing
        tour.selectOutfit('guy', 'blue-orange');
        tour.selectOutfit('nobody', 'tan-waxed');
        expect(tour.getSelectedOutfit('guy')).toBe('tan-waxed');
        expect(JSON.parse(localStorage.getItem('twistyOutfits'))).toEqual({ guy: 'tan-waxed' });
        // The bike choice is its own store
        expect(localStorage.getItem('twistyBikes')).toBeNull();
    });

    test('ignores a saved outfit the rider does not have, and a store it cannot read', () => {
        localStorage.setItem('twistyOutfits', JSON.stringify({ guy: 'blue-orange' }));
        expect(new TourSystem().getSelectedOutfit('guy')).toBe('black-mesh');
        localStorage.setItem('twistyOutfits', '{not json');
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        expect(new TourSystem().getSelectedOutfit('guy')).toBe('black-mesh');
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('saved outfit choices could not be read'), expect.anything());
        warn.mockRestore();
    });

    test('debug mode opens every rider, and saves none of it as progress', () => {
        localStorage.clear();
        WorldLegs.cached = null;
        const open = new TourSystem({ unlockAll: true });
        expect(CHARACTERS.every(c => open.isCharacterUnlocked(c.id))).toBe(true);
        expect(CHARACTERS.every(c => open.riderTierFor(c.id) === 'lit')).toBe(true);
        expect(open.completedLegs).toEqual([]);
        // A leg finished in debug mode unlocks nothing new: all of it was open
        expect(open.markWorldLegFinished(LEGS[0].id).characters).toEqual([]);
        expect(localStorage.getItem('twistyProgress')).toBeNull();
        const plain = new TourSystem();
        expect(plain.isCharacterUnlocked('steve')).toBe(false);
    });
});

describe('a rider\'s bikes open one by one, and the outfit row', () => {
    const done = ['mountain-dawn', 'valley-run', 'coastal-descent', 'foggy-gorge', 'high-pass', 'storm-valley'];
    beforeEach(() => {
        localStorage.clear();
        document.body.innerHTML = '';
        localStorage.setItem('twistyProgress', JSON.stringify({ completedLegs: done, start: 'alex', lucy125: true, alexFour: true }));
    });
    afterEach(() => Modals.reset());

    test('a rider\'s cars stand after the open bikes, are chosen over the bike and leave it chosen', () => {
        localStorage.setItem('twistyBikeUnlocks', JSON.stringify({ alex: 2 }));
        const tour = new TourSystem(), name = () => document.getElementById('bikeName').textContent;
        showRider(tour, 'alex');
        expect(document.querySelectorAll('.car-shelf .bike-tile')).toHaveLength(1);
        expect(tour.getSelectedCar('alex')).toBe(null);
        tour.moveBikeFocus(1);
        expect(tour.getSelectedBike('alex')).toBe('bike19_hornet600');
        tour.moveBikeFocus(1);
        expect(tour.getSelectedCar('alex')).toBe('car01_claw');
        expect(tour.getSelectedBike('alex')).toBe('bike19_hornet600');
        expect(name()).toContain('CAR 1 / 1');
        expect(document.getElementById('bikeNextBtn').disabled).toBe(true);
        expect(new TourSystem().getSelectedCar('alex')).toBe('car01_claw');
        tour.moveBikeFocus(-1);
        expect(tour.getSelectedCar('alex')).toBe(null);
        expect(tour.getSelectedBike('alex')).toBe('bike19_hornet600');
        // Nobody takes another's car
        tour.selectCar('guy', 'car01_claw');
        expect(tour.getSelectedCar('guy')).toBe(null);
    });

    test('every rider starts with their first bike only, the least powerful, and the picker stops there', () => {
        const tour = new TourSystem();
        for (const c of CHARACTERS) {
            // (a bicycle is open from the start: BIKE_MODELS `free`)
            expect(tour.openBikes(c.id)).toEqual(c.bikes.filter((id, i) => !i || TourSystem.freeBike(id)));
            expect(tour.isBikeUnlocked(c.id, c.bikes.find((id, i) => i && !TourSystem.freeBike(id)))).toBe(false);
        }
        showRider(tour, 'guy');
        expect(document.getElementById('riderInfoCard').textContent).toContain('1 / 4');
        expect(document.getElementById('bikeLockHint').textContent).toContain('Finish a ride on this bike to open the next');
        expect(document.getElementById('bikeNextBtn').disabled).toBe(true);
        tour.moveBikeFocus(1);
        expect(tour.getSelectedBike('guy')).toBe('bike04_scrambler');
        // A locked bike cannot be chosen, and a saved choice of one falls back to the first
        tour.selectBike('guy', 'bike12_tracer9gt');
        expect(tour.getSelectedBike('guy')).toBe('bike04_scrambler');
        localStorage.setItem('twistyBikes', JSON.stringify({ guy: 'bike12_tracer9gt' }));
        expect(new TourSystem().getSelectedBike('guy')).toBe('bike04_scrambler');
    });

    test('a ride finished on the best open bike opens the next one, for that rider only, and it is kept', () => {
        const tour = new TourSystem();
        const guy = CHARACTERS.find(c => c.id === 'guy');
        const opened = tour.markRideFinished('guy', guy.bikes[0]);
        expect(opened).toMatchObject({ id: guy.bikes[1], rider: 'Guy', paint: BIKE_MODELS[guy.bikes[1]].paint });
        expect(opened.title).toBe(TourSystem.bikeTitle(guy.bikes[1]));
        expect(tour.openBikes('guy')).toEqual(guy.bikes.slice(0, 2));
        expect(tour.openBikes('lucy')).toHaveLength(1);
        // Another ride on the first bike opens nothing: the next comes from the best one open
        expect(tour.markRideFinished('guy', guy.bikes[0])).toBeNull();
        expect(tour.openBikes('guy')).toHaveLength(2);
        expect(tour.markRideFinished('guy', guy.bikes[1]).id).toBe(guy.bikes[2]);
        expect(tour.markRideFinished('guy', guy.bikes[2]).id).toBe(guy.bikes[3]);
        // All open: nothing more, and a new visit has them
        expect(tour.markRideFinished('guy', guy.bikes[3])).toBeNull();
        const later = new TourSystem();
        expect(later.openBikes('guy')).toEqual(guy.bikes);
        later.selectBike('guy', guy.bikes[3]);
        expect(later.getSelectedBike('guy')).toBe(guy.bikes[3]);
        showRider(later, 'guy');
        expect(document.getElementById('bikeLockHint')).toBeNull();
        // A bike of another rider, or a rider that is not one, opens nothing
        expect(later.markRideFinished('lucy', guy.bikes[0])).toBeNull();
        expect(later.markRideFinished('nobody', 'bike01_z650')).toBeNull();
    });

    test('debug mode opens every bike and saves nothing; a store it cannot read gives the first bike', () => {
        const debug = new TourSystem({ unlockAll: true });
        for (const c of CHARACTERS) expect(debug.openBikes(c.id)).toEqual(c.bikes);
        expect(debug.markRideFinished('guy', 'bike04_scrambler')).toBeNull();
        expect(localStorage.getItem('twistyBikeUnlocks')).toBeNull();
        localStorage.setItem('twistyBikeUnlocks', '{not json');
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        expect(new TourSystem().openBikes('guy')).toEqual(['bike04_scrambler']);
        localStorage.setItem('twistyBikeUnlocks', JSON.stringify({ guy: 99, lucy: 'x', tim: -3 }));
        const odd = new TourSystem();
        expect(odd.openBikes('guy')).toHaveLength(4);
        expect(odd.openBikes('lucy')).toHaveLength(1);
        expect(odd.openBikes('tim')).toHaveLength(1);
        warn.mockRestore();
    });

    test('the outfit row steps the rider\'s outfits with no wrap, by its arrows and by Q and E, and remembers', () => {
        const tour = new TourSystem();
        const shown = [];
        tour.onBikeShowcase = id => shown.push([id, tour.getSelectedOutfit(id)]);
        const guy = CHARACTERS.find(c => c.id === 'guy');
        showRider(tour, 'guy');
        const before = () => document.getElementById('outfitPrevBtn'), after = () => document.getElementById('outfitNextBtn');
        const name = () => document.getElementById('outfitName').textContent;
        expect(name()).toContain(guy.outfits[0].name);
        expect(name()).toContain(`OUTFIT 1 / ${guy.outfits.length}`);
        expect(before().disabled).toBe(true);
        tour.moveOutfitFocus(-1);
        expect(tour.getSelectedOutfit('guy')).toBe(guy.outfits[0].id);
        after().click();
        expect(tour.getSelectedOutfit('guy')).toBe(guy.outfits[1].id);
        expect(name()).toContain(guy.outfits[1].name);
        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
        expect(tour.getSelectedOutfit('guy')).toBe(guy.outfits[2].id);
        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));
        expect(tour.getSelectedOutfit('guy')).toBe(guy.outfits[1].id);
        for (let i = 0; i < guy.outfits.length; i++) tour.moveOutfitFocus(1);
        expect(tour.getSelectedOutfit('guy')).toBe(guy.outfits[guy.outfits.length - 1].id);
        expect(after().disabled).toBe(true);
        // The stage is dressed again at each change, and the bike is not changed by it
        expect(shown.length).toBeGreaterThanOrEqual(4);
        expect(shown.every(([id]) => id === 'guy')).toBe(true);
        expect(tour.getSelectedBike('guy')).toBe(guy.bikes[0]);
        expect(new TourSystem().getSelectedOutfit('guy')).toBe(guy.outfits[guy.outfits.length - 1].id);
        // Its arrows stand side by side, in a row of their own under the bikes
        expect(before().parentElement.className).toBe('bike-arrows outfit-arrows');
        expect(document.querySelector('.bike-shelf').compareDocumentPosition(document.querySelector('.outfit-picker')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        // Every rider has the row: each has two outfits or more
        for (const c of CHARACTERS) expect(c.outfits.length).toBeGreaterThanOrEqual(2);
    });
});
