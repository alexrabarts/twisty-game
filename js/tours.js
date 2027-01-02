class TourSystem {
    // `unlockAll` (debug mode, Game.debugEnabled): every leg and every rider is open, and nothing is saved as unlocked
    constructor({ unlockAll = false } = {}) {
        this.unlockAll = unlockAll;

        // Progression: riders unlock by the count of legs finished (TourSystem.RIDER_UNLOCKS, legsFinished). Everyone
        // starts on Alex's 125 and works up. The world's legs open one by one in their own store (WorldLegs).
        this.characterUnlocks = { ...TourSystem.RIDER_UNLOCKS };
        if (typeof WorldLegs !== 'undefined') WorldLegs.trailsOpen = () => !!this.trailRider();
        let savedProgress = {};
        try {
            savedProgress = JSON.parse(localStorage.getItem('twistyProgress') || '{}') || {};
        } catch (e) {
            console.warn('TourSystem: the saved progress could not be read; starting from the first leg:', e);
        }
        // The legs of the old procedural tour that a save from before 2026-11-27 finished. No new one is added: they
        // are kept, and counted with the world's legs, so that no rider they opened locks again
        this.completedLegs = Array.isArray(savedProgress.completedLegs) ? savedProgress.completedLegs.filter(id => typeof id === 'string') : [];
        // The riders earned, kept so that none locks again when the thresholds move. A save from before the list was
        // kept has the riders the old thresholds gave its old legs (TourSystem.LEGACY_UNLOCKS)
        this.earnedRiders = Array.isArray(savedProgress.riders)
            ? savedProgress.riders.filter(id => typeof id === 'string')
            : Object.keys(TourSystem.LEGACY_UNLOCKS).filter(id => this.completedLegs.length > 0 && this.completedLegs.length >= TourSystem.LEGACY_UNLOCKS[id]);
        // Riders unlocked this session and not yet looked at: badged NEW
        this.freshRiders = new Set();
        // What finishes opened and the garage has not shown yet (Garage.reveal): [{ rider, bike }], kept across the page
        // load between a ride and the menu, and until the player has seen them
        this.reveals = TourSystem.storedReveals();

        // How many of each rider's bikes are open, by character id (a rider with none saved has their first only):
        // a rider's bikes open one by one, least powerful first (TourSystem.markRideFinished)
        this.bikeUnlocks = TourSystem.savedBikeUnlocks();
        this.migrateStart(savedProgress);
        this.migrateLucy(savedProgress);
        this.migrateFour(savedProgress);

        // Rider selection (persisted; must be unlocked). CHARACTERS is
        // defined in vehicle.js, loaded before this file.
        let savedCharacter;
        try {
            savedCharacter = localStorage.getItem('twistyCharacter');
        } catch (error) {
            console.warn('TourSystem: saved rider unavailable', error);
        }
        this.selectedCharacterId =
            (typeof CHARACTERS !== 'undefined' &&
             CHARACTERS.some(c => c.id === savedCharacter) &&
             this.isCharacterUnlocked(savedCharacter))
                ? savedCharacter : TourSystem.FIRST_RIDER;
        // Each rider's chosen bike, by character id (the rider select's
        // picker); a rider with none saved rides their first
        this.selectedBikes = {};
        try {
            const saved = JSON.parse(localStorage.getItem('twistyBikes') || '{}');
            if (saved && typeof saved === 'object') this.selectedBikes = saved;
        } catch (e) {
            console.warn('TourSystem: the saved bike choices could not be read; every rider starts on their first bike:', e);
        }
        // and the car of each that is out in the place of the bike (RiderCars): none for a rider on a bike
        this.selectedCars = {};
        try {
            const saved = JSON.parse(localStorage.getItem('twistyCars') || '{}');
            if (saved && typeof saved === 'object') this.selectedCars = saved;
        } catch (e) {
            console.warn('TourSystem: the saved car choices could not be read; every rider starts on a bike:', e);
        }
        // Each rider's chosen outfit, by character id; a rider with none
        // saved wears their first
        this.selectedOutfits = {};
        try {
            const saved = JSON.parse(localStorage.getItem('twistyOutfits') || '{}');
            if (saved && typeof saved === 'object') this.selectedOutfits = saved;
        } catch (e) {
            console.warn('TourSystem: the saved outfit choices could not be read; every rider starts in their first outfit:', e);
        }
    }

    static savedBikeUnlocks() {
        try {
            const saved = JSON.parse(localStorage.getItem('twistyBikeUnlocks') || '{}');
            if (saved && typeof saved === 'object') return saved;
        } catch (e) {
            console.warn('TourSystem: the saved bike unlocks could not be read; every rider starts with their first bike:', e);
        }
        return {};
    }

    // Until 2026-12-24 the game started on Tim, and Alex, last to open, had no 125. A save from then (any store of the
    // game's, and no `start` in twistyProgress) keeps what it had: every rider the thresholds of then gave it, Tim with
    // them, and for Alex one bike more, since the 125 went in before the ones the count stood for. The progress is then
    // written with its `start`, so this is done once; a new player's is written at the first visit for the same reason.
    // Debug mode saves nothing
    migrateStart(savedProgress) {
        if (this.unlockAll || savedProgress.start === TourSystem.FIRST_RIDER) return;
        const read = key => { try { return localStorage.getItem(key); } catch (error) { return null; } };
        const played = this.legsFinished() > 0 || TourSystem.STORES.some(key => read(key) !== null);
        if (played) {
            for (const [id, legs] of Object.entries(TourSystem.TIM_FIRST_UNLOCKS)) {
                if (this.legsFinished() >= legs && !this.earnedRiders.includes(id)) this.earnedRiders.push(id);
            }
            if (this.earnedRiders.includes('alex')) {
                this.openOneMore('alex');
            }
        }
        this.saveProgress();
    }

    // Lucy's red 125 went in before her other bikes later that day: a save from before it (no `lucy125` in
    // twistyProgress) with Lucy open has one bike more, so that none it had locks. Done once, as migrateStart
    migrateLucy(savedProgress) {
        if (this.unlockAll || savedProgress.lucy125) return;
        if (this.isCharacterUnlocked('lucy')) this.openOneMore('lucy');
        this.saveProgress();
    }

    // Alex's red naked four went in after the 125 and before the triple, the same day: a save from before it (no
    // `alexFour`) with more than the 125 open has one bike more. Done once
    migrateFour(savedProgress) {
        if (this.unlockAll || savedProgress.alexFour) return;
        if (Number(this.bikeUnlocks.alex) >= 2) this.openOneMore('alex');
        this.saveProgress();
    }

    // A bike put in before the ones a rider's saved count stood for
    openOneMore(characterId) {
        this.bikeUnlocks[characterId] = Math.max(1, Math.floor(Number(this.bikeUnlocks[characterId])) || 1) + 1;
        try {
            localStorage.setItem('twistyBikeUnlocks', JSON.stringify(this.bikeUnlocks));
        } catch (e) {
            console.warn('TourSystem: the bike unlocks could not be saved:', e);
        }
    }

    // The bikes of a rider that are open, least powerful first: the first, and one more for each ride finished on
    // the best open one (markRideFinished). Debug mode opens them all. A rider's own bikes only: swapping bikes
    // between riders is not here
    openBikes(characterId) {
        const character = typeof CHARACTERS !== 'undefined' ? CHARACTERS.find(c => c.id === characterId) : null;
        if (!character || !Array.isArray(character.bikes)) return [];
        if (this.unlockAll) return character.bikes.slice();
        // (a bike open from the start, BIKE_MODELS `free`, is not one of those the count opens)
        let left = Math.max(1, Math.floor(Number(this.bikeUnlocks[characterId])) || 1);
        const shut = character.bikes.findIndex(id => !TourSystem.freeBike(id) && left-- <= 0);
        return shut < 0 ? character.bikes.slice() : character.bikes.slice(0, shut);
    }

    // Who rides the mountain bike trails, and on what: the first rider open who has a trail bicycle open,
    // { character, bike }, or null. The trails are open while there is one (WorldLegs.trailsOpen)
    trailRider() {
        const bikes = typeof BIKE_MODELS !== 'undefined' ? BIKE_MODELS : {};
        for (const character of typeof CHARACTERS !== 'undefined' ? CHARACTERS : []) {
            if (!this.isCharacterUnlocked(character.id)) continue;
            const bike = this.openBikes(character.id).find(id => bikes[id] && bikes[id].cls === 'trail');
            if (bike) return { character, bike };
        }
        return null;
    }

    static freeBike(id) {
        return !!(typeof BIKE_MODELS !== 'undefined' && BIKE_MODELS[id] && BIKE_MODELS[id].free);
    }

    isBikeUnlocked(characterId, bikeId) {
        return this.openBikes(characterId).includes(bikeId);
    }

    // A ride finished by this rider on this bike. On the best bike the rider has open, it opens the next one:
    // returns that bike ({ id, title, paint }) for the finish screen, or null. Debug mode saves nothing
    markRideFinished(characterId, bikeId) {
        const character = typeof CHARACTERS !== 'undefined' ? CHARACTERS.find(c => c.id === characterId) : null;
        if (!character || this.unlockAll) return null;
        const open = this.openBikes(characterId), earned = open.filter(id => !TourSystem.freeBike(id));
        if (open.length >= character.bikes.length || (earned[earned.length - 1] !== bikeId && !(TourSystem.freeBike(bikeId) && open.includes(bikeId)))) return null;
        this.bikeUnlocks[characterId] = earned.length + 1;
        try {
            localStorage.setItem('twistyBikeUnlocks', JSON.stringify(this.bikeUnlocks));
        } catch (e) {
            console.warn('TourSystem: the bike unlock could not be saved:', e);
        }
        const id = character.bikes[open.length];
        this.addReveal(characterId, id);
        const model = typeof BIKE_MODELS !== 'undefined' ? BIKE_MODELS[id] : null;
        return { id, title: TourSystem.bikeTitle(id), paint: model ? model.paint : parseInt(character.bikeColor), riderId: character.id, rider: character.name };
    }

    // The bike a rider rides: the one chosen for them if they have it open, else their first
    getSelectedBike(characterId) {
        if (typeof CHARACTERS === 'undefined') return null;
        const character = CHARACTERS.find(c => c.id === characterId);
        if (!character || !Array.isArray(character.bikes) || !character.bikes.length) return null;
        const chosen = this.selectedBikes[characterId];
        return this.isBikeUnlocked(characterId, chosen) ? chosen : character.bikes[0];
    }

    // Chooses a bike for a rider and remembers it
    selectBike(characterId, bikeId) {
        const character = typeof CHARACTERS !== 'undefined' ? CHARACTERS.find(c => c.id === characterId) : null;
        if (!character || !this.isBikeUnlocked(characterId, bikeId)) return;
        this.selectedBikes[characterId] = bikeId;
        try {
            localStorage.setItem('twistyBikes', JSON.stringify(this.selectedBikes));
        } catch (e) {
            console.warn('TourSystem: the bike choice could not be saved:', e);
        }
    }

    // A rider's own cars, open with the rider, and the one chosen over the bike, or null
    carsOf(characterId) {
        const character = typeof CHARACTERS !== 'undefined' ? CHARACTERS.find(c => c.id === characterId) : null;
        return character && typeof RiderCars !== 'undefined' ? (character.cars || []).filter(RiderCars.has) : [];
    }

    getSelectedCar(characterId) {
        const chosen = this.selectedCars[characterId];
        return this.carsOf(characterId).includes(chosen) ? chosen : null;
    }

    // Chooses a car for a rider and remembers it; null for their bike again
    selectCar(characterId, carId) {
        if (carId && !this.carsOf(characterId).includes(carId)) return;
        if (carId) this.selectedCars[characterId] = carId;
        else delete this.selectedCars[characterId];
        try {
            localStorage.setItem('twistyCars', JSON.stringify(this.selectedCars));
        } catch (e) {
            console.warn('TourSystem: the car choice could not be saved:', e);
        }
    }

    // The outfit a rider wears, by id: the one chosen for them if they have it, else their first
    getSelectedOutfit(characterId) {
        if (typeof CHARACTERS === 'undefined') return null;
        const character = CHARACTERS.find(c => c.id === characterId);
        if (!character || !Array.isArray(character.outfits) || !character.outfits.length) return null;
        const chosen = this.selectedOutfits[characterId];
        return character.outfits.some(outfit => outfit.id === chosen) ? chosen : character.outfits[0].id;
    }

    // Chooses an outfit for a rider and remembers it
    selectOutfit(characterId, outfitId) {
        const character = typeof CHARACTERS !== 'undefined' ? CHARACTERS.find(c => c.id === characterId) : null;
        if (!character || !Array.isArray(character.outfits) || !character.outfits.some(outfit => outfit.id === outfitId)) return;
        this.selectedOutfits[characterId] = outfitId;
        try {
            localStorage.setItem('twistyOutfits', JSON.stringify(this.selectedOutfits));
        } catch (e) {
            console.warn('TourSystem: the outfit choice could not be saved:', e);
        }
    }

    // The rider select's text for a bike: its descriptive name and year
    static bikeTitle(bikeId) {
        const car = typeof RiderCars !== 'undefined' && RiderCars.has(bikeId) ? RiderCars.LIST[bikeId] : null;
        const bike = car || (typeof BIKE_MODELS !== 'undefined' ? BIKE_MODELS[bikeId] : null);
        return bike ? `${bike.name} (${bike.year})` : bikeId;
    }

    // The rider select's stars for a character on a bike, 1 to 5 a bar: the bike's part and the rider's (Vehicle.statsOf)
    static statsOf(character, bikeId) {
        return Vehicle.statsOf(character, bikeId);
    }

    riderDisplayOrder() {
        if (typeof CHARACTERS === 'undefined') return [];
        const unlocks = this.characterUnlocks || {};
        return CHARACTERS.slice().sort((a, b) => (unlocks[a.id] || 0) - (unlocks[b.id] || 0));
    }

    // 'lit' (selectable), 'dimmed' (next to unlock - shows requirement),
    // 'silhouette' (everything beyond - just LOCKED)
    riderTierFor(characterId) {
        if (this.isCharacterUnlocked(characterId)) return 'lit';
        const firstLocked = this.riderDisplayOrder().find(c => !this.isCharacterUnlocked(c.id));
        return firstLocked && firstLocked.id === characterId ? 'dimmed' : 'silhouette';
    }

    // Every leg the rider has finished, once each: the world's legs (WorldLegs, the store that opens the next world leg)
    // and the old legs of a save from before 2026-11-27 (twistyProgress `completedLegs`, which no ride adds to now)
    finishedLegIds() {
        // (a mountain bike trail is not one of the tour's legs, so it brings no rider nearer)
        const world = typeof WorldLegs !== 'undefined' ? WorldLegs.finished().filter(id => !(WorldLegs.find(id) || {}).trail) : [];
        return [...new Set([...this.completedLegs, ...world])];
    }

    legsFinished() {
        return this.finishedLegIds().length;
    }

    // A rider is open once earned (kept, so it never locks again) or once enough legs are finished
    isCharacterUnlocked(characterId) {
        const required = this.characterUnlocks[characterId];
        if (required === undefined) return false;
        return this.unlockAll || this.earnedRiders.includes(characterId) || this.legsFinished() >= required;
    }

    // The riders open now, by id
    unlockedRiderIds() {
        return (typeof CHARACTERS !== 'undefined' ? CHARACTERS : []).filter(c => this.isCharacterUnlocked(c.id)).map(c => c.id);
    }

    saveProgress() {
        try {
            localStorage.setItem('twistyProgress', JSON.stringify({ completedLegs: this.completedLegs, riders: this.earnedRiders, start: TourSystem.FIRST_RIDER, lucy125: true, alexFour: true }));
        } catch (e) {
            console.warn('TourSystem: the progress could not be saved:', e);
        }
    }

    // The riders a finish opened, given the ids open before it: kept as earned, badged NEW, and saved
    openedRiders(before) {
        const characters = (typeof CHARACTERS !== 'undefined' ? CHARACTERS : [])
            .filter(c => this.isCharacterUnlocked(c.id) && !before.includes(c.id));
        for (const c of characters) {
            if (!this.earnedRiders.includes(c.id)) this.earnedRiders.push(c.id);
            this.freshRiders.add(c.id);
            if (Array.isArray(c.bikes) && c.bikes.length) this.addReveal(c.id, c.bikes[0]);
        }
        this.saveProgress();
        return characters;
    }

    static unlocks(legs = [], characters = []) {
        return { newLegs: legs.map(l => l.name), newCharacters: characters.map(c => c.name), legs, characters };
    }

    // The leg of the tour after the one last finished (kept across the page), { id, name }, or null before any
    static legAfterRide() {
        if (typeof WorldLegs === 'undefined') return null;
        try {
            const last = localStorage.getItem('twistyLastLeg');
            return last && WorldLegs.find(last) ? WorldLegs.find(WorldLegs.after(last)) : null;
        } catch (error) {
            console.warn('TourSystem: the last leg could not be read:', error);
            return null;
        }
    }

    // Records a finished world leg in the store that opens the next one (WorldLegs.markFinished), and returns what it
    // newly unlocked so the finish card can announce it: names (newLegs, newCharacters) and the records themselves
    // (legs, characters) for pictures, colours and ids, the world legs as { id, name, description }. Debug mode saves
    // nothing
    markWorldLegFinished(legId) {
        if (this.unlockAll || typeof WorldLegs === 'undefined') return TourSystem.unlocks();
        try {
            localStorage.setItem('twistyLastLeg', legId);
        } catch (error) {
            console.warn('TourSystem: the last leg was not saved:', error);
        }
        const before = this.unlockedRiderIds();
        const wasOpen = WorldLegs.LIST.filter(leg => WorldLegs.isOpen(leg.id)).map(leg => leg.id);
        if (!WorldLegs.markFinished(legId)) return TourSystem.unlocks();
        const characters = this.openedRiders(before);
        const legs = WorldLegs.LIST
            .filter(leg => !wasOpen.includes(leg.id) && WorldLegs.isOpen(leg.id))
            .map(leg => ({ id: leg.id, name: leg.name, description: leg.note || '' }));
        return TourSystem.unlocks(legs, characters);
    }

    // The next rider still locked and how many more finished legs it needs
    nextCharacterUnlock() {
        const next = this.riderDisplayOrder().find(c => !this.isCharacterUnlocked(c.id));
        if (!next) return null;
        const required = this.characterUnlocks[next.id] || 0;
        const done = this.legsFinished();
        return { character: next, required, done, remaining: Math.max(0, required - done) };
    }

    unlockProgressText() {
        const next = this.nextCharacterUnlock();
        if (!next) return '';
        const legs = next.remaining === 1 ? 'leg' : 'legs';
        return `${next.remaining} more ${legs} to unlock ${next.character.name}'s ${next.character.bikeLabel}`;
    }

    static storedReveals() {
        try {
            const kept = JSON.parse(localStorage.getItem('twistyReveals') || '[]');
            return Array.isArray(kept) ? kept.filter(r => r && typeof r.rider === 'string' && typeof r.bike === 'string') : [];
        } catch (e) {
            console.warn('TourSystem: the new bikes to show could not be read:', e);
            return [];
        }
    }

    addReveal(rider, bike) {
        this.reveals.push({ rider, bike });
        this.saveReveals();
    }

    saveReveals() {
        try {
            if (this.reveals.length) localStorage.setItem('twistyReveals', JSON.stringify(this.reveals));
            else localStorage.removeItem('twistyReveals');
        } catch (e) {
            console.warn('TourSystem: the new bikes to show could not be saved:', e);
        }
    }

    // What the garage shows now: the bikes still open to the player, a new rider before a rider's next bike, so the bike
    // just won is the last seen and the one in hand. Asked once: they are shown once
    takeReveals() {
        const first = r => CHARACTERS.find(c => c.id === r.rider).bikes[0] === r.bike ? 0 : 1;
        const known = this.reveals.filter(r => this.isCharacterUnlocked(r.rider) && this.isBikeUnlocked(r.rider, r.bike));
        this.reveals = [];
        this.saveReveals();
        return known.sort((a, b) => first(a) - first(b));
    }

    isRiderFresh(characterId) {
        return this.freshRiders.has(characterId);
    }

    getSelectedCharacter() {
        if (typeof CHARACTERS === 'undefined') return null;
        return CHARACTERS.find(c => c.id === this.selectedCharacterId) || CHARACTERS[0];
    }

    selectCharacter(characterId) {
        if (!this.isCharacterUnlocked(characterId)) return;
        this.selectedCharacterId = characterId;
        try {
            localStorage.setItem('twistyCharacter', characterId);
        } catch (error) {
            console.warn('TourSystem: rider kept for this page only', error);
        }
    }

    // The menu: the rider, the bike and the outfit, the modes, and RIDE. `onRide` is what RIDE does (Game.chooseWorld)
    createMenu(container, onRide) {
        // Rebuildable: lock states change as the player progresses
        this.onRide = onRide || this.onRide;
        const existing = document.querySelector('.tour-selector-overlay');
        if (existing) {
            Modals.close(existing);
            existing.remove();
        }

        const icon = name => (typeof UiIcons !== 'undefined' ? UiIcons.svg(name) : '');
        const selectorHTML = `
            <div class="tour-selector-overlay showcase-mode home" aria-label="Choose your rider">
                <!-- The stage: the game draws the rider in this box (js/home.js); a drag turns the bike -->
                <div class="home-stage" aria-hidden="true"></div>
                <div class="tour-selector-panel showcase-panel home-panel">
                    <header class="home-top">
                        <h1 class="tour-title">TWISTY</h1>
                        <div class="home-account" id="homeAccount"></div>
                    </header>
                    <!-- The three best riders over the tour, and the way to every board (js/boards.js) -->
                    <section class="home-podium" id="homePodium" aria-label="Top riders"></section>
                    <div class="character-select-screen">
                        <!-- Every rider, open or not, with what opens them -->
                        <div class="home-roster" role="group" aria-label="Riders">
                            <button class="carousel-arrow" id="riderPrevBtn" aria-label="Previous rider">${icon('left')}</button>
                            <div class="roster-row" id="riderRoster"></div>
                            <button class="carousel-arrow" id="riderNextBtn" aria-label="Next rider">${icon('right')}</button>
                        </div>
                        <div class="showcase-info" id="riderInfoCard"></div>
                        <div class="home-modes">
                            <div class="showcase-mode" id="riderModeRow"></div>
                        </div>
                        <div class="showcase-actions home-go">
                            <button id="riderContinueBtn" class="showcase-continue">RIDE ${icon('right')}</button>
                            <div class="home-ways"></div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        container.insertAdjacentHTML('beforeend', selectorHTML);
        document.body.classList.add('in-menu');
        // The data credit of the real-map world lives in a Credits panel, not on screen (js/world/credits.js)
        if (typeof WorldCredits !== 'undefined') container.querySelector('.home-ways').appendChild(WorldCredits.button('showcase-secondary'));
        // The settings (graphics and sound) open over the menu through the dialog stack (js/settings.js)
        if (typeof SettingsDialog !== 'undefined') container.querySelector('.home-ways').appendChild(SettingsDialog.button('showcase-secondary'));
        // The account: a guest signs in with Google from here (js/account.js)
        if (typeof AccountPanel !== 'undefined' && AccountPanel.chip) AccountPanel.chip(container.querySelector('#homeAccount'), typeof window !== 'undefined' ? window.playerAccount : null);

        if (typeof Boards !== 'undefined') Boards.mount(container.querySelector('#homePodium'), this.boardService);

        // The rider mode (js/ridermodes.js): free on the menu. A choice
        // gives the focus back to the primary button, so Enter still rides
        if (typeof RiderModes !== 'undefined') {
            const row = container.querySelector('#riderModeRow');
            row.appendChild(RiderModes.control(document, { after: () => focusPrimary('riderContinueBtn') }));
            if (RiderModes.note) {
                const note = document.createElement('div');
                note.className = 'mode-picker-note';
                note.setAttribute('role', 'status');
                note.textContent = RiderModes.note;
                row.appendChild(note);
            }
        }

        // Carousel focus state
        const riderOrder = this.riderDisplayOrder();
        this.riderFocusIndex = Math.max(0, riderOrder.findIndex(c => c.id === this.selectedCharacterId));
        this.menuActive = true;

        const picture = (rider, bike) => (typeof Garage !== 'undefined' ? `<img src="${Garage.picture(rider, bike)}" alt="" draggable="false">` : '');
        const legsLeft = c => Math.max(0, (this.characterUnlocks[c.id] || 0) - this.legsFinished());

        // The riders' row: a picture of each on their bike, dark until they open, and how far off that is
        const roster = container.querySelector('#riderRoster');
        const renderRoster = () => {
            const focused = roster.contains(document.activeElement) ? document.activeElement.id : null;
            roster.innerHTML = riderOrder.map((c, i) => {
                const open = this.isCharacterUnlocked(c.id), left = legsLeft(c), on = i === this.riderFocusIndex;
                const bikes = Array.isArray(c.bikes) ? c.bikes.length : 1;
                const state = open ? (bikes > 1 ? `${this.openBikes(c.id).length} of ${bikes} bikes` : '1 bike') : `${icon('lock')} ${left} more leg${left === 1 ? '' : 's'}`;
                return `
                    <button type="button" class="rider-tile${on ? ' on' : ''}${open ? '' : ' locked'}" id="riderTile-${c.id}" data-character-id="${c.id}" aria-pressed="${on}">
                        ${this.isRiderFresh(c.id) ? '<span class="new-badge">NEW</span>' : ''}
                        ${picture(c.id, this.getSelectedCar(c.id) || this.getSelectedBike(c.id))}
                        <span class="rider-tile-name">${c.name}</span>
                        <span class="rider-tile-state">${state}</span>
                    </button>`;
            }).join('');
            roster.querySelectorAll('.rider-tile').forEach((tile, i) => tile.addEventListener('click', () => {
                this.riderFocusIndex = i;
                renderRiderCard();
                focusPrimary('riderContinueBtn');
            }));
            if (focused) document.getElementById(focused).focus({ preventScroll: true });
            const on = roster.querySelector('.on');
            // (its own row alone scrolls: scrollIntoView would move the whole panel on a phone)
            if (on) roster.scrollLeft = on.offsetLeft - (roster.clientWidth - on.offsetWidth) / 2;
            // (an arrow that goes off at the row's end would drop the focus from the menu, and the keys with it)
            for (const [id, end] of [['riderPrevBtn', 0], ['riderNextBtn', riderOrder.length - 1]]) {
                const arrow = document.getElementById(id), held = document.activeElement === arrow;
                arrow.disabled = this.riderFocusIndex === end;
                if (held && arrow.disabled) focusPrimary(document.getElementById('riderContinueBtn').disabled ? (end ? 'riderPrevBtn' : 'riderNextBtn') : 'riderContinueBtn');
            }
        };

        const renderRiderCard = () => {
            const c = riderOrder[this.riderFocusIndex];
            const tier = this.riderTierFor(c.id);
            const statBar = (value) =>
                `<span class="stat-bar" aria-label="${value} of 5">${Array.from({ length: 5 }, (_, i) => `<i${i < value ? ' class="on"' : ''}></i>`).join('')}</span>`;
            const card = document.getElementById('riderInfoCard');
            const focused = card.contains(document.activeElement) ? document.activeElement.id : null;
            card.classList.remove('fresh');
            if (tier !== 'lit') {
                const required = this.characterUnlocks[c.id] || 0;
                const done = Math.min(required, this.legsFinished());
                const remaining = legsLeft(c);
                card.innerHTML = `
                    <div class="showcase-name">${c.name}</div>
                    <div class="bike-name">${c.bikeLabel}</div>
                    <div class="showcase-hint">${icon('lock')} Finish ${remaining} more leg${remaining === 1 ? '' : 's'} to unlock (${done}/${required} legs finished)</div>
                    <div class="legs-bar" aria-hidden="true">${Array.from({ length: required }, (_, i) => `<i${i < done ? ' class="on"' : ''}></i>`).join('')}</div>`;
            } else {
                const fresh = this.isRiderFresh(c.id);
                card.classList.toggle('fresh', fresh);
                const bikes = Array.isArray(c.bikes) ? c.bikes : [];
                const open = this.openBikes(c.id);
                const bike = this.getSelectedBike(c.id);
                const at = Math.max(0, bikes.indexOf(bike));
                const cars = this.carsOf(c.id), car = this.getSelectedCar(c.id);
                // The next bike opens with a ride finished on the best one open
                const locked = open.length < bikes.length;
                const hint = !locked || car ? '' : `<div class="bike-count bike-locked" id="bikeLockHint">${icon('lock')} ${at === open.length - 1 ? 'Finish a ride on this bike to open the next' : 'Finish a ride on the last open bike to open the next'}</div>`;
                // Every bike of theirs as a picture: a locked one is a dark shape, and cannot be chosen
                const shelf = `<div class="bike-shelf">${bikes.map((id, i) => `
                        <button type="button" class="bike-tile${i === at && !car ? ' on' : ''}" id="bikeTile-${i}" data-bike="${id}" aria-label="${i < open.length ? TourSystem.bikeTitle(id) : 'Locked bike'}" aria-pressed="${i === at && !car}"${i < open.length ? '' : ' disabled'}>${picture(c.id, id)}${i < open.length ? '' : icon('lock')}</button>`).join('')}</div>`;
                const garage = !cars.length ? '' : `<div class="bike-shelf car-shelf" role="group" aria-label="Cars">${cars.map((id, i) => `
                        <button type="button" class="bike-tile${id === car ? ' on' : ''}" id="bikeTile-car${i}" data-bike="${id}" aria-label="${TourSystem.bikeTitle(id)}" aria-pressed="${id === car}">${picture(c.id, id)}</button>`).join('')}</div>`;
                const picker = bikes.length + cars.length > 1 ? `
                    <div class="bike-picker" role="group" aria-label="Bike">
                        <div class="bike-name" id="bikeName">${TourSystem.bikeTitle(car || bike)}<span class="bike-count">${car ? `CAR ${cars.indexOf(car) + 1} / ${cars.length}` : `BIKE ${at + 1} / ${bikes.length}`}</span></div>
                        <div class="bike-arrows">
                            <button class="bike-arrow" id="bikePrevBtn" aria-label="Previous bike"${at === 0 && !car ? ' disabled' : ''}>▲</button>
                            <button class="bike-arrow" id="bikeNextBtn" aria-label="Next bike"${(car || (cars.length ? null : open[at])) === (cars.length ? cars[cars.length - 1] : open[open.length - 1]) ? ' disabled' : ''}>▼</button>
                        </div>
                    </div>
                    ${shelf}
                    ${garage}
                    ${hint}` : `<div class="showcase-sub bike-name" id="bikeName">${TourSystem.bikeTitle(bike)}</div>`;
                // The outfit row, under the bike row: the rider's own outfits, the first their usual one
                const outfits = Array.isArray(c.outfits) ? c.outfits : [];
                const worn = Math.max(0, outfits.findIndex(outfit => outfit.id === this.getSelectedOutfit(c.id)));
                const wardrobe = outfits.length > 1 ? `
                    <div class="bike-picker outfit-picker" role="group" aria-label="Outfit">
                        <div class="bike-name" id="outfitName">${outfits[worn].name}<span class="bike-count">OUTFIT ${worn + 1} / ${outfits.length}</span></div>
                        <div class="bike-arrows outfit-arrows">
                            <button class="bike-arrow" id="outfitPrevBtn" aria-label="Previous outfit (Q)" title="Q"${worn === 0 ? ' disabled' : ''}>◀</button>
                            <button class="bike-arrow" id="outfitNextBtn" aria-label="Next outfit (E)" title="E"${worn === outfits.length - 1 ? ' disabled' : ''}>▶</button>
                        </div>
                    </div>` : '';
                // The stars are the rider on the bike in the row above, so they change as the row steps
                const stats = car ? RiderCars.LIST[car].stats : TourSystem.statsOf(c, bike);
                card.innerHTML = `
                    ${fresh ? '<div class="new-badge">NEW RIDER</div>' : ''}
                    <div class="showcase-name">${c.name}</div>
                    ${picker}
                    ${wardrobe}
                    <div class="showcase-stats">
                        <span>SPEED</span>${statBar(stats.speed)}
                        <span>ACCEL</span>${statBar(stats.accel)}
                        <span>HANDLING</span>${statBar(stats.handling)}
                        <span>JUMP</span>${statBar(stats.jump)}
                        <span>COMFORT</span>${statBar(stats.comfort)}
                    </div>`;
            }
            // (before the row: an arrow that goes off there hands its focus to this button)
            document.getElementById('riderContinueBtn').disabled = tier !== 'lit';
            renderRoster();
            const prev = document.getElementById('bikePrevBtn');
            const next = document.getElementById('bikeNextBtn');
            if (prev) prev.addEventListener('click', () => moveBikeFocus(-1));
            if (next) next.addEventListener('click', () => moveBikeFocus(1));
            const before = document.getElementById('outfitPrevBtn'), after = document.getElementById('outfitNextBtn');
            if (before) before.addEventListener('click', () => moveOutfitFocus(-1));
            if (after) after.addEventListener('click', () => moveOutfitFocus(1));
            card.querySelectorAll('.bike-tile:not([disabled])').forEach(tile => tile.addEventListener('click', () => {
                const row = rides(c);
                moveBikeFocus(row.indexOf(tile.dataset.bike) - row.indexOf(this.getSelectedCar(c.id) || this.getSelectedBike(c.id)));
            }));
            // Replacing the picker detaches its focused button. At the end of a list keep the way back in reach.
            if (focused && focused.startsWith('bikeTile') && document.getElementById(focused)) {
                document.getElementById(focused).focus({ preventScroll: true });
            } else if (focused) {
                const arrows = focused.startsWith('outfit') ? [before, after] : [prev, next];
                const target = arrows.find(b => b && b.id === focused && !b.disabled) || arrows.find(b => b && !b.disabled);
                if (target) target.focus({ preventScroll: true });
                else focusPrimary('riderNextBtn');
            }
            if (this.onRiderShowcase) this.onRiderShowcase(c.id);
        };

        // What a rider can go out on: the open bikes, and then the cars
        const rides = c => [...this.openBikes(c.id), ...this.carsOf(c.id)];

        // Steps the focused rider's bikes up or down their list, remembers the
        // choice and puts that bike on the stage. The list has two ends (the
        // least powerful bike first): it does not wrap round
        const moveBikeFocus = (delta) => {
            const c = riderOrder[this.riderFocusIndex];
            const row = rides(c);
            if (this.riderTierFor(c.id) !== 'lit' || row.length < 2) return;
            const at = row.indexOf(this.getSelectedCar(c.id) || this.getSelectedBike(c.id));
            const to = Math.max(0, Math.min(row.length - 1, at + delta));
            if (to === at) return;
            const car = this.carsOf(c.id).includes(row[to]);
            if (!car) this.selectBike(c.id, row[to]);
            this.selectCar(c.id, car ? row[to] : null);
            renderRiderCard();
            if (this.onBikeShowcase) this.onBikeShowcase(c.id);
        };
        this.moveBikeFocus = moveBikeFocus;

        // Steps the focused rider's outfits, remembers the choice and dresses the rider on the stage. Two ends, as
        // the bikes
        const moveOutfitFocus = (delta) => {
            const c = riderOrder[this.riderFocusIndex];
            if (this.riderTierFor(c.id) !== 'lit' || !Array.isArray(c.outfits) || c.outfits.length < 2) return;
            const at = c.outfits.findIndex(outfit => outfit.id === this.getSelectedOutfit(c.id));
            const to = Math.max(0, Math.min(c.outfits.length - 1, at + delta));
            if (to === at) return;
            this.selectOutfit(c.id, c.outfits[to].id);
            renderRiderCard();
            if (this.onBikeShowcase) this.onBikeShowcase(c.id);
        };
        this.moveOutfitFocus = moveOutfitFocus;

        // Focus follows the screen, so Enter presses its primary button
        const focusPrimary = (id) => {
            const button = document.getElementById(id);
            if (button && !button.disabled) button.focus({ preventScroll: true });
        };

        const moveRiderFocus = (delta) => {
            this.riderFocusIndex = Math.max(0, Math.min(riderOrder.length - 1, this.riderFocusIndex + delta));
            renderRiderCard();
        };

        document.getElementById('riderPrevBtn').addEventListener('click', () => moveRiderFocus(-1));
        document.getElementById('riderNextBtn').addEventListener('click', () => moveRiderFocus(1));

        // Chooses the focused rider; false when it is locked
        const chooseRider = () => {
            const c = riderOrder[this.riderFocusIndex];
            if (!this.isCharacterUnlocked(c.id)) return false;
            this.selectCharacter(c.id);
            // Once chosen past, nothing is new any more
            this.freshRiders.clear();
            return true;
        };

        document.getElementById('riderContinueBtn').addEventListener('click', () => {
            if (!chooseRider()) return;
            this.menuActive = false;
            if (this.onRide) this.onRide();
        });

        // Keyboard navigation. The menu is the bottom of the dialog stack (js/modals.js), which hands it a key only
        // while nothing (credits, settings) is open on it. Returns true when it used the key.
        this.keyboardHandler = (e) => {
            if (!this.menuActive) return false;

            const isLeft = e.code === 'ArrowLeft' || e.code === 'KeyA';
            const isRight = e.code === 'ArrowRight' || e.code === 'KeyD';
            const isUp = e.code === 'ArrowUp' || e.code === 'KeyW';
            const isDown = e.code === 'ArrowDown' || e.code === 'KeyS';
            const isConfirm = e.code === 'Enter' || e.code === 'Space';

            if (isLeft) { e.preventDefault(); moveRiderFocus(-1); }
            else if (isRight) { e.preventDefault(); moveRiderFocus(1); }
            else if (isUp) { e.preventDefault(); moveBikeFocus(-1); }
            else if (isDown) { e.preventDefault(); moveBikeFocus(1); }
            else if (e.code === 'KeyQ') { e.preventDefault(); moveOutfitFocus(-1); }
            else if (e.code === 'KeyE') { e.preventDefault(); moveOutfitFocus(1); }
            else if (isConfirm) {
                e.preventDefault();
                document.getElementById('riderContinueBtn').click();
            }
            else return false;
            return true;
        };

        // The overlay stays in view (the 3D showcase behind it) while credits or settings sit on it, and stays in the
        // page when hidden for a ride
        const overlay = container.querySelector('.tour-selector-overlay');
        Modals.open(overlay, {
            under: 'show',
            keep: true,
            focus: document.getElementById('riderContinueBtn'),
            onKey: event => this.keyboardHandler(event)
        });

        const focusRider = (id) => {
            this.riderFocusIndex = Math.max(0, riderOrder.findIndex(c => c.id === id));
            renderRiderCard();
        };
        // The bikes the last ride won, shown before anything else (Garage.reveal): each is put in its rider's hands
        const reveals = typeof Garage !== 'undefined' ? this.takeReveals() : [];
        const show = (reveal) => {
            const c = CHARACTERS.find(character => character.id === reveal.rider);
            const rider = c.bikes[0] === reveal.bike;
            if (rider) this.freshRiders.add(c.id);
            this.selectBike(c.id, reveal.bike);
            this.selectCar(c.id, null);
            focusRider(c.id);
            if (this.onReveal) this.onReveal(c.id);
        };
        if (reveals.length) this.riderFocusIndex = Math.max(0, riderOrder.findIndex(c => c.id === reveals[0].rider));

        // Kick off the 3D rider showcase
        if (reveals.length) {
            this.selectBike(reveals[0].rider, reveals[0].bike);
            this.selectCar(reveals[0].rider, null);
        }
        if (this.onRiderShowcaseStart) this.onRiderShowcaseStart(riderOrder[this.riderFocusIndex].id);
        renderRiderCard();
        focusPrimary('riderContinueBtn');
        if (reveals.length) {
            Garage.reveal(document, reveals.map(r => ({ ...r, character: CHARACTERS.find(c => c.id === r.rider), title: TourSystem.bikeTitle(r.bike) })), {
                onShow: show,
                next: TourSystem.legAfterRide(),
                onRide: () => {
                    this.offerLeg = (TourSystem.legAfterRide() || {}).id || null;
                    document.getElementById('riderContinueBtn').click();
                }
            });
        }
    }

    hideMenu() {
        const overlay = document.querySelector('.tour-selector-overlay');
        if (overlay) {
            overlay.style.display = 'none';
            Modals.close(overlay);
        }
        document.body.classList.remove('in-menu');
        this.menuActive = false;
    }
}

// The legs finished that open each rider, each leg once (TourSystem.legsFinished). The order is the power of each
// rider's first bike (BIKE_MODELS `spare`, about 1.75 x its peak kW for each kg of bike and an 80 kg rider): Alex's 125
// (7 kW), the scooter, then the light naked single (32 kW), the scrambler (53 kW) and the retro sports triple (89 kW),
// spread over the ten legs of the tour. Lucy keeps her place after the scooter, on a 125 like Alex's
TourSystem.RIDER_UNLOCKS = Object.freeze({ alex: 0, tim: 1, lucy: 2, shane: 3, guy: 5, steve: 7 });

// The rider everyone starts with
TourSystem.FIRST_RIDER = 'alex';

// The thresholds until 2026-12-24, and the stores a player of then can have (TourSystem.migrateStart)
TourSystem.TIM_FIRST_UNLOCKS = Object.freeze({ tim: 0, lucy: 1, shane: 2, guy: 3, steve: 5, alex: 7 });
TourSystem.STORES = Object.freeze(['twistyProgress', 'twistyCharacter', 'twistyBikes', 'twistyBikeUnlocks', 'twistyOutfits', 'twistyCars']);

// The thresholds before 2026-11-26, on the old procedural legs alone: a save from then keeps the riders they gave it
TourSystem.LEGACY_UNLOCKS = Object.freeze({ tim: 0, shane: 2, lucy: 3, guy: 4, alex: 5, steve: 6 });
