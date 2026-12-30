// The seconds since the last frame that asked (three's own Clock is deprecated, and its Timer is advanced by hand)
class FrameClock {
    constructor() {
        this.last = performance.now();
    }

    getDelta() {
        const now = performance.now(), delta = (now - this.last) / 1000;
        this.last = now;
        return delta;
    }
}

class Game {
    constructor() {
        console.log('Starting game initialization...');
        
        // Check if THREE.js is loaded
        if (typeof THREE === 'undefined') {
            const errorMsg = 'THREE.js library failed to load. Please check your internet connection and refresh.';
            console.error(errorMsg);
            this.showError(errorMsg);
            throw new Error(errorMsg);
        }
        
        console.log('THREE.js loaded, version:', THREE.REVISION);

        // Check for WebGL support
        if (!this.isWebGLAvailable()) {
            const errorMsg = 'WebGL is not available in your browser. Please enable WebGL or try a different browser.';
            console.error(errorMsg);
            this.showError(errorMsg);
            throw new Error(errorMsg);
        }

        // Time-of-Day configurations
        this.timeOfDay = 'golden';  // Default
        // Set by setTimeOfDay: the override stands until the next snapAtmosphere
        this.atmosphereHold = false;
        this.timeConfigs = {
            golden: {
                name: 'Golden Hour',
                skyColor: 0xb8d4e8,
                fogColor: 0xc8dae8,
                ambientColor: 0x303030,
                ambientIntensity: 0.4,
                hemisphereTop: 0x8ab8d6,
                hemisphereBottom: 0x4a4638,
                hemisphereIntensity: 0.78,
                sunColor: 0xfff4e6,
                sunIntensity: 0.85,
                fillColor: 0xe6f2ff,
                fillIntensity: 0.225,
                rimColor: 0xfff8e1,
                rimIntensity: 0.25,
                exposure: 1.0,
                sunOffset: { x: 60, y: 90, z: 45 }
            },
            day: {
                name: 'Day',
                skyColor: 0xa9cdee,
                fogColor: 0xc6dcee,
                ambientColor: 0x383838,
                ambientIntensity: 0.42,
                hemisphereTop: 0x9cc4e4,
                hemisphereBottom: 0x4e4a3c,
                hemisphereIntensity: 0.8,
                sunColor: 0xfffaf0,
                sunIntensity: 0.95,
                fillColor: 0xe9f3ff,
                fillIntensity: 0.24,
                rimColor: 0xffffff,
                rimIntensity: 0.22,
                exposure: 1.0,
                sunOffset: { x: 40, y: 100, z: 30 }
            },
            sunset: {
                name: 'Sunset',
                skyColor: 0xff8866,
                fogColor: 0xf0aa90,
                ambientColor: 0x30283a,
                ambientIntensity: 0.48,
                // (light from above comes from the violet zenith; a red sky
                // light turned the grey road maroon)
                hemisphereTop: 0x9088bc,
                hemisphereBottom: 0x4a3a30,
                hemisphereIntensity: 1.04,
                sunColor: 0xffa066,
                sunIntensity: 0.9,
                fillColor: 0xd9a8b8,
                fillIntensity: 0.3,
                rimColor: 0xffaa66,
                rimIntensity: 0.3,
                exposure: 0.92,
                sunOffset: { x: 95, y: 30, z: -55 }
            },
            twilight: {
                name: 'Twilight',
                skyColor: 0x4466aa,
                fogColor: 0x5577bb,
                ambientColor: 0x202040,
                ambientIntensity: 0.56,
                hemisphereTop: 0x5577cc,
                hemisphereBottom: 0x2a2a4a,
                hemisphereIntensity: 0.91,
                sunColor: 0x6688cc,
                sunIntensity: 0.5,
                fillColor: 0x8899dd,
                fillIntensity: 0.225,
                rimColor: 0x99aaee,
                rimIntensity: 0.2,
                exposure: 0.95,
                headlight: 0.8,
                sunOffset: { x: 80, y: 45, z: 30 }
            },
            // Moonlit: dark enough that the headlight matters, bright enough
            // to read the road edge and the rock face
            night: {
                name: 'Night',
                skyColor: 0x020408,
                fogColor: 0x060a14,
                ambientColor: 0x0c1020,
                ambientIntensity: 0.3,
                hemisphereTop: 0x6f8fd0,
                hemisphereBottom: 0x161c2c,
                hemisphereIntensity: 0.5,
                sunColor: 0x9fb6e6,  // Moon
                sunIntensity: 0.6,
                fillColor: 0x1a2440,
                fillIntensity: 0.1,
                rimColor: 0x2a3550,
                rimIntensity: 0.1,
                exposure: 1.3,
                headlight: 1.0,
                sunOffset: { x: 45, y: 70, z: 50 }
            },
            dawn: {
                name: 'Dawn',
                skyColor: 0xffa588,
                fogColor: 0xffb899,
                ambientColor: 0x34303a,
                ambientIntensity: 0.448,
                hemisphereTop: 0xa9b3d6,
                hemisphereBottom: 0x4a3a2a,
                hemisphereIntensity: 0.91,
                sunColor: 0xffe0bb,
                sunIntensity: 0.75,
                fillColor: 0xffddaa,
                fillIntensity: 0.27,
                rimColor: 0xffeecc,
                rimIntensity: 0.25,
                exposure: 0.95,
                sunOffset: { x: 80, y: 28, z: 60 }
            }
        };

        // Create tour system
        console.log('Creating tour system...');
        this.tourSystem = new TourSystem({ unlockAll: Game.debugEnabled(window.location.search) });
        this.tourSystem.onRiderShowcase = (id) => this.showcaseBikes ? this.focusRiderShowcase(id) : this.startRiderShowcase(id);
        this.tourSystem.onRiderShowcaseStart = (id) => this.startRiderShowcase(id);
        this.tourSystem.onBikeShowcase = (id) => this.changeShowcaseBike(id);
        this.tourSystem.onReveal = (id) => this.revealShowcase(id);
        this.tourSystem.riderTier = (id) => this.riderTier(id);

        // Initialize leaderboard service
        if (typeof LeaderboardService !== 'undefined' && window.firebaseFunctions) {
            // The player's game account (js/account.js): a page without sign-in gets one that says so, and its runs
            // stay on the device
            const account = window.playerAccount || (typeof PlayerAccount !== 'undefined' ? new PlayerAccount(null) : null);
            this.leaderboardService = new LeaderboardService(window.firebaseFunctions, account);
            console.log('Leaderboard service initialized');
        } else {
            this.leaderboardService = null;
            console.warn('Leaderboard service not available - Firebase not initialized');
        }

        this.tourSystem.boardService = this.leaderboardService;

        this.init();
        this.setupScene();
        this.setupLighting();
        this.setupCamera();

        // Initialize game state variables
        this.clock = new FrameClock();
        this.fps = 0;
        this.frameCount = 0;
        this.lastTime = performance.now();

        // Fixed timestep for physics (prevents oscillation from variable frame timing)
        this.fixedTimeStep = 1/60; // 60 Hz physics
        this.accumulatedTime = 0;
        this.maxAccumulatedTime = 0.1; // Cap at 100ms to prevent spiral of death

        // Scoring system
        this.score = 0;
        this.combo = 0;
        this.comboMultiplier = 1;
        this.checkpointsPassed = 0;
        this.lastCheckpointIndex = -1;
        this.checkpointTimes = [];
        this.lastCheckpointPosition = null;
        this.lastCheckpointSegment = null;
        this.lastCheckpointHeading = 0;
        this.checkpointRestartPressed = false;

        // Speed streak bonus
        this.speedStreakTime = 0;
        this.lastSpeedCheck = 0;
        this.highSpeedThreshold = 50;

        // Near miss tracking
        this.lastNearMissTime = 0;
        this.nearMissCheckedBikes = new Set();

        // High score tracking
        this.highScore = Game.readHighScore();

        // Finish state
        this.finished = false;
        this.runIn = null;
        this.finishTime = 0;
        this.startTime = this.now();
        // A restart adds nothing to the clock (a crash costs the pick-up the rider is seen to play); the count is signed
        // with the finish
        this.restarts = 0;

        // Pause state
        this.paused = false;

        // Brake duration tracking for tire smoke
        this.brakeHeldTime = 0;

        // Help flags
        this.hasShownWheelieHelp = false;

        // Initialize input handler and sound manager (independent of environment)
        this.input = new InputHandler();
        // The sound (js/sound.js): its settings are its own (Sound.SETTINGS), kept in localStorage
        this.soundManager = new SoundManager();
        this.hud = new Hud(document, window);
        // The graphics level (js/quality.js) before the tuning panel, which shows its control
        this.startQuality();
        // The tuning (js/tuning.js) reads its stored values in debug mode only, and only then is its panel built
        this.startTuning();
        // The key list of debug mode (js/debugkeys.js)
        this.startDebugKeys();
        this.startRiderModes();
        // The mouse turns the view on a ride (js/mouselook.js)
        if (typeof MouseLook !== 'undefined' && this.renderer) this.mouseLook = new MouseLook(document, window, this.renderer.domElement, () => { this.input.pausePressed = true; });

        // requestAnimationFrame stops on a hidden tab, so nothing else would
        // silence the engine drone
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                this.soundManager.sleep();
            }
        });

        // What the page rides is read from the URL in one place (js/ridemode.js)
        this.rideMode = RideMode.resolve(window.location.search);
        // The handling test, where this browser takes part (js/world/leantest.js)
        this.leanTest = LeanTest.open(RideMode.testOf(window.location.search), window.localStorage);
        this.openRide();
    }

    // A world named in the URL starts at once. Otherwise the menu opens, and choosing a rider starts the world
    openRide() {
        const mode = this.rideMode;
        if (mode.kind === 'hill') {
            this.startHill();
            return;
        }
        if (mode.direct) {
            this.startWorld(mode.world);
            return;
        }
        this.tourSystem.createMenu(document.body, () => this.chooseWorld());
    }

    // The hill ride (js/hill/ride.js): a ride of its own on this page, with no menu and no clock on screen; its time
    // and board show on its end card. One that cannot start (its model did not load) shows the error card, as a world
    // that cannot load does; Retry loads the page again
    startHill() {
        this.hill = new HillRide(this);
        this.hill.start().catch(error => {
            if (this.hill) this.hill.running = false;
            document.body.classList.remove('hill-on');
            this.showLoadError(error, RideMode.HILL_FAIL_NOTE, () => window.location.reload());
        });
    }

    // The menu's world: a ride on this page has left its systems built, so the world starts on a fresh page (the
    // rider and bike are kept in localStorage); a page that has ridden nothing starts it here
    chooseWorld() {
        // With more than one world leg the menu asks which, on the map of the tour (WorldMap: the next open leg chosen)
        if (typeof WorldMap !== 'undefined' && WorldLegs.LIST.length > 1 && !this.rideMode.legPicked) {
            const debug = Game.debugEnabled(window.location.search);
            WorldMap.open(document, {
                unlockAll: debug,
                roam: typeof GameModes !== 'undefined' && GameModes.active(this.rideMode, debug) === 'roam',
                onPick: (id) => {
                    this.rideMode = { ...this.rideMode, world: id, legPicked: true };
                    this.chooseWorld();
                },
                onBack: () => { this.tourSystem.menuActive = true; }
            });
            return;
        }
        if (this.environment) {
            window.location.assign(RideMode.worldUrl(window.location, this.rideMode.world, typeof GameModes !== 'undefined' ? GameModes.chosen : 'trial'));
            return;
        }
        this.startWorld(this.rideMode.world);
    }

    // Loads the world's ride layer, then builds the game round it (WorldEnvironment.load). A world that cannot load
    // shows the error card (showLoadError), whose Retry loads it again
    async startWorld(id) {
        this.endMenuShowcase();
        this.removeRunOverlays();
        this.tourSystem.hideMenu();
        // A dimmed screen with the note in a panel: the last frame of the menu (the rider on the stage) stays drawn
        // behind it, and plain text over that could not be read
        const screen = document.createElement('div');
        screen.id = 'world-loading';
        screen.className = 'world-loading';
        screen.setAttribute('role', 'status');
        const note = document.createElement('div');
        note.className = 'world-loading-box';
        const title = document.createElement('div');
        title.className = 'world-loading-title';
        title.textContent = 'Loading the road...';
        const bar = typeof LoadBar !== 'undefined' ? new LoadBar() : null;
        note.append(title);
        if (bar) note.append(bar.bar, bar.line);
        screen.appendChild(note);
        document.body.appendChild(screen);
        // No HUD over the loading screen: its clock, gates and keys are a ride's, and there is none yet
        document.body.classList.add('world-loading-on');
        // The data credit stands on the loading screen, and in Credits from the menus (js/world/credits.js)
        if (typeof WorldCredits !== 'undefined') {
            const credit = document.createElement('div');
            credit.className = 'world-loading-credit';
            note.appendChild(credit);
            WorldCredits.text().then(({ credit: line }) => { credit.textContent = line; });
        }
        try {
            const environment = await WorldEnvironment.load(this.scene, { id, search: window.location.search, ...(bar ? { show: (step, share) => bar.at(step, share), breathe: LoadBar.breather() } : {}) });
            // (a load that breathes hides its world until it is whole)
            if (environment.group) environment.group.visible = true;
            // The crew's own bikes and the light rider, behind the loading screen (BikeModels.preloadCrew)
            if (typeof BikeModels !== 'undefined' && BikeModels.preloadCrew) await BikeModels.preloadCrew();
            await this.initializeGameWithWorld(environment, ...(bar ? [bar] : []));
        } catch (error) {
            this.showLoadError(error, RideMode.LOAD_FAIL_NOTE, () => this.startWorld(id));
            return;
        }
        screen.remove();
        document.body.classList.remove('world-loading-on');
    }

    // A ride that could not load: the world's data (a fetch error, a status other than 200, data not in the world
    // format), the land during a ride, or the hill ride. A card on the dialog stack (js/modals.js) says so, with Retry
    // (`retry`, after a world built part-way is torn down) and Back to menu (the plain page). Nothing else takes over
    showLoadError(error, note, retry) {
        console.error('The ride could not load:', error);
        const loading = document.getElementById('world-loading');
        if (loading) loading.remove();
        document.body.classList.remove('world-loading-on');
        // A world built part-way is torn down, so nothing keyed off the environment sees it
        if (this.environment) {
            try {
                this.cleanupCurrentLeg();
            } catch (cleanup) {
                console.warn('The part-built world could not be torn down:', cleanup);
            }
            this.environment = null;
        }
        const old = document.getElementById('loadError');
        if (old) Modals.close(old);
        const card = document.createElement('div');
        card.id = 'loadError';
        card.className = 'run-card load-error-card';
        card.setAttribute('role', 'alertdialog');
        card.setAttribute('aria-label', RideMode.LOAD_FAIL_TITLE);
        const title = document.createElement('div');
        title.className = 'load-error-title';
        title.textContent = RideMode.LOAD_FAIL_TITLE;
        const text = document.createElement('div');
        text.className = 'load-error-text';
        text.textContent = note;
        const buttons = document.createElement('div');
        buttons.className = 'run-buttons';
        buttons.innerHTML = `
            <button id="loadRetryBtn" class="btn btn-primary" data-key="KeyR"><u>R</u>etry</button>
            <button id="loadMenuBtn" class="btn" data-key="KeyM" data-menu>Back to <u>m</u>enu</button>`;
        card.append(title, text, buttons);
        // No ride is up: no HUD under the card
        document.body.classList.add('load-error-on');
        Modals.open(card);
        card.querySelector('#loadRetryBtn').addEventListener('click', () => {
            Modals.close(card);
            document.body.classList.remove('load-error-on');
            retry();
        });
        card.querySelector('#loadMenuBtn').addEventListener('click', () => {
            Modals.close(card);
            window.location.assign(window.location.pathname);
        });
        return card;
    }

    // A world ride whose land stopped loading (watchLand): the error card, whose Retry starts the same world again.
    // The name is older than the card, from when the old procedural legs took over here:
    // tests/unit/world-tile-retry.test.js holds it
    fallBackToLegs(error, note) {
        const id = this.rideMode && this.rideMode.world;
        this.showLoadError(error, note, () => this.startWorld(id));
    }

    // The land round the bike in a world ride (WorldStreamer.landState), once a frame: the rider is told while land near
    // the bike is still loading (the far land is drawn there meanwhile, and the road over it), the bike is held while
    // its own tile has no data, and land that never comes ends the ride the way a world that cannot load at the start
    // does: the error card, whose Retry starts the world again. A ride that has finished is left alone
    watchLand() {
        const environment = this.environment, vehicle = this.vehicle;
        if (!environment || !environment.isWorld || !environment.streamer || !vehicle || this.finished) {
            this.landHeld = false;
            this.setLandNote(false);
            return;
        }
        const land = environment.streamer.landState(vehicle.position, undefined, this.landState || (this.landState = {}));
        this.landHeld = land.under;
        this.setLandNote(land.missing || land.under);
        if (land.lost && !this.landLostPending) {
            this.landLostPending = true;
            // After this frame: the world is torn down outside the loop that draws it
            setTimeout(() => {
                this.landLostPending = false;
                if (this.environment !== environment) return;
                this.landHeld = false;
                this.setLandNote(false);
                this.fallBackToLegs(new Error('the world\'s land stopped loading'), RideMode.LAND_LOST_NOTE);
            }, 0);
        }
    }

    // The call-out that says the land is still loading, up while `on` (Hud.callout, Hud.dismiss)
    setLandNote(on) {
        const hud = this.hud;
        if (on) {
            if (hud && !(this.landNote && this.landNote.isConnected && !this.landNote.classList.contains('leaving'))) this.landNote = hud.callout(Game.LAND_NOTE, 'warn', Game.LAND_NOTE_MS);
            return;
        }
        if (this.landNote && hud && hud.dismiss) hud.dismiss(this.landNote);
        this.landNote = null;
    }

    // The game on a world: traffic rides the route, and the atmosphere track runs along the whole ride in 100 m
    // units (R5). `bar`: the loading screen's (LoadBar)
    async initializeGameWithWorld(environment, bar = null) {
        this.beginTunedRide();
        this.selectedCharacter = this.tourSystem.getSelectedCharacter ? this.tourSystem.getSelectedCharacter() : null;
        this.environment = environment;
        // The old forts at the top of leg 3's hidden track (js/world/forts.js): loaded with the stage, placed when the land is in
        this.forts = null;
        if (typeof WorldForts !== 'undefined' && typeof SceneAssets !== 'undefined') {
            WorldForts.load(environment, SceneAssets.loadModel, SceneAssets.loadImage).then(forts => { if (this.environment === environment) this.forts = forts; });
        }
        // The places of the reference photos (js/world/sights.js): loaded with the stage, stood when the land is in
        this.sights = null;
        if (typeof WorldSights !== 'undefined' && typeof SceneAssets !== 'undefined') {
            WorldSights.load(environment, SceneAssets.loadModel).then(sights => { if (this.environment === environment) this.sights = sights; });
        }
        // Firewood and benches by the houses and fences by the pastures (js/world/farmyard.js), by rule
        this.farmyard = null;
        if (typeof Farmyard !== 'undefined' && typeof SceneAssets !== 'undefined') {
            Farmyard.load(environment, SceneAssets.loadModel).then(yard => { if (this.environment === environment) this.farmyard = yard; else yard.dispose(); });
        }
        // The cable cars the folder shows (js/world/cablecars.js), where its manifest names them
        this.cableCars = null;
        if (typeof WorldCableCars !== 'undefined' && typeof SceneAssets !== 'undefined') {
            WorldCableCars.load(environment, SceneAssets.loadModel).then(cars => { if (this.environment === environment) this.cableCars = cars; else if (cars) cars.dispose(); });
        }
        this.environment.onMeshBuilt = root => {
            this.graphics.fixColorSpaces(root);
            this.thinTrees(root);
            if (typeof Effects !== 'undefined') Effects.dress(this, root);
        };
        // Anything added under the world after that, by any code (a stopping place's props rebuilt as the bike comes
        // near, PlaceMesh.update), is dressed the same way before its first draw (Graphics.dressAdded)
        const world = this.environment;
        this.graphics.onAdded = root => {
            if (this.environment !== world || !world.group) return;
            for (let o = root; o; o = o.parent) if (o === world.group) return world.onMeshBuilt(root);
        };
        this.environment.applyLandscapeConfig(this.environment.config.look);
        this.applyShadowBox(this.environment.config.render);
        this.particles = new ParticleSystem(this.scene);
        // The far land stands up to 40 km away (FarLand)
        this.camera.far = WorldEnvironment.FAR_PLANE_M;
        this.camera.updateProjectionMatrix();
        // (the stage's own sky, measured on its photos: WorldLooks.viewOf)
        const view = WorldLooks.viewOf(environment.stage ? environment.stage.id : null);
        this.graphics.setHorizonSpan(Number.isFinite(view.horizonSpan) ? view.horizonSpan : WorldLooks.horizonSpan);

        // (free roam: its own time of day and weather, GameModes.TIMES and WEATHERS, from the menu or the address)
        const roamLook = typeof GameModes !== 'undefined' && GameModes.active(this.rideMode, Game.debugEnabled(window.location.search)) === 'roam';
        const looks = WorldLooks.pick(window.location.search);
        this.atmosphereTrack = AtmosphereTrack.forWorld(environment.route.stages, environment.route, roamLook ? WorldLooks.fixed(looks, (this.rideMode && this.rideMode.time) || GameModes.time, (this.rideMode && this.rideMode.weather) || GameModes.weather) : looks);
        if (typeof WeatherSystem !== 'undefined') {
            if (this.weatherSystem) this.weatherSystem.dispose();
            this.weatherSystem = new WeatherSystem(this.scene, this.camera, AtmosphereTrack.seededRandom(`world-${environment.config.id}`));
            // Rain in a world keeps the hairpins' grip bound (WorldLooks.grip), and falls close round the rider
            this.weatherSystem.grip = WorldLooks.grip;
            this.weatherSystem.rainLook = WorldLooks.rain;
            this.weatherSystem.prepare(this.atmosphereTrack.weatherTypes());
        }

        if (this.looseParts) { this.looseParts.clear(); this.looseParts = null; }
        this.vehicle = new Vehicle(this.scene, (points) => this.addScore(points), this.selectedCharacter, this.selectedBike(), { outfit: this.selectedOutfit(), joined: true });
        // The marks of a crash on the ground (js/slidemarks.js)
        if (this.slideMarks) this.slideMarks.dispose();
        this.slideMarks = this.vehicle.marks = typeof SlideMarks !== 'undefined' && environment.isWorld ? new SlideMarks(environment) : null;
        if (this.slideMarks) this.scene.add(this.slideMarks.mesh);
        this.vehicle.environment = this.environment;
        if (this.weatherSystem) this.vehicle.setWeatherSystem(this.weatherSystem);

        // (the leg before's record of the start stop: the start bay is the one that leg parks the player in, LegStart)
        if (typeof LegStart !== 'undefined') await LegStart.loadPrevious(this.environment);
        let start = this.environment.startPosition();
        this.vehicle.position.set(start.x, start.y, start.z);
        this.vehicle.yawAngle = start.heading;
        // (a bike parked in a bay stands: the ride's rolling start is for a bike put down on the road)
        if (start.inBay) this.vehicle.speed = 0;
        this.vehicle.findNearestRoadSegment();
        // The ground under the first frame is here before the bike is
        if (bar) await this.environment.streamer.settleShown(start, this.environment.startS, (step, share) => bar.at(step, share), LoadBar.frame, LoadBar.SLICE_MS);
        else await this.environment.streamer.settle(start, this.environment.startS);
        const finish = async (share) => { if (bar) { bar.at('finish', share); await LoadBar.frame(); } };
        await finish(0);
        // (and a bay is chosen again on the land now in: the way the end of the leg before faces its bays is read on it,
        // EndShot.views, so the player starts in the bay that end parks it in)
        if (start.inBay) {
            this.environment.legStartPose = undefined;
            this.environment.legStartBays = undefined;
            start = this.environment.startPosition();
            this.vehicle.position.set(start.x, start.y, start.z);
            this.vehicle.yawAngle = start.heading;
            this.vehicle.findNearestRoadSegment();
        }

        this.traffic = new Traffic(this.scene, this.environment, this.selectedCharacter ? this.selectedCharacter.name : null);
        this.snapAtmosphere(this.atmosphereTrack, this.atmosphereUnit(this.environment.startS), {
            environment: this.environment,
            weatherSystem: this.weatherSystem || null
        });
        await finish(0.2);
        this.prewarmWorldWeather();
        await finish(0.5);
        // (the cars' files, asked for with the menu, are in long before this on any line that brought the land)
        if (typeof CarModels !== 'undefined' && CarModels.preload) await Promise.race([CarModels.preload(), new Promise(done => setTimeout(done, 4000))]);
        this.prewarmWorldScenery();
        await finish(1);

        this.worldRun = new WorldRun(this.environment.route, this.environment.stationGates, this.environment.physics);
        // (a road overhead, and the roof of a tunnel or gallery: WorldEnvironment.tubeRoofY)
        this.worldCamera = new WorldCamera(this.environment.route, this.environment.ground, (x, z, y) => Math.min(this.environment.overheadY(x, z, y), this.environment.tubeRoofY(x, z, y)), (x, z, reach) => this.environment.cameraFaces(x, z, reach));
        this.worldCamera.reset(start.heading);
        await this.startFreeRoam();
        // The leg's land fetched beside the ride, so no later part of it waits on the line (WorldData.prefetch)
        {
            const env = this.environment, route = env.route, streamer = env.streamer;
            env.data.prefetch(route.points, route.indexAt(env.startS), route.indexAt(env.endS), () => !streamer.loads.size).catch(error => console.warn(`world land ahead: ${error.message}`));
        }

        const normalCameraOffset = this.baseCameraOffset.clone();
        normalCameraOffset.applyEuler(new THREE.Euler(0, this.vehicle.yawAngle, 0));
        const normalCameraPos = this.vehicle.position.clone().add(normalCameraOffset);
        this.camera.position.copy(normalCameraPos);
        this.cameraIntroStartPos.copy(normalCameraPos);
        this.cameraIntroEndPos.copy(normalCameraPos);
        this.currentCameraPos.copy(normalCameraPos);

        this.environment.guide.onRestart = (reason) => this.restartFromCheckpoint(reason);
        this.environment.guide.onWarning = (text) => showCallout(text, 'bad', Game.CALLOUT_MS.warning);
        this.resetRunState();
        this.armWorldStart();
        this.parkCrewAtStart();
        this.graphics.fixColorSpaces();
        this.setupPerformanceCulling();
        this.accumulatedTime = 0;
        if (this.clock) this.clock.getDelta();
        this.lastTime = performance.now();
        this.frameCount = 0;
        this.settleQuality();
        this.adaptGraceUntil = performance.now() + 4000;
        this.animationFrameId = requestAnimationFrame(() => this.animate());
    }

    // The crew of a leg that starts in a bay starts in the bays beside the player's, still, front first (LegStart.crewBays):
    // the group moves off from a stand by ride distance, front first (CrewGroup), and each bike pulls out of its bay to
    // its lane as it goes (AIMotorcycle.updateLanePosition, LegStart.pullOut)
    parkCrewAtStart() {
        const env = this.environment, traffic = this.traffic;
        if (!traffic) return;
        for (const bike of traffic.motorcycles) bike.bay = null;
        if (this.freeRoam || typeof LegStart === 'undefined' || !LegStart.pose(env)) return;
        const route = env.route;
        const sOf = b => route.fromUnits(b.currentSegment + b.segmentProgress);
        const crew = traffic.motorcycles.slice().sort((a, b) => sOf(b) - sOf(a));
        const bays = LegStart.crewBays(env, crew.length);
        crew.forEach((bike, k) => {
            const bay = bays[k];
            if (!bay) return;
            const u = route.toUnits(bay.s0);
            bike.currentSegment = Math.floor(u);
            bike.segmentProgress = u - Math.floor(u);
            bike.currentSpeed = 0;
            bike.bay = bay;
            if (traffic.group && bike.ride && traffic.group.placed) traffic.group.placed(bike.ride);
            if (bike.updatePosition) bike.updatePosition();
        });
    }

    // The short name of a stage (the words before the comma of its full name): the stage the page rides, else stage `k`
    // of a ride of every stage
    worldStageName(k) {
        const stage = this.environment.stage || this.environment.route.stages[k];
        return stage ? stage.name.split(',')[0] : 'Andermatt';
    }

    // How many stages this ride holds: one for a page that rides a single stage of a longer route
    worldStageCount() {
        return this.environment.stage ? 1 : Math.max(1, this.environment.route.stages.length);
    }

    // The span of the stage being ridden: the selected stage, or the whole ride
    worldStageSpan() {
        const stage = this.environment.stage;
        return stage ? { from: stage.from, to: stage.to } : { from: 0, to: this.environment.route.length };
    }

    // Free roam (GameModes 'roam': from the address or the menu, in debug mode only): no clock, stations or rules of the
    // ride, the roadworks off, the camera behind the rider on any road, and the edge of the map (FreeRoam)
    async startFreeRoam() {
        const debug = Game.debugEnabled(window.location.search);
        this.freeRoam = typeof GameModes !== 'undefined' && GameModes.active(this.rideMode, debug) === 'roam';
        document.body.classList.toggle('free-roam', this.freeRoam);
        if (!this.freeRoam) {
            this.roam = null;
            if (this.sideTraffic) this.sideTraffic.clear();
            this.sideTraffic = null;
            this.discoveries = null;
            this.roamStyle = null;
            this.showDiscoveries();
            return;
        }
        const environment = this.environment;
        const tiles = environment.data && environment.data.manifest && environment.data.manifest.tiles ? environment.data.manifest.tiles.height : [];
        this.roam = new FreeRoam(tiles, WorldData.TILE_M);
        // Discoveries (js/world/discoveries.js): counted on the HUD, kept in this browser between rides
        let store = null;
        try { store = window.localStorage; } catch (error) { console.warn('Discoveries: no storage in this page', error); }
        this.discoveries = typeof WorldDiscoveries !== 'undefined' ? new WorldDiscoveries(environment, store) : null;
        // Traffic on the side roads (js/world/sidetraffic.js): a car on each side road near the bike, the ride's car
        // model, its colour drawn from the ride's
        if (this.sideTraffic) this.sideTraffic.clear();
        this.sideTraffic = typeof SideTraffic !== 'undefined' && environment.graph && environment.graph.sideStubs ? new SideTraffic(environment.graph, (x, z) => environment.ground.groundY(x, z, null), (draw) => {
            const holder = { scene: this.scene, color: Game.SIDE_CAR_COLORS[Math.floor(draw * Game.SIDE_CAR_COLORS.length)] };
            Car.prototype.createCarModel.call(holder);
            // (the shaders of the cars on the road, though no tube is near: Game.warmTraffic)
            if (environment.tubeInfo && typeof TubeShade !== 'undefined') this.patchTubeMovers([holder.carGroup]);
            return holder.carGroup;
        }, (group) => {
            this.scene.remove(group);
            if (typeof disposeGroupResources === 'function') disposeGroupResources(group);
        }, Traffic.sizeOf('car'), 7) : null;
        // The style ride (js/world/style.js): each wheelie measured, the bests kept
        this.roamStyle = typeof RoamStyle !== 'undefined' ? new RoamStyle(environment.config && environment.config.id, store) : null;
        this.showDiscoveries();
        environment.guide.roam = true;
        this.worldCamera.followRider = true;
        // The group rides with the player, the player leading (GROUP.roam), or the player rides alone
        if (this.traffic) {
            this.traffic.roam = true;
            const alone = ((this.rideMode && this.rideMode.group) || GameModes.group) === 'alone';
            if (alone) this.traffic.dropCrew();
            else if (this.traffic.group) this.traffic.group.playerPlace = null;
        }
        // Start anywhere (the menu's Start at): the start, a stopping place or the summit. The crew rides behind the
        // player wherever it starts (travelTo grids it there)
        await this.travelTo(FreeRoam.startFor(environment, (this.rideMode && this.rideMode.start) || GameModes.startAt), false);
        // The roadworks' lights work one lane for the ride's own direction: in free roam the sites are off
        if (environment.roadworks) {
            if (environment.roadworks.group) environment.roadworks.group.visible = false;
            environment.roadworks = null;
            // (and every road is open: no closed one's temporary lines)
            if (typeof RoadSurface !== 'undefined' && RoadSurface.setDivert) RoadSurface.setDivert(null);
            environment.roadworksZones = [];
        }
    }

    // One frame of free roam: the edge of the map. In the soft band the bike slows and is told; at the hard line it is
    // put back where it last was on a road, turned round
    // The HUD's discoveries line in free roam (empty, so hidden, otherwise)
    showDiscoveries() {
        const line = document.getElementById('hudFinds');
        if (line) line.textContent = this.freeRoam && this.discoveries ? this.discoveries.text() : '';
        const style = document.getElementById('hudStyleBest');
        if (style) style.textContent = this.freeRoam && this.roamStyle ? this.roamStyle.text() : '';
    }

    updateFreeRoam(dt) {
        const v = this.vehicle;
        if (this.sideTraffic) {
            const hit = this.sideTraffic.step(v, dt);
            if (hit === 'crash') v.worldCrash('Rode into a car', 'lowside', 'car');
            else if (hit === 'stop' && v.velocity && v.velocity.set) {
                v.speed = 0;
                v.velocity.set(0, v.velocity.y || 0, 0);
            }
        }
        if (this.roamStyle) {
            const shown = this.roamStyle.text();
            const done = this.roamStyle.step(v, this.score, dt);
            if (done) showCallout(RoamStyle.callout(done), done.best ? 'good' : 'info', Game.CALLOUT_MS.restart);
            if (this.roamStyle.text() !== shown) this.showDiscoveries();
        }
        if (this.discoveries && !v.crashed) {
            const found = this.discoveries.step(v.position.x, v.position.z, dt);
            if (found) {
                showCallout(found.note || `Discovered: ${found.name}`, 'good', Game.CALLOUT_MS.restart);
                this.showDiscoveries();
            }
        }
        // Off the ride the bike's place on it is found again each frame over the whole ride: its windowed search follows
        // a bike that rides along the ride, and one far down a side road outruns it, and then the ground is read off
        // the wrong strand of the ride (FreeRoam.FAR_M)
        const p = v.projection;
        if (!(p && p.index >= 0) || Math.abs(p.lateral) > (p.width || 0) / 2 + FreeRoam.FAR_M) v.findNearestRoadSegment();
        const at = this.roam.step({ x: v.position.x, y: v.position.y, z: v.position.z, heading: v.yawAngle, speed: v.speed, onRoad: !v.runoff, crashed: !!v.crashed, dt });
        if (at.zone !== this.roamZone) {
            if (at.zone === 'soft') showCallout(Game.ROAM_TEXT.edge, 'warn', Game.CALLOUT_MS.warning);
            this.roamZone = at.zone;
        }
        if (at.drag > 0 && !v.crashed) v.speed *= Math.max(0, 1 - at.drag * dt);
        if (at.zone === 'hard' && !v.crashed) this.restartInPlace('edge');
    }

    // A world ride starts on the start line (a restart is in place: restartInPlace), or parked in a bay of the leg's start
    // stop (LegStart). From a bay the clock is held at nought until the bike moves off (a standing start, as on the ride),
    // and the guide's rules and the run's progress wait until it is on the ride's carriageway
    armWorldStart() {
        const start = this.environment.startPosition();
        // A new ride: every marker and road sign knocked over on the last one stands again
        if (this.environment.roadworks) this.environment.roadworks.reset();
        if (this.environment.roadSigns && this.environment.roadSigns.reset) this.environment.roadSigns.reset();
        for (const part of [this.environment.placeMesh, this.environment.carPark, this.farmyard]) if (part && part.mend) part.mend();
        this.worldRun.begin(this.environment.startS);
        this.worldStartHeld = !this.freeRoam && !!start.inBay;
        this.worldStartMoved = false;
        if (this.environment.guide) this.environment.guide.held = this.worldStartHeld;
        // (free roam may start elsewhere: Game.startFreeRoam put the bike there)
        if (this.freeRoam) {
            this.worldCamera.reset(this.vehicle.yawAngle);
        } else {
            this.lastCheckpointPosition = new THREE.Vector3(start.x, start.y, start.z);
            this.lastCheckpointHeading = start.heading;
            this.worldCamera.reset(start.heading);
        }
        // Each ride draws its own chance of a marmot crossing the road (Marmots.CROSSING)
        if (this.environment.marmots) this.environment.marmots.seed(Math.floor(Math.random() * 1e9));
        this.beginGhostRide();
    }

    // The id of the ride's online board (WorldTour.boardId: its ghosts belong to it), or null in free roam
    worldBoardId() {
        const env = this.environment;
        if (!env || !env.isWorld || !env.stage || this.freeRoam || typeof WorldTour === 'undefined' || !WorldTour.boardId) return null;
        return WorldTour.boardId(env.stage.id);
    }

    // Whether this ride's time may be kept: the rule of the map's best time (WorldMap.recordBest): data that may be
    // trusted, no debug skip, no free fly, not tuned, not free roam
    ghostTrusted() {
        const env = this.environment;
        return !!(env && env.isWorld && env.stage && !this.freeRoam && env.submitAllowed && !this.rideTuned);
    }

    // A ride starts (armWorldStart): the trace of a ride whose time may be kept is recorded (GhostTrace.Recorder), its
    // online session opens (not in debug mode, which never posts: TourSystem unlockAll), and the ghost chosen for the
    // board (GhostPick: the leg record and the own best unless others were picked) are read and ridden. .agent/system/ui.md, "Ghosts"
    beginGhostRide() {
        this.dropGhostRecord();
        const boardId = this.worldBoardId();
        if (!boardId || typeof GhostTrace === 'undefined') {
            // (free roam rides with no ghost: one still loading is let go)
            this.ghostToken = (this.ghostToken || 0) + 1;
            this.dropGhosts();
            return;
        }
        if (this.ghostTrusted()) {
            this.ghostRecorder = new GhostTrace.Recorder({ boardId, rider: this.selectedCharacter ? this.selectedCharacter.id : '', bike: this.ghostBike() });
            this.ghostRecorder.restartsSeen = this.restarts;
            const debug = this.tourSystem && this.tourSystem.unlockAll;
            const service = this.leaderboardService;
            if (!debug && service && service.openSession) {
                this.worldSession = service.openSession(boardId, { protocol: 2, gates: (this.environment.checkpoints || []).length });
                this.worldSession.bike = this.ghostBike();
                // (the name entry, Game.showLeaderboardEntryUI, and recordRestart go through the service's own session)
                service.session = this.worldSession;
            }
        }
        this.loadGhost(boardId);
    }

    // The bike the ride is on (BIKE_MODELS id): ghosts are kept and chosen by board and bike
    ghostBike() {
        return this.vehicle && this.vehicle.model ? String(this.vehicle.model) : '';
    }

    // The trace and the session of a ride that may no longer be kept (a skip, the free fly, the tuning) or is begun again
    dropGhostRecord() {
        this.ghostRecorder = null;
        if (this.worldSession) this.worldSession.cancel();
        this.worldSession = null;
    }

    // The ghosts chosen for the board (GhostPick, GhostLineup: by default the leg record and the own best on this
    // bike), read from this browser (the own best) or fetched from the board (getGhost)
    async loadGhost(boardId) {
        const token = this.ghostToken = (this.ghostToken || 0) + 1;
        this.dropGhosts();
        if (typeof GhostRider === 'undefined' || typeof GhostPick === 'undefined' || typeof GhostLineup === 'undefined') return;
        const bike = this.ghostBike();
        const pick = GhostPick.get(boardId);
        const service = this.leaderboardService && this.leaderboardService.fetchGhost ? this.leaderboardService : null;
        // (the own best on this bike, kept in this browser. A Google account's best on the server is taken into it by
        // BestSync, js/account.js, where it is faster: a ride that starts while that runs waits for it, a few seconds at most)
        const own = async () => {
            const account = typeof window !== 'undefined' ? window.playerAccount : null;
            await GhostLineup.settle(account && account.syncing, GhostLineup.SYNC_WAIT_MS);
            const best = await GhostStore.get(GhostStore.key(boardId, bike));
            return best ? { trace: GhostTrace.unpack(best.bytes), text: GhostTrace.toBase64(best.bytes) } : null;
        };
        // (a ghost off the board, kept for the ride's restarts: the board's own fetches are few)
        if (!this.ghostFetched || this.ghostFetched.boardId !== boardId) this.ghostFetched = { boardId, results: new Map() };
        const cache = this.ghostFetched.results;
        const fetch = async (which) => {
            const key = JSON.stringify(which);
            if (cache.has(key)) return cache.get(key);
            const result = await service.fetchGhost(boardId, which);
            if (result.success) cache.set(key, result);
            return result;
        };
        const board = async (which) => {
            if (!service) return null;
            let result = await fetch(which);
            // (a server from before the leg record's request: the board's fastest ghost, by its entry)
            if (!result.success && which.record && !/no ghost/i.test(result.error || '') && service.fetchLeaderboard) {
                const list = await service.fetchLeaderboard(boardId, 1);
                const first = list.success && list.ghosts && list.ghosts[0];
                if (first) result = await fetch({ entryId: first.entryId });
            }
            if (!result.success) {
                if (!/no ghost/i.test(result.error || '')) console.warn(`Ghosts: no ghost on the board for ${JSON.stringify(which)} (${result.error})`);
                return null;
            }
            return { trace: GhostTrace.unpack(GhostTrace.fromBase64(result.trace)), text: result.trace, playerName: result.playerName, picture: result.picture };
        };
        let lineup = [];
        try {
            lineup = await GhostLineup.resolve(pick, { bike, own, board });
        } catch (error) {
            console.warn('Ghosts: the ghosts could not be read', error);
        }
        if (token !== this.ghostToken) return;
        this.ghosts = lineup
            .filter(g => g.trace.boardId === boardId)
            .map(g => new GhostRider(this.scene, g.trace, { label: g.label, role: g.role, picture: g.picture }));
    }

    // Every ghost off the road, and its marker off the progress bar
    dropGhosts() {
        for (const ghost of this.ghosts || []) ghost.dispose();
        this.ghosts = [];
        if (this.hud && this.hud.setGhostMarks) this.hud.setGhostMarks([]);
        if (this.hud && this.hud.setGhostStrip) this.hud.setGhostStrip([], 0);
    }

    // Each ghost's place on the ride at the race clock, [{role, s, ghost}] (s NaN when not known): its pose projected on
    // the route from its last place (a hint keeps it on its own road), once a frame for the bar's markers
    // (HudRules.ghostShare) and the strip under the bar
    ghostPlaces() {
        const route = this.environment && this.environment.route;
        if (!route || !this.ghosts || !this.ghosts.length) return [];
        return this.ghosts.map((ghost) => {
            let s = NaN;
            if (ghost.at) {
                ghost.near = route.project(ghost.at.x, ghost.at.z, ghost.near, ghost.near || {});
                if (ghost.near.index >= 0) s = ghost.near.s;
            }
            return { role: ghost.role, s, ghost };
        });
    }

    // Samples of a ghost's trace put on the ride each frame until its course is whole (Game.ghostCourse)
    static get GHOST_COURSE_SLICE() { return 600; }

    // A ghost's course on the ride (HudRules.course): each sample of its trace projected on the route, at its race-clock
    // time. A slice of samples a frame, so a long trace costs no frame a hitch; null until it is whole
    ghostCourse(ghost, route) {
        if (ghost.course) return ghost.course;
        const trace = ghost.trace;
        const n = GhostTrace.count(trace);
        const b = ghost.courseBuild || (ghost.courseBuild = { i: 0, s: new Float64Array(n), ms: new Float64Array(n), at: null });
        const end = Math.min(n, b.i + Game.GHOST_COURSE_SLICE);
        for (; b.i < end; b.i++) {
            b.at = route.project(trace.x[b.i], trace.z[b.i], b.at, b.at || {});
            b.s[b.i] = b.at.index >= 0 ? b.at.s : NaN;
            b.ms[b.i] = GhostTrace.raceMs(trace, GhostTrace.sampleMs(trace, b.i));
        }
        if (b.i < n) return null;
        ghost.course = HudRules.course(b.s, b.ms);
        ghost.courseBuild = null;
        return ghost.course;
    }

    // The live gap to each ghost at the rider's place `s` (m) and race time `raceMs`: his time less the ghost's when it
    // was (or will be) at that place, plus is behind. NaN until the
    // ghost's course is whole, or when its trace never reaches the place
    ghostGap(ghost, s, raceMs) {
        const route = this.environment && this.environment.route;
        const course = route && typeof GhostTrace !== 'undefined' ? this.ghostCourse(ghost, route) : null;
        const at = HudRules.courseTime(course, s);
        return Number.isFinite(at) ? Math.round(raceMs - at) : NaN;
    }

    // The drawn bike's pose, as the trace keeps it (the group's place and its turn, order YXZ)
    ghostPose() {
        const g = this.vehicle.group;
        return { x: g.position.x, y: g.position.y, z: g.position.z, yaw: g.rotation.y, pitch: g.rotation.x, roll: g.rotation.z };
    }

    // Each frame of a world ride: the trace takes the frame on the race clock (a restart since the frame before starts a
    // new run of samples), and the ghost rides at the race clock
    stepGhost() {
        if ((this.ghostRecorder || this.worldSession) && !this.finished && !this.ghostTrusted()) this.dropGhostRecord();
        const rec = this.ghostRecorder;
        if (rec && !this.finished && this.vehicle) {
            const restarted = this.restarts !== rec.restartsSeen;
            rec.restartsSeen = this.restarts;
            rec.step(this.raceElapsed(), this.ghostPose(), restarted, !!this.vehicle.crashed);
        }
        if (this.ghosts && this.vehicle) for (const ghost of this.ghosts) ghost.update(this.raceElapsed(), this.vehicle.position);
    }

    // The finish of a ride whose time may be kept: the trace ends on the line, becomes the player's best of the board
    // when it beats the one kept (GhostStore), and goes with the time when it is sent (RunSession.trace)
    finishGhostRide(finishTime) {
        const rec = this.ghostRecorder;
        this.ghostRecorder = null;
        if (!rec || !this.ghostTrusted() || typeof GhostTrace === 'undefined') return null;
        const time = Math.round(finishTime);
        const gates = (this.environment.checkpoints || []).map(cp => this.checkpointTimes[cp.index]);
        const trace = rec.finish(finishTime, this.ghostPose(), { timeMs: time, gates });
        let bytes = null;
        try {
            bytes = GhostTrace.pack(trace);
        } catch (error) {
            console.warn('Ghosts: the trace is not packed', error);
            return null;
        }
        this.lastGhostBytes = bytes;
        // A new best of this browser also goes to a Google account's bests (BestSync, js/account.js)
        const sync = typeof window !== 'undefined' && window.playerAccount ? window.playerAccount.bests : null;
        if (typeof GhostStore !== 'undefined') {
            GhostStore.keep(GhostStore.key(trace.boardId, trace.bike), bytes, time)
                .then(kept => (kept && sync ? sync.keep(trace.boardId, trace.bike, time, bytes) : false))
                .catch(error => console.warn('Ghosts: the best is not kept', error));
        }
        const session = this.worldSession;
        if (session) {
            if (bytes.length <= GhostTrace.MAX_BYTES) session.trace = GhostTrace.toBase64(bytes);
            session.recordFinish(time).catch(error => console.error('Failed to record the finish:', error));
        }
        return trace;
    }

    // The finish card's line of the gaps to the ghosts ridden with, at the line: the leg record's first
    ghostFinishLine() {
        if (!this.ghosts || !this.ghosts.length || !Number.isFinite(this.finishTime) || typeof GhostLineup === 'undefined') return '';
        const gaps = GhostLineup.finishGaps(this.ghosts, this.finishTime);
        if (!gaps.length) return '';
        const parts = gaps.map(g => `<span class="delta-${RaceTiming.deltaClass(g.ms)}">${GhostRider.gapText(g.ms, g.tag)}</span>`);
        return `<div class="finish-board ghost-gaps">${parts.join(' ')} at the line</div>`;
    }

    // The finish card's button to the ghosts and the board (GhostPicker), and its listener
    ghostButton() {
        return this.worldBoardId() && typeof GhostPicker !== 'undefined' ? '<button id="finishGhostBtn" class="finish-btn secondary" data-key="KeyG"><u>G</u>HOSTS</button>' : '';
    }

    wireGhostButton(banner) {
        const button = banner.querySelector('#finishGhostBtn');
        if (button) button.addEventListener('click', () => GhostPicker.open(this));
    }

    // What the guide reads each frame; the projection is the vehicle's own, from its wall check
    worldGuideState(dt) {
        const vehicle = this.vehicle;
        return { projection: vehicle.projection, speed: vehicle.speed, yaw: vehicle.yawAngle, dt, position: vehicle.position, riders: this.groupOnMap() };
    }

    // The group's riders for the mini map (WorldGuide.markers): where each one that is on the road is, and its
    // character's map colour. One list, filled again each frame
    groupOnMap() {
        const list = this.mapRiders || (this.mapRiders = []);
        let n = 0;
        for (const rider of (this.traffic ? this.traffic.motorcycles : [])) {
            if (!rider.bikeGroup || !rider.bikeGroup.visible) continue;
            const m = list[n] || (list[n] = {});
            m.x = rider.bikeGroup.position.x; m.z = rider.bikeGroup.position.z;
            m.color = rider.character && rider.character.mapColor !== undefined ? rider.character.mapColor : 0xffffff;
            n++;
        }
        list.length = n;
        return list;
    }

    // The quality ladder (js/quality.js, .agent/system/graphics.md): one table of graphics levels, the level chosen
    // at the start from the device and then stepped by the frame time. A caller fixes a level or releases it to the
    // frame time with this.quality.fix and this.quality.release (the tuning panel of debug mode does, and a graphics
    // menu will)
    startQuality() {
        if (typeof QualityLadder === 'undefined') return;
        const device = Quality.device(window);
        // Choose the land program before the first compile, including on WebGL 2 touch devices.
        if (typeof LandShade !== 'undefined') LandShade.compact = device.touch;
        if (typeof ParkedCars !== 'undefined') ParkedCars.lite = device.touch;
        // (and the level that suited this machine the last time, where one is kept)
        this.levelStore = null;
        try { this.levelStore = window.localStorage; } catch (error) { console.warn('Quality: no storage, the level is not kept:', error); }
        this.quality = new QualityLadder({ start: Quality.recall(this.levelStore, ...this.levelKey(), Quality.startLevel(device)), now: performance.now(), apply: (level, index, reason) => this.changeQuality(level, index, reason) });
        this.quality.device = device;
        this.showQuality();
        this.startEffects();
    }

    // What the kept level is of: the renderer, and the pixels of the window
    levelKey() {
        const r = this.renderer, d = Math.min(window.devicePixelRatio || 1, 2);
        return [r && r.capabilities && r.capabilities.isWebGPU ? 'gpu' : 'gl', Math.round(window.innerWidth * window.innerHeight * d * d)];
    }

    // The level Auto has held for a while is kept for the next page (Quality.keep)
    keepLevel(now) {
        const q = this.quality;
        if (q.isFixed || !this.levelStore) return;
        if (this.heldLevel !== q.level) {
            this.heldLevel = q.level;
            this.heldSince = now;
            this.levelKept = false;
        }
        if (this.levelKept || now - this.heldSince < Quality.KEEP_MS) return;
        this.levelKept = true;
        Quality.keep(this.levelStore, ...this.levelKey(), q.level);
    }

    // A level asked for. In a ride, one that draws with other shadows or samples than now is made ready over some frames
    // first (QualityWarm), and the old one is drawn until then; any other is in force at once
    changeQuality(level, index, reason) {
        this.dropWarm();
        this.lookFade = null;
        const next = this.shadeState(index), ride = reason === 'up' || reason === 'down';
        const put = () => this.applyQuality(level, index, reason);
        const apply = (then = put) => (ride ? this.fadeOut(this.levelToDraw(index, reason), then) : then());
        if (reason === 'start' || !this.canWarm() || QualityWarm.same(this.shadeNow(), next)) return apply();
        // (made ready, and still so when the fade is over: applyEffects)
        this.warmQuality(next, () => apply(() => { this.warmed = next; put(); this.warmed = null; }));
    }

    // Makes the shaders of `next` (shadeState) ready, then puts it in force with `apply`
    warmQuality(next, apply) {
        const list = [this.scene, ...this.warmKept()].flatMap(root => QualityWarm.materials(root));
        this.qualityWarm = new QualityWarm(this, next, () => {
            this.qualityWarm = null;
            this.warmed = next;
            apply();
            this.warmed = null;
            // (what the change moves in the frame time says nothing about the level)
            this.quality.hold(performance.now(), Quality.RULES.changeGraceMs);
        }, performance.now(), list);
    }

    // Whether a frame is being drawn that a pause would be seen in (WebGPU keeps such settings for the ride: Quality.dearLevel)
    canWarm() {
        const r = this.renderer;
        return !!(typeof QualityWarm !== 'undefined' && this.quality && this.graphics && this.graphics.sceneTarget && this.environment && this.environment.isWorld && r && r.compile && r.properties && !(r.capabilities && r.capabilities.isWebGPU));
    }

    dropWarm() {
        if (this.qualityWarm) this.qualityWarm.drop();
        this.qualityWarm = null;
    }

    // A level still being made ready is in force at once: the scene it was made for goes (cleanupCurrentLeg)
    endWarm() {
        if (!this.qualityWarm) return;
        this.dropWarm();
        this.applyQuality(Quality.LEVELS[this.quality.level], this.quality.level, 'end');
    }

    // What the programs of a level are chosen by (QualityWarm.same)
    shadeState(index) {
        const level = Quality.LEVELS[index], sun = level.shadowMap > 0;
        const far = this.effects && this.graphics && typeof Effects !== 'undefined' ? this.effects.inForce(level.effectMs, effect => Effects.supported(effect, this.graphics, this)).shadows === 'on' : false;
        return { sun, far, msaa: level.msaa };
    }

    // The same as it is drawn now: the choice of effects may have changed since
    shadeNow() {
        const now = this.shadeState(this.shownLevel === undefined ? this.quality.level : this.shownLevel);
        if (this.effectLevels && this.effectLevels.shadows) now.far = this.effectLevels.shadows === 'on';
        return now;
    }

    // Puts a level's settings in force. Each is read where it is drawn, so a change takes effect on the next frame
    applyQuality(level, index, reason) {
        const renderer = this.renderer;
        this.shownLevel = index;
        // (on WebGPU a ride keeps the settings that need new shaders: Quality.dearLevel)
        if (renderer.capabilities && renderer.capabilities.isWebGPU) {
            this.dearLevel = Quality.dearLevel(this.dearLevel, index, reason);
            level = this.levelInForce(index);
        }
        this.setSharpness(level, reason);
        const shadows = level.shadowMap > 0;
        this.fadeLook(shadows && !renderer.shadowMap.enabled && reason !== 'start', level.bloom && this.graphics && this.graphics.bloomOn === false && reason !== 'start');
        if (renderer.shadowMap.enabled !== shadows) {
            renderer.shadowMap.enabled = shadows;
            // A program has the shadow chunks or not: every material compiles again, once for each change
            this.scene.traverse(o => {
                if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; });
            });
        }
        const light = this.directionalLight;
        if (shadows && light && light.shadow.mapSize.x !== level.shadowMap) {
            light.shadow.mapSize.set(level.shadowMap, level.shadowMap);
            // The map is made again at its new size on the next shadow pass
            if (light.shadow.map) {
                light.shadow.map.dispose();
                light.shadow.map = null;
            }
        }
        if (this.graphics) this.graphics.setQuality({ msaa: level.msaa, bloom: level.bloom });
        // A tube's relief is drawn where the level has a shadow map (Medium and over): a uniform, nothing compiles
        if (typeof TubeShade !== 'undefined') TubeShade.setDetail(level.shadowMap > 0);
        this.treeShare = level.treeShare;
        this.treeNear = level.treeNear;
        // (the far houses' atlas at the level's side: a phone's levels draw it at half, Scenery.setFarAtlasSize)
        if (typeof Scenery !== 'undefined') Scenery.setFarAtlasSize(level.farAtlas);
        // (and the window it draws: its caps, and the room measured against it at once, Game.budgetWindow)
        if (this.windowTriangles !== level.window) this.windowBudgetAt = 0;
        this.windowTriangles = level.window;
        if (typeof TerrainMesh !== 'undefined' && TerrainMesh.setThick) TerrainMesh.setThick(level.window > 436000);
        if (this.environment && this.environment.isWorld) this.thinTrees(this.environment.sceneryGroup);
        if (reason !== 'start') console.log(`Quality: ${Quality.describe(index, reason === 'fixed')} (${reason})`);
        this.showQuality();
        this.applyEffects();
        // (a level fixed in the stop scene keeps the held shot's raise over it)
        if (this.stopScene && this.stopScene.raised) this.raiseShot();
    }

    // The canvas's pixels and the share of them the frame is drawn at (Sharpness), for a level. The canvas grows for a
    // level that is sharper than it, and shrinks for one a good deal less sharp; between them it stays, and the picture
    // goes on at the pixels it had. A level a rider fixed is drawn whole
    setSharpness(level, reason) {
        const renderer = this.renderer, sharp = this.sharp || (this.sharp = new Sharpness());
        const most = Math.min(window.devicePixelRatio || 1, level.pixelRatio), was = renderer.getPixelRatio();
        const whole = reason === 'start' || reason === 'fixed' || (this.quality && this.quality.isFixed);
        const drawn = whole ? most : Math.min(most, was * sharp.share);
        const canvas = whole || most > was || most < was * Quality.SHARPNESS.floorShare ? most : was;
        if (canvas !== was) renderer.setPixelRatio(canvas);
        sharp.share = drawn / canvas;
        sharp.setRange(whole && reason !== 'start' ? 1 : Math.max(Quality.SHARPNESS.floorShare * most, Math.min(most, Quality.SHARPNESS.leastRatio)) / canvas, most / canvas);
        sharp.hold();
        if (whole) sharp.reset();
        if (this.graphics) this.graphics.sharpness = sharp.share;
    }

    // The shadows and the bloom come in over FADE_S with a level that brings them
    fadeLook(shadows, bloom) {
        this.lookFade = null;
        this.shadeShare = shadows ? 0 : 1;
        this.glowShare = bloom ? 0 : 1;
        this.writeFade();
    }

    // ...and go over FADE_S before one that takes them away is put in force
    fadeOut(level, then) {
        const shadows = this.renderer.shadowMap.enabled && !(level.shadowMap > 0), bloom = !!this.graphics && this.graphics.bloomOn !== false && !level.bloom;
        if (!shadows && !bloom) return then();
        this.lookFade = { shadows, bloom, then };
    }

    stepFade(dt) {
        const step = dt / Quality.FADE_S, out = this.lookFade;
        if (!out && !(this.shadeShare < 1) && !(this.glowShare < 1)) return;
        const to = (share, away) => Math.max(0, Math.min(1, (share === undefined ? 1 : share) + (away ? -step : step)));
        this.shadeShare = to(this.shadeShare, out && out.shadows);
        this.glowShare = to(this.glowShare, out && out.bloom);
        this.writeFade();
        if (out && !(out.shadows && this.shadeShare > 0) && !(out.bloom && this.glowShare > 0)) {
            this.lookFade = null;
            out.then();
        }
    }

    writeFade() {
        for (const light of [this.directionalLight, this.distantLight]) if (light && light.shadow) light.shadow.intensity = this.shadeShare;
        if (this.graphics) this.graphics.bloomShare = this.glowShare;
    }

    // The settings of the ladder's level as they are drawn (`dearLevel`: WebGPU's own, applyQuality)
    levelInForce(index = this.qualityWarm ? this.shownLevel : this.quality.level) {
        return this.dearLevel === undefined || this.dearLevel === index ? Quality.LEVELS[index] : Quality.withDear(index, this.dearLevel);
    }

    // A new ride, behind its loading screen, takes the ladder's level whole again
    settleQuality() {
        if (this.quality && this.dearLevel !== undefined && this.dearLevel !== this.quality.level) this.applyQuality(Quality.LEVELS[this.quality.level], this.quality.level, 'start');
    }

    // The effects (js/effects.js) and the settings dialog (js/settings.js): the player's choice is read once, and a
    // fixed preset fixes the ladder's level
    startEffects() {
        if (typeof EffectSettings === 'undefined') return;
        let storage = null;
        try {
            storage = window.localStorage;
        } catch (error) {
            console.warn('Effects: no localStorage; the graphics settings last for this page only:', error);
        }
        this.effects = new EffectSettings({ storage });
        if (typeof SettingsDialog !== 'undefined') SettingsDialog.connect(this.settingsControl());
        this.applyGraphicsSettings();
    }

    // A changed choice in force: the preset's ladder level (or Auto) and every effect
    applyGraphicsSettings() {
        if (!this.effects || !this.quality) return;
        const fixed = this.effects.fixedLevel();
        const now = performance.now();
        if (fixed) this.quality.fix(fixed, now);
        else if (this.quality.isFixed) {
            this.quality.release(now);
            // (the sharpness may move again: a fixed level holds it whole)
            this.setSharpness(this.levelInForce(), 'release');
        }
        this.applyEffects();
        this.showQuality();
    }

    // Each effect at its level in force: under Auto no effect costs more than the ladder level's effectMs
    applyEffects() {
        if (!this.effects || !this.quality || !this.graphics || typeof Effects === 'undefined') return;
        // What the chosen levels need is made first (in the background), so the ladder never waits for it
        Effects.prepare(this, this.effects.chosen);
        const levels = this.effectsInForce(), drawn = this.effectLevels && this.effectLevels.shadows;
        // (the second light's shadow changes every program, as a level's does: it waits until they are ready)
        if (drawn && levels.shadows !== drawn && !(this.warmed && this.warmed.far === (levels.shadows === 'on')) && this.canWarm()) {
            if (!this.qualityWarm) this.warmQuality(this.shadeState(this.quality.level), () => this.applyEffects());
            levels.shadows = drawn;
        }
        Effects.apply(this, levels);
    }

    effectsInForce() {
        const level = this.levelInForce();
        const at = ms => this.effects.inForce(ms, effect => Effects.supported(effect, this.graphics, this)), levels = at(level.effectMs);
        if (level.dearMs !== undefined) {
            const held = at(level.dearMs);
            for (const id of Quality.DEAR_EFFECTS) levels[id] = held[id];
        }
        return levels;
    }

    settingsControl() {
        return {
            settings: this.effects,
            apply: () => this.applyGraphicsSettings(),
            inForce: () => this.effectsInForce(),
            supported: effect => Effects.supported(effect, this.graphics, this),
            sound: () => this.soundManager || null
        };
    }

    // A world's trees drawn to the level's share, the far ones first, and the level's number of near trees
    // (Scenery.rankTrees chooses which). Only what is drawn changes; a tree is never solid
    thinTrees(root) {
        if (!root || !this.environment || !this.environment.scenery || !this.environment.scenery.setTrees) return;
        this.environment.scenery.setTrees(this.treeShare === undefined ? 1 : this.treeShare, this.treeNear);
        if (this.environment.scenery.setWindow) this.environment.scenery.setWindow(this.windowTriangles);
    }

    // The tuning panel's graphics row: Auto (the frame time) or one level fixed, to test a level by eye. A fixed level
    // is not a tuning: it changes no handling and the ride keeps its time
    qualityControl() {
        return {
            levels: Quality.LEVELS.map(l => l.label),
            get: () => (this.quality.isFixed ? this.quality.level : null),
            level: () => this.quality.level,
            set: (level) => {
                const now = performance.now();
                if (level === null) this.quality.release(now);
                else this.quality.fix(level, now);
                this.showQuality();
            }
        };
    }

    // The level on the HUD of debug mode
    showQuality() {
        if (!this.hud || !this.quality || !this.hud.setQuality) return;
        this.hud.setQuality(Game.debugEnabled(window.location.search) ? Quality.describe(this.quality.level, this.quality.isFixed) : '');
        if (this.tuningPanel && this.tuningPanel.open) this.tuningPanel.refresh();
    }

    // The ladder holds still for `ms` (a ride's start compiles its shaders, a resume follows a pause)
    holdQuality(ms) {
        if (this.quality) this.quality.hold(performance.now(), ms);
    }

    // The settings a level will be drawn with (on WebGPU a ride keeps the dear ones: Quality.dearLevel)
    levelToDraw(index, reason) {
        const gpu = this.renderer.capabilities && this.renderer.capabilities.isWebGPU;
        return gpu ? Quality.withDear(index, Quality.dearLevel(this.dearLevel, index, reason)) : Quality.LEVELS[index];
    }

    // Every frame: the time since the last frame and the work of the last one (from its start to the end of its draw)
    // go to the ladder, with the time the frame spent building the world (the ladder leaves such a frame out of its
    // median). Not while paused, nor in the grace after a scene build
    adaptResolution(now) {
        const quality = this.quality;
        const last = this.frameStartedAt;
        this.frameStartedAt = now;
        if (!quality || !this.renderer || this.paused || last === undefined) return;
        if (this.adaptGraceUntil && now < this.adaptGraceUntil) {
            quality.hold(now, this.adaptGraceUntil - now);
            return;
        }
        const streamer = this.environment && this.environment.streamer;
        const built = streamer ? streamer.stats.frameBuildMs : 0;
        const drawn = this.graphics ? this.graphics.renderedAt : undefined;
        const work = drawn !== undefined && drawn >= last ? drawn - last : null;
        const sharp = this.sharp && !quality.isFixed ? this.sharp : null;
        this.stepFade(Math.min(0.1, (now - last) / 1000));
        if (sharp && now - last > Quality.RULES.pauseMs) sharp.hold();
        if (sharp && now >= quality.graceUntil && sharp.sample(now - last, work, now, built) && this.graphics) this.graphics.sharpness = sharp.share;
        if (quality.sample(now - last, work, now, built, sharp)) this.showQuality();
        this.keepLevel(now);
    }

    // The weather down the ride brings programs of its own when it comes, its particles'. They are compiled now,
    // not on the frame it starts to rain
    // Every house model, boulder shape and tuft the window's caps may put in view later (Scenery.warmGroup), drawn once
    // into the frame and the sun's shadow, behind the loading screen: a model first drawn in a ride compiled its
    // programs on that frame (world-shot: 230 ms)
    // What the window draws besides the scenery's houses, boulders and trees, measured once a second, and the room it
    // leaves them under the level's window (Quality.LEVELS `window`, Scenery.setWindow; Scenery.setWindowRoom). As LEG_BUDGET counts: every mesh drawn in
    // the scene, the ground cover apart (tools/terrain-check.mjs countScene).
    // The riders are not measured: the player's bike and rider, the crew's and the cars' take a fixed share
    // (riderRoom), the most of them shown at once in the last RIDER_SAMPLES measures and RIDERS_LEAST at the least (not
    // in the whole ride: all 20 cars of a leg stand shown for a moment as it loads). They move in and
    // out of the window every few seconds, and measured they moved the scenery with them; they are not scenery, and a
    // fixed share holds them. Every one of the leg's was held before, as if drawn: 135 000 triangles for the 23 000 to
    // 55 000 on show once the bikes and the cars were modelled in full, and whole legs had no room for a tree. The rest is the median of the last WINDOW_SAMPLES measures, so what stands for a moment (a section's
    // old mesh beside its new one, a tile's two levels) moves nothing; Scenery.setWindowRoom adds its own hysteresis.
    // `force` measures now, as it stands (a check that puts the bike down: tools/terrain-check.mjs placeAt)
    budgetWindow(force = false) {
        const scenery = this.environment && this.environment.scenery;
        if (!scenery || !scenery.setWindowRoom) return;
        const now = performance.now();
        if (!force && this.windowBudgetAt && now - this.windowBudgetAt < Game.WINDOW_BUDGET_MS) return;
        this.windowBudgetAt = now;
        // (the ghost riders too, js/world/ghost.js: each with its bike and its rider; GhostLineup.MAX bounds them)
        const riders = new Set([this.vehicle && this.vehicle.group, ...(this.ghosts || []).map(g => g.group)]);
        if (this.traffic) {
            for (const bike of this.traffic.motorcycles || []) riders.add(bike.bikeGroup);
            for (const car of this.traffic.cars || []) riders.add(car.carGroup);
        }
        riders.delete(undefined);
        riders.delete(null);
        const skip = new Set([scenery.boulderGroup, scenery.forest]);
        let rest = 0, ridden = 0;
        const count = (g, o) => (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
        // (a mesh hidden itself is counted, as LEG_BUDGET counts it: only a hidden group hides what is in it)
        const walk = (o) => {
            if (skip.has(o) || riders.has(o) || o.name === 'ground-cover' || (!o.visible && !o.isMesh)) return;
            if (o.isMesh && o.geometry && o.geometry.attributes.position && !(o.parent === scenery.houseGroup && o.name !== 'houses:footing')) rest += count(o.geometry, o);
            for (const child of o.children) walk(child);
        };
        walk(this.scene);
        // (what in a rider is hidden, a level of detail not drawn, is not counted)
        const ride = (o) => {
            if (!o.visible && !o.isMesh) return;
            if (o.isMesh && o.geometry && o.geometry.attributes.position) ridden += count(o.geometry, o);
            for (const child of o.children) ride(child);
        };
        for (const root of riders) ride(root);
        if (this.riderRoomOf !== this.environment) {
            this.riderRoomOf = this.environment;
            this.riderSeen = [];
            this.windowRests = [];
        }
        const rests = this.windowRests, seen = this.riderSeen;
        if (force) rests.length = seen.length = 0;
        seen.push(Math.round(ridden));
        if (seen.length > Game.RIDER_SAMPLES) seen.shift();
        this.riderRoom = Math.max(Game.RIDERS_LEAST, ...seen);
        rests.push(rest);
        if (rests.length > Game.WINDOW_SAMPLES) rests.shift();
        const sorted = [...rests].sort((a, b) => a - b);
        const steady = sorted[Math.floor(sorted.length / 2)];
        const window = scenery.windowTriangles || Scenery.WINDOW_TRIANGLES;
        scenery.setWindowRoom(Math.max(0, Math.round(window - steady - this.riderRoom)));
    }

    static get RIDERS_LEAST() { return 60000; }
    static get RIDER_SAMPLES() { return 60; }
    static get WINDOW_BUDGET_MS() { return 1000; }
    static get WINDOW_SAMPLES() { return 3; }

    // Read the new camera before streaming ranks the scenery. The last frame of a fall can face away from
    // the whole verge the rider sees after the restart, so the old view would drop visible things at once.
    watchWindow(dt) {
        const scenery = this.environment && this.environment.scenery;
        if (!scenery || !scenery.setView) return;
        scenery.setView(this.camera);
        scenery.stepFades(dt);
    }

    // What was drawn behind the loading screen only for its shaders, and is not in the scene: a graphics level with other
    // shaders makes them ready for these too (warmQuality)
    warmKept() {
        const env = this.environment;
        return [...(this.warmCars || []), this.particles && this.particles.warmed, env && env.roadSigns && env.roadSigns.warmed].filter(Boolean);
    }

    // The cracks, the scratches and the shards for the same frame (Damage)
    wreckLooks() {
        if (typeof Damage === 'undefined') return null;
        const looks = this.wreckWarm || (this.wreckWarm = Damage.warm());
        return { warm: () => { this.scene.add(looks); return () => this.scene.remove(looks); } };
    }

    // The traffic for the same frame: a car of every model, near and far, and the crew, wherever they are. The first car
    // to come into view built its shaders on that frame, 346 ms with the driver's own cache empty (a player's first
    // ride). Returns what takes them out. The cars are kept: a shader goes with the last material that has it
    warmTraffic() {
        if (typeof CarModels === 'undefined' || typeof Car === 'undefined') return () => {};
        if (!this.warmCars) {
            // (three takes its ids from Math.random, which may be seeded for the game's own draws)
            const random = Math.random, scene = new THREE.Group();
            let state = 1;
            Math.random = () => (state = (state * 16807) % 2147483647) / 2147483647;
            try {
                this.warmCars = Object.keys(CarModels.CARS).map(style => {
                    const holder = { scene, color: 0x808080, style };
                    Car.prototype.createCarModel.call(holder);
                    return holder.carGroup;
                });
            } finally {
                Math.random = random;
            }
            for (const car of this.warmCars) car.position.set(0, -10000, 0);
        }
        const cars = this.warmCars, was = [];
        const set = (object, key, value) => {
            was.push([object, key, object[key]]);
            object[key] = value;
        };
        for (const car of cars) {
            this.scene.add(car);
            car.traverse(o => {
                if (!o.isLOD) return;
                set(o, 'autoUpdate', false);
                for (const { object } of o.levels) set(object, 'visible', true);
            });
        }
        const crew = this.tubeMoverRoots();
        for (const root of crew) set(root, 'visible', true);
        for (const root of [...cars, ...crew]) root.traverse(o => { if (o.isMesh) set(o, 'frustumCulled', false); });
        if (this.environment.tubeInfo && typeof TubeShade !== 'undefined') this.patchTubeMovers(cars);
        return () => {
            for (const [object, key, value] of was.reverse()) object[key] = value;
            for (const car of cars) this.scene.remove(car);
        };
    }

    prewarmWorldScenery() {
        const scenery = this.environment && this.environment.scenery;
        if (!this.graphics || !this.graphics.renderer || !scenery || !scenery.warmGroup) return;
        const group = scenery.warmGroup();
        // (in the world's own group and with the haze, as the scenery is drawn: a program's key counts the haze)
        const parent = this.environment.sceneryGroup || this.scene;
        parent.add(group);
        if (typeof LandShade !== 'undefined' && this.environment.isWorld) LandShade.hazeTree(group);
        // (and a stop's puff of vapour, which hangs in the scene itself, out of sight)
        const puff = typeof StopScene !== 'undefined' && StopScene.puffMesh ? StopScene.puffMesh() : null;
        if (puff) {
            puff.position.set(0, -10000, 0);
            puff.frustumCulled = false;
            this.scene.add(puff);
        }
        // (and the far town a held view down a valley draws, in the world's group as it is: its program, compiled on the
        // scene's first frame, made a frame of 218 ms)
        const town = typeof StopScene !== 'undefined' && StopScene.townMesh && this.environment.group ? StopScene.townMesh([{ x: 0, z: 0, w: 8, d: 10, h: 7, heading: 0 }], () => -10000, { x: 1e6, z: 1e6 }) : null;
        if (town) {
            town.frustumCulled = false;
            this.environment.group.add(town);
            if (typeof LandShade !== 'undefined') LandShade.hazeTree(town);
        }
        // (every material as a frame of the ride has it, in the ride's order: patched on the first frame instead, each had a
        // new key and its shader was built again, the roadworks' in mid-ride)
        if (this.environment.isWorld) {
            if (typeof LandShade !== 'undefined') LandShade.hazeTree(this.environment.group);
            if (typeof TubeShade !== 'undefined' && this.environment.tubeInfo) this.patchTubeMovers();
            if (typeof Effects !== 'undefined' && this.effectLevels && this.effectLevels.reflections === 'on') Effects.coatVehicles(this);
        }
        const undo = [this.environment.roadworks, this.environment.roadSigns, this.particles, this.environment.isWorld && this.wreckLooks()].filter(part => part && part.warm).map(part => part.warm());
        if (this.environment.isWorld) undo.push(this.warmTraffic());
        // (and the weather down the ride, a drop of it: WebGPU's renderer has no compile for prewarmWorldWeather to call)
        const falls = Object.values(this.weatherSystem ? this.weatherSystem.systems : {}).map(system => system.points).filter(points => !points.visible).map(points => [points, points.geometry.drawRange.count]);
        for (const [points] of falls) {
            points.visible = true;
            points.geometry.drawRange.count = 1;
        }
        try {
            this.graphics.render(this.scene, this.camera);
        } finally {
            undo.forEach(back => back());
            for (const [points, count] of falls) {
                points.visible = false;
                points.geometry.drawRange.count = count;
            }
            parent.remove(group);
            // (its material is kept, not disposed: disposed, its program went with it)
            if (puff) this.scene.remove(puff);
            if (town) {
                this.environment.group.remove(town);
                town.geometry.dispose();
            }
            group.traverse((o) => {
                if (o.isInstancedMesh) o.dispose();
                else if (o.isMesh) o.geometry.dispose();
            });
        }
    }

    prewarmWorldWeather() {
        if (!this.graphics || !this.graphics.renderer) return;
        const shown = Object.values(this.weatherSystem ? this.weatherSystem.systems : {}).map(system => system.points)
            .filter(object => object && !object.visible);
        shown.forEach(object => { object.visible = true; });
        try {
            this.graphics.renderer.compile(this.scene, this.camera);
        } finally {
            shown.forEach(object => { object.visible = false; });
        }
    }

    // Classify scene meshes for performance: small clutter loses shadow
    // casting (dashes, debris, cone bases...), and everything but the truly
    // large scenery gets distance-culled - fog hides the far course anyway,
    // but without culling every rock/tree/post still costs a draw call
    // Cull at the distance where fog has fully swallowed the scenery. The fog
    // changes along a ride of several looks, so this is read again as it does.
    updateCullDistance() {
        const fogDensity = this.scene.fog ? this.scene.fog.density : 0.0018;
        const cullMax = this.environment && this.environment.config ? this.environment.config.render.cullMax : 600;
        this.cullDistance = Math.min(cullMax, Math.max(250, 2.2 / fogDensity));
    }

    setupPerformanceCulling() {
        this.cullableMeshes = [];
        const playerGroup = this.vehicle ? this.vehicle.group : null;
        const env = this.environment;

        this.scene.traverse(obj => {
            if (!obj.isMesh) return;

            // The sky dome is a unit sphere at the origin drawn at infinity;
            // by its bounds it looks like a small prop far from the player
            if (obj.userData.isSky || obj.userData.skipCulling) return;

            // Never touch the player bike (its shadow matters up close)
            for (let p = obj; p; p = p.parent) {
                if (p === playerGroup) return;
            }

            if (!obj.geometry.boundingSphere) {
                obj.geometry.computeBoundingSphere();
            }
            if (!obj.geometry.boundingSphere) return;

            const scale = Math.max(Math.abs(obj.scale.x), Math.abs(obj.scale.y), Math.abs(obj.scale.z)) || 1;
            const effectiveRadius = obj.geometry.boundingSphere.radius * scale;

            if (effectiveRadius < 1.2) {
                obj.castShadow = false;
            }
            if (effectiveRadius < 40) {
                this.cullableMeshes.push(obj);
            }
        });

        this.updateCullDistance();
        this.lastCullTime = 0;

        console.log(`Performance culling: ${this.cullableMeshes.length} cullable meshes, distance ${this.cullDistance.toFixed(0)}`);
    }

    updatePerformanceCulling() {
        if (!this.cullableMeshes || !this.vehicle) return;

        const now = performance.now();
        if (now - this.lastCullTime < 350) return;
        this.lastCullTime = now;

        const maxDistSq = this.cullDistance * this.cullDistance;
        const px = this.vehicle.position.x;
        const pz = this.vehicle.position.z;

        const cull = (mesh) => {
            const pos = mesh.getWorldPosition(this.tempVector);
            const dx = pos.x - px;
            const dz = pos.z - pz;
            mesh.visible = (dx * dx + dz * dz) < maxDistSq;
        };
        this.cullableMeshes.forEach(cull);
    }

    // Free GPU resources (geometries, materials, textures) for a removed subtree.
    // Without this, every leg change/restart leaks WebGL buffers until reload.
    disposeObject(root) {
        root.traverse(obj => {
            if (obj.geometry) {
                obj.geometry.dispose();
            }
            // Releases the per-instance matrix and colour buffers
            if (obj.isInstancedMesh) {
                obj.dispose();
            }
            const materials = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
            materials.forEach(material => {
                Object.values(material).forEach(value => {
                    if (value && value.isTexture) {
                        value.dispose();
                    }
                });
                material.dispose();
            });
        });
    }

    // Per-run state. Every way of starting a run (new leg, restart button,
    // R key) goes through here so none of them can leave a stale checkpoint,
    // combo or timer behind.
    resetRunState() {
        this.closeWorldConfirm();
        this.score = 0;
        this.worldCrash = null;
        // (a new run starts in the clear, whatever a crash's dip to black was doing: showPickupFade)
        if (this.pickupFadeEl) this.pickupFadeEl.style.opacity = '0';
        this.pickupFadeShown = 0;
        this.worldCrashStreak = 0;
        this.worldSinceRestartS = Infinity;
        this.onTrack = false;
        this.trackPoses = [];
        this.redLightsPaid = null;
        this.combo = 0;
        this.comboMultiplier = 1;
        this.checkpointsPassed = 0;
        this.lastCheckpointIndex = -1;
        this.checkpointTimes = [];
        this.lastCheckpointPosition = null;
        this.lastCheckpointSegment = null;
        this.lastCheckpointHeading = 0;
        this.speedStreakTime = 0;
        this.lastSpeedCheck = 0;
        this.wasJumping = false;
        this.lastJumpState = false;
        this.brakeHeldTime = 0;
        this.finished = false;
        this.runIn = null;
        this.paused = false;
        this.startTime = this.now();
        this.restarts = 0;
        if (this.vehicle) {
            this.vehicle.finished = false;
        }
        if (this.environment && this.environment.checkpoints) {
            this.environment.checkpoints.forEach(cp => { cp.passed = false; });
        }
        this.firstInputAt = NaN;
        if (this.hud) {
            const world = this.environment && this.environment.isWorld;
            this.hud.startRun(world ? HudRules.stageLabel(1, this.worldStageCount(), this.worldStageName(0)) : '');
            this.shownWorldStage = null;
            if (world && !this.freeRoam) this.hud.showProgress();
            else this.hud.hideProgress();
            this.hud.setGates(0, this.gateTotal());
        }
        this.updateScoreDisplay();
    }

    gateTotal() {
        return this.environment && this.environment.checkpoints ? this.environment.checkpoints.length : 0;
    }

    // The one clock of a run. Every read of race time goes through here so a
    // probe can step it.
    now() {
        return performance.now();
    }

    removeRunOverlays() {
        ['finishBanner'].forEach(id => {
            const element = document.getElementById(id);
            if (element) Modals.close(element);
        });
        document.body.classList.remove('run-over');
        if (this.input) {
            this.input.setMenuActive(false);
        }
    }

    // A world ride is one long run. A full restart or Menu asks before it throws the ride away; `proceed` runs
    // on yes, and Cancel leaves the ride, its clock and the sessions as they were. A finished ride has
    // nothing to lose, so it goes straight on. Returns true when it asked.
    // The race is paused while the box is open, so the answer is about the ride as it stood when it asked:
    // a late YES cannot throw away a ride that went on. Enter answers YES and Escape answers CANCEL.
    // It opens on the stack (js/modals.js), so it is on top of the crash dialog or the pause panel that asked it,
    // and the one below comes back on Cancel.
    confirmWorldLeave(text, proceed) {
        if (!this.environment || !this.environment.isWorld || this.finished) {
            proceed();
            return false;
        }
        if (this.worldConfirm) return true;
        const box = document.createElement('div');
        box.id = 'worldConfirm';
        box.className = 'world-confirm';
        box.setAttribute('role', 'alertdialog');
        const message = document.createElement('p');
        message.textContent = text;
        const yes = document.createElement('button');
        yes.id = 'worldConfirmYes';
        yes.className = 'finish-btn primary';
        yes.dataset.key = 'Enter,NumpadEnter';
        yes.textContent = 'YES';
        const no = document.createElement('button');
        no.id = 'worldConfirmNo';
        no.className = 'finish-btn secondary';
        no.dataset.key = 'Escape';
        no.textContent = 'CANCEL';
        box.append(message, yes, no);
        const answer = (go) => {
            this.closeWorldConfirm();
            if (go) proceed();
        };
        yes.addEventListener('click', () => answer(true));
        no.addEventListener('click', () => answer(false));
        // A pause the rider already took stays theirs; the box resumes only the pause it took
        const ownsPause = !this.paused;
        if (ownsPause) this.pauseRace({ panel: false });
        this.worldConfirm = { box, ownsPause };
        Modals.open(box, { focus: yes });
        return true;
    }

    // Takes the confirm box down and gives back the pause it took. Every restart calls it, so no box
    // outlives the ride it asked about. Keys pressed while it held the race are dropped, not replayed.
    closeWorldConfirm() {
        const open = this.worldConfirm;
        if (!open) return;
        this.worldConfirm = null;
        Modals.close(open.box);
        if (this.input && this.input.clearActions) this.input.clearActions();
        if (open.ownsPause) this.resumeRace();
    }

    // The race clock stops while paused: raceElapsed reads pauseStartedAt, and resume moves the start on
    // `panel`: false for a pause another box owns (the world confirm box)
    pauseRace({ panel = true } = {}) {
        if (this.paused) return;
        this.paused = true;
        this.pauseStartedAt = this.now();
        if (this.soundManager) this.soundManager.stopEngineSound();
        // The pause panel holds Resume, Menu and the data credits (js/world/credits.js); it is the way to the menu
        // in the middle of a ride
        if (panel && this.hud) this.hud.recallHint(true);
        if (panel && this.environment && typeof WorldCredits !== 'undefined') WorldCredits.showPause(this.environment, () => this.resumeRace(), () => this.leaveToMenu(), () => this.restartFromPause(), this.vehicle ? this.vehicle.speed : 0, this.freeRoam && typeof FastTravel !== 'undefined' ? () => this.openTravel() : null, this.freeRoam && typeof PhotoMode !== 'undefined' ? () => this.openPhoto() : null, () => this.roadFromPause(), this.canReplay() ? () => this.openReplay() : null);
    }

    // Restart leg from the pause panel of a world ride (a world crash opens no card to offer it): it asks first, and
    // Yes takes the pause panel down with the ride it belonged to
    restartFromPause() {
        this.confirmWorldLeave(this.worldRestartAsk(), () => {
            this.resumeRace();
            this.restartLeg();
        });
    }

    // Menu from the pause panel: it asks first (confirmWorldLeave)
    leaveToMenu() {
        this.confirmWorldLeave(Game.WORLD_MENU_ASK, () => this.returnToMenu());
    }

    resumeRace() {
        if (!this.paused) return;
        this.paused = false;
        if (this.hud) this.hud.recallHint(false);
        if (typeof WorldCredits !== 'undefined') WorldCredits.hidePause();
        if (this.pauseStartedAt) {
            // Time spent paused is not race time
            this.startTime += this.now() - this.pauseStartedAt;
            this.pauseStartedAt = 0;
        }
        // The first frames after a pause say nothing about the ride's frame rate
        if (typeof Quality !== 'undefined') this.holdQuality(Quality.RULES.spikeGraceMs);
    }

    worldRestartAsk() {
        return this.environment.stage
            ? 'Restart the stage from its start? Your ride so far is lost.'
            : 'Restart the tour from Altdorf? Your ride so far is lost.';
    }

    // Put the bike back on the start line of the ride
    restartLeg() {
        if (this.mouseLook) this.mouseLook.center();
        this.endJumpCine();
        if (this.wreck) this.endWreck();
        this.closeDrone(false);
        this.closeFoot(false);
        this.closeWorldConfirm();
        this.removeRunOverlays();

        this.vehicle.reset();
        if (this.environment.route && this.environment.route.unitCount > 0) {
            const startPos = this.environment.startPosition();
            this.vehicle.position.set(startPos.x, startPos.y, startPos.z);
            this.vehicle.yawAngle = startPos.heading;
            if (startPos.inBay) this.vehicle.speed = 0;
            // Re-sync segment tracking with the teleported position so the
            // windowed wall/elevation searches don't use a stale index
            this.vehicle.findNearestRoadSegment();
            this.vehicle.updateMesh();
        }
        if (this.traffic && this.traffic.reset) {
            this.traffic.reset();
        }
        this.resetRunState();
        // Free roam rides again from its own start (the menu's Start at), the crew (made again) behind it (travelTo)
        if (this.freeRoam && this.roam) {
            if (this.traffic && this.traffic.group) this.traffic.group.playerPlace = null;
            this.travelTo(FreeRoam.startFor(this.environment, (this.rideMode && this.rideMode.start) || GameModes.startAt), false);
        }
        this.armWorldStart();
        this.parkCrewAtStart();
        if (this.leanTest) this.leanTest.ride();
        this.environment.guide.reset();

        const dashboard = document.querySelector('.dashboard');
        if (dashboard) {
            dashboard.style.opacity = '1';
        }
    }

    // Scene objects that outlive a ride: camera, lights and the sky dome
    persistentSceneObjects() {
        const keep = new Set([
            this.camera,
            this.ambientLight, this.hemisphereLight, this.fillLight, this.rimLight,
            this.graphics ? this.graphics.skyMesh : null
        ]);
        [this.directionalLight, this.distantLight, this.headlight].forEach(light => {
            if (light) {
                keep.add(light);
                keep.add(light.target);
            }
        });
        return keep;
    }

    cleanupCurrentLeg() {
        this.endWarm();
        // Stop game loop
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }

        // Stop sounds
        if (this.soundManager) {
            this.soundManager.stopEngineSound();
        }

        // The pause panel belongs to the ride being torn down
        if (typeof WorldCredits !== 'undefined') WorldCredits.hidePause();
        this.paused = false;

        // A world owns DOM beside the scene (the guide and its map) and the streamer's buffers
        if (this.environment) {
            this.environment.dispose();
            this.camera.far = 5000;
            this.camera.updateProjectionMatrix();
            this.graphics.setHorizonSpan(Graphics.HORIZON_SPAN);
        }

        // Clear scene objects (keep camera and lights)
        if (this.scene) {
            const keep = this.persistentSceneObjects();
            const objectsToRemove = this.scene.children.filter(child => !keep.has(child));
            objectsToRemove.forEach(obj => {
                this.scene.remove(obj);
                this.disposeObject(obj);
            });
        }

        // Drop stale cull references from the removed scene
        this.cullableMeshes = null;

        // Reset game state
        this.finished = false;
        this.runIn = null;
        this.score = 0;
        this.redLightsPaid = null;
        this.checkpointsPassed = 0;
        this.combo = 0;
        this.comboMultiplier = 1;

        console.log('Cleaned up the ride');
    }

    // The menu is the page without ?world: a ride goes back to it on a fresh page, which drops the ride's session
    returnToMenu() {
        this.endJumpCine();
        if (this.wreck) this.endWreck();
        console.log('Returning to menu...');
        window.location.assign(window.location.pathname);
    }

    isWebGLAvailable() {
        try {
            const canvas = document.createElement('canvas');
            return !!(window.WebGLRenderingContext && 
                     (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')));
        } catch(e) {
            return false;
        }
    }
    
    showError(message) {
        const errorDiv = document.createElement('div');
        errorDiv.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(255, 0, 0, 0.9);
            color: white;
            padding: 20px;
            border-radius: 10px;
            font-family: monospace;
            font-size: 14px;
            max-width: 80%;
            z-index: 10000;
            white-space: pre-wrap;
            word-wrap: break-word;
        `;
        errorDiv.textContent = message;
        document.body.appendChild(errorDiv);
    }
    
    init() {
        this.scene = Graphics.passHidden(new THREE.Scene());
        
        // (the WebGPU one is made before the game: it is not ready at once)
        // (only a finished picture is drawn to the canvas where the scene has a target of its own, whose samples smooth its
        // edges: four samples of the canvas as well took up to 2 ms of a frame at 2880 x 1800)
        const direct = !window.gpuRenderer && !Graphics.floatTargets();
        this.renderer = window.gpuRenderer || new THREE.WebGLRenderer({
            antialias: direct,
            depth: direct,
            powerPreference: 'high-performance'
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.renderer.shadowMap.autoUpdate = true;
        this.renderer.toneMappingExposure = 0.8;
        document.body.appendChild(this.renderer.domElement);

        // Sky, image-based lighting and HDR post-processing
        this.graphics = new Graphics(this.renderer, this.scene);

        // The post-processing pass blurs the screen edges at speed. Without
        // it (no float render targets), fall back to a CSS overlay.
        if (!this.graphics.postEnabled) {
            // Peripheral speed-streak overlay. NOTE: this deliberately avoids
            // backdrop-filter - blurring a full-resolution canvas costs 10ms+ of
            // GPU per frame. A static streaky radial gradient composites for free
            // and still sells the speed at the edges of the view.
            this.speedBlurOverlay = document.createElement('div');
            this.speedBlurOverlay.id = 'speedBlurOverlay';
            this.speedBlurOverlay.style.cssText = `
                position: fixed;
                inset: 0;
                pointer-events: none;
                z-index: 5;
                background:
                    repeating-conic-gradient(from 0deg at 50% 50%,
                        rgba(255,255,255,0) 0deg 5deg,
                        rgba(235,240,255,0.055) 5.6deg 6.4deg,
                        rgba(255,255,255,0) 7deg 12deg),
                    radial-gradient(ellipse at center,
                        rgba(200,215,235,0) 42%,
                        rgba(205,220,240,0.10) 70%,
                        rgba(215,228,245,0.16) 100%);
                -webkit-mask-image: radial-gradient(ellipse at center, transparent 38%, black 80%);
                mask-image: radial-gradient(ellipse at center, transparent 38%, black 80%);
                opacity: 0;
                display: none;
            `;
            document.body.appendChild(this.speedBlurOverlay);
        }
        this.lastBlurOpacity = '0';
        
        window.addEventListener('resize', () => this.onWindowResize());
    }

    setupScene() {
        // Atmospheric mountain scene with warm lighting
        this.scene.background = new THREE.Color(0xb8d4e8);
        // Enhanced fog with warmer tone for golden hour atmosphere
        this.scene.fog = new THREE.FogExp2(0xc8dae8, 0.0018);
    }

    // Size the sun's shadow box for the leg: wide canyon walls need more
    applyShadowBox(render) {
        this.appliedShadowSpan = render.shadowSpan;
        // The sun's box is the near cascade's while the shadow cascades are on (js/effects.js)
        const half = (typeof Cascades !== 'undefined' ? Cascades.nearSpan(render.shadowSpan) : render.shadowSpan) / 2;
        const shadow = this.directionalLight.shadow.camera;
        shadow.left = -half;
        shadow.right = half;
        shadow.top = half;
        shadow.bottom = -half;
        shadow.far = Math.max(300, render.shadowSpan * 2);
        shadow.updateProjectionMatrix();
    }

    setupLighting() {
        // Ambient light
        this.ambientLight = new THREE.AmbientLight(0x303030, 0.25);
        this.scene.add(this.ambientLight);

        // Hemisphere light for natural sky/ground lighting
        this.hemisphereLight = new THREE.HemisphereLight(0x8ab8d6, 0x2a3f2a, 0.3);
        this.scene.add(this.hemisphereLight);

        // Directional light (sun) with warmer color for golden hour feel
        this.directionalLight = new THREE.DirectionalLight(0xfff4e6, 0.85);
        this.directionalLight.position.set(50, 80, 0);
        this.directionalLight.castShadow = true;
        this.directionalLight.shadow.mapSize.width = 2048;
        this.directionalLight.shadow.mapSize.height = 2048;
        this.directionalLight.shadow.camera.near = 0.1;
        this.directionalLight.shadow.camera.far = 300;
        this.directionalLight.shadow.camera.left = -60;
        this.directionalLight.shadow.camera.right = 60;
        this.directionalLight.shadow.camera.top = 60;
        this.directionalLight.shadow.camera.bottom = -60;
        // A low sun grazes the road: without a normal offset the surface
        // shadows itself in stripes
        this.directionalLight.shadow.bias = -0.0004;
        this.directionalLight.shadow.normalBias = 0.06;
        this.scene.add(this.directionalLight);
        
        // Store initial light offset from origin
        this.lightOffset = this.directionalLight.position.clone();
        
        // Secondary directional light for distant fill (shadows disabled - a
        // second full shadow pass per frame is too expensive for the subtle
        // distant shadows it added, especially on mobile)
        this.distantLight = new THREE.DirectionalLight(0xffffff, 0.2);
        this.distantLight.position.set(50, 80, 0);
        this.distantLight.castShadow = false;
        this.scene.add(this.distantLight);

        // Fill light from opposite side with cool blue tone
        this.fillLight = new THREE.DirectionalLight(0xe6f2ff, 0.15);
        this.fillLight.position.set(-50, 30, 0);
        this.scene.add(this.fillLight);

        // Rim light for vehicle highlighting
        this.rimLight = new THREE.DirectionalLight(0xfff8e1, 0.25);
        this.rimLight.position.set(0, 10, -50);
        this.scene.add(this.rimLight);

        // Bike headlight: one wide, soft-edged beam, and the only thing the bike's lamp draws (a glowing cone in the
        // air in front of the lamp read as a second light). Off, by day, it has
        // no strength and the shaders pass over it (js/graphics.js); it is never
        // hidden: every shader counts the lights, and rain that switched it on
        // in mid-ride had them all built again, 0.3 to 0.5 s.
        // It falls off with the square of its reach, so the road ahead is lit and
        // a white house front 60 m away is not lit as brightly as the tarmac
        // under the wheel (a near-flat falloff blew distant walls out into halos)
        this.headlight = new THREE.SpotLight(0xfff1d6, 0, 120, 0.52, 0.65, 2);
        this.headlight.castShadow = false;
        this.scene.add(this.headlight);
    }

    // The other vehicles' headlamps on the road (CarBeams): in the dark, and in a tunnel
    lightCarBeams() {
        const env = this.environment;
        if (typeof CarBeams === 'undefined' || !env || !env.isWorld || !env.ground || !this.camera) return;
        const dark = CarBeams.gainAt(this.headlightStrength), list = this.beamList || (this.beamList = []);
        list.length = 0;
        const add = (key, group, waiting) => {
            if (!group || waiting || !group.visible) return;
            const gain = Math.max(dark, group.userData.inTube ? CarBeams.TUBE_GAIN : 0);
            if (gain > 0) list.push({ key, x: group.position.x, y: group.position.y, z: group.position.z, yaw: group.rotation.y, gain });
        };
        if (this.traffic) {
            for (const car of this.traffic.cars || []) add(car, car.carGroup, car.waiting);
            for (const bike of this.traffic.motorcycles || []) add(bike, bike.bikeGroup, bike.waiting);
        }
        if (this.sideTraffic) for (const car of this.sideTraffic.cars || []) add(car, car.group, false);
        if (!list.length && !this.carBeams) return;
        if (!this.carBeams) this.carBeams = new CarBeams(this.scene);
        this.carBeams.update(list, this.camera.position, (x, z) => env.ground.groundY(x, z, null));
    }

    // A time of day, in clear air, and nothing else: the road, the particles, the
    // height fog and the far ring stay as they are. The override holds until the
    // next snapAtmosphere; applyAtmosphere leaves the time of day alone while it does.
    setTimeOfDay(timeKey) {
        const config = this.timeConfigs[timeKey];
        if (!config) {
            console.error('Invalid time of day:', timeKey);
            return;
        }

        console.log('Switching to:', config.name);
        this.writeTime(this.resolveTime(timeKey, 'clear'));
        // Sky dome, far ranges and reflections follow the time of day
        this.graphics.setTimeOfDay(timeKey, config);
        this.atmosphereHold = true;
    }

    // The light of a time of day under a weather, as plain values, the same
    // object every time for the same arguments. Under cloud the sun or moon is
    // hidden: most of its light arrives scattered from the whole sky. (A
    // full-strength hidden sun also put a hard white reflection on the wet road.)
    resolveTime(timeKey, weatherType) {
        const config = this.timeConfigs[timeKey];
        const world = !!(this.environment && this.environment.isWorld);
        const cache = this.timeCache || (this.timeCache = new Map());
        const cacheKey = `${timeKey}|${weatherType}|${world ? 'world' : 'leg'}`;
        if (cache.has(cacheKey)) return cache.get(cacheKey);

        const overcast = weatherType === 'rain' || weatherType === 'snow';
        const hazy = weatherType === 'fog';
        // A world's rain cloud hides the sun more: at a quarter it still put a glint on the wet road
        const direct = overcast ? (world ? Game.WORLD_OVERCAST_SUN : 0.25) : hazy ? 0.6 : 1;
        // A world rider switches the headlight on in rain or snow, by day too; with no world (the menu) the time's own
        const headlight = Math.max(config.headlight || 0, world && overcast ? Game.WORLD_OVERCAST_HEADLIGHT : 0);
        const values = {
            key: timeKey,
            skyColor: config.skyColor,
            fogColor: config.fogColor,
            ambientColor: config.ambientColor,
            ambientIntensity: config.ambientIntensity,
            hemisphereTop: config.hemisphereTop,
            hemisphereBottom: config.hemisphereBottom,
            hemisphereIntensity: config.hemisphereIntensity * (overcast ? (world ? Game.WORLD_OVERCAST_SKY : 1.35) : hazy ? 1.15 : 1),
            sunColor: config.sunColor,
            sunIntensity: config.sunIntensity * direct,
            distantIntensity: config.sunIntensity * 0.25 * direct,
            // Low at dawn/sunset for long dramatic shadows, high at midday-ish times
            sunOffset: config.sunOffset || { x: 50, y: 80 },
            // Per-time exposure - darker nights/twilights, brighter days
            exposure: config.exposure,
            fillColor: config.fillColor,
            // The fill is a second sun: under a world's rain cloud it goes with the sun, or it glints on the wet road
            fillIntensity: config.fillIntensity * (world && overcast ? Game.WORLD_OVERCAST_SUN : 1),
            rimColor: config.rimColor,
            rimIntensity: config.rimIntensity,
            // Headlight only when it is dark enough to see the beam
            headlight
        };
        cache.set(cacheKey, values);
        return values;
    }

    // The light between two resolved times, `t` of the way to `b`; reused `out`
    blendTime(a, b, t, out = this.timeBlend || (this.timeBlend = { sunOffset: { x: 0, y: 0, z: 0 } })) {
        const number = (x, y) => x + (y - x) * t;
        const colour = (x, y) => AtmosphereTrack.lerpHex(x, y, t);
        out.key = t < 0.5 ? a.key : b.key;
        ['skyColor', 'fogColor', 'ambientColor', 'hemisphereTop', 'hemisphereBottom', 'sunColor', 'fillColor', 'rimColor']
            .forEach(name => { out[name] = colour(a[name], b[name]); });
        ['ambientIntensity', 'hemisphereIntensity', 'sunIntensity', 'distantIntensity', 'fillIntensity', 'rimIntensity', 'headlight']
            .forEach(name => { out[name] = number(a[name], b[name]); });
        out.sunOffset.x = number(a.sunOffset.x, b.sunOffset.x);
        out.sunOffset.y = number(a.sunOffset.y, b.sunOffset.y);
        // (left out, the sun turned by 16 to 35 degrees at once as a blend began, and back as it ended)
        out.sunOffset.z = number(a.sunOffset.z || 0, b.sunOffset.z || 0);
        out.exposure = a.exposure !== undefined && b.exposure !== undefined ? number(a.exposure, b.exposure) : (t < 0.5 ? a.exposure : b.exposure);
        return out;
    }

    // Write resolved light to the scene: colours into the existing objects
    writeTime(values) {
        this.timeOfDay = values.key;

        this.scene.background.setHex(values.skyColor);
        this.scene.fog.color.setHex(values.fogColor);

        this.ambientLight.color.setHex(values.ambientColor);
        this.ambientLight.intensity = values.ambientIntensity;

        this.hemisphereLight.color.setHex(values.hemisphereTop);
        this.hemisphereLight.groundColor.setHex(values.hemisphereBottom);
        this.hemisphereLight.intensity = values.hemisphereIntensity;
        this.baseHemisphereIntensity = values.hemisphereIntensity;

        // Sun or moon
        this.directionalLight.color.setHex(values.sunColor);
        this.directionalLight.intensity = values.sunIntensity;
        this.baseSunIntensity = values.sunIntensity;

        // Shadowless companion of the sun: same colour, a quarter of its strength
        this.distantLight.color.setHex(values.sunColor);
        this.distantLight.intensity = values.distantIntensity;
        this.baseDistantIntensity = values.distantIntensity;

        // Used by the per-frame light-follow code
        this.sunOffset = values.sunOffset;

        if (this.renderer && values.exposure !== undefined) {
            this.renderer.toneMappingExposure = values.exposure;
        }

        this.fillLight.color.setHex(values.fillColor);
        this.fillLight.intensity = values.fillIntensity;

        this.rimLight.color.setHex(values.rimColor);
        this.rimLight.intensity = values.rimIntensity;

        this.headlightStrength = values.headlight;
        this.headlight.intensity = this.headlightStrength * 10;
    }

    // Write the atmosphere at a segment all at once: no blending in time, a
    // forced bake of the reflections. For a ride's start and a restart. `target` names what the snap may write
    // beyond the light and sky: { environment, weatherSystem }, either of
    // which may be null. With no weather system nothing is written to the
    // particles or the scene fog density.
    snapAtmosphere(track, segment, target = {}) {
        this.atmosphereHold = false;
        const sample = track.sample(segment, this.atmosphereSample || (this.atmosphereSample = {}));
        this.writeAtmosphere(sample, target, true);
        this.atmosphereWritten = { a: sample.a, t: sample.t };
    }

    // Once per rendered frame, before graphics.update. On a part, the far ring
    // is the only thing that moves. Inside a blend zone the light, sky, road
    // surface, particles and fog blend with the road position; the first frame
    // after a zone writes the part's own values.
    applyAtmosphere() {
        const track = this.atmosphereTrack;
        if (!track || !this.vehicle) return;
        const scratch = this.atmosphereSample || (this.atmosphereSample = {});
        const sample = track.sample(this.vehicle.routeS / AtmosphereTrack.WORLD_UNIT_M, scratch);
        const written = this.atmosphereWritten;
        const settled = sample.t === 0 && written && written.t === 0 && written.a === sample.a;

        if (this.atmosphereHold || settled) {
            // Only the ring depends on where the rider is within a part
            this.graphics.setRingStrength(AtmosphereTrack.ringAt(sample.a.ring, sample.ua));
            return;
        }

        // A blend moves with the bike, not in steps of one segment
        track.sample(this.roadPosition(), scratch);
        this.writeAtmosphere(sample, {
            environment: this.environment,
            weatherSystem: this.weatherSystem || null
        }, false);
        this.atmosphereWritten = { a: sample.a, t: sample.t };
        this.applySectionLook(this.atmosphereLook);
    }

    // Where progress s sits on the atmosphere track: 100 m units
    atmosphereUnit(s) {
        return s / AtmosphereTrack.WORLD_UNIT_M;
    }

    // Where the bike is along the road on the atmosphere track: its projection's s, else its progress
    roadPosition() {
        return this.atmosphereUnit(this.vehicle.projection.s ?? this.vehicle.routeS ?? 0);
    }

    // The sample's look in the scene: the sky, light, fog, road surface and particles
    writeAtmosphere(sample, target, snap) {
        const { a, b, t } = sample;
        const look = AtmosphereTrack.blendLook(sample, this.atmosphereLook || (this.atmosphereLook = {}));

        // Ring strength and height fog first: the sky reads the ring
        const atmosphere = look.heightFog || look.shafts > 0 ? { heightFog: look.heightFog, shafts: look.shafts } : null;
        this.graphics.setAtmosphere(atmosphere, { ring: look.ring }, look.baseY);

        // Time values, then the sky
        const timeA = this.resolveTime(a.timeOfDay, a.weather);
        const skyA = this.graphics.resolveSky(a.timeOfDay, a.weather, this.timeConfigs[a.timeOfDay]);
        if (t === 0) {
            this.writeTime(timeA);
            this.graphics.writeSky(skyA, 0);
        } else {
            this.writeTime(this.blendTime(timeA, this.resolveTime(b.timeOfDay, b.weather), t));
            this.graphics.writeSky(this.graphics.blendSky(skyA, this.graphics.resolveSky(b.timeOfDay, b.weather, this.timeConfigs[b.timeOfDay]), t), t);
        }
        // A snap, and the first write of a part's own look, bake at once; a blend is paced
        if (snap || t === 0) this.graphics.environmentDirty = true;
        else this.graphics.requestRebake();

        const { environment, weatherSystem } = target;
        if (environment) {
            if (snap) {
                // The one-time tint of ground and mountains, with the road surface
                const near = t < 0.5 ? a : b;
                environment.applyWeatherVisuals(near.weather, near.weatherIntensity);
            }
            if (t > 0) environment.writeRoadSurface(this.blendRoadSurface(environment, a, b, t));
            else if (!snap) environment.writeRoadSurface(environment.resolveRoadSurface(a.weather, a.weatherIntensity));
        }

        if (weatherSystem) {
            const mix = AtmosphereTrack.weatherMix(sample, this.weatherMix || (this.weatherMix = {}));
            mix.fogDensity = look.fogDensity;
            mix.baseY = look.baseY;
            weatherSystem.setMix(mix);
        }
    }

    // The road surface between the looks of two parts
    blendRoadSurface(environment, a, b, t) {
        const from = environment.resolveRoadSurface(a.weather, a.weatherIntensity);
        const to = environment.resolveRoadSurface(b.weather, b.weatherIntensity);
        const out = this.roadBlend || (this.roadBlend = {});
        // Every value the environment's surface has (a world's wetness; a colour is blended as one)
        for (const key in from) out[key] = key === 'color' ? AtmosphereTrack.lerpHex(from.color, to.color, t) : from[key] + (to[key] - from[key]) * t;
        return out;
    }

    // What follows from the part the rider is in: the shadow box, and the
    // distance at which the fog has swallowed the scenery
    applySectionLook(look) {
        if (look.shadowSpan !== undefined && look.shadowSpan !== this.appliedShadowSpan) {
            this.applyShadowBox({ shadowSpan: look.shadowSpan });
        }
        this.updateCullDistance();
    }

    showTimeOfDayNotification(timeName) {
        showCallout(timeName, 'info', 2000);
    }

    setupCamera() {
        // (near 0.25: a 0.1 near plane wastes most of the depth precision and
        // distant coplanar surfaces flicker)
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.25, 5000);
        
        // Initial camera position - start in follow position
        this.camera.position.set(0, 4, -10); // Behind bike
        this.camera.lookAt(0, 1, 0); // Look at bike center, not ground
        
        // Camera intro animation disabled - start directly in follow position
        this.cameraIntroActive = false;
        this.cameraIntroStartTime = performance.now();
        this.cameraIntroDuration = 1800;
        this.cameraIntroStartPos = new THREE.Vector3(0, 4, -10);
        this.cameraIntroEndPos = new THREE.Vector3(0, 4, -10);
        
        // The two chase views, the far one first. `type` names a view in code and in the saved choice
        // (Game.CAMERA_KEY, Game.cameraViewOf); a fresh player starts in the far one
        this.cameraModes = [
            { name: 'Far chase', type: 'far', offset: new THREE.Vector3(0, 8, -12), lerpFactor: 0.08 },
            { name: 'Near chase', type: 'near', offset: new THREE.Vector3(0, 3, -6), lerpFactor: 0.10 }
        ];
        let saved = null;
        try { saved = localStorage.getItem(Game.CAMERA_KEY); } catch (e) { console.warn('Camera view not read:', e); }
        this.setCameraView(Game.cameraViewOf(saved));

        // Dynamic camera offset for mountain roads
        this.baseCameraOffset = this.cameraModes[this.cameraMode].offset.clone();
        this.cameraOffset = this.baseCameraOffset.clone();
        this.cameraTarget = new THREE.Vector3();
        this.currentCameraPos = this.camera.position.clone();
        this.currentLookTarget = new THREE.Vector3(0, 1, 0);

        // Reusable objects for camera updates to avoid GC pressure
        this.tempMatrix = new THREE.Matrix4();
        this.tempVector = new THREE.Vector3();
        this.tempUpVector = new THREE.Vector3();
        this.cameraLerpFactor = this.cameraModes[this.cameraMode].lerpFactor;
        this.cameraLateralOffset = 0; // Track lateral offset for smooth side movement
        this.previousYawAngle = 0; // Track yaw changes for lateral movement
        
        // Camera banking state - persists across frames to prevent jumps
        this.currentCameraBanking = 0;
        
        console.log('Camera setup complete - starting intro animation');
    }

    // The chase view of `type` ('near' or 'far'; any other is the far one) is the one drawn from the next frame
    setCameraView(type) {
        const index = this.cameraModes.findIndex(m => m.type === type);
        this.cameraMode = index >= 0 ? index : 0;
    }

    // The other chase view, kept as the rider's choice and named on screen
    toggleCameraView() {
        this.cameraMode = (this.cameraMode + 1) % this.cameraModes.length;
        const mode = this.cameraModes[this.cameraMode];
        try { localStorage.setItem(Game.CAMERA_KEY, mode.type); } catch (e) { console.warn('Camera view not saved:', e); }
        showCallout(`Camera: ${mode.name}`, 'info', 1000);
        return mode;
    }

    // Where the chosen view is kept, as its type
    static get CAMERA_KEY() { return 'twistyCameraMode'; }
    static get NAME_KEY() { return 'twistyBoardName'; }

    // The view a saved value names. Before there were two views the key held an index into four (0 Onboard,
    // 1 Helmet Cam, 2 Standard, 3 High View): Standard is the near chase, and every other was a view nearer the
    // rider than the far chase or the far chase itself, so they read as far. Nothing saved is far as well
    static cameraViewOf(saved) {
        if (saved === 'near' || saved === '2') return 'near';
        return 'far';
    }

    // The eye adapts to a tunnel or a gallery (TubeShade.LIGHT): the exposure (Graphics.adaptation) goes toward `adapt`
    // by the tube's light share where the camera is (WorldEnvironment.tubeShareAt, 4 m behind the bike), over inS going
    // in and outS coming out, so a portal reads as riding into a tunnel and out of one, with no step. Simulated time,
    // so a stepped ride adapts as a played one does
    updateTubeAdaptation(dt) {
        const graphics = this.graphics, env = this.environment;
        if (!graphics || !env || !env.isWorld || typeof TubeShade === 'undefined' || !env.tubeShareAt) return;
        const L = TubeShade.LIGHT;
        const at = this.vehicle ? Math.max(0, (this.vehicle.routeS || 0) - 4) : 0;
        // (the eye takes the light of an exit before the portal: it lets go of its gain `exitM` ahead of one, not at it, so the
        // day seen through the mouth is not drawn at a tunnel's exposure and blown out in the bloom)
        const share = this.vehicle ? Math.min(env.tubeShareAt(at), env.tubeShareAt(at + L.exitM)) : 0;
        const goal = 1 + (L.adapt - 1) * share;
        // (the sun's way, for a gallery's openings: TubeShade: tubeWindow)
        const sun = this.directionalLight;
        if (sun) TubeShade.setSun(sun.position.x - sun.target.position.x, sun.position.y - sun.target.position.y, sun.position.z - sun.target.position.z);
        const now = Number.isFinite(graphics.adaptation) ? graphics.adaptation : 1;
        const tau = goal > now ? L.inS : L.outS;
        graphics.adaptation = !(dt > 0) ? now : now + (goal - now) * (1 - Math.exp(-dt / tau));
        TubeShade.tick(dt);
        this.updateTubeMovers();
    }

    // The bike, the riders of the group and the traffic in a tube are lit by it (TubeShade.patchMover): each frame the
    // nearest MOVERS of them to the camera are written with the tube's light share and the lamps' light where each
    // stands (TubeShade.moverAt); their materials are patched as they appear (every 30 frames, and a model loaded or
    // swapped since is caught then). The land and the world keep their light, so the open air seen through a
    // portal is not dimmed
    tubeMoverRoots() {
        const roots = [];
        if (this.vehicle && this.vehicle.group) roots.push(this.vehicle.group);
        const traffic = this.traffic;
        if (traffic) {
            for (const bike of traffic.motorcycles || []) if (bike.bikeGroup) roots.push(bike.bikeGroup);
            for (const car of traffic.cars || []) if (car.carGroup) roots.push(car.carGroup);
        }
        return roots;
    }

    patchTubeMovers(roots = this.tubeMoverRoots()) {
        for (const root of roots) root.traverse(o => { if (o.material) [].concat(o.material).forEach(m => TubeShade.patchMover(m)); });
    }

    updateTubeMovers() {
        const env = this.environment;
        if (!env || !env.isWorld || typeof TubeShade === 'undefined' || !env.tubeInfo) return;
        const roots = this.tubeMoverRoots();
        this.tubeMoverTick = ((this.tubeMoverTick || 0) + 1) % 30;
        // (a car new on the road, or new in its model, before it is drawn: its shaders were built without the light first)
        for (const root of roots) {
            const model = root.children[0] && root.children[0].uuid;
            if (this.tubeMoverTick !== 1 && root.userData.tubePatched === model) continue;
            root.userData.tubePatched = model;
            this.patchTubeMovers([root]);
        }
        const cam = this.camera ? this.camera.position : null;
        const p = new THREE.Vector3();
        const list = [];
        for (const root of roots) {
            if (!root.visible) continue;
            root.getWorldPosition(p);
            const hint = root.userData.tubeHint || (root.userData.tubeHint = { index: -1 });
            const at = TubeShade.moverAt(env, p.x, p.y, p.z, hint);
            // (in a tube a car switches its lamps on: Traffic.stepAll reads tubeLamps; the rider's beam by day lights a
            // mover in a tube as the lamps do, never its own bike)
            root.userData.inTube = at.share > 0.2;
            const beam = at.share > 0 && root !== (this.vehicle && this.vehicle.group) ? TubeShade.beamAt(p.x, p.y + 0.8, p.z) * at.share : 0;
            list.push({ x: p.x, z: p.z, share: at.share, lamp: at.lamp + beam, sun: at.sun, d: cam ? Math.hypot(p.x - cam.x, p.z - cam.z) : 0 });
        }
        list.sort((a, b) => a.d - b.d);
        TubeShade.writeMovers(list);
    }

    // The weather's own step. No rain falls under the roof of a tunnel or a gallery the camera is in
    stepWeather(dt) {
        const weather = this.weatherSystem, env = this.environment;
        if (!weather) return;
        if (weather.mix.rain > 0 || weather.mix.snow > 0 || weather.cover) {
            const cam = this.camera && this.camera.position;
            this.coverHint = this.coverHint || { index: -1 };
            weather.setCover(cam && env && env.isWorld && typeof TubeShade !== 'undefined' ? TubeShade.moverAt(env, cam.x, cam.y, cam.z, this.coverHint).share : 0);
        }
        weather.update(dt, this.vehicle.position);
    }

    // Height of the tunnel roof over the bike, or null in the open. The
    // camera trails the bike by up to a segment, so a roof one segment either
    // side counts.
    tunnelRoofY() {
        const { environment, vehicle } = this;
        if (!environment || !vehicle || !environment.route) return null;
        const route = environment.route;
        const segment = route.toUnits(vehicle.routeS || 0);
        for (const index of [segment, segment - 1, segment + 1]) {
            const ceiling = route.ceilingAt(route.fromUnits(index));
            if (ceiling === undefined || !route.pointAtUnit(index)) continue;
            // The roof rides on the road under it; on a slope the bike's own
            // segment can be the lower one, so the lower roof counts
            return Math.min(route.pointAtUnit(index).y, route.pointAtUnit(segment).y) + ceiling;
        }
        return null;
    }

    updateCamera(deltaTime = 1 / 60) {
        // Camera smoothing factors were tuned for 60Hz updates; rescale them to
        // the actual frame delta so camera feel is frame-rate independent
        const lerpScale = Math.min(deltaTime * 60, 3);
        const adjLerp = (f) => 1 - Math.pow(1 - f, lerpScale);

        // Handle camera intro animation
        if (this.cameraIntroActive) {
            const elapsed = performance.now() - this.cameraIntroStartTime;
            const progress = Math.min(elapsed / this.cameraIntroDuration, 1);

            // Use easing function for smooth animation (ease-in-out)
            const easeProgress = progress < 0.5 
                ? 2 * progress * progress 
                : 1 - Math.pow(-2 * progress + 2, 2) / 2;

            // Interpolate camera position from above to behind vehicle
            this.camera.position.lerpVectors(
                this.cameraIntroStartPos,
                this.cameraIntroEndPos,
                easeProgress
            );

            // Look at the vehicle
            this.camera.lookAt(this.vehicle.position.x, this.vehicle.position.y + 1, this.vehicle.position.z);

            // End intro when complete
            if (progress >= 1) {
                this.cameraIntroActive = false;

                // Initialize the follow camera positions to match intro end position
                // to avoid jump when switching to normal camera
                this.currentCameraPos.copy(this.camera.position);
                this.currentLookTarget.copy(this.vehicle.position);
                this.currentLookTarget.y += 1;

                // Reset banking state
                this.currentCameraBanking = 0;

                console.log('Camera intro complete - smooth transition to follow camera');
            }

            return; // Skip normal camera update during intro
        }

        // Safety check - if vehicle doesn't exist or lean angle is extreme, reset banking
        if (!this.vehicle || Math.abs(this.vehicle.leanAngle) > Math.PI) {
            this.currentCameraBanking = THREE.MathUtils.lerp(this.currentCameraBanking, 0, adjLerp(0.2));
            this.camera.rotation.z = this.currentCameraBanking;
            return;
        }

        // Normal camera follow behavior (interpolated render position + yaw)
        const vehiclePos = (this.vehicle.renderPosition || this.vehicle.position).clone();
        const vehicleYaw = this.vehicle.renderYawAngle !== undefined ? this.vehicle.renderYawAngle : this.vehicle.yawAngle;
        const vehicleRotation = new THREE.Euler(0, vehicleYaw, 0);

        // Cinematic fall camera: pull up and back, zooming out with fall
        // distance so the tumbling bike stays in view below
        if (this.vehicle.fallingOffCliff) {
            const fallDist = Math.max(0, (this.vehicle.fallStartY || vehiclePos.y) - vehiclePos.y);
            const zoom = Math.min(fallDist * 0.45, 30);
            const fallOffset = new THREE.Vector3(0, 7 + zoom * 0.5, -(9 + zoom)).applyEuler(vehicleRotation);
            const fallCamPos = vehiclePos.clone().add(fallOffset);

            this.currentCameraPos.lerp(fallCamPos, adjLerp(0.07)); // Floaty, detached follow
            this.camera.position.copy(this.currentCameraPos);

            // Look straight at the tumbling bike, leveling the horizon
            this.currentLookTarget.lerp(vehiclePos, adjLerp(0.3));
            this.currentCameraBanking = THREE.MathUtils.lerp(this.currentCameraBanking, 0, adjLerp(0.12));
            const fallForward = new THREE.Vector3().subVectors(this.currentLookTarget, this.currentCameraPos).normalize();
            this.tempMatrix.makeRotationAxis(fallForward, this.currentCameraBanking);
            this.tempUpVector.set(0, 1, 0).applyMatrix4(this.tempMatrix);
            this.camera.up.copy(this.tempUpVector);
            this.camera.lookAt(this.currentLookTarget);

            // Ease the FOV back toward neutral
            if (!this.currentFOV) this.currentFOV = this.camera.fov;
            this.currentFOV = THREE.MathUtils.lerp(this.currentFOV, 78, adjLerp(0.06));
            this.camera.fov = this.currentFOV;
            this.camera.updateProjectionMatrix();

            this.updateShadowCamera();
            return;
        }

        // Calculate yaw change for lateral camera lag (normalized to a 60Hz step)
        const yawDelta = (vehicleYaw - this.previousYawAngle) / lerpScale;
        this.previousYawAngle = vehicleYaw;

        // Update lateral offset - camera swings opposite to turn direction initially
        const targetLateralOffset = -yawDelta * 25; // Strong lateral movement
        const lateralBlend = adjLerp(0.15);
        this.cameraLateralOffset = this.cameraLateralOffset * (1 - lateralBlend) + targetLateralOffset * lateralBlend;

        // Get current camera mode settings
        const currentMode = this.cameraModes[this.cameraMode];
        this.baseCameraOffset = currentMode.offset.clone();
        this.cameraLerpFactor = currentMode.lerpFactor;

        const far = currentMode.type === 'far';
        // Dynamic camera offset based on lean angle for better mountain road feel
        const leanInfluence = Game.tune('camera', 'swing', this.vehicle.leanAngle * (far ? 3 : 2)); // More influence in the far view

        // Combine lateral lag with lean influence; a world's boom turns by the route, and WorldCamera takes the
        // same swing in its own frame (worldCameraInput)
        this.cameraOffset.x = this.environment.isWorld ? this.baseCameraOffset.x : this.baseCameraOffset.x - leanInfluence + this.cameraLateralOffset;

        // Adjust height based on speed for dramatic effect
        const speedRatio = this.vehicle.speed / this.vehicle.maxSpeed;
        // (a leg's camera rises a little with speed; a world's comes down toward the road, WorldCamera.speedHeight)
        this.cameraOffset.y = this.environment.isWorld ? WorldCamera.speedHeight(this.baseCameraOffset.y, this.vehicle.speed) : this.baseCameraOffset.y + speedRatio * 0.5;
        this.cameraOffset.z = this.baseCameraOffset.z - speedRatio * (far ? 2 : 1); // Move back with speed
        // The tuning's camera distance: the boom's length and height together
        const distance = Game.tune('camera', 'distance', 1);
        if (distance !== 1) {
            this.cameraOffset.y *= distance;
            this.cameraOffset.z *= distance;
        }

        // (No lateral camera swing during wheelies - the 8-unit sideways
        // jump made the bike read as tipping left while it was straight)

        // Calculate camera position relative to vehicle
        const offset = this.cameraOffset.clone();
        const world = this.environment.isWorld;
        if (!world) offset.applyEuler(vehicleRotation);
        const cameraPos = vehiclePos.clone().add(offset);

        // Smooth camera movement with lag - adaptive based on speed and conditions
        let lerpFactor = this.cameraLerpFactor;

        if (this.vehicle.fallingOffCliff) {
            lerpFactor = 0.45; // Even faster following during fall
            // Add slight camera shake during fall
            const shakeAmount = Math.min(Math.abs(this.vehicle.velocity.y) * 0.01, 0.5) * Game.shakeShare();
            cameraPos.x += (Math.random() - 0.5) * shakeAmount;
            cameraPos.y += (Math.random() - 0.5) * shakeAmount;
            cameraPos.z += (Math.random() - 0.5) * shakeAmount;
        } else if (this.vehicle.isWheelie) {
            // Slower, more dramatic camera during wheelies
            lerpFactor *= 0.8;
        } else if (this.vehicle.speed > 50) {
            // Slightly faster at high speeds for more responsiveness
            lerpFactor *= 1.15;
        }
        // Ensure camera never goes below bike level (bike is at roughly y=2)
        const minCameraHeight = vehiclePos.y + 2; // At least 2 units above bike
        if (world) {
            // A world's boom follows the route behind the bike, not the bike's yaw, with springs; in a hairpin it
            // pulls back and up, and the land shortens it (WorldCamera.update)
            const placed = this.worldCamera.update(this.worldCameraInput(vehiclePos, currentMode, lerpFactor), deltaTime);
            this.currentCameraPos.set(placed.x, placed.y, placed.z);
        } else {
            this.currentCameraPos.lerp(cameraPos, adjLerp(lerpFactor));
            if (this.currentCameraPos.y < minCameraHeight) {
                this.currentCameraPos.y = minCameraHeight;
            }
        }

        this.camera.position.copy(this.currentCameraPos);

        // Additional camera shake at high speeds
        // The world's land shakes the camera as well as the bike (Vehicle.landRock), and an off-road bike less
        // (as its bump, Vehicle.landValues)
        const onLand = this.vehicle.worldPhysics && this.vehicle.runoff && !this.vehicle.crashed;
        const land = onLand ? this.vehicle.landValues() : null;
        const rough = onLand ? 0.15 * Math.min(1, this.vehicle.speed / land.landCapSpeed) * land.landBumpM / this.vehicle.worldPhysics.landBumpM : 0;
        const shakeIntensity = (speedRatio * 0.05 + rough) * (this.vehicle.comfortShake !== undefined ? this.vehicle.comfortShake : 1) * Game.shakeShare();
        this.camera.position.x += (Math.random() - 0.5) * shakeIntensity;
        this.camera.position.y += (Math.random() - 0.5) * shakeIntensity * 0.3;

        // Under a tunnel roof the camera stays beneath it, shake included: the far
        // chase sits 8 above the bike, higher than the 7.5 m roof. The smoothed
        // position keeps the clamp too, so the camera eases out of the tunnel
        // rather than jumping to where it would have been
        // (a world's camera keeps under a tube's roof itself, eased in before the portal: WorldEnvironment.tubeRoofY;
        // this clamp at the bike's own roof held it down in one frame and let the boom behind the bike through a
        // lower roof on a climb)
        const roofY = this.environment.isWorld ? null : this.tunnelRoofY();
        if (roofY !== null && this.camera.position.y > roofY - 1.0) {
            this.camera.position.y = Math.max(roofY - 1.0, minCameraHeight);
            this.currentCameraPos.y = Math.min(this.currentCameraPos.y, this.camera.position.y);
        }

        // The view's FOV and look target
        // Dynamic FOV - increases with speed for visceral feel
        const baseFOV = far ? 70 : 75;
        const maxFOVIncrease = 10; // 75° → 85° at max speed
        const targetFOV = baseFOV + (speedRatio * maxFOVIncrease);

        // Smooth FOV transition; a world's FOV is a spring of WorldCamera.update, toward the same target
        if (!this.currentFOV) this.currentFOV = baseFOV;
        this.currentFOV = this.environment.isWorld ? this.worldCamera.fov : THREE.MathUtils.lerp(this.currentFOV, targetFOV, adjLerp(0.05));
        this.camera.fov = this.currentFOV;
        this.camera.updateProjectionMatrix();

        // Enhanced camera shake with multiple sources
        if (!this.cameraShakeOffset) this.cameraShakeOffset = new THREE.Vector3();

        // Comfort rating damps every shake source - Tim's scooter
        // glides where Steve's race bike rattles
        const comfort = this.vehicle.comfortShake !== undefined ? this.vehicle.comfortShake : 1;

        // Base speed shake - increases dramatically at high speeds
        const speedShake = Math.pow(speedRatio, 2) * 0.12 * comfort;

        // Terrain/roughness shake - simulates bumpy road
        const terrainShake = Math.sin(performance.now() * 0.02) * 0.015 * speedRatio * comfort;

        // Landing impact shake - big jolt when landing from jumps
        let landingShake = 0;
        if (this.vehicle.isJumping) {
            this.lastJumpState = true;
        } else if (this.lastJumpState) {
            // Just landed - create impact shake (softened by suspension comfort)
            this.landingShakeIntensity = 0.3 * (this.vehicle.comfortShake !== undefined ? this.vehicle.comfortShake : 1);
            this.landingShakeTime = performance.now();
            this.lastJumpState = false;
        }

        // Decay landing shake over time
        if (this.landingShakeIntensity > 0) {
            const timeSinceLanding = (performance.now() - this.landingShakeTime) / 1000;
            landingShake = this.landingShakeIntensity * Math.exp(-timeSinceLanding * 8);
            if (landingShake < 0.01) this.landingShakeIntensity = 0;
        }

        // Wheelie wobble - adds instability feel during wheelies
        let wheelieShake = 0;
        if (this.vehicle.isWheelie) {
            const wheelieAngle = this.vehicle.wheelieAngle * 180 / Math.PI;
            wheelieShake = (wheelieAngle / 60) * 0.04 * Math.sin(performance.now() * 0.01);
        }

        // Combine all shake sources
        const totalShake = (speedShake + terrainShake + landingShake + wheelieShake) * Game.shakeShare();
        this.cameraShakeOffset.x = (Math.random() - 0.5) * totalShake;
        this.cameraShakeOffset.y = (Math.random() - 0.5) * totalShake * 0.6;
        this.cameraShakeOffset.z = (Math.random() - 0.5) * totalShake * 0.4;

        // Look ahead of vehicle for better anticipation on mountain roads
        const lookAheadDistance = (far ? 5 : 3) + speedRatio * 7; // Look further in the far view
        this.tempVector.set(0, 0, lookAheadDistance);
        this.tempVector.applyEuler(vehicleRotation);

        const lookTarget = vehiclePos.clone().add(this.tempVector);
        lookTarget.y += far ? 2 : 1; // Look higher in the far view

        if (this.environment.isWorld) {
            // A world looks along the road ahead, which turns before the bike does, and the target gives way
            // to the bike until the bike is well inside the view (WorldCamera.aim), from where the camera is now
            const bike = this.worldBike || (this.worldBike = new THREE.Vector3());
            bike.set(vehiclePos.x, vehiclePos.y + 0.9, vehiclePos.z);
            const look = this.worldCamera.aim(this.camera, bike, this.worldProbe || (this.worldProbe = new THREE.PerspectiveCamera()));
            this.currentLookTarget.set(look.x, look.y, look.z);
        } else {
            // Add lean-based lateral offset for corner viewing (less in the far view)
            const leanLateralOffset = -this.vehicle.leanAngle * (far ? 2 : 4);
            this.tempUpVector.set(leanLateralOffset, 0, 0);
            this.tempUpVector.applyEuler(vehicleRotation);
            lookTarget.add(this.tempUpVector);
            this.currentLookTarget.lerp(lookTarget, adjLerp(Math.min(this.cameraLerpFactor * 1.5, 1)));
        }

        // Camera banking BEFORE lookAt - subtle lean feedback
        const bankFactor = far ? 0.15 : 0.25; // The far view more subtle
        // Positive lean = right lean, bank camera right (positive rotation around forward axis)
        const bankAmount = this.vehicle.leanAngle * bankFactor;
        const targetBank = THREE.MathUtils.clamp(bankAmount, -0.3, 0.3); // Max ~17° bank
        this.currentCameraBanking = THREE.MathUtils.lerp(this.currentCameraBanking, targetBank, adjLerp(0.15));

        // Wheelie camera tilt - pitch camera up to follow bike angle
        let wheelieTilt = 0;
        if (this.vehicle.isWheelie && this.vehicle.wheelieAngle) {
            // Tilt camera up proportional to wheelie angle (max ~15°)
            wheelieTilt = Math.min(this.vehicle.wheelieAngle * 0.4, 0.26); // ~15° max
        }

        // Smooth wheelie tilt transition
        if (!this.currentWheelieTilt) this.currentWheelieTilt = 0;
        this.currentWheelieTilt = THREE.MathUtils.lerp(this.currentWheelieTilt, wheelieTilt, adjLerp(0.1));

        // Adjust look target height during wheelies for subtle upward view
        if (this.currentWheelieTilt > 0.05) {
            const tiltInfluence = this.currentWheelieTilt * 1.5; // Reduced from 5 to 1.5
            this.currentLookTarget.y += tiltInfluence;
        }

        // Create custom up vector rotated around camera's forward direction (view axis)
        // This ensures banking works correctly regardless of vehicle's world orientation
        const forwardDir = new THREE.Vector3();
        forwardDir.subVectors(this.currentLookTarget, this.currentCameraPos).normalize();
        this.tempMatrix.makeRotationAxis(forwardDir, this.currentCameraBanking);
        this.tempUpVector.set(0, 1, 0).applyMatrix4(this.tempMatrix);

        // Apply banking through custom up vector, then lookAt
        this.camera.up.copy(this.tempUpVector);
        this.camera.lookAt(this.currentLookTarget);

        // Update shadow camera to follow player
        this.updateShadowCamera();
    }

    // What the world camera reads of the bike and the view mode (WorldCamera.update): the bike's smooth road
    // position, so nothing the camera reads from the route steps where the polyline turns. The carving swing is the
    // old procedural legs' chase camera's (the lean shift with its lagged lateral term, and the look point pushed into
    // the corner), with the same gains and lerps; WorldCamera applies it in its own boom frame and scales it down near
    // the land (tests/unit/world-camera-swing.test.js).
    worldCameraInput(vehiclePos, mode, follow) {
        const input = this.worldInput || (this.worldInput = { offset: {} });
        const v = this.vehicle;
        const s = v.projection.s ?? v.routeS;
        input.x = vehiclePos.x;
        input.y = vehiclePos.y;
        input.z = vehiclePos.z;
        input.s = typeof v.roadFrame === 'function' && Number.isFinite(s) && v.projection.index >= 0 ? v.roadFrame().s : s;
        input.index = v.projection.index >= 0 ? v.projection.index : Math.floor(this.environment.route.toUnits(input.s));
        input.speed = v.speed;
        // (the way the bike goes, and whether it is on the ride, for the free-roam camera: WorldCamera.followRider)
        input.yaw = v.yawAngle;
        input.onRide = v.projection.index >= 0 && Math.abs(v.projection.lateral || 0) <= (v.projection.width || 0) / 2 + Game.CAMERA_RIDE_M;
        // (the hidden track: a side road the world's data marks with a surface, WorldSurfaces, under the bike; the
        // camera follows the bike there until it is back on the ride's carriageway at its level: WorldCamera.onTrack)
        input.track = this.trackUnder(v);
        input.atRide = this.backOnRide(v, vehiclePos.y);
        input.lift = mode.type === 'far' ? 2 : 1;
        input.offset.x = this.cameraOffset.x;
        input.offset.y = this.cameraOffset.y;
        input.offset.z = this.cameraOffset.z;
        const swing = input.swing || (input.swing = {});
        swing.x = Game.tune('camera', 'swing', -v.leanAngle * (mode.type === 'far' ? 3 : 2) + this.cameraLateralOffset) + this.pickupSwing();
        swing.look = Game.tune('camera', 'swing', -v.leanAngle * (mode.type === 'far' ? 2 : 4));
        swing.follow = follow;
        swing.lookFollow = Math.min(this.cameraLerpFactor * 1.5, 1);
        input.aspect = this.camera.aspect;
        input.fov = (mode.type === 'far' ? 70 : 75) + (v.speed / v.maxSpeed) * 10;
        return input;
    }

    updateShadowCamera(playerPos = this.vehicle.position) {
        // Make the directional lights' shadow cameras follow the player (the free-fly camera's ground while it flies),
        // preserving the time-of-day sun direction (low sun = long shadows)
        const sunOffset = this.sunOffset || { x: 50, y: 80 };

        // Update near shadow light position to stay relative to player
        this.directionalLight.position.set(
            playerPos.x + sunOffset.x,
            playerPos.y + sunOffset.y,
            playerPos.z + (sunOffset.z || 0)
        );
        this.directionalLight.target.position.copy(playerPos);
        this.directionalLight.target.updateMatrixWorld();

        // Update distant fill light similarly
        this.distantLight.position.set(
            playerPos.x + sunOffset.x,
            playerPos.y + sunOffset.y,
            playerPos.z + (sunOffset.z || 0)
        );
        this.distantLight.target.position.copy(playerPos);
        this.distantLight.target.updateMatrixWorld();
    }

    updateUI() {
        // Cache DOM lookups - this runs every frame
        if (!this.uiElements) {
            this.uiElements = {
                dashboard: document.querySelector('.dashboard'),
                speedVignette: document.getElementById('speedVignette')
            };
        }
        const ui = this.uiElements;

        if (this.finished && !this.runIn) {
            // Dashboard remains visible but update for finish state
            if (ui.dashboard) {
                ui.dashboard.style.opacity = '0.5';
            }
            return;
        }

        // The HUD writes only when the shown speed changes
        if (this.hud) {
            this.hud.setSpeed(this.vehicle.getSpeed(), this.vehicle.maxSpeed * 2.237);
            this.hud.setGear(this.gearbox);
            this.hud.update(this.raceElapsed(), this.firstInputAt);
            this.updateWorldHud();
        }

        // Peripheral motion blur ramps in above ~45% of max speed
        if (this.speedBlurOverlay) {
            const blurRatio = this.vehicle.speed / this.vehicle.maxSpeed;
            const blurOpacity = (Math.min(1, Math.max(0, (blurRatio - 0.45) / 0.55)) * Game.shakeShare()).toFixed(2);
            if (blurOpacity !== this.lastBlurOpacity) {
                this.lastBlurOpacity = blurOpacity;
                this.speedBlurOverlay.style.opacity = blurOpacity;
                // Remove from compositing entirely when fully transparent -
                // an idle backdrop-filter layer still costs GPU time
                this.speedBlurOverlay.style.display = blurOpacity === '0.00' ? 'none' : 'block';
            }
        }

        // Update speed vignette - tunnel vision effect at high speeds
        if (ui.speedVignette) {
            const speedRatio = this.vehicle.speed / this.vehicle.maxSpeed;
            // Vignette kicks in at 50% speed, full effect at max speed
            const vignetteOpacity = Math.max(0, (speedRatio - 0.5) * 2).toFixed(2);
            if (vignetteOpacity !== this.lastVignetteOpacity) {
                this.lastVignetteOpacity = vignetteOpacity;
                ui.speedVignette.style.opacity = vignetteOpacity;
            }
        }

        // FPS display is updated once per second in animate()

        // Update wheelie indicator
        this.updateWheelieIndicator();

        // Update score display
        this.updateScoreDisplay();
    }
    
    
    // The progress bar, the ride distance and (a ride of more than one stage) the stage line: from the one
    // projection of the frame
    updateWorldHud() {
        const { from, to } = this.worldStageSpan();
        const s = this.vehicle.projection.s ?? this.vehicle.routeS ?? 0;
        const run = this.worldRun;
        const k = run.stageIndex;
        const stage = this.environment.route.stages[k];
        const line = HudRules.stageLine(k + 1, this.worldStageCount(), this.worldStageName(k), this.raceElapsed() - run.stageStartMs);
        // The bar follows the stage being ridden: a new stage starts it again
        const span = stage ? { from: stage.from, to: stage.to } : { from, to };
        if (this.shownWorldStage !== k) {
            this.shownWorldStage = k;
            this.hud.showProgress();
            // (the rider's own dot on the bar and the strip wears their Google picture, when they are signed in)
            if (this.hud.setFace) this.hud.setFace(typeof Avatar !== 'undefined' ? Avatar.mine() : '');
        }
        if (this.hud.setGhostMarks) {
            const places = this.ghostPlaces();
            this.hud.setGhostMarks(places.map(mark => ({ role: mark.role, share: HudRules.ghostShare(mark.s, span.from, span.to) })));
            // The strip under the bar: the ghosts round the rider, at their distance from him and their live gap
            if (this.hud.setGhostStrip) {
                const raceMs = this.raceElapsed();
                this.ghostStripHalf = HudRules.stripHalf(this.vehicle.speed, this.ghostStripHalf);
                const ghosts = places.map(mark => ({ role: mark.role, s: mark.s, gapMs: this.ghostGap(mark.ghost, s, raceMs), picture: mark.ghost.picture }));
                this.hud.setGhostStrip(HudRules.ghostStrip(s, this.ghostStripHalf, ghosts), this.ghostStripHalf);
            }
        }
        // (the distance is the leg's own: a folder of several legs holds the others' road too)
        this.hud.setProgress(HudRules.stageShare(s, span.from, span.to), HudRules.kmText(Math.max(0, s - from), to - from), line);
    }

    updateWheelieIndicator() {
        if (!this.wheelieElements) {
            this.wheelieElements = {
                indicator: document.getElementById('wheelieIndicator'),
                zone: document.getElementById('wheelieZone')
            };
        }
        const { indicator, zone } = this.wheelieElements;
        if (!indicator || !zone) return;

        if (!this.vehicle.isWheelie) {
            if (this.shownWheelieAngle !== null) {
                this.shownWheelieAngle = null;
                indicator.classList.remove('active');
            }
            return;
        }

        // Whole degrees: the DOM is touched only when the shown angle changes
        const degrees = Math.round(this.vehicle.wheelieAngle * 180 / Math.PI);
        if (degrees === this.shownWheelieAngle) return;
        if (this.shownWheelieAngle === null || this.shownWheelieAngle === undefined) indicator.classList.add('active');
        this.shownWheelieAngle = degrees;

        // Green to amber to red as the angle nears the crash angle
        const maxDegrees = this.vehicle.wheelieCrashAngle * 180 / Math.PI;
        const ratio = Math.min(1, Math.max(0, degrees / maxDegrees));
        const hue = Math.round(140 * (1 - ratio));
        indicator.style.setProperty('--tone', `hsl(${hue}, 90%, 60%)`);
        zone.textContent = `WHEELIE ${degrees}°`;
    }

    // The ride distance the world streams by: the run's accepted progress, or in free roam (no progress) the nearest place
    // on the ride to the bike
    worldStreamS() {
        const v = this.vehicle, s = v.projection && Number.isFinite(v.projection.s) && v.projection.index >= 0 ? v.projection.s : v.routeS;
        // (the bike's own place, on a scored leg too: the run's progress stands still while it does not accept a step,
        // and the road ahead then ended 1.2 km from the bike)
        if (!this.freeRoam && !Number.isFinite(s)) return this.worldRun.lastS;
        return Number.isFinite(s) ? s : this.environment.startS;
    }

    // Metres of the route ridden this stage: the run's accepted progress from the stage's start (the bike's own
    // odometer sums every tick's movement, sway and bounce with it, and read 24,649 m on a 13,187 m stage)
    worldRouteDistance() {
        const env = this.environment;
        const from = env.stage ? env.stage.from : 0;
        const at = this.worldRun && Number.isFinite(this.worldRun.lastS) ? this.worldRun.lastS : env.endS;
        return Math.max(0, Math.min(env.endS, at) - from);
    }

    // A finish counts toward the riders, the bikes and the legs only when it is a real one (Game.progressCounts):
    // not in debug mode (TourSystem `unlockAll` saves nothing), not in free roam, not tuned, and not after the debug
    // skip, the free-fly camera or a read of `?worldData` (WorldEnvironment submitAllowed)
    progressCounts() {
        if (this.rideTuned || this.freeRoam) return false;
        const env = this.environment;
        return !env || !!env.submitAllowed;
    }

    // A world leg finished: the leg in the store that opens the next (TourSystem.markWorldLegFinished) and the
    // rider's next bike (TourSystem.markRideFinished). Returns what it unlocked for the finish card, or null
    recordWorldFinish() {
        const env = this.environment, tour = this.tourSystem;
        if (!env || !env.stage || !tour || !tour.markWorldLegFinished || !this.progressCounts()) return null;
        const unlocks = tour.markWorldLegFinished(env.stage.id);
        const bike = this.selectedCharacter && tour.markRideFinished ? tour.markRideFinished(this.selectedCharacter.id, this.selectedBike()) : null;
        return bike ? { ...unlocks, bikes: [bike] } : unlocks;
    }

    // The unlock block of a world finish card: the unlock panel (buildUnlockPanel), and until the next rider
    // is in hand, how far away it is
    worldUnlockBlock() {
        const unlocks = this.worldUnlocks;
        const riders = unlocks && Array.isArray(unlocks.characters) ? unlocks.characters.length : 0;
        const text = riders === 0 && this.tourSystem && this.tourSystem.unlockProgressText ? this.tourSystem.unlockProgressText() : '';
        const icon = typeof UiIcons !== 'undefined' ? `${UiIcons.svg('unlock')} ` : '';
        return `${this.buildUnlockPanel(unlocks)}${text ? `<div class="finish-progress">${icon}${text}</div>` : ''}`;
    }

    // The finish card's line of the restarts, or nothing with none. A restart adds no time: the clock already holds
    // every second of a pick-up and of a ride back to the road
    restartsLine() {
        return this.restarts > 0 ? `<div class="finish-board">${this.restarts} ${this.restarts === 1 ? 'restart' : 'restarts'}, all of it ridden on the clock</div>` : '';
    }

    // The end of a world stage: the time and the restarts, what the finish unlocked, and R to ride it again
    showWorldFinish() {
        const banner = document.createElement('div');
        banner.id = 'finishBanner';
        banner.className = 'finish-banner';
        const restarts = this.restartsLine();
        banner.innerHTML = `
            <div class="finish-main">
                <div class="finish-title">STAGE COMPLETE</div>
                <div class="finish-time-label">YOUR TIME</div>
                <div class="finish-time">${RaceTiming.formatTime(this.finishTime)}</div>
                <div class="finish-deltas">${restarts}${this.ghostFinishLine()}</div>
                <div class="finish-meta">${HudRules.number(this.worldRouteDistance())} m</div>
                <div class="finish-post"></div>
                ${this.worldUnlockBlock()}
                <div class="finish-buttons">
                    ${this.garageButton()}
                    <button id="restartLegBtn" class="finish-btn ${this.wonBike() ? 'secondary' : 'primary'}" data-key="KeyR"><u>R</u>ESTART</button>
                    ${this.ghostButton()}
                    <button id="returnToMenuBtn" class="finish-btn secondary" data-key="KeyM" data-menu><u>M</u>ENU</button>
                </div>
            </div>`;
        if (this.hud) this.hud.clearTransient();
        document.body.classList.add('run-over');
        Modals.open(banner);
        if (this.input) this.input.setMenuActive(true);
        banner.querySelector('#restartLegBtn').addEventListener('click', () => this.restartLeg());
        banner.querySelector('#returnToMenuBtn').addEventListener('click', () => this.returnToMenu());
        this.wireGhostButton(banner);
        this.wireGarageButton(banner, () => this.returnToMenu());
        this.offerPost(banner).catch(error => console.warn('The board was not read', error));
    }

    showFinishScreen() {
        this.showWorldFinish();
    }

    // A ride that won a rider or a bike goes back to the garage, where it is shown (Garage.reveal): the card's first
    // button, in the place of the next leg, which the garage's RIDE IT NOW leads to
    wonBike() {
        const won = this.worldUnlocks;
        return !!won && ((won.characters || []).length > 0 || (won.bikes || []).length > 0);
    }

    garageButton() {
        if (!this.wonBike()) return '';
        const many = (this.worldUnlocks.characters || []).length + (this.worldUnlocks.bikes || []).length > 1;
        return `<button id="finishGarageBtn" class="finish-btn primary" data-key="KeyN"><span class="garage-count" aria-hidden="true"></span>SEE YOUR <u>N</u>EW BIKE${many ? 'S' : ''}</button>`;
    }

    // The garage button, and the way there by itself after Game.GARAGE_AFTER_S: any key, touch or button of the player's,
    // a dialog on the card, or a leg record not sent yet (offerPost) stops the count, and the card stays
    wireGarageButton(banner, leave) {
        const button = banner.querySelector('#finishGarageBtn');
        if (!button) return;
        button.addEventListener('click', leave);
        const bar = button.querySelector('.garage-count');
        // (a controller's stick moves the focus, and sends no key)
        const moves = ['pointerdown', 'keydown', 'focusin'];
        const stop = () => {
            clearTimeout(this.garageTimer);
            this.garageTimer = null;
            bar.remove();
            for (const type of moves) window.removeEventListener(type, stop, true);
        };
        for (const type of moves) window.addEventListener(type, stop, true);
        this.stopGarageCount = stop;
        bar.style.animationDuration = `${Game.GARAGE_AFTER_S}s`;
        this.garageTimer = setTimeout(() => {
            const go = banner.isConnected && Modals.isTop(banner);
            stop();
            if (go) leave();
        }, Game.GARAGE_AFTER_S * 1000);
    }

    // Whether this ride's time can go on the board: its session is open, or still opening, with a finish in it
    canPost() {
        const session = this.worldSession;
        return !!session && !session.unsupported && (session.isActive() || session.starting) && session.pendingFinish !== null;
    }

    // The name the player's times go under: a signed-in player's from their Google profile (PlayerAccount.boardName), else
    // the one last typed on this device; '' when there is none, or the board does not take it
    static boardName(rule, account = null) {
        const google = account && account.boardName ? account.boardName(rule) : '';
        if (google) return google;
        let kept = '';
        try { kept = localStorage.getItem(Game.NAME_KEY) || ''; } catch (error) { console.warn('Board name not read:', error); }
        return RunSession.playerName(kept, rule);
    }

    static keepBoardName(name) {
        try { localStorage.setItem(Game.NAME_KEY, name); } catch (error) { console.warn('Board name not saved:', error); }
    }

    // POST MY TIME on the finish card, and whether the time is the leg record: the board's best is read for it. A record is
    // named on the card and sent by itself (postRecord), and the count to the garage stops so that the player sees it go
    async offerPost(banner) {
        this.finishRecord = false;
        const slot = banner.querySelector('.finish-post');
        if (!slot || !this.canPost()) return;
        const button = document.createElement('button');
        button.id = 'finishPostBtn';
        button.className = 'finish-btn secondary';
        button.dataset.key = 'KeyT';
        button.innerHTML = 'POST MY <u>T</u>IME';
        // (a signed-in player has a name: nothing to type)
        const service = this.leaderboardService, account = service && service.account;
        button.addEventListener('click', () => {
            if (account && account.boardName && account.boardName(this.worldSession.nameRule())) this.postTime(banner, slot, button);
            else this.showLeaderboardEntryUI(() => { if (!this.canPost()) button.remove(); });
        });
        slot.appendChild(button);
        const boardId = this.worldBoardId();
        if (!service || !service.fetchLeaderboard || !boardId) return;
        const board = await service.fetchLeaderboard(boardId, 1);
        if (!board.success || !banner.isConnected) return;
        const best = board.entries[0];
        this.finishRecord = !best || Math.round(this.finishTime) < best.totalTime;
        if (!this.finishRecord) return;
        if (this.stopGarageCount) this.stopGarageCount();
        const line = document.createElement('div');
        line.className = 'finish-record';
        line.setAttribute('role', 'status');
        line.innerHTML = `${UiIcons.svg('trophy')} NEW LEG RECORD`;
        slot.before(line);
        button.innerHTML = 'POST THE RECORD (<u>T</u>)';
        button.classList.add('record');
        await this.postTime(banner, slot, button);
    }

    // Sends the ride's time under the player's name (boardName): a leg record with no word from them, another time on the
    // button. A guest with no name yet gets the name entry, once. A time that could not be sent
    // keeps its button. The ride's own session sends it, so a new ride begun meanwhile loses nothing
    async postTime(banner, slot, button) {
        const session = this.worldSession, name = Game.boardName(session.nameRule(), this.leaderboardService.account);
        if (!name) {
            if (Modals.isTop(banner)) button.click();
            return;
        }
        button.disabled = true;
        button.textContent = 'POSTING…';
        // (stops the count to the garage, which would leave before the answer is seen)
        if (this.stopGarageCount) this.stopGarageCount();
        const before = slot.querySelector('.finish-posted');
        if (before) before.remove();
        // (the session may still wait for the server's first reply)
        await session.ready;
        const result = await session.submit(name);
        if (!banner.isConnected) return;
        const says = document.createElement('div');
        says.className = 'finish-posted';
        says.setAttribute('role', 'status');
        if (!result.success) {
            console.error('The time was not posted:', result.error);
            says.textContent = 'The time was not posted';
            button.disabled = false;
            button.innerHTML = '<u>T</u>RY AGAIN';
            slot.append(says);
            return;
        }
        says.textContent = `Posted as ${name} · #${result.rank}${result.flagged ? ' · to be checked' : ''}`;
        if (result.verified && typeof AccountPanel !== 'undefined') says.append(' ', AccountPanel.mark());
        const offer = document.createElement('div');
        offer.className = 'account-offer';
        slot.replaceChildren(says, offer);
        if (typeof AccountPanel !== 'undefined') AccountPanel.offer(offer, this.leaderboardService.account, this.finishRecord ? AccountPanel.TEXT.postedRecord : AccountPanel.TEXT.posted);
    }

    // The unlock moment on the finish screen: one card per unlocked leg or
    // bike, with the bike drawn in its own colour
    buildUnlockPanel(unlocks) {
        const legs = (unlocks && unlocks.legs) || [];
        const characters = (unlocks && unlocks.characters) || [];
        const bikes = (unlocks && unlocks.bikes) || [];
        if (legs.length === 0 && characters.length === 0 && bikes.length === 0) return '';
        // A new rider comes with their first bike; a rider's next bike is a card of the same kind
        const riderCards = [
            ...characters.map(c => ({ kind: 'NEW RIDER', rider: c.id, bike: (c.bikes || [])[0], paint: parseInt(c.bikeColor), name: c.name, sub: c.bikeLabel })),
            ...bikes.map(b => ({ kind: 'NEW BIKE', rider: b.riderId, bike: b.id, paint: b.paint, name: b.title, sub: `${b.rider}'s next bike` }))
        ];
        const bikeCards = riderCards.map((c) => {
            const colour = '#' + c.paint.toString(16).padStart(6, '0');
            const art = typeof Garage !== 'undefined' && c.rider ? `<img class="unlock-bike-art" src="${Garage.picture(c.rider, c.bike)}" alt="">` : '';
            return `
                <div class="unlock-card unlock-bike" style="--bike: ${colour};">
                    ${art}
                    <div class="unlock-kind">${c.kind}</div>
                    <div class="unlock-name">${c.name}</div>
                    <div class="unlock-sub">${c.sub}</div>
                </div>`;
        });
        const legCards = legs.map(leg => {
            const sky = Game.UNLOCK_LEG_SKY;
            return `
                <div class="unlock-card unlock-leg" style="--sky-top: ${sky[0]}; --sky-bottom: ${sky[1]};">
                    <div class="unlock-leg-art" aria-hidden="true"></div>
                    <div class="unlock-kind">NEW LEG</div>
                    <div class="unlock-name">${leg.name}</div>
                    <div class="unlock-sub">${leg.description || ''}</div>
                </div>`;
        });
        return `
            <div class="unlock-panel">
                <div class="unlock-head">${UiIcons.svg('unlock')} UNLOCKED</div>
                <div class="unlock-cards">${bikeCards.join('')}${legCards.join('')}</div>
            </div>`;
    }

    // A crash in a world ride opens no dialog and waits for no key: the fall plays out as it is drawn for a short,
    // fixed time (Game.WORLD_CRASH) and the call-out says why. Then the view dips to black (Game.WORLD_PICKUP fadeOutS),
    // the game puts the bike down on the road by itself (restartInPlace), lying as it fell, and the rider gets up, walks
    // to it, lifts it and gets on (Vehicle.PICKUP) while the clock runs: that is all a crash costs, and a ghost shows
    // it second for second. One crash is one restart: a second crash called during the fall is the same
    // one. A crash within quickS of the last restart, twice running, means the place is not safe, and each further
    // one moves the next place backStepM further back, so no rider is held in a loop
    beginWorldCrash(cause) {
        if (this.worldCrash || this.finished) return;
        const rule = Game.WORLD_CRASH;
        this.worldCrashStreak = this.worldSinceRestartS < rule.quickS ? (this.worldCrashStreak || 0) + 1 : 0;
        this.worldCrash = { s: 0, stillS: 0, out: -1 };
        this.crashCallout = showCallout(cause || 'Crashed', 'bad', Game.CALLOUT_MS.crash);
    }

    // One step of a world ride's crash: once the fall has been seen (mostS, or leastS when the bike has lain still for
    // stillS) the view dips to black over fadeOutS, and the restart puts the bike down under it. A crash nothing
    // announced is begun here, so no crashed bike is ever left lying. The pick-up is not riding: a crash within quickS
    // counts from the moment the rider is on the bike again
    updateWorldCrash(dt) {
        if (!(this.worldSinceRestartS >= 0)) this.worldSinceRestartS = Infinity;
        this.worldSinceRestartS += dt;
        if (this.vehicle.pickup) this.worldSinceRestartS = 0;
        if (this.finished) this.worldCrash = null;
        if (!this.finished && !this.worldCrash && this.vehicle.crashed) this.beginWorldCrash(this.vehicle.crashCause || undefined);
        const crash = this.worldCrash;
        if (crash) {
            const rule = Game.WORLD_CRASH;
            crash.s += dt;
            crash.stillS = Math.abs(this.vehicle.speed || 0) < rule.stillMs ? crash.stillS + dt : 0;
            // (a crash that is shown is shown until all it set going stands still)
            const shown = !!(this.crashCine && this.wreck && !this.wreck.done && !this.vehicle.fallingOffCliff);
            if (shown) crash.restS = this.wreck.still() ? (crash.restS || 0) + dt : 0;
            if (crash.out >= 0) crash.out += dt;
            else if (shown) { if (crash.s >= rule.shownS || (crash.s >= rule.leastS && crash.restS >= rule.stillS)) crash.out = 0; }
            else if (crash.s >= rule.mostS || (crash.s >= rule.leastS && crash.stillS >= rule.stillS)) crash.out = 0;
        }
        this.showPickupFade();
        if (crash && crash.out >= Game.WORLD_PICKUP.fadeOutS) this.restartFromCheckpoint('crash');
    }

    // How dark the view is for a crash's put-down (0 clear, 1 black): it dips as the fall ends (fadeOutS) and clears as
    // the pick-up starts (fadeInS), so the bike's move back onto the road is never seen
    pickupFade() {
        const rule = Game.WORLD_PICKUP;
        const crash = this.worldCrash, pickup = this.vehicle && this.vehicle.pickup;
        if (crash && crash.out >= 0) return Math.min(1, crash.out / rule.fadeOutS);
        if (pickup && pickup.fade) return Math.max(0, 1 - pickup.t / rule.fadeInS);
        return 0;
    }

    // The dip to black over the canvas (made once, under the HUD and every dialog: .pickup-fade)
    showPickupFade() {
        const dark = this.finished ? 0 : this.pickupFade();
        if (dark === (this.pickupFadeShown || 0)) return;
        this.pickupFadeShown = dark;
        if (typeof document === 'undefined' || !document.createElement || !this.renderer || !this.renderer.domElement) return;
        let fade = this.pickupFadeEl;
        if (!fade) {
            const canvas = this.renderer.domElement;
            if (!canvas.parentNode) return;
            fade = this.pickupFadeEl = document.createElement('div');
            fade.className = 'pickup-fade';
            canvas.parentNode.insertBefore(fade, canvas.nextSibling);
        }
        fade.style.opacity = String(dark);
    }

    // cause: what the rider hit, when the game knows it. A crash opens no card (beginWorldCrash)
    showCrashNotification(cause) {
        this.beginWorldCrash(cause);
    }

    showLeaderboardEntryUI(onComplete) {
        const overlay = document.getElementById('leaderboardEntryOverlay');
        const nameInput = document.getElementById('leaderboardNameInput');
        const submitBtn = document.getElementById('leaderboardSubmitBtn');
        const cancelBtn = document.getElementById('leaderboardCancelBtn');
        const entryForm = document.getElementById('leaderboardEntryForm');
        const resultDiv = document.getElementById('leaderboardResult');
        const errorDiv = document.getElementById('leaderboardError');
        const closeBtn = document.getElementById('leaderboardCloseBtn');
        const errorCloseBtn = document.getElementById('leaderboardErrorCloseBtn');

        // The form shows the rule the service enforces
        const rule = this.leaderboardService.nameRule();
        const validName = value => RunSession.playerName(value, rule);
        const letters = rule.min === rule.max ? `${rule.max} letters` : `${rule.min}-${rule.max} letters`;
        // HTML maxlength cuts off combining accents before the board can compose them.
        const subtitle = entryForm.querySelector('.leaderboard-entry-subtitle');
        const prompt = `Enter your name (${letters})`;
        subtitle.textContent = prompt;
        nameInput.removeAttribute('aria-invalid');
        // The rule itself is the server's; only the placeholder is held to what the 250 px box can show
        nameInput.placeholder = '_'.repeat(Math.min(rule.max, Game.NAME_PLACEHOLDER_MAX));

        // Reset to entry form
        entryForm.style.display = 'block';
        resultDiv.style.display = 'none';
        errorDiv.style.display = 'none';
        nameInput.value = Game.boardName(rule, this.leaderboardService.account);
        submitBtn.disabled = !nameInput.value;
        // The account line: a guest may sign in with Google here (optional), which marks the row as verified
        const accountLine = document.getElementById('leaderboardAccount');
        const account = this.leaderboardService.account;
        const record = !!this.finishRecord;
        overlay.querySelector('.leaderboard-entry-title').textContent = record ? 'LEG RECORD' : 'LEADERBOARD';
        // A guest with a leg record is asked to sign in before it goes: the server marks the row by the account that sends it
        const offerBefore = document.getElementById('leaderboardRecordOffer'), offerAfter = document.getElementById('leaderboardOffer');
        const offers = typeof AccountPanel !== 'undefined' && !!AccountPanel.offer;
        if (offers) AccountPanel.offer(offerAfter, null);
        const asked = offers && AccountPanel.offer(offerBefore, record ? account : null, AccountPanel.TEXT.record, { keepRun: true });
        if (accountLine) accountLine.hidden = !!asked;
        if (accountLine && typeof AccountPanel !== 'undefined') AccountPanel.line(accountLine, account);

        // A run that could not start for want of a game account: say why at once (the time stays on the device)
        const blocked = this.leaderboardService.noAccount;
        if (blocked) {
            entryForm.style.display = 'none';
            errorDiv.style.display = 'block';
            document.getElementById('leaderboardErrorMessage').textContent =
                `Your time is kept on this device. The online board needs a game account, and ${blocked}.`;
        }

        // Show overlay. It lives in index.html, so the stack keeps it in the page when it closes; Escape presses
        // the visible Cancel or Close (data-key in index.html)
        overlay.classList.add('active');
        Modals.open(overlay, { keep: true, focus: blocked ? errorCloseBtn : nameInput });

        // Enable/disable submit button based on input
        const inputHandler = () => {
            submitBtn.disabled = !validName(nameInput.value);
            const invalid = !!nameInput.value && submitBtn.disabled;
            nameInput.setAttribute('aria-invalid', String(invalid));
            subtitle.textContent = invalid ? `Use ${letters} in capitals without hidden characters` : prompt;
        };
        nameInput.addEventListener('input', inputHandler);
        // A guest who signs in here has a name at once
        const unwatch = account && account.watch ? account.watch(() => {
            if (nameInput.value) return;
            nameInput.value = Game.boardName(rule, account);
            inputHandler();
        }) : null;

        // Handle submit
        const submitHandler = () => {
            const playerName = validName(nameInput.value);
            if (playerName) {
                // Disable buttons during submission
                submitBtn.disabled = true;
                cancelBtn.disabled = true;
                nameInput.disabled = true;

                this.leaderboardService.submitRun(playerName).then(result => {
                    if (result.success) {
                        Game.keepBoardName(playerName);
                        console.log(`Leaderboard submitted! Rank: ${result.rank}`);

                        // Show result screen
                        entryForm.style.display = 'none';
                        resultDiv.style.display = 'block';

                        document.getElementById('leaderboardRankDisplay').innerHTML =
                            `<div class="leaderboard-result-rank">#${result.rank}</div>`;
                        if (result.verified) {
                            document.getElementById('leaderboardRankDisplay').insertAdjacentHTML('beforeend',
                                '<div class="leaderboard-result-verified"><span class="lb-verified" aria-hidden="true">✓</span> Signed in with Google</div>');
                        }

                        // And a guest who posted is asked now, when a sign-in can no longer lose the ride
                        if (offers) AccountPanel.offer(offerAfter, account, result.rank === 1 ? AccountPanel.TEXT.postedRecord : AccountPanel.TEXT.posted);

                        if (result.flagged) {
                            document.getElementById('leaderboardFlaggedDisplay').innerHTML =
                                `<div class="leaderboard-result-flagged">⚠ Flagged for review</div>`;
                        } else {
                            document.getElementById('leaderboardFlaggedDisplay').innerHTML = '';
                        }
                    } else {
                        console.error('Failed to submit leaderboard:', result.error);
                        this.showLeaderboardError('Failed to submit: ' + result.error);
                    }
                }).catch(error => {
                    console.error('Leaderboard submission error:', error);
                    this.showLeaderboardError('Error: ' + error.message);
                });
            }
        };

        // Handle enter key
        const keyHandler = (e) => {
            if (e.key === 'Enter' && validName(nameInput.value)) {
                submitHandler();
            }
        };
        nameInput.addEventListener('keypress', keyHandler);

        submitBtn.addEventListener('click', submitHandler);

        // Single shared teardown - the buttons are persistent DOM elements, so
        // every handler must be removed on every exit path or stale handlers
        // (with captured onComplete callbacks) accumulate across legs
        let finished = false;
        const finish = () => {
            if (finished) return;
            finished = true;
            if (unwatch) unwatch();

            overlay.classList.remove('active');
            Modals.close(overlay);
            nameInput.disabled = false;
            submitBtn.disabled = false;
            cancelBtn.disabled = false;

            nameInput.removeEventListener('input', inputHandler);
            nameInput.removeEventListener('keypress', keyHandler);
            submitBtn.removeEventListener('click', submitHandler);
            cancelBtn.removeEventListener('click', cancelHandler);
            closeBtn.removeEventListener('click', closeHandler);
            errorCloseBtn.removeEventListener('click', errorCloseHandler);

            if (onComplete) onComplete();
        };

        // Handle cancel
        const cancelHandler = () => {
            this.leaderboardService.cancelSession();
            finish();
        };
        cancelBtn.addEventListener('click', cancelHandler);

        // Handle close after successful submission
        const closeHandler = () => finish();
        closeBtn.addEventListener('click', closeHandler);

        // Handle error close
        const errorCloseHandler = () => finish();
        errorCloseBtn.addEventListener('click', errorCloseHandler);
    }

    // ================= Menu showcases =================
    // A live 3D backdrop behind the menu: an orbiting camera around the
    // character bikes. Its RAF loop never runs during play.

    riderDisplayOrder() {
        const unlocks = this.tourSystem.characterUnlocks || {};
        return CHARACTERS.slice().sort((a, b) => (unlocks[a.id] || 0) - (unlocks[b.id] || 0));
    }

    // 'lit' | 'dimmed' | 'silhouette' per the progression tiering
    riderTier(characterId) {
        const order = this.riderDisplayOrder();
        const firstLocked = order.find(c => !this.tourSystem.isCharacterUnlocked(c.id));
        if (this.tourSystem.isCharacterUnlocked(characterId)) return 'lit';
        return firstLocked && firstLocked.id === characterId ? 'dimmed' : 'silhouette';
    }

    // The rider page's stage: one stand, and on it the focused rider on their chosen bike in their chosen outfit, drawn
    // from the detailed files alone (the owner, 2026-11-26: the menu never shows a procedural or a light model). A
    // rider's bike is built when the rider is first shown and kept, hidden, while another is shown, so a step back
    // shows it at once and fetches nothing. A bike whose files are not in yet is not drawn: the stand stays empty
    // until they arrive (BikeModels.dress fetches each file once and keeps it for the page)
    startRiderShowcase(focusId) {

        if (!this.showcaseBikes) {
            // Always the evening light of the place they stand in (Garage.backdrop), whatever leg was ridden last
            this.snapAtmosphere(AtmosphereTrack.oneLook({
                timeOfDay: 'sunset', weather: 'clear', weatherIntensity: 0, heightFog: null, shafts: 0, ring: 1
            }), 0);
            this.scene.fog.color.setHex(this.timeConfigs.sunset.fogColor);
            this.scene.fog.density = 0.0018;
            // Start on the bike instead of flying in from the last camera position
            this.showcaseSnap = true;

            this.showcaseBikes = {};
            this.showcaseExtras = [];
            this.showcaseSilhouette = new THREE.MeshBasicMaterial({ color: 0x05070c });
            // Stage far below the world so previews never collide with track geometry
            this.showcaseSpot = new THREE.Vector3(0, -400, 0);

            const platform = new THREE.Mesh(
                new THREE.CylinderGeometry(2.2, 2.4, 0.12, 28),
                new THREE.MeshStandardMaterial({ color: 0x141a26, roughness: 0.4, metalness: 0.6 })
            );
            platform.position.set(this.showcaseSpot.x, this.showcaseSpot.y - 0.06, this.showcaseSpot.z);
            platform.receiveShadow = true;
            this.scene.add(platform);
            this.showcaseExtras.push(platform);

            // Showroom floor: glossy, fading out to the horizon haze so the
            // stage does not end in a hard edge
            const fadeCanvas = document.createElement('canvas');
            fadeCanvas.width = 128;
            fadeCanvas.height = 128;
            const fadeCtx = fadeCanvas.getContext('2d');
            const fade = fadeCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
            fade.addColorStop(0, '#ffffff');
            fade.addColorStop(0.55, '#ffffff');
            fade.addColorStop(1, '#000000');
            fadeCtx.fillStyle = fade;
            fadeCtx.fillRect(0, 0, 128, 128);
            const floor = new THREE.Mesh(
                new THREE.PlaneGeometry(160, 160),
                new THREE.MeshStandardMaterial({
                    color: 0x1b2230,
                    roughness: 0.4,
                    metalness: 0.5,
                    envMapIntensity: 1.2,
                    alphaMap: new THREE.CanvasTexture(fadeCanvas),
                    transparent: true
                })
            );
            floor.rotation.x = -Math.PI / 2;
            floor.position.set(this.showcaseSpot.x, this.showcaseSpot.y - 0.13, this.showcaseSpot.z);
            floor.receiveShadow = true;
            this.scene.add(floor);
            this.showcaseExtras.push(floor);
        }

        this.graphics.fixColorSpaces();

        this.showcaseMode = 'rider';
        this.focusRiderShowcase(focusId);
        this.showcaseTurn = this.showcaseTurn || 0;
        this.showcaseT = 0;
        this.turnShowcaseByHand();
        this.startMenuShowcaseLoop();
        this.raiseGaragePlace();
    }

    // The place the riders stand in on the menu: the ride's own world at Garage.PLACE's start bay (WorldEnvironment), so
    // the menu shows the game as it is now. It loads beside the menu, over the plain stage, and is built a few ms a
    // frame (stepGaragePlace); a place that does not come leaves the plain stage. One that is still loading when a ride
    // starts is dropped (`wanted`)
    async raiseGaragePlace() {
        if (this.garagePlace || this.environment || typeof WorldEnvironment === 'undefined') return;
        // (a few MB, for looks alone: not on a connection that asks to save data)
        if (navigator.connection && navigator.connection.saveData) return;
        const place = this.garagePlace = { env: null, shown: false, still: 0, began: performance.now() };
        const wanted = () => this.garagePlace === place && !this.environment;
        // (the build goes on until it has had its part of the frame)
        let since = performance.now();
        const breathe = () => (performance.now() - since < Garage.BUILD_MS ? null : new Promise(resolve => requestAnimationFrame(() => { since = performance.now(); resolve(); })));
        try {
            const env = await WorldEnvironment.load(this.scene, { id: Garage.PLACE, wanted, breathe });
            if (!env) return;
            place.built = performance.now();
            env.group.visible = false;
            env.guide.dispose();
            if (typeof LegStart !== 'undefined') await LegStart.loadPrevious(env);
            if (!wanted()) return void env.dispose();
            const start = env.startPosition(), [dx, dz] = Garage.STEP;
            place.spot = new THREE.Vector3(start.x + dx, start.y, start.z + dz);
            place.s = env.startS;
            // (the eye it is built round until the menu's camera stands in it)
            place.eye = this.camera.clone();
            place.eye.position.copy(place.spot).add(new THREE.Vector3(0, 1.5, 0));
            // (its plants and stones a few ms a frame, not the first of them at once)
            if (typeof Roadside !== 'undefined') Roadside.bare = env;
            env.onMeshBuilt = root => this.inGaragePlace(() => {
                this.graphics.fixColorSpaces(root);
                this.thinTrees(root);
                if (typeof Effects !== 'undefined') Effects.dress(this, root);
            });
            this.graphics.onAdded = (root) => {
                for (let o = root; o; o = o.parent) if (o === env.group) return env.onMeshBuilt(root);
            };
            place.env = env;
        } catch (error) {
            console.warn('Garage: the place did not load; the plain stage stands:', error);
        }
    }

    // Runs `run` with the menu's place as the world and the bike on the stage as the bike, for the parts of a frame that
    // read them from the game (the effects, the window's budget). The menu itself has no world: a page with one is a ride
    inGaragePlace(run) {
        const { environment, vehicle, camera } = this, place = this.garagePlace;
        this.environment = place ? place.env : environment;
        if (place && place.eye && !place.shown) this.camera = place.eye;
        this.vehicle = (this.showcaseBikes && this.showcaseBikes[this.showcaseFocusId]) || vehicle;
        try {
            return run();
        } finally {
            this.environment = environment;
            this.vehicle = vehicle;
            this.camera = camera;
        }
    }

    // One menu frame of the place: streamed and built round the bike, shown once all of it stands
    stepGaragePlace(dt) {
        const place = this.garagePlace, env = place && place.env;
        if (!env) return;
        env.scenery.setView(place.shown ? this.camera : null);
        env.scenery.stepFades(dt);
        env.update(place.spot, place.s, null, place.shown ? Game.SECTION_BUDGET_MS : Garage.BUILD_MS, dt);
        const streamer = env.streamer;
        const streamed = !(streamer.busy || streamer.loading.size || streamer.loads.size);
        // (the plants and stones beside the road once the land they stand on is there: the nearest, and the rest come in view)
        if (streamed && !place.streamed) place.streamed = performance.now();
        const planting = typeof Roadside !== 'undefined' && Roadside.on && !(place.streamed && performance.now() - place.streamed > Garage.PLANT_MS);
        if (!place.shown && streamed && this.effectLevels) this.inGaragePlace(() => {
            if (planting) Roadside.frame(this);
            if (typeof Streams !== 'undefined') Streams.frame(this);
        });
        place.still = !streamed || (planting && !(Roadside.scatter && Roadside.scatter.whole)) ? 0 : place.still + 1;
        // (all of it stands: its programs are compiled in the background before it is first drawn)
        if (!place.shown && place.still > 3 && !place.compiling) {
            place.compiling = true;
            place.stood = performance.now();
            this.dressGaragePlace();
            const meshes = [];
            env.group.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine) && o.material && o.geometry && o.geometry.attributes.position) meshes.push(o); });
            if (typeof QualityWarm !== 'undefined' && !(this.renderer.capabilities && this.renderer.capabilities.isWebGPU) && this.graphics.sceneTarget) place.warm = new QualityWarm(this, this.shadeNow(), () => { place.warm = null; this.showGaragePlace(); }, performance.now(), QualityWarm.materials(env.group), meshes);
            else this.showGaragePlace();
        }
        if (place.warm) place.warm.step(performance.now());
        if (!place.shown) return;
        this.inGaragePlace(() => {
            // (the level's trees and window, when the ladder moved)
            if (place.window !== this.windowTriangles) this.thinTrees(env.sceneryGroup);
            place.window = this.windowTriangles;
            this.budgetWindow();
            if (this.effectLevels) Effects.frame(this);
        });
    }

    // The place's own evening light, air and distance
    dressGaragePlace() {
        const place = this.garagePlace, env = place.env;
        this.camera.far = WorldEnvironment.FAR_PLANE_M;
        this.camera.updateProjectionMatrix();
        env.applyLandscapeConfig(env.config.look);
        this.snapAtmosphere(AtmosphereTrack.forWorld(env.route.stages, env.route, WorldLooks.fixed(WorldLooks.pick(''), 'sunset', 'clear')), this.atmosphereUnit(place.s), { environment: env });
    }

    // The place takes the stage: the bikes move onto its ground, and the plain stage goes
    showGaragePlace() {
        const place = this.garagePlace, env = place.env;
        this.fadeStage();
        place.shown = true;
        place.spot.y = env.ground.groundY(place.spot.x, place.spot.z, null) ?? place.spot.y;
        this.showcaseSpot.copy(place.spot);
        Object.values(this.showcaseBikes || {}).forEach((v) => {
            v.position.copy(place.spot);
            v.group.position.copy(place.spot);
            this.seatShowcaseBike(v);
        });
        this.showcaseExtras.forEach(o => { o.visible = false; });
        env.group.visible = true;
        this.showcaseSnap = true;
        console.log(`Garage: the place stands after ${Math.round(performance.now() - place.began)} ms (loaded ${Math.round(place.built - place.began)}, built ${Math.round(place.stood - place.began)})`);
    }

    // Both tyres on the place's ground, which falls to its drains: the bike takes the slope along its length
    seatShowcaseBike(v) {
        const place = this.garagePlace;
        if (!place || !place.shown) return;
        const level = v.showcaseLevel = v.showcaseLevel || v.group.quaternion.clone();
        const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(level), axles = v.axles || { front: [0, 0.7, 0.3], rear: [0, -0.7, 0.3] };
        const at = z => place.env.ground.groundY(place.spot.x + ahead.x * z, place.spot.z + ahead.z * z, null) ?? place.spot.y;
        const front = axles.front[1], rear = axles.rear[1], rise = (at(front) - at(rear)) / (front - rear);
        v.group.position.y = at(rear) - rise * rear;
        v.group.quaternion.copy(level).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.atan(rise)));
    }

    // The stage as it stands now, over the canvas and fading out, so that what changes behind the bike comes in softly
    fadeStage() {
        const canvas = this.renderer.domElement, still = document.createElement('canvas'), pen = still.getContext('2d');
        if (!pen || !canvas.parentNode) return;
        // (read in the same task as it is drawn: the canvas does not keep its picture)
        this.graphics.render(this.scene, this.camera);
        still.width = canvas.width;
        still.height = canvas.height;
        pen.drawImage(canvas, 0, 0);
        still.className = 'stage-fade';
        still.setAttribute('aria-hidden', 'true');
        still.addEventListener('animationend', () => still.remove());
        canvas.after(still);
        this.stageFade = still;
    }

    endGaragePlace() {
        if (this.stageFade) this.stageFade.remove();
        this.stageFade = null;
        const place = this.garagePlace;
        this.garagePlace = null;
        if (!place || !place.env) return;
        if (place.warm) place.warm.drop();
        this.graphics.onAdded = null;
        // (nothing keeps the world once it is freed)
        if (typeof Roadside !== 'undefined' && Roadside.bare === place.env) Roadside.bare = null;
        if (typeof Streams !== 'undefined') Streams.clear(this);
        place.env.dispose();
        this.camera.far = 5000;
        this.camera.updateProjectionMatrix();
    }

    // A drag on the stage turns the bike, from any side; let go, it stays there and sways on
    turnShowcaseByHand() {
        const stage = document.querySelector('.home-stage');
        if (!stage || stage.dataset.turns) return;
        stage.dataset.turns = 'on';
        let from = null;
        stage.addEventListener('pointerdown', (event) => {
            from = event.clientX;
            if (stage.setPointerCapture) stage.setPointerCapture(event.pointerId);
        });
        stage.addEventListener('pointermove', (event) => {
            if (from === null) return;
            this.showcaseTurn += (event.clientX - from) * Game.SHOWCASE_DRAG;
            from = event.clientX;
        });
        const end = () => { from = null; };
        stage.addEventListener('pointerup', end);
        stage.addEventListener('pointercancel', end);
    }

    // The angle the camera stands at round the bike: a slow sway about the view with the valley behind, and the drag's
    // turn; a reveal swings in from the side
    showcaseAngle() {
        const rest = typeof Garage !== 'undefined' ? Garage : { ANGLE: 0, SWAY: 0.5, SWAY_S: 26 };
        const swing = this.showcaseLitAt ? Math.exp(-Math.max(0, performance.now() - this.showcaseLitAt) / 700) * 1.5 : 0;
        return rest.ANGLE + this.showcaseTurn + Math.sin((this.showcaseT || 0) * 2 * Math.PI / rest.SWAY_S) * rest.SWAY - swing;
    }

    // A bike just won (Garage.reveal): a dark shape on the stage first, then lit as the camera swings round it. Its files
    // may still be on their way: the dark starts when they are in
    revealShowcase(id) {
        this.focusRiderShowcase(id);
        this.changeShowcaseBike(id);
        const v = this.showcaseBikes && this.showcaseBikes[id];
        if (!v) return;
        const begin = () => {
            if (!this.showcaseBikes || this.showcaseBikes[id] !== v) return;
            const lit = new Map();
            v.group.traverse((o) => {
                if (!o.isMesh || o.userData.contactShadow) return;
                lit.set(o, o.material);
                o.material = this.showcaseSilhouette;
            });
            document.body.classList.remove('reveal-lit');
            this.showcaseLitAt = performance.now() + Garage.DARK_MS;
            setTimeout(() => {
                lit.forEach((material, o) => { o.material = material; });
                // (a player quicker than the light is on the next bike, or in the garage, already)
                if (this.showcaseBikes && this.showcaseBikes[id] === v && this.showcaseFocusId === id && document.body.classList.contains('home-reveal')) document.body.classList.add('reveal-lit');
            }, Garage.DARK_MS);
        };
        if (v.modelled) {
            begin();
            return;
        }
        const onModel = v.onModel;
        v.onModel = () => {
            if (onModel) onModel();
            v.onModel = onModel;
            begin();
        };
    }

    // Shows one rider on the stand: builds their bike the first time, and hides every other rider's
    focusRiderShowcase(focusId) {
        this.showcaseFocusId = focusId;
        if (!this.showcaseBikes) return;
        if (!this.showcaseBikes[focusId]) {
            const c = CHARACTERS.find(character => character.id === focusId);
            if (c) this.buildShowcaseBike(c);
        }
        this.showShowcaseBikes();
    }

    // Only the focused rider is drawn, and only once their bike wears its detailed files
    showShowcaseBikes() {
        Object.entries(this.showcaseBikes || {}).forEach(([id, v]) => {
            v.group.visible = id === this.showcaseFocusId && !!v.modelled && !v.far;
        });
    }

    // The bike the selected rider rides: their pick on the rider select
    selectedBike() {
        if (!this.selectedCharacter || !this.tourSystem.getSelectedBike) return null;
        return this.tourSystem.getSelectedBike(this.selectedCharacter.id);
    }

    // What the selected rider wears: their pick, by outfit id
    selectedOutfit() {
        if (!this.selectedCharacter || !this.tourSystem.getSelectedOutfit) return null;
        return this.tourSystem.getSelectedOutfit(this.selectedCharacter.id);
    }

    // One character's bike on the rider page's stand: their chosen bike in their chosen outfit, dressed in its detailed
    // files (fetched now if they are not in), hidden until it wears them, and shaded by the rider's unlock tier
    buildShowcaseBike(c) {
        const bikeId = this.tourSystem.getSelectedBike ? this.tourSystem.getSelectedBike(c.id) : null;
        const outfit = this.tourSystem.getSelectedOutfit ? this.tourSystem.getSelectedOutfit(c.id) : null;
        const v = new Vehicle(this.scene, null, c, bikeId, { model: false, outfit });
        v.position.copy(this.showcaseSpot);
        v.yawAngle = typeof Garage !== 'undefined' ? Garage.YAW : 0;
        v.updateMesh();
        this.seatShowcaseBike(v);
        v.group.visible = false;
        if (typeof Garage !== 'undefined') Garage.footing(v);

        // Run when the detailed model takes over from the procedural one, so it works from each material's lit colour
        // and gives the same result however often it runs.
        const tier = this.riderTier(c.id);
        const silhouetteMaterial = this.showcaseSilhouette;
        const shade = () => {
            if (tier === 'dimmed') {
                const palette = new Set(Object.values(v.palette || {}));
                const uses = new Set();
                v.group.traverse(o => { if (o.isMesh && o.material) uses.add(o.material); });
                uses.forEach((material) => {
                    if (material.color) {
                        if (!material.userData.lit) material.userData.lit = material.color.clone();
                        // Its palette finishes take the dark end, the rest the light end, so the shape still reads
                        material.color.copy(material.userData.lit).multiplyScalar(palette.has(material) ? 0.03 : 0.12);
                    }
                    if (material.emissiveIntensity !== undefined) material.emissiveIntensity = 0;
                });
            } else if (tier === 'silhouette') {
                v.group.traverse(o => {
                    if (o.isMesh && o.material !== silhouetteMaterial && !o.userData.contactShadow) {
                        if (o.material && o.material.dispose) o.material.dispose();
                        o.material = silhouetteMaterial;
                    }
                });
            }
        };
        v.onModel = () => {
            shade();
            this.showShowcaseBikes();
        };
        this.showcaseBikes[c.id] = v;
        // (the swap calls onModel, at once when the files are in, else when they arrive)
        if (typeof BikeModels !== 'undefined') BikeModels.dress(v);
        return v;
    }

    // The rider select's bike or outfit picker moved: that character's bike is built again as now chosen, and what the
    // old one held is freed
    changeShowcaseBike(characterId) {
        const old = this.showcaseBikes && this.showcaseBikes[characterId];
        if (!old) return;
        const c = CHARACTERS.find(character => character.id === characterId);
        this.scene.remove(old.group);
        old.onModel = null;
        delete this.showcaseBikes[characterId];
        this.buildShowcaseBike(c);
        // What the old bike held is freed, but for what a bike still on the stage wears (the silhouette, a part
        // shared between bikes): a bike stepped through on the menu leaves nothing on the GPU
        const kept = new Set([this.showcaseSilhouette]);
        Object.values(this.showcaseBikes).forEach(v => v.group.traverse((o) => {
            if (o.geometry) kept.add(o.geometry);
            (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m && kept.add(m));
        }));
        old.group.traverse((o) => {
            if (o.geometry && !kept.has(o.geometry)) o.geometry.dispose();
            (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
                if (m && !kept.has(m) && m.dispose) m.dispose();
            });
        });
        this.showShowcaseBikes();
    }

    endRiderShowcase() {
        // The ride's own shadow box and offsets again
        if (this.showcaseShadow) {
            Object.assign(this.directionalLight.shadow, this.showcaseShadow);
            this.showcaseShadow = null;
            this.applyShadowBox({ shadowSpan: this.appliedShadowSpan || 120 });
        }
        // The fill shines from where the ride puts it (setupLighting), not from the stage
        if (this.fillLight && this.showcaseBikes) {
            this.fillLight.position.set(-50, 30, 0);
            this.fillLight.target.position.set(0, 0, 0);
            this.fillLight.target.updateMatrixWorld();
        }
        if (this.showcaseBikes) {
            Object.values(this.showcaseBikes).forEach(v => {
                this.scene.remove(v.group);
                this.disposeObject(v.group);
            });
            this.showcaseBikes = null;
        }
        if (this.showcaseExtras) {
            this.showcaseExtras.forEach(o => {
                this.scene.remove(o);
                this.disposeObject(o);
            });
            this.showcaseExtras = null;
        }
    }

    endMenuShowcase() {
        this.showcaseMode = null;
        // The ride's camera draws the whole window again
        if (this.camera) this.camera.clearViewOffset();
        this.homeView = null;
        this.endGaragePlace();
        if (this.menuShowcaseRAF) {
            cancelAnimationFrame(this.menuShowcaseRAF);
            this.menuShowcaseRAF = null;
        }
        this.endRiderShowcase();
    }

    startMenuShowcaseLoop() {
        if (this.menuShowcaseRAF) return; // Already running
        this.lastShowcaseTime = performance.now();
        const loop = () => {
            if (!this.showcaseMode) { this.menuShowcaseRAF = null; return; }
            this.menuShowcaseRAF = requestAnimationFrame(loop);

            const now = performance.now();
            const dt = Math.min((now - this.lastShowcaseTime) / 1000, 0.05);
            this.lastShowcaseTime = now;

            // The menu's stage box (HomeStage): the rider is drawn in it, beside the choices; no box in view, no frame
            const fov = Game.SHOWCASE_FOV;
            const view = this.frameHomeStage(dt, fov);
            if (!view) return;
            this.stepGaragePlace(dt);
            if (this.showcaseMode === 'rider' && this.showcaseBikes) {
                // A slow turn round the focused bike, as far off as the box needs for the whole bike
                this.showcaseT += dt;
                const angle = this.showcaseAngle();
                const target = this.showcaseSpot;
                const r = view.distance;
                const camX = target.x + Math.cos(angle) * r;
                const camZ = target.z + Math.sin(angle) * r;
                // Ease toward the orbit point so focus changes glide across
                this.camera.position.lerp(new THREE.Vector3(camX, target.y + 0.55 + r * 0.14, camZ), this.showcaseSnap ? 1 : Math.min(1, dt * 4));
                this.showcaseSnap = false;
                this.lightShowcase(target, this.camera.position);
                this.camera.up.set(0, 1, 0);
                this.camera.lookAt(target.x, target.y + 0.7, target.z);
            }

            this.graphics.update(dt);
            this.graphics.render(this.scene, this.camera);
        };
        this.menuShowcaseRAF = requestAnimationFrame(loop);
    }

    // The rider stage's light, set from where the camera is: the sun is the key, high on one side, and its shadow
    // frustum follows the stage; the fill comes low from the camera's side, away from the sun, so the shade side keeps
    // its shape; the rim comes from behind the bike, against the camera, and draws its outline off the dark floor.
    // One flat key showed no shape (the critic panel, bike15). The ride sets the fill and the rim again (setTimeOfDay)
    lightShowcase(target, eye) {
        const placed = !!(this.garagePlace && this.garagePlace.shown);
        const lights = placed ? Game.PLACE_LIGHT : Game.SHOWCASE_LIGHT;
        const sunAt = Game.SHOWCASE_SUN;
        // The sun's shadow box closes round the bike: at the ride's size a texel is a hand wide, and with the ride's offset
        // the shadow starts away from the tyre
        const shadow = this.directionalLight.shadow, near = placed ? Game.PLACE_SHADOW : Game.SHOWCASE_SHADOW;
        if (shadow.camera.right !== near.half) {
            Object.assign(shadow.camera, { left: -near.half, right: near.half, top: near.half, bottom: -near.half });
            shadow.camera.updateProjectionMatrix();
            this.showcaseShadow = this.showcaseShadow || { bias: shadow.bias, normalBias: shadow.normalBias };
            shadow.bias = near.bias;
            shadow.normalBias = near.normalBias;
        }
        this.directionalLight.position.set(target.x + sunAt.x, target.y + sunAt.y, target.z + sunAt.z);
        this.directionalLight.target.position.copy(target);
        this.directionalLight.target.updateMatrixWorld();
        const back = new THREE.Vector3(target.x - eye.x, 0, target.z - eye.z);
        if (back.lengthSq() < 1e-6) back.set(0, 0, 1);
        back.normalize();
        // (the camera's side, turned a quarter away from the sun's)
        const sun = new THREE.Vector3(sunAt.x, 0, sunAt.z).normalize();
        const turn = back.x * sun.z - back.z * sun.x > 0 ? 1 : -1;
        const fill = new THREE.Vector3(-back.x, 0, -back.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn * Math.PI / 4);
        const aim = (light, at, intensity) => {
            if (!light) return;
            light.position.copy(at);
            light.target.position.copy(target);
            light.target.updateMatrixWorld();
            light.intensity = intensity;
        };
        // (its colour is the evening's own while a ride shows it: the sky away from the sun, near white)
        if (this.fillLight) this.fillLight.color.setHex(lights.sky);
        aim(this.fillLight, new THREE.Vector3(target.x + fill.x * 30, target.y + 20, target.z + fill.z * 30), lights.fill);
        aim(this.rimLight, new THREE.Vector3(target.x + back.x * 22, target.y + 40, target.z + back.z * 22), lights.rim);
    }

    // Frames the showcase in the menu's stage box (HomeStage.frame): the camera's view is shifted so the box's centre
    // is the view's centre, eased so a layout change (the map opening beside the rider) glides. Returns the view
    // ({ distance }), or null when the box is too small to draw in
    frameHomeStage(dt, fov) {
        const width = window.innerWidth, height = window.innerHeight;
        const box = typeof HomeStage !== 'undefined' ? HomeStage.box(document) : null;
        const want = box ? HomeStage.frame(box, { w: width, h: height }, fov) : { offsetX: 0, offsetY: 0, distance: 4.2, shown: true };
        if (!want.shown) return null;
        const view = this.homeView;
        const k = !view || this.showcaseSnap ? 1 : Math.min(1, dt * 6);
        this.homeView = view ? {
            offsetX: view.offsetX + (want.offsetX - view.offsetX) * k,
            offsetY: view.offsetY + (want.offsetY - view.offsetY) * k,
            distance: view.distance + (want.distance - view.distance) * k
        } : { ...want };
        this.camera.fov = fov;
        this.camera.setViewOffset(width, height, this.homeView.offsetX, this.homeView.offsetY, width, height);
        return this.homeView;
    }

    showLeaderboardError(message) {
        const entryForm = document.getElementById('leaderboardEntryForm');
        const resultDiv = document.getElementById('leaderboardResult');
        const errorDiv = document.getElementById('leaderboardError');
        const errorMessage = document.getElementById('leaderboardErrorMessage');

        entryForm.style.display = 'none';
        resultDiv.style.display = 'none';
        errorDiv.style.display = 'block';
        errorMessage.textContent = message;
    }

    updateRacePosition() {
        if (!this.traffic || !this.traffic.motorcycles || !this.vehicle || !this.environment || !this.environment.route) return;

        // Cache the elements; skip all the work if the UI doesn't include them
        if (this.racePositionElements === undefined) {
            this.racePositionElements = {
                position: document.getElementById('position'),
                suffix: document.querySelector('.position-suffix'),
                total: document.getElementById('totalRacers')
            };
            if (!this.racePositionElements.position && !this.racePositionElements.suffix && !this.racePositionElements.total) {
                this.racePositionElements = null;
            }
        }
        if (!this.racePositionElements) return;

        const playerSegment = Math.floor(this.environment.route.toUnits(this.vehicle.routeS || 0));
        const playerProgress = this.vehicle.segmentProgress || 0;
        const totalSegments = this.environment.route.unitCount;
        const playerTotalProgress = playerSegment + playerProgress;
        
        let position = 1;
        
        this.traffic.motorcycles.forEach(bike => {
            if (bike.currentSegment !== undefined && bike.currentSegment !== null) {
                const bikeSegment = Math.floor(bike.currentSegment);
                const bikeProgress = bike.segmentProgress || 0;
                const bikeTotalProgress = bikeSegment + bikeProgress;
                
                // Handle wrap-around for looping track
                let progressDiff = bikeTotalProgress - playerTotalProgress;
                if (progressDiff > totalSegments / 2) {
                    progressDiff -= totalSegments;
                } else if (progressDiff < -totalSegments / 2) {
                    progressDiff += totalSegments;
                }
                
                if (progressDiff > 0) {
                    position++;
                }
            }
        });
        
        if (position !== this.lastDisplayedPosition) {
            this.lastDisplayedPosition = position;
            const suffix = position === 1 ? 'st' : position === 2 ? 'nd' : position === 3 ? 'rd' : 'th';
            if (this.racePositionElements.position) {
                this.racePositionElements.position.textContent = position;
            }
            if (this.racePositionElements.suffix) {
                this.racePositionElements.suffix.textContent = suffix;
            }
            if (this.racePositionElements.total) {
                this.racePositionElements.total.textContent = this.traffic.motorcycles.length + 1;
            }
        }
    }
    
    animate() {
        this.animationFrameId = requestAnimationFrame(() => this.animate());

        // FPS calculation
        this.frameCount++;
        const now = performance.now();
        if (now - this.lastTime >= 1000) {
            this.fps = this.frameCount;
            this.frameCount = 0;
            this.lastTime = now;
            if (this.hud) this.hud.setFps(this.fps);
        }
        // The graphics level reads every frame's time (Game.adaptResolution)
        if (this.qualityWarm) this.qualityWarm.step(now);
        this.adaptResolution(now);

        // Get actual frame time and accumulate for fixed timestep
        const rawDeltaTime = Math.min(this.clock.getDelta(), 0.05); // Cap at 50ms
        // (a big jump runs slow, and the race clock with it: JumpCine)
        // (and a crash the same: CrashCine. Its physics goes in finer steps then, or the loose rider would move nine times a second)
        const film = this.paused ? null : this.crashCine || this.jumpCine, pace = film ? film.rate : 1;
        this.fixedTimeStep = this.crashCine && !this.paused ? Math.max(0.12, pace) / 60 : 1 / 60;
        this.accumulatedTime += rawDeltaTime * pace;
        if (pace < 1 && !this.finished) this.startTime += rawDeltaTime * (1 - pace) * 1000;
        this.accumulatedTime = Math.min(this.accumulatedTime, this.maxAccumulatedTime); // Prevent spiral of death

        // Check for pause toggle
        // The confirm box owns the pause while it is open: only its answer resumes the ride
        if (this.input.checkPause() && !this.worldConfirm) {
            if (this.paused) this.resumeRace();
            else this.pauseRace();
        }

        if (this.mouseLook) this.mouseLook.want(this.mouseWanted());

        // Skip all game logic if paused, but continue rendering
        if (this.paused) {
            this.soundManager.stopEngineSound();
            // (photo mode: its own camera round the bike, js/world/photo.js)
            if (this.photo) this.photo.apply(this.camera);
            // (the free-fly camera of debug mode, and the world streamed round it: Game.stepFreeFly)
            if (this.freeFly) this.stepFreeFly(rawDeltaTime);
            // (the replay of a crash or a jump, js/replay.js: Game.stepReplay)
            if (this.replay) this.stepReplay(rawDeltaTime);
            this.graphics.render(this.scene, this.camera);
            if (this.replay) this.drawnReplay();
            return;
        }

        // The stop scene (StopScene) moves the bikes and the camera itself: no physics, no input, the land streamed
        // round the player's bike
        if (this.stopScene) {
            this.stepStopScene(rawDeltaTime);
            // (the crew comes in from wherever it was: what the distance cull hid round it is shown again)
            this.updatePerformanceCulling();
            this.watchWindow(rawDeltaTime);
            if (this.environment && this.environment.isWorld) this.environment.update(this.vehicle.position, this.stopScene.stop.s, null, Game.SECTION_BUDGET_MS, rawDeltaTime);
            this.stepWeather(rawDeltaTime);
            this.stepSceneryView(rawDeltaTime);
            this.graphics.render(this.scene, this.camera);
            return;
        }

        this.watchTuning();

        // A world ride eases the steer keys (SteerEase); with no physics object the keys keep their own smoothing
        const world = this.vehicle && this.vehicle.worldPhysics;
        const steeringInput = this.input.getSteeringInput(world ? world.steerKeys : null);
        const throttleInput = this.input.getThrottleInput();
        const brakeInput = this.input.getBrakeInput();
        const wheelieInput = this.input.getWheelieInput();
        if (this.input.pad && this.vehicle) {
            const { crashed, isJumping: jumping, runoff, speed } = this.vehicle;
            this.input.pad.feel({ crashed: !!crashed, jumping: !!jumping, rough: runoff ? Math.min(1, speed / 15) : 0 });
        }
        if (!Number.isFinite(this.firstInputAt) && (steeringInput || throttleInput || brakeInput || wheelieInput)) {
            this.firstInputAt = this.raceElapsed();
        }

        // Handle one-shot input actions once per frame (not per physics step)

        // Check for menu return. A world ride asks first and goes on until the answer is yes.
        if (this.input.checkMenuReturn()) {
            if (!this.finished) {
                this.confirmWorldLeave(Game.WORLD_MENU_ASK, () => this.returnToMenu());
            } else {
                // Remove finish banner if it exists
                const finishBanner = document.getElementById('finishBanner');
                if (finishBanner) {
                    Modals.close(finishBanner);
                }

                // Disable menu keys when menu is closed
                if (this.input) {
                    this.input.setMenuActive(false);
                }

                this.returnToMenu();
                // The page goes to the menu - stop this frame
                return;
            }
        }

        // Check for reset
        if (this.input.checkReset()) this.confirmWorldLeave(this.worldRestartAsk(), () => this.restartLeg());

        // Check for sound toggle
        if (this.input.checkSoundToggle()) {
            this.soundManager.toggleSound();
        }

        // Check for checkpoint restart (the restart in place)
        if (this.input.checkCheckpointRestart()) this.restartFromCheckpoint();
        
        // Check for camera mode switch
        if (this.input.checkCameraSwitch()) this.toggleCameraView();

        // Run physics in fixed timesteps - ensures consistent movement
        // regardless of variable frame timing
        // The simulated time this frame steps, which the world's streamer measures its disposal grace on
        let simulatedThisFrame = 0;
        // (traffic is drawn between its steps, as the bike is: each step reads the steps' poses, Traffic.drawn)
        if (this.traffic && this.traffic.stepped) this.traffic.stepped();
        while (this.accumulatedTime >= this.fixedTimeStep) {
            const deltaTime = this.fixedTimeStep; // Always 16.67ms
            simulatedThisFrame += deltaTime;

        // Check for crash (before updating vehicle)
        const wasCrashed = this.vehicle.crashed;

        // While the land under the bike has no data (Game.watchLand), the bike is held where it stands: the ground there
        // would be the far grid's, which the land may come back above
        const held = this.landHeld ? (this.landHoldAt || (this.landHoldAt = new THREE.Vector3())).copy(this.vehicle.position) : null;
         // (the drone out: the bike stands with its brake on while the rider flies, Game.stepDrone)
         const parked = held || this.drone || this.foot;
         const told = { steer: parked ? 0 : steeringInput, throttle: parked ? 0 : throttleInput, brake: parked ? 1 : brakeInput, wheelie: parked ? 0 : wheelieInput };
         // (the easy rider mode)
         if (!parked && typeof RiderGuard !== 'undefined') (this.riderGuard || (this.riderGuard = new RiderGuard())).step(this.vehicle, told, deltaTime);
         const tested = this.leanTest && !parked && !this.finished && this.worldRun;
         if (tested) this.leanTest.before(this.vehicle);
         else this.vehicle.saveLean = Vehicle.SAVE_LEAN;
         if (typeof LeanLine !== 'undefined') LeanLine.before(this.vehicle, !!tested);
         this.vehicle.update(deltaTime, told.steer, told.throttle, told.brake, told.wheelie);
         if (tested) {
             this.leanTest.after(this.vehicle, deltaTime);
             LeanTestPanel.show(this.leanTest, () => this.openLeanTest());
         }
         this.watchStuck(deltaTime, throttleInput, brakeInput, !parked);
        if (held) {
            this.vehicle.position.copy(held);
            this.vehicle.speed = 0;
        }

         // Play crash sound if we just crashed (but not if finished)
        if (!wasCrashed && this.vehicle.crashed && !this.finished) {
            this.soundManager.playCrashSound();
            // A world crash says what caused it
            this.showCrashNotification(this.vehicle.crashCause || undefined);
        }

        this.sayBrush();
        this.sayFoot();

        this.updateWorldCrash(deltaTime);
        this.stepWreck(deltaTime);
        if (this.looseParts) this.looseParts.step(deltaTime);
        if (this.runIn) this.stepRunIn(deltaTime);

        // Show wheelie help when over halfway round the course
        if (!this.hasShownWheelieHelp && !this.vehicle.crashed && !this.finished) {
            if (this.checkpointsPassed >= Math.ceil(this.gateTotal() / 2)) { // Over halfway round the course
                this.showWheelieHelpNotification();
                this.hasShownWheelieHelp = true;
            }
        }

        // Check for checkpoint passes and jump scoring
        if (!this.vehicle.crashed && !this.finished) {
            if (this.freeRoam) this.updateFreeRoam(deltaTime);
            else this.updateWorldRun(deltaTime);
            this.updateRoadworks();
            this.checkJumpScoring();
            this.checkSpeedStreak(deltaTime);
            this.checkNearMisses();
        }

        // (the last station is the finish: WorldRun, updateWorldRun)
        this.stepGhost();

        // Check if vehicle is in roadworks zone
        let inRoadworksZone = false;
        if (this.environment.roadworksZones) {
            let currentSegment = 0;
            const vehicleSegment = this.environment.route.toUnits(this.vehicle.routeS || 0);
            if (vehicleSegment < this.environment.route.unitCount) {
                currentSegment = vehicleSegment;
            }
            for (const zone of this.environment.roadworksZones) {
                if (currentSegment >= zone.startSegment && currentSegment <= zone.endSegment) {
                    inRoadworksZone = true;
                    break;
                }
            }
        }

        // Update traffic
        if (this.traffic) {
            this.traffic.lightLevel = this.headlightStrength || 0;
            const collision = this.traffic.update(deltaTime, this.vehicle.position, Math.floor(this.environment.route.toUnits(this.vehicle.routeS || 0)), this.vehicle);
            // A rider of a world's crew touched (Traffic.contact): a crash says whom the player rode into (the crash
            // was set after vehicle.update(), as the car's below), a bump says who was bumped
            const touched = collision && collision.rider;
            for (const clip of this.traffic.clips || []) this.clipMirror(clip);
            if (touched && touched.kind === 'crash' && !this.finished) {
                this.soundManager.playCrashSound();
                this.showCrashNotification(this.vehicle.crashCause || undefined);
                this.beginWreck();
            } else if (touched && touched.kind === 'bump' && !this.finished) {
                showCallout(`Bumped ${touched.name}`, 'warn', Game.CALLOUT_MS.bump);
            }
            // The roadworks leave one corridor for both directions, so a car
            // on its detour (which starts before the zone and ends after it)
            // cannot be avoided: no crash against it
            const carOnDetour = collision && collision.car && collision.car.inDetour;
            if (collision && collision.hit && !this.vehicle.crashed && !inRoadworksZone && !carOnDetour) {
                this.vehicle.crashed = true;
                this.vehicle.crashWhy = 'car';
                this.vehicle.crashAngle = this.vehicle.leanAngle || 0.5;
                // The crash was set after vehicle.update(), so the generic
                // "just crashed" check above never sees this one. (Not after
                // the finish: the results banner must stay in charge.)
                if (!this.finished) {
                    this.soundManager.playCrashSound();
                    this.showCrashNotification('You hit a car');
                } else {
                    this.showCollisionWarning();
                }
                
                // Calculate impact direction based on car position
                const car = collision.car;
                // The rider who comes off stops against the car, not in it (Vehicle.stepRiderFall)
                if (car && car.carGroup) this.vehicle.blockRider(car.carGroup.position.x, car.carGroup.position.z, 1.1);
                // And meets it as it comes: its middle toward the bike, and its own way (Vehicle.riderCrash)
                if (car && car.carGroup) {
                    const way = car.carGroup.rotation.y, pace = car.currentSpeed || 0;
                    this.vehicle.hitFrom(this.vehicle.position.x - car.carGroup.position.x, this.vehicle.position.z - car.carGroup.position.z, Math.sin(way) * pace, Math.cos(way) * pace);
                }
                if (car && car.carGroup) {
                    const impactDir = new THREE.Vector3(
                        this.vehicle.position.x - car.carGroup.position.x,
                        0,
                        this.vehicle.position.z - car.carGroup.position.z
                    ).normalize();
                    
                    // Combine vehicle and car speeds for impact force
                    const relativeSpeed = this.vehicle.speed + car.currentSpeed * 0.5;
                    const impactForce = Math.min(relativeSpeed * 0.3, 8);
                    
                    this.vehicle.velocity = impactDir.multiplyScalar(impactForce);
                    this.vehicle.velocity.y = 4; // Upward force from impact
                } else {
                    // Fallback if car data not available
                    const impactForce = Math.min(this.vehicle.speed * 0.3, 6);
                    this.vehicle.velocity = new THREE.Vector3(
                        Math.random() - 0.5,
                        2,
                        Math.random() - 0.5
                    ).normalize().multiplyScalar(impactForce);
                }
                
                console.log('CRASHED! Hit a car at', (this.vehicle.speed * 2.237).toFixed(1) + ' mph');

                // Spawn collision sparks at impact point
                if (this.particles && car && car.carGroup && !this.environment.isWorld) {
                    const impactPoint = this.vehicle.position.clone();
                    const impactDir = new THREE.Vector3(
                        car.carGroup.position.x - this.vehicle.position.x,
                        0,
                        car.carGroup.position.z - this.vehicle.position.z
                    );
                    const sparkIntensity = Math.min(this.vehicle.speed / 40, 1.5);
                    this.particles.createCollisionSparks(impactPoint, impactDir, sparkIntensity);
                }
                this.vehicle.hitVehicle = car;
                this.beginWreck();
            }
        }
        
            // Consume fixed timestep from accumulated time
            this.accumulatedTime -= this.fixedTimeStep;
        } // End of fixed timestep physics loop

        // PER-FRAME UPDATES: everything below runs once per rendered frame

        // Place the bike mesh between physics states for smooth motion at any
        // frame rate (frames otherwise alternate 1/2 physics steps and judder)
        this.vehicle.applyRenderInterpolation(this.accumulatedTime / this.fixedTimeStep);
        if (this.traffic && this.traffic.drawn) this.traffic.drawn(this.accumulatedTime / this.fixedTimeStep);

        // The gearbox of the sound and the HUD, then the sound of this frame
        this.updateGearbox(rawDeltaTime, throttleInput, brakeInput);
        this.soundManager.update(this.soundFrame(rawDeltaTime, throttleInput, brakeInput));

        this.updateRacePosition();
        this.updateCamera(rawDeltaTime);
        this.stepMouseLook(rawDeltaTime);
        this.stepJumpCine(rawDeltaTime);
        this.stepCrashCine(rawDeltaTime);
        this.showCinema();
        if (this.slideMarks) this.slideMarks.update(simulatedThisFrame, this.vehicle, this.wreck);
        // (the drone's camera, over the chase camera's, while it is out; the spot that hides it)
        this.stepDrone(rawDeltaTime);
        this.stepFoot(rawDeltaTime);
        this.updateUI();

        // A world streams by place round the bike, and guides the rider
        if (this.environment && this.vehicle) {
            // (the ride distance it streams by is the accepted progress, not the raw projection; free roam has none, and
            // streams by the nearest place on the ride as well as round the bike: Game.worldStreamS)
            // (round the drone while it is out: its camera may be on it, 300 m away)
            const drone = this.drone || this.foot;
            this.watchWindow(rawDeltaTime);
            this.environment.update(drone ? drone.streamAt : this.vehicle.position, drone ? drone.streamS() : this.worldStreamS(), this.worldGuideState(rawDeltaTime), Game.SECTION_BUDGET_MS, simulatedThisFrame);
            // (the held view at the leg's end, planned in slices before the line)
            this.prepareEndShot();
            // (the old forts at the top of leg 3's hidden track, js/world/forts.js)
            if (this.forts) this.forts.update(drone ? drone.streamAt : this.vehicle.position);
            if (this.sights) this.sights.update(drone ? drone.streamAt : this.vehicle.position);
            if (typeof Stands !== 'undefined') Stands.follow(drone ? drone.streamAt : this.vehicle.position);
            if (this.farmyard) this.farmyard.update(drone ? drone.streamAt : this.vehicle.position);
            if (this.cableCars && this.cableCars.env === this.environment) this.cableCars.update(rawDeltaTime, this.camera, this.renderer.domElement.height);
            this.updateTubeAdaptation(simulatedThisFrame);
            this.watchLand();
            // (watchLand can end the ride a task later; the world is still here this frame)
            const marmots = this.environment && this.environment.marmots;
            if (marmots) {
                const at = this.marmotBike || (this.marmotBike = {});
                at.x = this.vehicle.position.x; at.z = this.vehicle.position.z; at.s = this.worldStreamS();
                marmots.update(simulatedThisFrame, at, this.vehicle.speed, this.camera.position, this.soundManager);
            }
            const herds = this.environment && this.environment.herds;
            if (herds) herds.update(simulatedThisFrame, this.vehicle.position, this.camera.position, this.soundManager);
            const towns = this.environment && this.environment.farTowns;
            if (towns) towns.update(this.camera.position);
            const woods = this.environment && this.environment.farWoods;
            if (woods) woods.update(this.camera.position);
            const lines = this.environment && this.environment.farLines;
            if (lines) lines.update(this.camera.position, 2 * Math.tan(this.camera.fov * Math.PI / 360) / this.renderer.domElement.height);
        }

        // Distance-cull far scenery (throttled internally)
        this.updatePerformanceCulling();

        // Update particle system and spawn particles based on vehicle state
        // Update weather system
        this.stepWeather(rawDeltaTime);

        if (this.particles && !this.vehicle.crashed) {
            this.particles.update(rawDeltaTime);

            // Track brake duration
            if (brakeInput > 0.3) {
                this.brakeHeldTime += rawDeltaTime;
            } else {
                this.brakeHeldTime = 0;
            }

            // Tire smoke on braking/drifting - only after holding brake for 0.4 seconds. A wet tyre does not smoke: it lets
            // go (Vehicle.wetFront)
            if (brakeInput > 0.3 && !(this.vehicle.weatherGrip && this.vehicle.weatherGrip() < 1) && this.vehicle.speed > 30 && this.brakeHeldTime > 0.4) {
                const smokeIntensity = brakeInput * Math.min(this.vehicle.speed / 50, 1.0);
                // Spawn from rear wheel position
                // (0.7 behind the bike along its heading, not along world Z)
                const rearWheelPos = this.vehicle.position.clone();
                rearWheelPos.x -= Math.sin(this.vehicle.yawAngle) * 0.7;
                rearWheelPos.z -= Math.cos(this.vehicle.yawAngle) * 0.7;
                this.particles.createTireSmoke(rearWheelPos, this.vehicle.velocity, smokeIntensity);
            }

            // Roost from the rear wheel in a power slide (Vehicle.slideAngle), a puff every 0.12 s at most
            const slide = Math.abs(this.vehicle.slideAngle || 0);
            this.roostS = slide > 0.1 ? (this.roostS || 0) + rawDeltaTime : 0;
            if (this.roostS >= 0.12) {
                this.roostS = 0;
                const rear = this.vehicle.position.clone();
                const heading = this.vehicle.yawAngle + this.vehicle.slideAngle;
                rear.x -= Math.sin(heading) * 0.7;
                rear.z -= Math.cos(heading) * 0.7;
                this.particles.createDustCloud(rear, Math.min(1, 0.4 + slide));
            }

            // Dust from the wheels at pace on a world's land (no slide needed), a small puff every landDustS
            const landPhysics = this.vehicle.worldPhysics;
            const dusty = landPhysics && this.vehicle.runoff && !this.vehicle.isJumping && slide <= 0.1 && this.vehicle.speed >= landPhysics.landDustSpeed;
            this.landDustS = dusty ? (this.landDustS || 0) + rawDeltaTime : 0;
            if (dusty && this.landDustS >= landPhysics.landDustS) {
                this.landDustS = 0;
                const rear = this.vehicle.position.clone();
                rear.x -= Math.sin(this.vehicle.yawAngle) * 0.7;
                rear.z -= Math.cos(this.vehicle.yawAngle) * 0.7;
                this.particles.createDustCloud(rear, Math.min(0.6, 0.15 + this.vehicle.speed / 40));
            }

            // Brief oily smoke puffs when accelerating hard at very high speed
            // Only when: full throttle, speed is increasing, and at near-max speed
            const isAccelerating = throttleInput > 0.95 && this.vehicle.speed > (this.lastSpeed || 0) + 1;
            const atHighSpeed = this.vehicle.speed > this.vehicle.maxSpeed * 0.9;
            if (isAccelerating && atHighSpeed) {
                // Spawn very rarely for brief puffs
                if (Math.random() < 0.05) {
                    this.particles.createSpeedTrail(this.vehicle.position.clone(), this.vehicle.velocity);
                }
            }
            this.lastSpeed = this.vehicle.speed;

            // Landing dust clouds - detect when landing from jump
            if (this.lastJumpState && !this.vehicle.isJumping) {
                const dustIntensity = Math.min(Math.abs(this.vehicle.velocity.y) / 10, 1.5);
                this.particles.createDustCloud(this.vehicle.position.clone(), dustIntensity);
            }
            this.lastJumpState = this.vehicle.isJumping;
        } else if (this.particles && this.vehicle.fall) {
            // A bike that slides on its side (Vehicle.drawFall) scrapes the road: sparks on the carriageway, dust on
            // the land, while it still moves
            this.particles.update(rawDeltaTime);
            const fall = Vehicle.FALL;
            this.scrapeS = (this.scrapeS || 0) + rawDeltaTime;
            if (this.vehicle.fall.kind === 'lowside' && this.vehicle.speed > fall.sparkSpeed && this.scrapeS >= fall.sparkS) {
                this.scrapeS = 0;
                const at = this.vehicle.position.clone();
                at.y += 0.15;
                const share = Math.min(1, this.vehicle.speed / 20);
                // (by the ground it slides over now, not where it went down)
                if (this.slideMarks ? this.vehicle.groundHolds(at.x, at.z) > 1 : this.vehicle.runoff) this.particles.createDustCloud(at, 0.4 + 0.6 * share);
                else if (!this.wreck) this.particles.createCollisionSparks(at, this.vehicle.velocity.clone().negate().setY(Math.abs(this.vehicle.speed) * 0.3), 0.3 + 0.5 * share);
            }
        }

        // (updateCamera() already re-anchored the sun to the bike)

        // Subtle intensity variation for natural lighting, relative to the
        // time-of-day base so night legs stay dark
        const time = performance.now() * 0.001;
        const baseSunIntensity = this.baseSunIntensity !== undefined ? this.baseSunIntensity : 0.8;
        this.directionalLight.intensity = baseSunIntensity * (1 + Math.sin(time * 0.1) * 0.06);

        // Update the headlight (interpolated position/yaw so the beam doesn't judder)
        const renderPos = this.vehicle.renderPosition || this.vehicle.position;
        // (by day the spot light is off; in a world the tubes draw the beam themselves: TubeShade.BEAM, setBeam)
        const lit = this.headlightStrength > 0;
        const tubeBeam = !lit && !!(this.environment && this.environment.isWorld) && typeof TubeShade !== 'undefined';
        if (!lit && !tubeBeam && typeof TubeShade !== 'undefined' && TubeShade.shared) TubeShade.setBeam(0, -1e4, 0, 0, 0, 1, 1, 0);
        if (lit || tubeBeam) {
            const renderYaw = this.vehicle.renderYawAngle !== undefined ? this.vehicle.renderYawAngle : this.vehicle.yawAngle;
            const sinYaw = Math.sin(renderYaw);
            const cosYaw = Math.cos(renderYaw);
            // The light source sits well above the lamp and is aimed down onto
            // the road ahead: a beam from lamp height only grazes the tarmac
            // and leaves it black.
            // Main beam with a clear road; dipped while a car or a rider is in front, going either way (Traffic.BEAM)
            const beam = Traffic.BEAM;
            const ahead = !!this.traffic && this.traffic.inBeam(renderPos.x, renderPos.z, renderYaw);
            const dip = Traffic.stepDip(this.headlightDip || (this.headlightDip = {}), ahead, rawDeltaTime);
            const mix = key => beam.main[key] + (beam.dipped[key] - beam.main[key]) * dip;
            const aim = mix('aimM');
            if (tubeBeam) {
                // (the same beam, drawn by the tubes alone: the real spot light is never on as well, so none is lit twice)
                TubeShade.setBeam(renderPos.x + sinYaw * 0.8, renderPos.y + 2.9, renderPos.z + cosYaw * 0.8, sinYaw * aim - sinYaw * 0.8, -3.3, cosYaw * aim - cosYaw * 0.8, mix('reachM'), TubeShade.BEAM.strength * mix('gain'));
            } else {
                if (typeof TubeShade !== 'undefined' && TubeShade.shared) TubeShade.setBeam(0, -1e4, 0, 0, 0, 1, 1, 0);
                this.headlight.position.set(renderPos.x + sinYaw * 0.8, renderPos.y + 2.9, renderPos.z + cosYaw * 0.8);
                this.headlight.target.position.set(renderPos.x + sinYaw * aim, renderPos.y - 0.4, renderPos.z + cosYaw * aim);
                this.headlight.target.updateMatrixWorld();
                this.headlight.distance = mix('reachM');
                this.headlight.intensity = this.headlightStrength * 10 * mix('gain');
            }
        }

        this.lightCarBeams();

        // Rim light: from behind and above the bike, aimed at it. (It used to
        // keep its default target at the world origin, so on a far leg it
        // shone almost level across the scene from an arbitrary side and
        // threw a white glare across the wet road.)
        const rimYaw = this.vehicle.renderYawAngle !== undefined ? this.vehicle.renderYawAngle : this.vehicle.yawAngle;
        this.rimLight.position.set(
            renderPos.x - Math.sin(rimYaw) * 30,
            renderPos.y + 22,
            renderPos.z - Math.cos(rimYaw) * 30
        );
        this.rimLight.target.position.copy(renderPos);
        this.rimLight.target.updateMatrixWorld();

        // The light, sky, fog and far ring follow the ride along the track
        this.applyAtmosphere();
        this.stepSceneryView(rawDeltaTime);
        if (this.effectLevels) Effects.frame(this);
        this.graphics.update(
            rawDeltaTime,
            this.vehicle.crashed ? 0 : this.vehicle.speed / this.vehicle.maxSpeed,
            this.weatherSystem ? (this.weatherSystem.flash || 0) * 0.35 : 0
        );
        if (typeof LeanLine !== 'undefined' && (LeanLine.mode || LeanLine.mesh) && this.environment && this.environment.ground) LeanLine.draw(this.scene, this.vehicle, this.environment.ground);
        // (in the bunker its own rooms are drawn: js/world/bunker.js)
        if (!this.foot || !this.foot.draw(this.graphics, this.camera)) this.graphics.render(this.scene, this.camera);
        this.tapeFrame(simulatedThisFrame);
    }

    // A gate passed in order: the restart point, the points and the board record
    passCheckpoint(checkpoint) {
        checkpoint.passed = true;
        this.lastCheckpointIndex = checkpoint.index;
        this.checkpointsPassed++;

        // Store checkpoint position for restart
        this.lastCheckpointPosition = checkpoint.position.clone();
        this.lastCheckpointHeading = checkpoint.heading;
        this.lastCheckpointSegment = checkpoint.segmentIndex;
        console.log(`Checkpoint ${checkpoint.index + 1} stored for restart at position: ${checkpoint.position.x.toFixed(1)}, ${checkpoint.position.z.toFixed(1)}`);

        // Record checkpoint pass time
        const currentTime = Math.round(this.raceElapsed());
        this.checkpointTimes[checkpoint.index] = currentTime;

        // Record in the ride's own session (a world ride: it keeps a gate passed while the server's reply is on its way),
        // else the leaderboard service's; and the gap to the ghost at this gate
        if (this.worldSession) {
            this.worldSession.recordCheckpoint(checkpoint.index, currentTime)
                .catch(error => console.error('Failed to record checkpoint:', error));
        } else if (this.leaderboardService && this.leaderboardService.isActive()) {
            this.leaderboardService.recordCheckpoint(checkpoint.index, currentTime)
                .catch(error => console.error('Failed to record checkpoint:', error));
        }

        // Speed-based points over the section since the last gate (HudRules.checkpointPoints: a section of no time
        // earns the base alone), times the combo multiplier
        let sectionTime = 0;
        let distance = 0;
        if (checkpoint.index > 0 && this.checkpointTimes[checkpoint.index - 1]) {
            sectionTime = (currentTime - this.checkpointTimes[checkpoint.index - 1]) / 1000;
            distance = checkpoint.position.distanceTo(this.environment.checkpoints[checkpoint.index - 1].position);
        }
        const points = HudRules.checkpointPoints(distance, sectionTime, this.comboMultiplier);
        this.addScore(points);
        
        // Increase combo
        this.combo++;
        if (this.combo >= 3) {
            this.comboMultiplier = Math.min(this.combo / 2, 5); // Max 5x multiplier
        }
        
        // (a timing line is not shown or heard, the owner 2026-12-04: the server still judges the ride by them, and the
        // HUD's ghost strip keeps the gaps to the PB and the LR)

        // Log speed info for first checkpoint or sections
        if (checkpoint.index === 0) {
            console.log(`Checkpoint ${checkpoint.index + 1} passed! ${HudRules.number(points, { sign: true })} points`);
        } else {
            console.log(`Checkpoint ${checkpoint.index + 1} passed! ${HudRules.number(points, { sign: true })} points (${HudRules.number(sectionTime > 0 ? (distance / sectionTime) * 3.6 : NaN, { digits: 1 })} km/h)`);
        }
    }
    
    // How fast the crown clumps' reach follows the streamer's (m/s): a clump crosses its CLUMP_FADE_M band over 14 frames
    static get CLUMP_LIMIT_MS() { return 500; }

    // The scenery's own frame, in a ride and in the stop scene alike: everything a world draws takes the haze of this
    // frame's air, also what a build step added since the last frame, before it is first drawn (js/world/landshade.js);
    // the crown clumps fade by their tile's distance from the bike, as the streamer reads it (TerrainMesh.clumpFade);
    // the window's budget, and the fades of what comes and goes in view of the camera (Scenery.stepFades). The stop
    // scene ran none of them: a tile that changed in a minute's shot came or went at once
    stepSceneryView(dt) {
        LandShade.update(this.scene, this.graphics, this.weatherSystem, this.environment.group);
        if (this.vehicle) {
            const streamer = this.environment.streamer;
            // (toward the streamer's reach at CLUMP_LIMIT_MS: the held shot raises that reach in steps, Game.raiseShot,
            // and set at once each step put the clumps by a band's edge in or out in a frame)
            const want = (streamer && streamer.tileLodM) || WorldStreamer.TILE_LOD_M;
            const held = this.clumpLimits || (this.clumpLimits = want.slice());
            const most = Game.CLUMP_LIMIT_MS * dt;
            for (let k = 0; k < 2; k++) held[k] += Math.max(-most, Math.min(most, want[k] - held[k]));
            TerrainMesh.setClumpView(this.vehicle.position, held);
            TerrainMesh.stepClumps(dt, streamer ? key => { const tile = streamer.tiles.get(key); return !tile || tile.zeroSince !== null; } : null);
        }
        this.budgetWindow();
    }

    // The line is crossed: the time is frozen, recorded and shown
    finishRun() {
        // Taken before `finished` is set: raceElapsed() returns the frozen time after
        const finishTime = this.raceElapsed();
        this.finished = true;
        this.vehicle.finished = true; // Prevent crashes after finishing
        this.finishTime = finishTime;
        // A ride whose time may be kept ends its trace and its session on the line (finishGhostRide)
        if (!this.freeRoam) this.finishGhostRide(finishTime);
        // A finished leg that may be trusted opens the next on the menu (WorldLegs), counts toward the riders and opens
        // the rider's next bike (recordWorldFinish); its time is the map's best when it beats it
        this.worldUnlocks = !this.freeRoam ? this.recordWorldFinish() : null;
        if (typeof WorldMap !== 'undefined' && this.environment.stage && !this.freeRoam && this.environment.submitAllowed && !this.rideTuned) WorldMap.recordBest(this.environment.stage.id, finishTime);
        // A leg that ends at a stop rides on into it: the stop scene (js/world/stopscene.js) shows the card in its bar
        // once the player has ridden up to its turn-in (stepRunIn)
        if (!this.freeRoam && (this.beginRunIn() || this.startStopScene())) return;
        this.showFinishScreen();
    }

    // The metres between the line and the end stop's turn-in: the time stands, and the player still rides. False where
    // the game takes over at the line: no stop, one the line lies past, or a bike too fast or down
    beginRunIn() {
        if (typeof StopScene === 'undefined' || typeof EndShot === 'undefined') return false;
        const stop = StopScene.stopAt(this.environment), v = this.vehicle;
        if (!stop || v.crashed || !(stop.s - this.rideS() > EndShot.handoverM(v.speed))) return false;
        this.runIn = { stop, t: 0 };
        v.finished = false;
        showCallout(`Finish ${RaceTiming.formatTime(this.finishTime)}`, 'good', 2500);
        return true;
    }

    // Where the bike is on the ride, past the leg's end too (worldStreamS stops there)
    rideS() {
        const v = this.vehicle;
        return v.projection && v.projection.index >= 0 && Number.isFinite(v.projection.s) ? v.projection.s : v.routeS;
    }

    // One step of it: the scene starts at the turn-in (EndShot.handoverM), or at once when the bike falls, leaves the
    // road, comes to a stand or dawdles
    stepRunIn(dt) {
        const run = this.runIn, v = this.vehicle;
        run.t += dt;
        const near = run.stop.s - this.rideS() <= EndShot.handoverM(v.speed);
        if (!near && !v.crashed && !v.runoff && run.t < EndShot.TUNING.handS && (v.speed > 2 || run.t < 2)) return;
        this.runIn = null;
        v.finished = true;
        if (!this.startStopScene()) this.showFinishScreen();
    }

    // The scene at a leg's end stop (StopScene, EndShot): bars in, the HUD out, the game rides the player into a bay with
    // the riders that kept up behind it, the camera in one shot from the chase camera to the composed view, the riders
    // off, and the card fades in in the lower bar. False when the stage has no stop at its end
    startStopScene() {
        if (typeof StopScene === 'undefined' || typeof EndShot === 'undefined' || this.stopScene) return false;
        const env = this.environment;
        const stop = StopScene.stopAt(env);
        if (!stop) return false;
        const route = env.route;
        const v = this.vehicle;
        // A bike down or on its back wheel at the line rides in upright (the clock has stopped: only the picture changes)
        if (v.crashed || v.isWheelie || v.isJumping) {
            v.crashed = false;
            if (v.endFall) v.endFall();
            v.isWheelie = false;
            v.wheelieAngle = 0;
            v.isJumping = false;
            v.leanAngle = 0;
        }
        v.slideAngle = 0;
        // Every rider of the group with its place on the ride, its own place, speed, heading and lean: the scene takes
        // the ones that kept up (EndShot.keep), and the rest stay out of the shot
        const crew = this.traffic ? this.traffic.motorcycles.filter(bike => bike.direction === 1 && bike.bikeGroup && bike.rider) : [];
        const own = v.projection && Number.isFinite(v.projection.s) && v.projection.index >= 0 ? v.projection.s : v.routeS;
        const riders = [{ bike: v, s: own, player: true, at: { x: v.position.x, z: v.position.z }, speed: v.speed, yaw: v.yawAngle, lean: v.leanAngle, leanRate: v.leanVelocity, bar: v.handlebarAngle, throttle: v.worldThrottle }, ...crew
            .map(bike => ({ bike, s: route.fromUnits(bike.currentSegment + bike.segmentProgress), at: { x: bike.bikeGroup.position.x, z: bike.bikeGroup.position.z }, speed: bike.currentSpeed, yaw: bike.bikeGroup.rotation.y, lean: bike.leanAngle || 0, hidden: !bike.bikeGroup.visible }))];
        const ground = env.ground;
        const shot = this.endShotInputs(stop);
        const groundY = shot.ground;
        // The shot starts on the chase camera as it was drawn last: its place beside the player, its aim, roll and lens
        const cam = this.camera;
        const aim = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ');
        const under = groundY(v.position.x, v.position.z, own);
        const lead = { x: v.position.x, y: Number.isFinite(under) ? under : 0, z: v.position.z };
        const from = { offset: { x: cam.position.x - lead.x, y: cam.position.y - lead.y, z: cam.position.z - lead.z }, yaw: aim.y, pitch: aim.x, roll: aim.z, fov: cam.fov };
        // (the held view's search, started before the line where the game could: Game.prepareEndShot. One not done
        // goes on in the fly-in's frames)
        const prep = this.endShotPrep && this.endShotPrep.env === env ? this.endShotPrep.search : null;
        this.stopScene = new StopScene({ ...shot, stop, route, riders, camera: from, physics: env.physics, search: prep, defer: true });
        // (kept for the leg: a restart rides to the same view, its inputs checked again at the line, StopScene `fits`)
        this.endShotPrep = { env, aspect: shot.aspect, search: this.stopScene.search };
        // (the riders that did not keep up arrive later, out of the shot)
        for (const r of this.stopScene.left) if (r.bike.bikeGroup) r.bike.bikeGroup.visible = false;
        // (the parked cars' levels are chosen from the bays the group parks in: the bike itself stays by the finish line,
        // and the cars beside the group stood as the boxes drawn from there)
        const parked = env.carPark && env.carPark.parked, bay = stop.slots && stop.slots[0];
        if (parked && bay) Object.assign(parked, { eye: { x: bay.x, z: bay.z }, last: null });
        if (this.stopScene.holdReady) this.showShotTown();
        this.stopScene.raiseShare = 0;
        this.raiseShot();
        this.stopScene.view = { bars: StopScene.showBars(document), puffs: [] };
        document.body.classList.add('stop-scene');
        // Enter, Space, Escape or a tap skips to the card; a held riding key (and its repeats) does not. The card's own
        // keys (js/modals.js) take over once it is up
        const skip = (event) => {
            if (!this.stopScene || this.stopScene.card) return;
            if (event.type === 'keydown') {
                if (event.repeat || !['Enter', 'Space', 'Escape'].includes(event.code)) return;
                event.preventDefault();
            }
            this.skipStopScene();
        };
        this.stopScene.view.skip = skip;
        window.addEventListener('keydown', skip, true);
        if (this.renderer) this.renderer.domElement.addEventListener('pointerdown', skip);
        return true;
    }

    // What the held view's search reads (StopScene, StopScene.prepare): the ground read near the ride's place s (where
    // two roads or a road and the land stand one over the other), the land, the walls and houses, the screen's shape
    // and its share between the bars, and `stamp`: which height tiles round the stop are held (a tile that comes or
    // goes changes what the ground reads there)
    endShotInputs(stop) {
        const env = this.environment, route = env.route, ground = env.ground;
        const hint = {};
        const groundY = (x, z, s) => {
            if (!Number.isFinite(s) || !route.indexAt) return ground.groundY(x, z, null);
            const i = route.indexAt(Math.max(0, Math.min(route.length, s)));
            hint.start = i - StopScene.HINT_ROWS;
            hint.end = i + StopScene.HINT_ROWS;
            return ground.groundY(x, z, hint);
        };
        const h = window.innerHeight || 1;
        const visible = 1 - 2 * StopScene.barPx(window.innerWidth, h) / h;
        const tiles = env.streamer && typeof WorldData !== 'undefined' && stop.slots.length ? env.streamer.tilesNear(stop.slots[0].x, stop.slots[0].z, StopScene.STAMP_M) : null;
        const held = env.data && env.data.tiles;
        const stamp = tiles && held ? () => [...tiles].map(key => (held.has(key) ? 1 : 0)).join('') : null;
        // Asphalt: a road's band or a stop's area, near the stop at about its height (a road that passes over it is
        // none of its; a long way in climbs, and any road further off is asphalt), with it all round `room` metres off
        const solid = env.scenery && env.scenery.props;
        const kept = new Map(), loc = {}, own = {}, level = stop.plane ? stop.plane.y : NaN;
        route.sample(Math.min(route.length, stop.s), own);
        const low = Math.min(own.y, Number.isFinite(level) ? level : own.y) - 5, high = Math.max(own.y, Number.isFinite(level) ? level : own.y) + 5;
        const asHigh = (x, z, y) => (y > low && y < high) || (y !== null && Math.hypot(x - stop.x, z - stop.z) > 150);
        const at = (x, z) => {
            const key = Math.round(x * 4) * 4194304 + Math.round(z * 4);
            if (kept.has(key)) return kept.get(key);
            const side = ground.sideRoadY(x, z);
            // (what stands on the stop, a parked car or a bin, is ridden round, a bike's half width clear of it)
            if (solid && Math.hypot(x - stop.x, z - stop.z) < 150 && solid.at(x, z, StopScene.SOLID_CLEAR_M)) { kept.set(key, false); return false; }
            let on = side !== null && asHigh(x, z, side);
            if (!on) { ground.locate(x, z, null, loc); on = Math.abs(loc.along) < 1 && Math.abs(loc.lateral) <= loc.width / 2 && asHigh(x, z, loc.roadY); }
            kept.set(key, on);
            return on;
        };
        const paved = (x, z, room = 0) => {
            if (!at(x, z)) return false;
            if (room > 0) for (let k = 0; k < 8; k++) if (!at(x + room * Math.cos(k * Math.PI / 4), z + room * Math.sin(k * Math.PI / 4))) return false;
            return true;
        };
        // (the ride keeps right: a place over a wheel's width left of its middle is in the oncoming lane)
        const lanes = new Map(), oncoming = (x, z) => {
            const key = Math.round(x * 4) * 4194304 + Math.round(z * 4);
            if (!lanes.has(key)) { ground.locate(x, z, null, loc); lanes.set(key, Math.abs(loc.along) < 1 && loc.lateral > -0.6 && loc.lateral <= loc.width / 2); }
            return lanes.get(key);
        };
        return { paved, oncoming, ground: groundY, aspect: this.camera.aspect, faces: (x, z, reach) => env.cameraFaces(x, z, reach), visible, houses: env.data && env.data.buildings, land: (x, z) => ground.landY(x, z, NaN), stamp };
    }

    // The held view at a leg's end planned ahead (StopScene.prepare): from PREPARE_M before the line, a slice of
    // SLICE_MS a frame, so the frame the line is crossed does not stall on it (0.5 to 1 s on the Mac mini). Kept for the
    // leg: a restart rides to the same view
    prepareEndShot() {
        const env = this.environment;
        if (this.freeRoam || (this.finished && !this.runIn) || this.stopScene || !env || !env.isWorld || typeof StopScene === 'undefined' || !StopScene.prepare) return;
        if (!(env.endS - this.worldStreamS() <= StopScene.PREPARE_M)) return;
        let prep = this.endShotPrep;
        if (!prep || prep.env !== env || prep.aspect !== this.camera.aspect) {
            const stop = StopScene.stopAt(env);
            if (!stop) return;
            const shot = this.endShotInputs(stop);
            prep = this.endShotPrep = { env, aspect: shot.aspect, search: StopScene.prepare({ ...shot, stop, route: env.route }) };
        }
        if (!prep.search.done) prep.search.step(StopScene.SLICE_MS);
    }

    // The houses the held view shows past the scenery's own reach, the town down a valley among them, as far as the
    // level's raise reaches (StopScene.viewHouses, townMesh); once the scene holds its view
    showShotTown() {
        const scene = this.stopScene, env = this.environment;
        if (!scene || scene.townShown) return;
        scene.townShown = true;
        const town = scene.hold.town;
        // (and from just in front of the held camera once its place is known: the cars nearest the lens are its largest)
        const parked = env.carPark && env.carPark.parked, { eye, yaw } = scene.hold;
        if (parked && parked.eye && eye && Number.isFinite(yaw)) Object.assign(parked, { eye: { x: eye.x - 8 * Math.sin(yaw), z: eye.z - 8 * Math.cos(yaw) }, last: null });
        const bays = scene.riders.map(r => r.slot);
        const baysAt = { x: bays.reduce((n, b) => n + b.x, 0) / bays.length, z: bays.reduce((n, b) => n + b.z, 0) / bays.length };
        const seen = StopScene.viewHouses(env.data && env.data.buildings, { ...scene.hold, aspect: this.camera.aspect }, baysAt, this.shotViewM());
        const houses = [...new Set([...(town && town.list ? town.list : []), ...seen])];
        if (houses.length && env.group) {
            scene.town = StopScene.townMesh(houses, (x, z) => env.ground.groundY(x, z, null), baysAt);
            if (scene.town) {
                env.group.add(scene.town);
                if (typeof LandShade !== 'undefined') LandShade.hazeTree(scene.town);
            }
        }
    }

    // Straight to where the scene rests: everyone parked and stood, the camera held, the card up
    skipStopScene() {
        const scene = this.stopScene;
        if (!scene) return;
        scene.skip();
        this.stepStopScene(0);
        this.lastCullTime = 0;
        this.updatePerformanceCulling();
    }

    // One frame of the stop scene: the bikes along their ways in, leaned into the bends, the riders off once parked,
    // the camera on its shot, the engine at the bike's pace and idling once stopped, the vape clouds, and the card once
    // it is due
    stepStopScene(dt) {
        const scene = this.stopScene;
        const frame = scene.step(dt);
        // (the held view settled in the fly-in: its town, and the held view's own land streamed for it, Game.raiseShot)
        if (scene.holdReady && !scene.townShown) {
            this.showShotTown();
            this.raiseShot();
        }
        // (the group comes in from wherever it was: what the distance cull hid round it shows from its first frame here)
        if (!scene.culled) {
            scene.culled = true;
            this.lastCullTime = 0;
        }
        // (a rider out of sight at the line comes into the scene one a frame: a bike that took its model while hidden
        // sends its geometry to the GPU on the frame it is first drawn, and two at once made a frame of 70 to 100 ms)
        let reveal = 1;
        frame.riders.forEach((at, k) => {
            const r = scene.riders[k];
            const bike = r.bike;
            const group = r.player ? bike.group : bike.bikeGroup;
            if (!group) return;
            if (r.unseen === undefined) r.unseen = !group.visible;
            if (r.unseen && at.shown) {
                if (reveal <= 0) return;
                reveal--;
                r.unseen = false;
            }
            group.visible = at.shown;
            if (!at.shown || at.y === null) return;
            if (r.player) {
                bike.position.set(at.x, at.y, at.z);
                bike.yawAngle = at.heading;
                bike.speed = at.speed;
                bike.leanAngle = at.lean;
                // (the handlebar and the foot as the physics rode them: EndShot.rideByPhysics)
                bike.steeringAngle = bike.handlebarAngle = at.bar || 0;
                bike.footDown = !!at.foot;
                bike.currentDeltaTime = dt;
                if (!r.stood) bike.updateMesh();
                // (on the stop's ground as the crew are: the ride's ground pose reads the roads, not a car park)
                group.position.set(at.x, at.y, at.z);
                group.rotation.x = 0;
                group.rotation.y = at.heading;
                group.rotation.z = r.stood ? 0 : at.lean;
                // (stopped, the bike leans onto the foot the rider put down, as updateFooting drew it: set here again, the
                // pose above took that lean away and the foot stood beside an upright bike)
                if (!r.stood && bike.footT > 0 && typeof Vehicle !== 'undefined') {
                    const t = bike.footT;
                    group.rotation.z -= Vehicle.LEFT * Vehicle.FOOT_LEAN * t * t * (3 - 2 * t);
                }
            } else {
                bike.currentSpeed = at.speed;
                bike.leanAngle = at.lean;
                group.position.set(at.x, at.y, at.z);
                group.rotation.set(0, at.heading, r.stood ? 0 : at.lean);
            }
            if (at.stand && !r.stood) {
                r.stood = StopScene.stand(r, (x, z) => this.environment.ground.groundY(x, z, null));
                group.rotation.z = 0;
                group.updateMatrixWorld(true);
            }
            if (r.stood && r.actions.includes('vape')) StopScene.puff(this.scene, scene, r, dt);
        });
        StopScene.stepPuffs(this.scene, scene, dt);
        if (scene.town) {
            const share = Math.min(1, scene.t / StopScene.TOWN_IN_S);
            scene.town.material.opacity = share;
            scene.town.material.transparent = share < 1;
            scene.town.material.depthWrite = share >= 1;
        }
        // The engine: the bike's pace on a light throttle, idling once it stops, off once the rider gets off
        const player = scene.riders[scene.playerIndex], at = frame.riders[scene.playerIndex];
        if (this.soundManager && player && at) {
            if (player.stood || scene.skipped) this.soundManager.stopEngineSound();
            else if (this.gearbox && dt > 0) {
                const share = at.speed / Math.max(1, this.vehicle.maxSpeed);
                const throttle = at.parked ? 0 : 0.25;
                this.gearbox.update(dt, share, throttle, 0);
                const sound = this.soundFrame(dt, throttle, 0);
                sound.engineOff = false;
                this.soundManager.update(sound);
            }
        }
        // The cut-away shots from the photos of the place, once the view has been held and before the card (Moments)
        if (frame.card && !scene.card && typeof Moments !== 'undefined') {
            if (!scene.moments) scene.moments = new Moments(scene, this.environment, this.scene, this.sights);
            if (scene.skipped) scene.moments.end();
            const cut = scene.moments.step(dt);
            if (cut) { frame.camera = cut; frame.card = false; }
        }
        // The camera on its shot (EndShot.Camera): its place, aim, roll and lens, with no step from the chase camera
        const cam = frame.camera, camera = this.camera;
        if (camera.aspect !== scene.aspect) scene.resize(camera.aspect);
        camera.position.set(cam.eye.x, cam.eye.y, cam.eye.z);
        camera.up.set(0, 1, 0);
        camera.rotation.set(cam.pitch, cam.yaw, cam.roll, 'YXZ');
        if (camera.fov !== cam.fov) {
            camera.fov = cam.fov;
            camera.updateProjectionMatrix();
        }
        // The edge blur reads the bike's own pace in the shot (it held the speed at the line, and blurred the held view's
        // edges, before), and the speed overlay with it
        const ratio = at ? at.speed / Math.max(1, this.vehicle.maxSpeed) : 0;
        if (this.graphics && this.graphics.update) this.graphics.update(dt, ratio, 0);
        if (this.speedBlurOverlay) {
            const opacity = (Math.min(1, Math.max(0, (ratio - 0.45) / 0.55)) * Game.shakeShare()).toFixed(2);
            if (opacity !== this.lastBlurOpacity) {
                this.lastBlurOpacity = opacity;
                this.speedBlurOverlay.style.opacity = opacity;
                this.speedBlurOverlay.style.display = opacity === '0.00' ? 'none' : 'block';
            }
        }
        // (the raise of what is built, in RAISE_STEPS over RAISE_RAMP_S: Game.raiseShot)
        const ramp = Math.min(1, Math.ceil(Math.min(1, scene.t / StopScene.RAISE_RAMP_S) * StopScene.RAISE_STEPS) / StopScene.RAISE_STEPS);
        if (Number.isFinite(scene.raiseShare) && ramp > scene.raiseShare) {
            scene.raiseShare = ramp;
            this.raiseShot();
        }
        // The sun's shadow box goes with the player into the stop, and the ladder holds its level through the scene
        this.updateShadowCamera();
        this.holdQuality(1000);
        // The air eases to the hold's with the crane (StopScene.hazeAt), and the drawing raise comes once it holds
        const haze = typeof LandShade !== 'undefined' ? StopScene.hazeAt(scene.hold, scene.t, LandShade.hazeNow(), scene.flyS, scene.craneAt) : null;
        if (haze) LandShade.writeHaze(haze);
        if (frame.held && !scene.drawRaised) {
            scene.drawRaised = true;
            this.raiseShot();
        }
        if (frame.card && !scene.card) {
            scene.card = true;
            this.showStopCard(scene);
        }
    }

    // The result card in the lower bar: the time, then what can be done here (a picture, the next leg), restart, menu
    showStopCard(scene) {
        // (the next leg only once it is open: a finish that did not count opened none, Game.progressCounts)
        const after = typeof WorldLegs !== 'undefined' ? WorldLegs.LIST.find(leg => leg.opensAfter === this.environment.stage.id) : null;
        // (a new bike is seen in the garage first, and its RIDE IT NOW goes on to the map with the next leg chosen)
        const next = after && !this.wonBike() && WorldLegs.isOpen(after.id, { unlockAll: !!(this.tourSystem && this.tourSystem.unlockAll) }) ? after : null;
        const actions = (StopScene.KINDS[scene.stop.kind] || {}).actions || [];
        const restarts = this.restartsLine();
        const banner = document.createElement('div');
        banner.id = 'finishBanner';
        // (on the side of the picture the parked group is not on: EndShot.compose holds it to one side)
        const side = scene.hold && scene.hold.side ? (scene.hold.side > 0 ? ' stop-card-left' : ' stop-card-right') : '';
        banner.className = `finish-banner stop-card${side}`;
        banner.innerHTML = `
            <div class="finish-main">
                <div class="finish-title">STAGE COMPLETE</div>
                <div class="finish-time">${RaceTiming.formatTime(this.finishTime)}</div>
                <div class="finish-deltas">${restarts}${this.ghostFinishLine()}</div>
                <div class="finish-post"></div>
                ${this.worldUnlockBlock()}
                <div class="finish-buttons">
                    ${this.garageButton()}
                    ${next ? `<button id="stopNextBtn" class="finish-btn primary" data-key="KeyN"><u>N</u>EXT LEG</button>` : ''}
                    ${actions.includes('photo') && typeof PhotoMode !== 'undefined' ? '<button id="stopPhotoBtn" class="finish-btn secondary" data-key="KeyV">PHOTO (<u>V</u>)</button>' : ''}
                    ${this.canReplay() ? '<button id="stopReplayBtn" class="finish-btn secondary" data-key="KeyB">REPLAY (<u>B</u>)</button>' : ''}
                    ${typeof OnFootSession !== 'undefined' ? '<button id="stopWalkBtn" class="finish-btn secondary" data-key="KeyX">LOOK AROUND (<u>X</u>)</button>' : ''}
                    <button id="restartLegBtn" class="finish-btn ${next || this.wonBike() ? 'secondary' : 'primary'}" data-key="KeyR"><u>R</u>ESTART</button>
                    ${this.ghostButton()}
                    <button id="returnToMenuBtn" class="finish-btn secondary" data-key="KeyM" data-menu><u>M</u>ENU</button>
                </div>
            </div>`;
        if (this.hud) this.hud.clearTransient();
        document.body.classList.add('run-over');
        Modals.open(banner);
        if (this.input) this.input.setMenuActive(true);
        banner.querySelector('#restartLegBtn').addEventListener('click', () => { this.endStopScene(); this.restartLeg(); });
        banner.querySelector('#returnToMenuBtn').addEventListener('click', () => { this.endStopScene(); this.returnToMenu(); });
        this.wireGhostButton(banner);
        this.wireGarageButton(banner, () => { this.endStopScene(); this.returnToMenu(); });
        this.offerPost(banner).catch(error => console.warn('The board was not read', error));
        const nextButton = banner.querySelector('#stopNextBtn');
        if (nextButton) nextButton.addEventListener('click', () => window.location.assign(RideMode.worldUrl(window.location, next.id)));
        const photo = banner.querySelector('#stopPhotoBtn');
        if (photo) photo.addEventListener('click', () => this.openPhoto());
        const again = banner.querySelector('#stopReplayBtn');
        if (again) again.addEventListener('click', () => this.openReplay());
        const walk = banner.querySelector('#stopWalkBtn');
        if (walk) walk.addEventListener('click', () => this.walkFromCard(banner));
    }

    // The scene ends: bars out, the HUD back, the clouds gone, the listeners off
    endStopScene() {
        const scene = this.stopScene;
        if (!scene) return;
        this.stopScene = null;
        if (scene.moments) scene.moments.end();
        const parked = this.environment && this.environment.carPark && this.environment.carPark.parked;
        if (parked) parked.eye = parked.last = null;
        window.removeEventListener('keydown', scene.view.skip, true);
        if (this.renderer) this.renderer.domElement.removeEventListener('pointerdown', scene.view.skip);
        StopScene.clearPuffs(this.scene, scene);
        if (scene.town) {
            if (scene.town.parent) scene.town.parent.remove(scene.town);
            scene.town.geometry.dispose();
            scene.town.material.dispose();
        }
        // (every rider back on the bike, as built: the restart and the next ride find them seated)
        scene.riders.forEach(r => StopScene.seat(r));
        StopScene.hideBars(scene.view.bars);
        document.body.classList.remove('stop-scene');
        this.camera.rotation.reorder('XYZ');
        this.dropShot();
    }

    // The held shot at a leg's end: over the level in force, what StopScene.RAISE gives for it. What is built once (the
    // land's detail, the trees) from the scene's start, so it is built while the camera flies; what each frame draws
    // (the pixel ratio, the shadow map, the samples, the effects) once the camera holds (`scene.drawRaised`): a new
    // shadow map, render target or program can cost a frame of 200 ms, and on a still view that does not show. Read
    // again when the level changes in the scene (applyQuality); dropShot gives the level back
    raiseShot() {
        const scene = this.stopScene, env = this.environment;
        if (!scene || !this.quality || typeof StopScene === 'undefined') return;
        const level = this.levelInForce();
        // (a stop's hold may cap the land's raise, as its own data: a view over a whole valley, the lookout over Airolo,
        // drew the land at full detail out to 2.5 km and went over LEG_BUDGET's triangles; never raised past the level's)
        const cap = (scene.stop && scene.stop.raise) || {};
        const own = StopScene.RAISE[level.id] || {};
        const raise = { ...own };
        for (const [key, most] of Object.entries(cap)) {
            if (Array.isArray(most) && Array.isArray(own[key])) raise[key] = own[key].map((m, k) => Math.min(m, most[k]));
            else if (Number.isFinite(most) && Number.isFinite(own[key])) raise[key] = Math.min(own[key], most);
        }
        // (what is built is raised in steps over the scene's first RAISE_RAMP_S, `raiseShare`: raised at once, the land's
        // reach, the trees' and the side roads' edge works came into the first frame together, 60 to 100 ms of it)
        const share = Number.isFinite(scene.raiseShare) ? scene.raiseShare : 1;
        const from = { tileLodM: typeof WorldStreamer !== 'undefined' ? WorldStreamer.TILE_LOD_M : null, treeNearM: typeof Scenery !== 'undefined' ? Scenery.TREE_NEAR_M : null, treeMidM: typeof Scenery !== 'undefined' ? Scenery.TREE_MID_M : null, triangleScale: 1, treeShare: level.treeShare, treeNear: level.treeNear };
        for (const [key, base] of Object.entries(from)) {
            const to = raise[key];
            if (to === undefined || base === null || base === undefined) continue;
            if (Array.isArray(to) && Array.isArray(base)) raise[key] = to.map((m, k) => base[k] + (m - base[k]) * share);
            else if (Number.isFinite(to) && Number.isFinite(base)) raise[key] = base + (to - base) * share;
        }
        const draw = !!scene.drawRaised;
        scene.raised = { level: level.id, draw, share, ...raise };
        const renderer = this.renderer;
        if (env && env.isWorld) {
            if (env.streamer) env.streamer.tileLodM = raise.tileLodM || null;
            // (the held view's own land and ride, out to viewM, from the scene's start: built while the camera flies)
            const hold = scene.hold;
            if (env.streamer && env.streamer.setView) env.streamer.setView(hold && hold.eye && raise.viewM > 0 ? { x: hold.eye.x, z: hold.eye.z, yaw: hold.yaw, hfov: StopScene.vfovToHfov(hold.fov, this.camera.aspect), reachM: this.shotViewM() } : null);
            if (env.scenery && env.scenery.setShot) env.scenery.setShot({ treeNearM: raise.treeNearM, treeMidM: raise.treeMidM, triangleScale: raise.triangleScale });
        }
        this.treeShare = Math.max(level.treeShare, raise.treeShare || 0);
        this.treeNear = Math.max(level.treeNear, raise.treeNear || 0);
        // (the window larger by windowScale: the held view's own land and ride, WorldStreamer.setView, take room)
        const room = Math.round(level.window * Math.max(1, raise.windowScale || 1));
        if (this.windowTriangles !== room) this.windowBudgetAt = 0;
        this.windowTriangles = room;
        if (env && env.isWorld) this.thinTrees(env.sceneryGroup);
        if (!draw) return;
        const ratio = Math.min(window.devicePixelRatio || 1, Math.max(level.pixelRatio, raise.pixelRatio || 0));
        if (renderer && renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
        if (this.graphics) this.graphics.sharpness = 1;
        const light = this.directionalLight;
        const most = renderer ? renderer.capabilities.maxTextureSize : 0;
        const map = Math.min(most, Math.max(level.shadowMap, raise.shadowMap || 0));
        if (renderer && renderer.shadowMap.enabled && light && level.shadowMap > 0 && light.shadow.mapSize.x !== map) {
            light.shadow.mapSize.set(map, map);
            if (light.shadow.map) {
                light.shadow.map.dispose();
                light.shadow.map = null;
            }
        }
        if (this.graphics) this.graphics.setQuality({ msaa: Math.max(level.msaa, raise.msaa || 0), bloom: level.bloom });
        if (draw && this.effects && this.graphics && typeof Effects !== 'undefined' && (raise.effectMs || 0) > level.effectMs) {
            Effects.prepare(this, this.effects.chosen);
            Effects.apply(this, this.effects.inForce(raise.effectMs, effect => Effects.supported(effect, this.graphics, this)));
        }
    }

    // How far the held view's own land, ride and houses reach at the level in force (StopScene.RAISE `viewM`), or 0
    shotViewM() {
        if (!this.quality || typeof StopScene === 'undefined' || typeof Quality === 'undefined') return 0;
        const level = this.levelInForce();
        const own = (level && StopScene.RAISE[level.id]) || {};
        const cap = (this.stopScene && this.stopScene.stop && this.stopScene.stop.raise) || {};
        return Math.min(own.viewM || 0, Number.isFinite(cap.viewM) ? cap.viewM : Infinity);
    }

    // The level in force again, as before the held shot
    dropShot() {
        const env = this.environment;
        if (typeof LandShade !== 'undefined' && LandShade.uniforms) LandShade.writeHaze(LandShade.hazeNow());
        if (env && env.isWorld) {
            if (env.streamer) env.streamer.tileLodM = null;
            if (env.streamer && env.streamer.setView) env.streamer.setView(null);
            if (env.scenery && env.scenery.setShot) env.scenery.setShot(null);
        }
        if (this.quality) this.applyQuality(Quality.LEVELS[this.quality.level], this.quality.level, 'shot');
    }

    // One frame of a world ride: the stations in order, the finish, and the cut rule, all from the
    // vehicle's own projection of the frame
    updateWorldRun(dt) {
        const vehicle = this.vehicle;
        const projection = vehicle.projection;
        this.updateTrack();
        if (this.worldStartHeld) {
            // (the clock from the first move out of the bay; the run and the guide from where the bike joins the ride)
            if (!this.worldStartMoved && LegStart.movedOff(vehicle.speed)) {
                this.worldStartMoved = true;
                this.startTime = this.now();
            }
            if (!this.worldStartMoved) this.startTime = this.now();
            if (!LegStart.joined(projection)) return;
            this.worldStartHeld = false;
            this.environment.guide.held = false;
            this.worldRun.reset(projection.s);
        }
        // (on the hidden track the run waits: its places over or beside the ride in plan are not progress, a station or
        // a cut, and it meets the ride again only at its own mouth, where the run goes on from)
        if (this.onTrack) return;
        if (!(projection.index >= 0)) return;
        const result = this.worldRun.update({
            s: projection.s,
            lateral: projection.lateral,
            width: projection.width,
            speed: vehicle.speed,
            dt,
            forwardDot: Math.cos(vehicle.yawAngle - projection.heading),
            land: !!vehicle.runoff
        });
        if (result.cut) {
            this.restartFromCheckpoint('cut');
            return;
        }
        if (result.station < 0) return;
        const stations = this.environment.stationGates;
        const at = Math.round(this.raceElapsed());
        this.worldRun.onStation(result.station, at);
        if (result.station === stations.length - 1) {
            // The last station ends the last stage as well as the ride, so every stage has its time
            this.worldRun.onStageFinish(this.worldRun.stageIndex, at);
            this.finishRun();
            return;
        }
        this.passCheckpoint(this.environment.checkpoints[result.station - 1]);
        // A stage boundary ends one stage and starts the next; the ride itself ends at the last station only
        if (stations[result.station].kind === 'boundary') {
            const k = this.worldRun.stageIndex;
            this.worldRun.onStageFinish(k, at);
            showCallout(`Stage ${k + 1} finished  ${HudRules.stageClock(this.worldRun.stageTimes[k])}`, 'good', 2500);
        }
    }

    // Whether the bike is on the hidden track now: a surface class the world's data marks (WorldSurfaces) under it
    trackUnder(v) {
        const kinds = this.trackKinds || (this.trackKinds = typeof WorldSurfaces !== 'undefined' ? WorldSurfaces.CLASSES : {});
        return Object.prototype.hasOwnProperty.call(kinds, v.worldSurfaceKind);
    }

    // Whether the bike at height y is back on the ride after the track: within CAMERA_TRACK_RIDE_M of its carriageway's
    // edge and CAMERA_TRACK_LEVEL_M of its height (the track climbs over the gallery it leaves)
    backOnRide(v, y) {
        const p = v.projection;
        return p.index >= 0 && Math.abs(p.lateral || 0) <= (p.width || 0) / 2 + Game.CAMERA_TRACK_RIDE_M
            && Number.isFinite(p.y) && Math.abs(y - p.y) <= Game.CAMERA_TRACK_LEVEL_M;
    }

    // One frame of the hidden track in a timed ride: on it from the first frame the bike is on its surface until it is
    // back on the ride (as the camera's onTrack), the guide's off-route rule held there (WorldGuide.step), and the
    // bike's places on it kept every TRACK_RESTART.stepM for a restart (trackRestartPose)
    updateTrack() {
        const v = this.vehicle;
        const on = !v.crashed && this.trackUnder(v);
        this.onTrack = on || (!!this.onTrack && !this.backOnRide(v, v.position.y));
        if (this.environment.guide) this.environment.guide.track = this.onTrack;
        const log = this.trackPoses || (this.trackPoses = []);
        if (!this.onTrack) {
            log.length = 0;
            return;
        }
        const R = Game.TRACK_RESTART;
        if (!on || v.speed < R.leastMs) return;
        const last = log[log.length - 1];
        const step = last ? Math.hypot(v.position.x - last.x, v.position.z - last.z) : 0;
        if (last && step < R.stepM) return;
        log.push({ x: v.position.x, y: v.position.y, z: v.position.z, heading: v.yawAngle, m: last ? last.m + step : 0 });
        if (log.length > R.keep) log.shift();
    }

    // Where a restart on the hidden track puts the rider: on the track's centre line (WorldSurfaces.centre) at the
    // nearest place the bike was on it restartBackM (and `further`) or more behind its last, facing the way it went,
    // on the drawn ground, on the road (not a wall or the land) and clear of a building and the forts' solids
    // (Scenery.houseAt). Failing that the oldest place kept that is. {x, y, z, heading}, or null with none
    trackRestartPose(further = 0) {
        const log = this.trackPoses || [];
        const env = this.environment, ground = env.ground;
        const surfaces = ground && ground.data && ground.data.surfaces;
        if (!log.length || !surfaces || typeof surfaces.centre !== 'function') return null;
        const back = ((env.physics && env.physics.restartBackM) || 0) + Math.max(0, further);
        const end = log[log.length - 1].m;
        const safe = (pose) => {
            const c = surfaces.centre(pose.x, pose.z, pose.y, pose.heading, {});
            if (!c) return null;
            const y = ground.groundY(c.x, c.z, null);
            if (!Number.isFinite(y) || ground.kindAt(c.x, c.z) !== 'road') return null;
            if (env.scenery && typeof env.scenery.houseAt === 'function' && env.scenery.houseAt(c.x, c.z, Game.TRACK_RESTART.clearM)) return null;
            return { x: c.x, y, z: c.z, heading: c.heading };
        };
        for (let i = log.length - 1; i >= 0; i--) {
            if (end - log[i].m < back && i > 0) continue;
            const pose = safe(log[i]);
            if (!pose) continue;
            // (the places after it are of the ride that ended here: the next restart goes back from this one)
            log.length = i + 1;
            return pose;
        }
        return null;
    }

    // A restart on the hidden track: as restartInPlace (the pick-up after a crash, the counts, the guide's timers, the
    // steer ease), but
    // the rider is put down on the track (trackRestartPose), not on the ride, and the camera starts directly behind
    // the bike as the track's camera, with no cut from the ride's. The run's progress on the ride is left as it was
    restartOnTrack(pose, reason) {
        const { environment, vehicle, worldRun } = this;
        this.worldCrash = null;
        this.worldSinceRestartS = 0;
        this.addScore(-Math.min(500, this.score));
        const distanceSoFar = vehicle.distanceTraveled;
        const lay = Game.layOf(vehicle, reason);
        this.endWreck();
        vehicle.reset();
        vehicle.distanceTraveled = distanceSoFar;
        vehicle.position.set(pose.x, pose.y, pose.z);
        vehicle.yawAngle = pose.heading;
        vehicle.speed = 0;
        if (lay) vehicle.beginPickup(lay);
        vehicle.findNearestRoadSegment();
        if (typeof vehicle.syncWorldSurface === 'function' && vehicle.worldPhysics) vehicle.syncWorldSurface();
        vehicle.updateMesh();
        if (this.input) {
            if (this.input.steerEase) this.input.steerEase.reset();
            if (this.input.clearActions) this.input.clearActions();
        }
        if (environment.streamer && typeof environment.streamer.ensure === 'function') environment.streamer.ensure(pose.x, pose.z);
        this.removeRunOverlays();
        this.restarts++;
        if (this.leaderboardService) this.leaderboardService.recordRestart();
        environment.guide.reset();
        environment.guide.track = true;
        this.onTrack = true;
        worldRun.noteRestart();
        this.worldCamera.reset(pose.heading, true);
        if (this.atmosphereTrack) this.snapAtmosphere(this.atmosphereTrack, this.atmosphereUnit(vehicle.projection.s || 0), { environment, weatherSystem: this.weatherSystem });
        if (reason === 'crash') this.crashCallout = null;
        else showCallout(Game.WORLD_RESTART_TEXT[reason] || Game.WORLD_RESTART_TEXT.key, 'warn', Game.CALLOUT_MS.restart);
    }

    // A red light jumped at a roadworks site earns style, and says so (Roadworks.RED_RUN_STYLE): the oncoming traffic
    // in the single lane is the risk it is paid for. Once for each site in a ride, so going back for it earns nothing
    updateRoadworks() {
        const works = this.environment.roadworks;
        if (!works) return;
        for (const event of works.takeEvents()) {
            if (event.kind !== 'red') continue;
            const paid = this.redLightsPaid || (this.redLightsPaid = new Set());
            if (paid.has(event.site)) continue;
            paid.add(event.site);
            this.addScore(Roadworks.RED_RUN_STYLE);
            showCallout(`Jumped a red light ${HudRules.number(Roadworks.RED_RUN_STYLE, { sign: true })} style`, 'good', 2000);
        }
    }

    checkSpeedStreak(deltaTime) {
        if (this.vehicle.speed >= this.highSpeedThreshold) {
            this.speedStreakTime += deltaTime;
            
            // Award bonus every 5 seconds of high speed
            if (this.speedStreakTime - this.lastSpeedCheck >= 5) {
                const bonus = 250;
                this.addScore(bonus);
                this.showSpeedBonus();
                this.lastSpeedCheck = this.speedStreakTime;
            }
        } else {
            this.speedStreakTime = 0;
            this.lastSpeedCheck = 0;
        }
    }
    
    showSpeedBonus() {
        showCallout('Speed streak +250', 'gold', 1000);
    }
    
    checkNearMisses() {
        if (!this.traffic || !this.traffic.motorcycles) return;
        
        const playerPos = this.vehicle.position;
        const currentTime = performance.now();
        
        this.traffic.motorcycles.forEach((bike, index) => {
            if (!bike.bikeGroup) return;
            
            const bikePos = bike.bikeGroup.position;
            const dx = bikePos.x - playerPos.x;
            const dy = bikePos.y - playerPos.y;
            const dz = bikePos.z - playerPos.z;
            const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
            
            // Near miss if within 3 units and moving past
            if (distance < 3 && distance > 1.5 && Math.abs(dz) < 5) {
                const bikeKey = `${index}_${Math.floor(playerPos.z / 10)}`;
                
                if (!this.nearMissCheckedBikes.has(bikeKey)) {
                    this.nearMissCheckedBikes.add(bikeKey);
                    this.addScore(100);
                    this.showNearMissBonus();
                    
                    // Clean up old entries
                    if (this.nearMissCheckedBikes.size > 20) {
                        const keysArray = Array.from(this.nearMissCheckedBikes);
                        this.nearMissCheckedBikes.delete(keysArray[0]);
                    }
                }
            }
        });
    }
    
    showNearMissBonus() {
        showCallout('Near miss +100', 'gold', 900);
    }
    
    showCollisionWarning() {
        showCallout('Collision!', 'bad', Game.CALLOUT_MS.collision);
    }
    
    checkJumpScoring() {
        // A world's flight under Vehicle.AIR.shortS is a skip off a crest, not a jump: no sound and no score
        const v = this.vehicle;
        const short = v.worldPhysics && typeof Vehicle !== 'undefined' && Vehicle.AIR ? Vehicle.AIR.shortS : 0;
        // Check if we just started jumping (on a world, once the flight is long enough to be one)
        if (v.isJumping && !this.jumpSounded && (v.airTime || 0) >= short) {
            this.jumpSounded = true;
            this.soundManager.playJumpSound();
        }
        if (!v.isJumping) this.jumpSounded = false;

        if (!this.vehicle.isJumping) {
            // Check if we just landed
            if (this.wasJumping) {
                this.wasJumping = false;
                if (short && v.lastLanding && v.lastLanding.airS < short) return;
                
                // Calculate jump score based on air time and rotation
                // land() zeroes jumpRotation, so read the value it saved
                const jumpRotation = Math.abs(this.vehicle.lastJumpRotation || 0);
                let jumpScore = 50; // Base jump score
                
                // Bonus for flips
                if (jumpRotation > Math.PI * 1.5) {
                    // More than 1.5 rotations
                    jumpScore += 500;
                    this.showJumpBonus("DOUBLE FLIP! +500");
                } else if (jumpRotation > Math.PI * 0.8) {
                    // Nearly full rotation
                    jumpScore += 200;
                    this.showJumpBonus("FLIP! +200");
                } else if (jumpRotation > Math.PI * 0.4) {
                    // Half rotation
                    jumpScore += 100;
                    this.showJumpBonus("HALF FLIP! +100");
                }
                
                jumpScore *= this.comboMultiplier;
                this.addScore(jumpScore);
                
                // Increase combo for successful jump
                this.combo++;
                if (this.combo >= 3) {
                    this.comboMultiplier = Math.min(this.combo / 2, 5);
                }
            }
        } else {
            this.wasJumping = true;
        }
    }
    
    static readHighScore() {
        try {
            const score = Number(localStorage.getItem('motorcycleHighScore'));
            return Number.isSafeInteger(score) && score >= 0 ? score : 0;
        } catch (error) {
            console.warn('High score unavailable, starting from zero', error);
            return 0;
        }
    }

    addScore(points) {
        // A score that is not a number can never come back: refuse the award, not the score
        if (!Number.isFinite(points)) {
            console.warn(`addScore: ${points} points refused`);
            return;
        }
        this.score += Math.round(points);
        this.updateScoreDisplay();
        
        // Update high score if needed
        if (this.score > this.highScore) {
            this.highScore = this.score;
            if (!this.scoreStorageFailed) {
                try {
                    localStorage.setItem('motorcycleHighScore', this.highScore.toString());
                } catch (error) {
                    // A streak can set a record every frame while storage is full.
                    this.scoreStorageFailed = true;
                    console.warn('High score kept for this page only', error);
                }
            }
        }
    }
    
    // Race time as shown: frozen at the finish and while paused. A restart adds nothing: every second on the clock is
    // one the rider is seen to spend (a crash's fall and pick-up, Vehicle.PICKUP), so a ghost's time is its ride
    raceElapsed() {
        if (this.finished) return this.finishTime;
        if (this.paused && this.pauseStartedAt) return this.pauseStartedAt - this.startTime;
        return this.now() - this.startTime;
    }

    updateScoreDisplay() {
        if (!this.hud) return;
        if (typeof this.startTime === 'number') {
            this.hud.setTime(RaceTiming.formatTime(Math.max(0, this.raceElapsed())));
        }
        this.hud.setScore(this.score);
        this.hud.setCombo(this.combo);
    }
    
    
    showJumpBonus(text) {
        showCallout(text, 'gold', 1000);
    }

    showWheelieHelpNotification() {
        const touch = document.body.classList.contains('touch');
        showCallout(touch ? 'Tip: tap Wheelie' : 'Tip: Space for a wheelie', 'gold', 3000);
    }

    // A wall brushed with the tyres and ridden on from (Vehicle.brush): said once for each contact, with the tyre's
    // screech. A touch that ended as a crash says the crash
    sayBrush() {
        if (!this.vehicle.brushNew) return;
        this.vehicle.brushNew = false;
        if (this.vehicle.crashed || this.finished) return;
        this.soundManager.playTireScreech();
        showCallout(Game.BRUSH_TEXT, 'warn', Game.CALLOUT_MS.brush);
    }

    // A rider who cannot reach the ground on a slope (Vehicle.footReach) is nearly stopped on one: said once each time,
    // so the fall that a stop there brings is never a surprise
    sayFoot() {
        if (!this.vehicle.footWarnNew) return;
        this.vehicle.footWarnNew = false;
        if (this.vehicle.crashed || this.finished) return;
        showCallout(Game.FOOT_TEXT, 'warn', Game.CALLOUT_MS.foot);
    }

    onWindowResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    // The one restart of a world, for every reason: the rider goes on from where the bike last was on the road
    // (WorldRun.restartPlace: a few metres back, on its own side, in the open lane through a roadworks site), facing
    // along the ride at a standstill. A checkpoint is a timing line and nothing else. No dialog asks: a crash comes
    // here by itself once its fall has played (updateWorldCrash), and the bike is put down lying, for the rider to pick
    // up while the clock runs (Vehicle.PICKUP). The run stays valid; a restart adds nothing to the clock (every second
    // of it is seen), it is counted once, and the guide's timers and the cut rule start again. It only ever puts the
    // rider back (WorldRun.restartPlace), so no restart gains ground.
    restartInPlace(reason) {
        if (this.freeRoam && this.roam) {
            this.restartRoam(reason);
            return;
        }
        const { environment, vehicle, worldRun } = this;
        const route = environment.route;
        // (further back each time the place itself has crashed the rider twice running: beginWorldCrash)
        const streak = this.worldCrashStreak || 0;
        // On the hidden track the rider goes back on the track, not the ride (restartOnTrack)
        if (this.onTrack) {
            const pose = this.trackRestartPose(streak >= 2 ? (streak - 1) * Game.WORLD_CRASH.backStepM : 0);
            if (pose) {
                this.restartOnTrack(pose, reason);
                return;
            }
        }
        this.onTrack = false;
        if (this.trackPoses) this.trackPoses.length = 0;
        if (environment.guide) environment.guide.track = false;
        const { s, lateral } = worldRun.restartPlace(environment.roadworks, streak >= 2 ? (streak - 1) * Game.WORLD_CRASH.backStepM : 0);
        const point = route.sample(s, {});
        this.worldCrash = null;
        this.worldSinceRestartS = 0;

        this.addScore(-Math.min(500, this.score));

        const distanceSoFar = vehicle.distanceTraveled;
        const lay = Game.layOf(vehicle, reason);
        this.endWreck();
        vehicle.reset();
        vehicle.distanceTraveled = distanceSoFar;
        vehicle.position.set(point.x + lateral * Math.cos(point.heading), point.y, point.z - lateral * Math.sin(point.heading));
        vehicle.yawAngle = point.heading;
        vehicle.speed = 0;
        // After a crash the bike is put down lying as it fell, and the rider picks it up (Vehicle.PICKUP)
        if (lay) vehicle.beginPickup(lay);
        vehicle.findNearestRoadSegment();
        vehicle.updateMesh();
        // A key held through the fall starts again from nothing (the steer ease's ramp), and a key pressed during it
        // does not fire after it
        if (this.input) {
            if (this.input.steerEase) this.input.steerEase.reset();
            if (this.input.clearActions) this.input.clearActions();
        }
        // The ground under the place is held until the data is there; until then it reads the far grid
        environment.place(s);

        this.removeRunOverlays();
        this.restarts++;
        if (this.leaderboardService) this.leaderboardService.recordRestart();

        environment.guide.reset();
        worldRun.noteRestart();
        worldRun.restartAt(s);
        this.worldCamera.reset(point.heading);
        // Nothing stands where the rider is put down (Traffic.clearAround: the cars, the riders, the single lanes), and
        // inside a single lane the lights are the rider's (Roadworks.admit)
        if (this.traffic) this.traffic.clearAround(route.toUnits(s), Math.ceil(Game.RESTART_CLEAR_SEGMENTS * 20 / route.unitM));
        // (what the rider knocked over stays down for the rest of the ride: Roadworks.rejoin, not reset)
        if (environment.roadworks) {
            environment.roadworks.rejoin();
            environment.roadworks.admit(s);
        }
        this.snapAtmosphere(this.atmosphereTrack, this.atmosphereUnit(s), {
            environment,
            weatherSystem: this.weatherSystem
        });
        // A crash has said its cause during the fall, and the call-out stays up while the rider picks the bike up
        // (CALLOUT_MS.crash): the bike lies on the road under it, so it reads as the crash it was. Any other restart
        // says why the rider is back on the road
        if (reason === 'crash') this.crashCallout = null;
        else showCallout(Game.WORLD_RESTART_TEXT[reason] || Game.WORLD_RESTART_TEXT.key, 'warn', Game.CALLOUT_MS.restart);
    }

    // Fast travel (js/world/travel.js): from the pause panel, or with its key while riding (the ride pauses under it).
    // A pick takes the bike there and rides on; Back goes back to where it was opened from
    openTravel() {
        if (!this.freeRoam || !this.environment || typeof FastTravel === 'undefined') return;
        const fromRide = !this.paused;
        if (fromRide) this.pauseRace({ panel: false });
        const s = this.worldStreamS ? this.worldStreamS() : this.vehicle.routeS;
        FastTravel.show(document, FreeRoam.destinations(this.environment), s, (dest) => {
            // (the ride stays paused, its panel down, until the land at the place is in)
            FastTravel.hide(document);
            if (typeof WorldCredits !== 'undefined') WorldCredits.hidePause();
            this.travelTo(dest).then(() => this.resumeRace(), (error) => {
                console.error('Fast travel: the land did not load', error);
                this.resumeRace();
            });
        }, () => {
            FastTravel.hide(document);
            if (fromRide) this.resumeRace();
        });
    }

    // Photo mode (js/world/photo.js): from the pause panel, or with its key while riding (the ride pauses under it). The
    // HUD goes, a camera of the rider's own goes round the bike; Back returns to where it was opened from
    openPhoto() {
        if (!(this.freeRoam || this.stopScene) || !this.environment || typeof PhotoMode === 'undefined' || this.photo) return;
        const fromRide = !this.paused;
        if (fromRide) this.pauseRace({ panel: false });
        const ground = this.environment.ground;
        this.photo = new PhotoMode(this.vehicle, (x, z) => ground.groundY(x, z, null));
        document.body.classList.add('photo-mode');
        const bar = PhotoMode.bar(document, (name) => {
            const photo = this.photo;
            if (!photo) return;
            if (name === 'left') photo.orbit(-1);
            else if (name === 'right') photo.orbit(1);
            else if (name === 'up') photo.tilt(1);
            else if (name === 'down') photo.tilt(-1);
            else if (name === 'closer') photo.zoom(-1);
            else if (name === 'further') photo.zoom(1);
            else if (name === 'save') this.savePhoto();
            else if (name === 'done') done();
        });
        const done = () => {
            Modals.close(bar);
            document.body.classList.remove('photo-mode');
            this.photo = null;
            if (fromRide) this.resumeRace();
        };
        Modals.open(bar, { cancel: done, under: 'hide' });
    }

    // The picture as the photo camera sees it, drawn and read in one go (the canvas keeps no frame between draws), and
    // handed to the browser as a PNG to save
    savePhoto() {
        try {
            this.photo.apply(this.camera);
            this.graphics.render(this.scene, this.camera);
            const url = this.renderer.domElement.toDataURL('image/png');
            const link = document.createElement('a');
            link.href = url;
            link.download = PhotoMode.fileName(new Date());
            link.click();
            this.lastPhoto = { bytes: url.length, name: link.download };
            showCallout('Picture saved', 'good', Game.CALLOUT_MS.restart);
        } catch (error) {
            console.error('Photo mode: the picture could not be saved', error);
            showCallout('The picture could not be saved', 'warn', Game.CALLOUT_MS.restart);
        }
    }

    // This frame on the tape a replay is made of (ReplayTape), and the offer of one as a crash or a jump is over
    tapeFrame(dt) {
        const env = this.environment, v = this.vehicle;
        if (typeof ReplayTape === 'undefined' || !env || !env.isWorld || !v || !v.group) return;
        const tape = this.tape || (this.tape = new ReplayTape());
        if (this.hintS > 0 && (this.hintS -= dt) <= 0) this.hideReplayHint();
        if (this.foot || this.drone || this.finished || !(dt > 0)) return;
        const { position: at } = v, fall = v.riderFall, R = ReplayTape.RULE, roots = [{ object: v.group }], wreck = this.wreck;
        if (wreck) {
            for (const { group, other } of wreck.bodies) roots.push({ object: group, stays: !!other.keeps });
            for (const { mesh } of wreck.pieces) roots.push({ object: mesh });
            for (const { mesh } of wreck.shards || []) roots.push({ object: mesh });
            if (wreck.glow) roots.push({ object: wreck.glow.mesh });
        }
        for (const group of this.trafficGroups()) {
            if (group.visible && group.parent && Math.hypot(group.position.x - at.x, group.position.z - at.z) < R.nearM && !roots.some(({ object }) => object === group)) roots.push({ object: group });
        }
        const hit = wreck && wreck.bodies[0], rider = fall && fall.on ? fall.p : { x: at.x, y: at.y + 0.9, z: at.z };
        const take = tape.frame(dt, {
            kind: v.crashed && wreck ? 'crash' : this.jumpCine ? 'jump' : null, roots, camera: this.camera, rider,
            bike: { x: at.x, y: at.y + 0.5, z: at.z }, other: hit ? { x: hit.group.position.x, y: hit.group.position.y + 0.6, z: hit.group.position.z } : null
        });
        if (hit && tape.take) tape.take.otherName = hit.other.keeps ? 'what was hit' : hit.kind === 'bike' ? 'the other bike' : 'the car';
        if (take) this.showReplayHint(take);
    }

    // The groups of the cars, the bikes and the riders of the group
    trafficGroups() {
        const { traffic } = this;
        return traffic ? [...traffic.cars, ...traffic.motorcycles].filter(one => !one.waiting).map(one => one.carGroup || one.bikeGroup || one.group).filter(group => group && group.isObject3D) : [];
    }

    showReplayHint({ kind }) {
        this.hideReplayHint();
        if (document.getElementById('drone-hint')) return;
        const box = document.createElement('div');
        box.id = 'replay-hint';
        box.className = 'drone-hint panel';
        const text = document.createElement('span');
        text.textContent = `See the ${kind} again${document.body.classList.contains('touch') ? '' : ': B'}`;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn';
        button.textContent = 'Replay';
        button.addEventListener('click', (event) => { event.stopPropagation(); this.openReplay(); });
        box.append(text, button);
        document.body.appendChild(box);
        this.hintS = Game.REPLAY_HINT_S;
    }

    hideReplayHint() {
        const box = document.getElementById('replay-hint');
        if (box) box.remove();
        this.hintS = 0;
    }

    static get REPLAY_HINT_S() { return 9; }

    canReplay() {
        const env = this.environment, v = this.vehicle;
        if (typeof Replay === 'undefined' || !this.tape || !env || !env.isWorld || !v || this.replay || this.photo || this.freeFly || this.drone || this.foot || this.worldConfirm || v.crashed || this.wreck) return false;
        return this.tape.takes.length > 0 || !!this.tape.take;
    }

    // The last crash or big jump again (js/replay.js; .agent/system/ui.md, "The replay"): while riding, from the pause
    // panel or from the result card. The ride pauses under it, clock and all, and goes on as it was
    openReplay() {
        if (!this.canReplay()) return false;
        // (a jump whose tail still runs ends here)
        if (this.tape.take) this.tape.finish();
        if (!this.tape.takes.length) return false;
        this.hideReplayHint();
        const fromRide = !this.paused, cam = this.camera;
        if (fromRide) this.pauseRace({ panel: false });
        const { bar, said, time, buttons } = ReplayBar.build(document, (name, value) => this.replayAct(name, value));
        const hidden = new Set([this.vehicle.group, ...this.trafficGroups()]);
        const state = this.replay = { bar, said, time, buttons, fromRide, view: new ReplayView(), speed: 0.5, plays: true, follow: 'rider', film: null, middle: new THREE.Vector3(), sun: new THREE.Vector3(),
            hidden: [...hidden].map(object => ({ object, was: object.visible })), near: null, index: this.tape.takes.length - 1, going: false,
            saved: { position: cam.position.clone(), quaternion: cam.quaternion.clone(), up: cam.up.clone(), fov: cam.fov } };
        state.off = ReplayBar.drag(this.renderer.domElement, {
            turn: (dx, dy) => { this.freeReplay(); state.view.turn(-dx * ReplayView.RULE.dragRad, dy * ReplayView.RULE.dragRad); },
            zoom: (times) => { this.freeReplay(); state.view.zoom(times); }
        });
        document.body.classList.add('replay-mode');
        Modals.open(bar, {
            cancel: () => this.replayAct('done'), focus: bar, under: 'hide',
            onKey: (event) => {
                const { view } = state, { keyRad, step } = ReplayView.RULE, ways = { ArrowLeft: [-keyRad, 0], ArrowRight: [keyRad, 0], ArrowUp: [0, keyRad], ArrowDown: [0, -keyRad] };
                const way = ways[event.code], nearer = ['Equal', 'NumpadAdd'].includes(event.code), further = ['Minus', 'NumpadSubtract'].includes(event.code);
                if (!way && !nearer && !further) return false;
                this.freeReplay();
                if (way) view.turn(...way);
                else view.zoom(nearer ? 1 / step : step);
                return true;
            }
        });
        this.loadReplay();
        return true;
    }

    // One of the films kept, from its start. One of a place the ride has left behind has its land fetched first
    loadReplay() {
        const state = this.replay, { takes } = this.tape;
        if (state.film) state.film.dispose(this.liveShapes(state));
        const film = state.film = new Replay(takes[state.index]);
        // (a thing by the road that the crash moved lies where it came to rest: only its copy is seen)
        for (const slot of film.parts.keys()) {
            if (!slot.stays) continue;
            let top = slot.mesh;
            while (top.parent && !/^struck:/.test(top.name)) top = top.parent;
            if (/^struck:/.test(top.name) && !state.hidden.some(({ object }) => object === top)) state.hidden.push({ object: top, was: top.visible });
        }
        this.scene.add(film.group);
        film.show(0);
        state.view = Object.assign(new ReplayView(), { distance: state.view.distance });
        if (state.follow === 'other' && !film.hasOther) state.follow = 'rider';
        state.gif = state.saves = null;
        this.sayReplay();
        const at = { x: film.bike.x, y: film.bike.y, z: film.bike.z };
        if (Math.hypot(at.x - this.vehicle.position.x, at.z - this.vehicle.position.z) < 250) return;
        const near = this.environment.route.project(at.x, at.z, null, {});
        state.going = true;
        this.sayReplay();
        this.environment.streamer.settle(at, near.index >= 0 ? near.s : this.environment.startS).catch(error => console.warn('The place of the replay did not load', error)).then(() => {
            if (this.replay !== state || state.film !== film) return;
            state.going = false;
            this.sayReplay();
        });
    }

    // The shapes something other than the film draws: their room on the graphics card stays
    liveShapes(state) {
        const live = new Set();
        for (const { object } of state.hidden) object.traverse(o => { if (o.geometry) live.add(o.geometry); });
        return live;
    }

    freeReplay() {
        const { view, middle } = this.replay;
        if (!view.film || this.replay.gif) return;
        view.free(this.camera, middle);
        this.sayReplay();
    }

    replayAct(name, value) {
        const state = this.replay;
        if (!state) return;
        const { film, view } = state;
        if (name === 'done') { this.closeReplay(); return; }
        if (name === 'gif' && state.gif) { state.gif = null; this.sayReplay(); return; }
        if (state.gif) return;
        if (name === 'play') state.plays = !state.plays;
        else if (name === 'seek') { state.plays = false; film.show(value * film.length); }
        else if (name === 'speed') { const all = ReplayBar.SPEEDS; state.speed = all[(all.indexOf(state.speed) + 1) % all.length]; state.saves = null; }
        else if (name === 'film') { view.asFilmed(this.camera); state.saves = null; }
        else if (name === 'follow') {
            const all = film.hasOther ? ['rider', 'bike', 'other'] : ['rider', 'bike'];
            state.follow = all[(all.indexOf(state.follow) + 1) % all.length];
            if (view.film) this.freeReplay();
            else view.begin(this.camera);
        } else if (name === 'other') { state.index = (state.index + this.tape.takes.length - 1) % this.tape.takes.length; this.loadReplay(); return; }
        else if (name === 'gif') this.beginGif();
        else if (name === 'save') this.saveGif();
        this.sayReplay();
    }

    sayReplay() {
        const state = this.replay, { buttons, said, view, film, gif, saves } = state, busy = !!gif, takes = this.tape.takes.length;
        const kind = film.take.kind === 'crash' ? 'Crash' : 'Jump';
        const finger = document.body.classList.contains('touch');
        said.textContent = state.going ? 'Fetching the place…' : busy ? `Making the GIF: ${Math.round(gif.n / gif.all * 100)}%` : state.wrong ? state.wrong
            : `${kind}${takes > 1 ? ` ${state.index + 1} of ${takes}` : ''} · ${finger ? 'drag to look round, two fingers to zoom' : 'drag to look round, wheel to zoom'}`;
        buttons.play.textContent = state.plays ? 'Pause (P)' : 'Play (P)';
        buttons.speed.textContent = `Speed ${{ 0.25: '¼', 0.5: '½', 1: '1' }[state.speed]}× (S)`;
        buttons.follow.textContent = `Follow: ${{ rider: 'rider', bike: 'bike', other: film.take.otherName || 'the other' }[state.follow]} (T)`;
        buttons.film.hidden = view.film;
        buttons.other.hidden = takes < 2;
        buttons.gif.textContent = busy ? 'Stop (G)' : 'Make a GIF (G)';
        buttons.save.hidden = busy || !saves;
        if (saves) buttons.save.textContent = `${saves.share ? 'Share' : 'Save'} the GIF, ${(saves.file.size / 1e6).toFixed(1)} MB (D)`;
        for (const name of ['play', 'speed', 'film', 'follow', 'other']) buttons[name].disabled = busy;
        state.time.disabled = busy;
    }

    // One frame of it: the copies, the camera, the land round it
    stepReplay(dt) {
        const state = this.replay, { film, view, middle, gif } = state, env = this.environment, cam = this.camera;
        for (const { object } of state.hidden) object.visible = false;
        if (this.pickupFadeEl) this.pickupFadeEl.style.opacity = '0';
        if (gif) film.show(gif.next < 0 ? gif.times[Math.floor((gif.n + 0.5) / ReplayBar.GIF.learns * gif.times.length)] : gif.times[gif.next]);
        else if (state.plays && !state.going) film.show(film.at >= film.length ? 0 : film.at + dt * state.speed);
        if (!gif && document.activeElement !== state.time) state.time.value = String(Math.round(film.at / Math.max(0.01, film.length) * 1000));
        middle.copy(film[state.follow]);
        const ground = (x, z) => env.ground.groundY(x, z, null);
        // (a film's own time, for a camera that has to come out from behind something)
        view.place(cam, film, middle, gif ? ReplayBar.GIF.every / 100 : dt, { ground, blocked: this.lookBlocked(middle) });
        // The world streams round the place, as round the free fly's camera; the ride's own clock stands
        state.near = env.route.project(film.bike.x, film.bike.z, state.near, state.near || {});
        if (dt > 0) env.streamClockMs += dt * 1000;
        this.watchWindow(dt);
        env.update(film.bike, state.near.index >= 0 ? state.near.s : env.startS, null, Game.SECTION_BUDGET_MS, 0);
        this.updateShadowCamera(state.sun.copy(film.bike));
        this.stepWeather(dt);
        this.stepSceneryView(dt);
        this.graphics.update(dt, 0, 0);
        if (typeof Quality !== 'undefined') this.holdQuality(Quality.RULES.spikeGraceMs);
    }

    // The film as a GIF, seen as it is made: first a few pictures from all of it for the palette, then each in turn
    beginGif() {
        const state = this.replay, canvas = this.renderer.domElement, { width, height, times } = ReplayBar.gifOf(canvas.width, canvas.height, state.film, state.speed);
        const small = document.createElement('canvas');
        Object.assign(small, { width, height });
        state.saves = state.wrong = null;
        state.gif = { times, n: 0, next: -1, all: times.length + ReplayBar.GIF.learns, maker: new Gif(width, height, { every: ReplayBar.GIF.every }), paint: small.getContext('2d', { willReadFrequently: true }), width, height };
        state.gif.paint.imageSmoothingQuality = 'high';
        state.view.ease = 1;
    }

    // Read as soon as it is drawn: the canvas keeps no picture between frames
    drawnReplay() {
        const state = this.replay, { gif } = state;
        if (!gif || state.going) return;
        try {
            gif.paint.drawImage(this.renderer.domElement, 0, 0, gif.width, gif.height);
            const { data } = gif.paint.getImageData(0, 0, gif.width, gif.height);
            if (gif.next < 0) gif.maker.learn(data);
            else gif.maker.add(data);
            gif.n++;
            if (gif.n >= ReplayBar.GIF.learns) gif.next++;
            if (gif.next >= gif.times.length) {
                state.gif = null;
                const file = new File([gif.maker.finish()], PhotoMode.fileName(new Date()).replace(/png$/, 'gif'), { type: 'image/gif' });
                const finger = document.body.classList.contains('touch');
                state.saves = { file, share: !!(finger && navigator.canShare && navigator.canShare({ files: [file] })) };
                this.lastGif = { bytes: file.size, name: file.name, frames: gif.times.length, width: gif.width, height: gif.height };
                // (a phone shares only from a tap of its own)
                if (!state.saves.share) this.saveGif();
            }
        } catch (error) {
            console.error('The GIF could not be made', error);
            state.gif = null;
            state.wrong = 'The GIF could not be made';
        }
        this.sayReplay();
    }

    saveGif() {
        const { saves } = this.replay;
        if (!saves) return;
        if (saves.share) {
            navigator.share({ files: [saves.file] }).catch(error => { if (error.name !== 'AbortError') console.error('The GIF was not shared', error); });
            return;
        }
        const url = URL.createObjectURL(saves.file), link = document.createElement('a');
        link.href = url;
        link.download = saves.file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    // Back to where it was opened from. A bike whose land the film's place had taken is waited for before the ride goes on
    closeReplay() {
        const state = this.replay;
        if (!state) return false;
        const { film, saved, hidden } = state, cam = this.camera, v = this.vehicle, env = this.environment;
        const far = Math.hypot(film.bike.x - v.position.x, film.bike.z - v.position.z) >= 250;
        this.replay = null;
        state.off();
        film.dispose(this.liveShapes(state));
        for (const { object, was } of hidden) object.visible = was;
        Modals.close(state.bar);
        document.body.classList.remove('replay-mode');
        // (the dip to black as the pick-up has it)
        this.pickupFadeShown = -1;
        cam.position.copy(saved.position);
        cam.quaternion.copy(saved.quaternion);
        cam.up.copy(saved.up);
        cam.fov = saved.fov;
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
        this.updateShadowCamera();
        if (this.input && this.input.clearActions) this.input.clearActions();
        const back = () => { if (state.fromRide && !this.replay && !this.worldConfirm) this.resumeRace(); };
        if (far) env.streamer.settle(v.position, this.worldStreamS()).catch(error => console.warn('The land round the bike did not load', error)).then(back);
        else back();
        return true;
    }

    // The drone (js/world/drone.js; .agent/system/ui.md, "The drone"): a hidden find. A bike standing for a second in
    // a place with `egg: 'drone'` shows the hint once a ride; Drone.KEY (or the hint's button) there takes it out. The
    // ride goes on under it (a timed ride's clock runs) and keeps no time. Not in the stop scene, a dialog, free fly or
    // photo mode, or once the line is crossed
    openDrone() {
        if (typeof DroneSession === 'undefined' || this.drone) return false;
        const env = this.environment, v = this.vehicle;
        if (!env || !env.isWorld || !v || this.paused || this.finished || this.stopScene || this.freeFly || this.photo || this.foot || this.worldConfirm || v.crashed) return false;
        const place = this.droneSpot && this.droneSpot.ready;
        if (!place || Math.abs(v.speed) > 0.3) return false;
        this.hideDroneHint();
        env.trusted = false;
        this.droneEase = null;
        this.drone = new DroneSession(this, place);
        return true;
    }

    // The drone put away: the rider back on the bike, the chase camera eased back from the drone's view over
    // Drone.VIEW.blendS (`ease` false: at once, for a restart)
    closeDrone(ease = true) {
        const session = this.drone;
        if (!session) return false;
        this.drone = null;
        const last = session.close();
        this.droneEase = ease ? { from: last, t: 0, fov: session.saved.fov } : null;
        if (!ease) { this.camera.fov = session.saved.fov; this.camera.updateProjectionMatrix(); }
        if (this.input && this.input.clearActions) this.input.clearActions();
        return true;
    }

    // Whether the ride has the mouse (MouseLook): it runs, with no other camera, no dialog and no panel that needs the
    // cursor
    mouseWanted() {
        return !!(this.vehicle && this.environment && !this.paused && !this.finished && !this.stopScene && !this.freeFly && !this.photo && !this.foot && !this.drone
            && !this.worldConfirm && !Modals.top() && !(this.tuningPanel && this.tuningPanel.open));
    }

    // The mouse's turn of the view, over the chase camera's own pose. A crash and a big jump have their own camera
    stepMouseLook(dt) {
        const look = this.mouseLook, v = this.vehicle, env = this.environment;
        if (!look || !look.wanted) return;
        if (this.crashCine || this.jumpCine || v.crashed || v.fallingOffCliff) { look.center(); return; }
        look.step(dt, v.speed);
        look.place(this.camera, v.renderPosition || v.position, dt, this.lookBlocked(v.position));
    }

    // Whether something stands between two points of a look round `at`: the land, a roof, a house, a wall. Null for nowhere
    lookBlocked(at) {
        const env = this.environment;
        if (!env.isWorld) return null;
        const clear = MouseLook.RULE.clearM, ground = env.ground;
        // (under a roof it stays under one: out of a tunnel's side is the inside of the hill)
        const roofAt = (x, z, y) => env.tubeRoofY(x, z, y), roofed = Number.isFinite(roofAt(at.x, at.z, at.y));
        return (a, b) => {
            const land = ground.tileHeight(b.x, b.z, false);
            if (Number.isFinite(land) && b.y < land + clear) return true;
            const roof = roofAt(b.x, b.z, at.y);
            if (roofed && !Number.isFinite(roof)) return true;
            if (Math.min(roof, env.overheadY(b.x, b.z, at.y)) < b.y + clear) return true;
            if (env.scenery && env.scenery.houseAt && env.scenery.houseAt(b.x, b.z, clear)) return true;
            return typeof DroneWorld !== 'undefined' && !!DroneWorld.hit(env, a, b, clear * 0.6);
        };
    }

    // A big jump in slow motion from the bike's side (JumpCine): started in the first moments of the flight, once a frame
    stepJumpCine(dt) {
        if (typeof JumpCine === 'undefined') return;
        const env = this.environment, v = this.vehicle;
        if (!env || !env.isWorld || !v) return;
        if (!this.jumpCine) {
            if (!v.isJumping) { this.jumpJudged = false; return; }
            if (this.jumpJudged || v.crashed || this.finished || this.stopScene || this.drone || (v.airTime || 0) < 0.08) return;
            // (once a flight: a small one stays small)
            this.jumpJudged = true;
            const ground = (x, z) => env.ground.groundY(x, z, null);
            const clear = (eye, at) => {
                const a = { x: at.x, y: at.y + 0.8, z: at.z }, near = StopScene.facesNear((x, z, reach) => env.cameraFaces(x, z, reach), (eye.x + a.x) / 2, (eye.z + a.z) / 2, 12);
                return EndShot.faceShare(near, a, eye, 0) >= 1;
            };
            this.jumpCine = JumpCine.begin(v, { ground, clear });
            if (this.jumpCine) this.jumpCine.view = StopScene.showBars(document);
            return;
        }
        const cine = this.jumpCine;
        cine.step(dt, v);
        if (cine.down && cine.view) { StopScene.hideBars(cine.view); cine.view = null; }
        if (cine.done || this.finished || this.stopScene || this.drone) { this.endJumpCine(); return; }
        cine.place(this.camera, v);
        const at = v.renderPosition || v.position;
        if (cine.aim) this.keepCine(cine, { x: at.x, y: at.y + 0.9, z: at.z }, cine.aim, dt);
    }

    // The rider in the picture of a jump's or a crash's camera, with nothing between (CineView)
    keepCine(cine, rider, look, dt) {
        if (typeof CineView === 'undefined') return;
        if (!cine.keeper) cine.keeper = new CineView(CineView.worldOf(this.environment));
        cine.keeper.keep(this.camera, rider, look, cine.w, dt);
    }

    // The instruments go while a camera of a jump or a crash has the view, a small fall's too, and come back with the
    // ride. (What a finger holds on a touch screen stays there unseen: its press goes on)
    showCinema() {
        document.body.classList.toggle('cinema', !!((this.jumpCine && this.jumpCine.view) || this.crashCine));
    }

    // A world crash has happened (Wreck): what was hit, its damage, and the scene of it. Once a crash, from wherever it is
    // raised; a crash nothing announced is picked up by stepWreck
    beginWreck() {
        const env = this.environment, v = this.vehicle;
        if (typeof Wreck === 'undefined' || !env || !env.isWorld || !v || !v.crashed || this.wreck || this.finished) return;
        const block = v.riderBlock, heading = Number.isFinite(v.rodeYaw) ? v.rodeYaw : v.yawAngle;
        const wall = v.crashWhy === 'wall' || v.crashWhy === 'building' || !!(block && block.on);
        if (wall && !v.hitVehicle && !(v.riderHit && v.riderHit.on)) {
            if (block && block.on) v.hitFrom(v.position.x - block.x, v.position.z - block.z);
            else v.hitFrom(-Math.sin(heading), -Math.cos(heading));
        }
        const over = (x, z) => env.ground.groundY(x, z, null);
        // (the drawn ground on the bike's own strand of the road, where another passes over or under: what the tyres stand on)
        // (it looks along the road only near the bike: what went further off has the ground there)
        const ground = (x, z) => (Math.hypot(x - v.position.x, z - v.position.z) < 14 ? v.drawnGroundY(x, z) : over(x, z));
        this.wreck = new Wreck.Scene(v, { scene: this.scene, ground, other: v.hitVehicle || null, wall, traffic: this.traffic });
        v.hitVehicle = null;
        this.endJumpCine();
        const clear = (eye, at) => {
            const near = StopScene.facesNear((x, z, reach) => env.cameraFaces(x, z, reach), (eye.x + at.x) / 2, (eye.z + at.z) / 2, 12);
            return EndShot.faceShare(near, at, eye, 0) >= 1;
        };
        this.crashCine = this.drone || this.foot || this.stopScene ? null : CrashCine.begin(this.wreck, v, { ground: over, clear, from: this.camera });
        if (this.crashCine && !this.crashCine.calm) this.crashCine.view = StopScene.showBars(document);
    }

    // One step of it on the physics' time; it is over as soon as the bike is put back on the road
    stepWreck(dt) {
        if (!this.wreck) {
            if (this.vehicle.crashed) this.beginWreck();
            return;
        }
        if (!this.vehicle.crashed || this.finished) this.endWreck();
        else this.wreck.step(dt);
    }

    // A mirror broken off in passing (Mirrors.clip): it flies off the car, and the bike's own from the bike
    clipMirror({ car, side, own, pace }) {
        const v = this.vehicle, env = this.environment, group = car.carGroup;
        const loose = this.looseParts || (this.looseParts = new LooseParts(this.scene, (x, z) => env.ground.groundY(x, z, null)));
        const off = (mark, at, sx, sz, away) => {
            // (Mirrors.lose has marked the car's as gone for the box: it is still drawn)
            if (mark.root.userData.mirrorsGone) mark.root.userData.mirrorsGone[at] = false;
            for (const mesh of mark.mirror(at)) loose.add(mesh, new THREE.Vector3(sx + away.x * (1 + pace * 0.05), 1.4 + pace * 0.06, sz + away.z * (1 + pace * 0.05)));
            Mirrors.lose(mark.root, at);
        };
        const sin = Math.sin(v.yawAngle), cos = Math.cos(v.yawAngle), way = group.rotation.y, speed = car.currentSpeed || 0;
        const mean = [(Math.sin(way) * speed + sin * v.speed) / 2, (Math.cos(way) * speed + cos * v.speed) / 2], out = { x: Math.cos(way) * side, z: -Math.sin(way) * side };
        off(car.damage && car.damage.root === group ? car.damage : (car.damage = new Damage.Body(group, () => false, car.kind)), side, mean[0], mean[1], out);
        if (pace >= Mirrors.RULE.ownMs && !Mirrors.gone(v.group, own)) off(v.damage || (v.damage = new Damage.Body(v.group, (o) => o === v.rider || o.userData.ghost)), own, mean[0], mean[1], { x: cos * own * 0.3, z: -sin * own * 0.3 });
        if (this.soundManager && this.soundManager.playMirror) this.soundManager.playMirror(Math.min(1, pace / 28));
        if (!this.finished) showCallout('Clipped a mirror', 'warn', Game.CALLOUT_MS.bump);
    }

    endWreck() {
        if (this.wreck) this.wreck.end();
        this.wreck = null;
        this.vehicle.hitVehicle = null;
        if (this.crashCine && this.crashCine.view) StopScene.hideBars(this.crashCine.view);
        this.crashCine = null;
        this.showCinema();
        this.fixedTimeStep = 1 / 60;
    }

    stepCrashCine(dt) {
        if (this.wreck) this.wreck.draw();
        const cine = this.crashCine, v = this.vehicle;
        if (!cine) return;
        cine.step(dt, v);
        if (cine.done || this.drone || this.foot || this.stopScene) { this.endWreck(); return; }
        cine.place(this.camera, v);
        // (the rider off the bike is the one to see, wherever the bike went)
        const fall = v.riderFall, at = fall && fall.on ? fall.p : v.position;
        if (cine.side) this.keepCine(cine, { x: at.x, y: at.y + (fall && fall.on ? 0.3 : 0.8), z: at.z }, cine.at, dt);
    }

    endJumpCine() {
        if (!this.jumpCine) return;
        StopScene.hideBars(this.jumpCine.view);
        this.jumpCine = null;
        this.showCinema();
    }

    // Each ride frame after the chase camera: the drone's frame while it is out, the ease back after it, and the spot
    stepDrone(dt) {
        if (typeof DroneSession === 'undefined') return;
        const env = this.environment, v = this.vehicle;
        if (!env || !env.isWorld || !v) return;
        if (this.drone) {
            if (this.finished || this.stopScene || !this.drone.frame(dt)) this.closeDrone();
            return;
        }
        if (this.droneEase) {
            const e = this.droneEase, cam = this.camera;
            e.t = Math.min(1, e.t + dt / Drone.VIEW.blendS);
            const k = e.t * e.t * (3 - 2 * e.t);
            const ahead = new THREE.Vector3(0, 0, -10).applyQuaternion(cam.quaternion).add(cam.position);
            const chase = { x: cam.position.x, y: cam.position.y, z: cam.position.z, tx: ahead.x, ty: ahead.y, tz: ahead.z, fov: e.fov };
            const view = Drone.blend(e.from, chase, k, {});
            cam.position.set(view.x, view.y, view.z);
            cam.lookAt(view.tx, view.ty, view.tz);
            cam.fov = view.fov;
            cam.updateProjectionMatrix();
            cam.updateMatrixWorld();
            if (e.t >= 1) this.droneEase = null;
        }
        if (this.foot) return;
        const spot = this.droneSpot && this.droneSpot.env === env ? this.droneSpot : (this.droneSpot = Object.assign(new DroneSpot(env.places), { env, near: null, ready: null }));
        if (!spot.places.length) return;
        spot.near = env.route.project(v.position.x, v.position.z, spot.near, spot.near || {});
        spot.ready = spot.near.index >= 0 && !v.crashed && !this.finished ? spot.watch(spot.near.s, spot.near.lateral, v.speed, dt) : null;
        if (spot.ready && !spot.hinted) { spot.hinted = true; this.showDroneHint(); }
        else if (!spot.ready) this.hideDroneHint();
    }

    // Off the bike and on foot (js/world/onfoot.js), wherever it stands still. The ride goes on under it: the clock runs.
    // Not in the stop scene, a dialog, free fly, photo mode, a crash, or once the line is crossed
    openFoot() {
        if (typeof OnFootSession === 'undefined' || !this.canGetOff()) return false;
        this.hideFootHint();
        this.hideDroneHint();
        this.droneEase = null;
        this.foot = new OnFootSession(this);
        return true;
    }

    canGetOff() {
        const env = this.environment, v = this.vehicle;
        if (!env || !env.isWorld || !v || !v.rider || this.foot || this.drone || this.paused || this.finished || this.stopScene || this.freeFly || this.photo || this.worldConfirm || v.crashed || this.wreck || this.landHeld) return false;
        return Math.abs(v.speed) < 0.3 && !(v.airTime > 0.05);
    }

    // Back on the bike: the chase camera eased back from the walk's own view (`ease` false: at once, for a restart)
    closeFoot(ease = true) {
        const session = this.foot;
        if (!session) return false;
        this.foot = null;
        const last = session.close();
        this.droneEase = ease ? { from: last, t: 0, fov: session.saved.fov } : null;
        if (!ease) { this.camera.fov = session.saved.fov; this.camera.updateProjectionMatrix(); }
        if (this.input && this.input.clearActions) this.input.clearActions();
        // (a walk from the result card goes back to it)
        const card = this.footCard;
        this.footCard = null;
        if (card && ease) {
            document.body.classList.add('run-over');
            Modals.open(card);
            if (this.input) this.input.setMenuActive(true);
        }
        return true;
    }

    // From the result card at a leg's end: a walk round the stop, and back to the card
    walkFromCard(card) {
        if (typeof OnFootSession === 'undefined' || this.foot) return false;
        this.endStopScene();
        this.removeRunOverlays();
        this.footCard = card;
        this.vehicle.speed = 0;
        this.foot = new OnFootSession(this);
        return true;
    }

    // Each ride frame after the drone's: the walk while he is off, and the hint where he could get off
    stepFoot(dt) {
        if (typeof OnFootSession === 'undefined') return;
        const env = this.environment, v = this.vehicle;
        if (!env || !env.isWorld || !v) return;
        if (this.foot) {
            if ((this.finished && !this.footCard) || this.stopScene || v.crashed || !this.foot.frame(dt)) this.closeFoot();
            return;
        }
        // (by a photo place after a second; anywhere, for a finger that has no key, after a longer wait)
        this.footStill = this.canGetOff() && !(this.droneSpot && this.droneSpot.ready) ? (this.footStill || 0) + dt : 0;
        if (this.footStill < Game.FOOT_HINT.spotS) { this.hideFootHint(); return; }
        if (!this.footSpots || this.footSpots.env !== env) this.footSpots = { env, list: PhotoSpots.of((env.config && env.config.id) || '') };
        const spot = PhotoSpots.near(this.footSpots.list, v.position.x, v.position.z, Game.FOOT_HINT.spotM);
        if (spot) this.showFootHint('A picture can be taken here: X to get off');
        else if (this.footStill > Game.FOOT_HINT.anyS && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) this.showFootHint('');
    }

    static get FOOT_HINT() { return Object.freeze({ spotS: 1, spotM: 60, anyS: 4 }); }

    showFootHint(words) {
        const old = document.getElementById('foot-hint');
        if (old) return;
        const box = document.createElement('div');
        box.id = 'foot-hint';
        box.className = 'drone-hint panel';
        if (words) {
            const text = document.createElement('span');
            text.textContent = words;
            box.appendChild(text);
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn';
        button.textContent = 'Get off';
        button.addEventListener('click', (event) => { event.stopPropagation(); this.openFoot(); });
        box.appendChild(button);
        document.body.appendChild(box);
    }

    hideFootHint() {
        const box = document.getElementById('foot-hint');
        if (box) box.remove();
    }

    // The hint: a small card that something is in the panniers, with a button for touch. Once a ride
    showDroneHint() {
        if (document.getElementById('drone-hint')) return;
        const box = document.createElement('div');
        box.id = 'drone-hint';
        box.className = 'drone-hint panel';
        const text = document.createElement('span');
        text.textContent = 'A quiet spot. There is a drone in the panniers: K to fly it';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn';
        button.textContent = 'Fly';
        button.addEventListener('click', (event) => { event.stopPropagation(); this.openDrone(); });
        box.append(text, button);
        document.body.appendChild(box);
    }

    hideDroneHint() {
        const box = document.getElementById('drone-hint');
        if (box) box.remove();
    }

    // The free-fly camera of debug mode (js/world/freefly.js; .agent/system/ui.md, the free-fly camera): FreeFly.KEY
    // in a world ride with `?debug`. The ride pauses under it (the bike, the clock, the group and the traffic hold
    // still), and the world streams round the camera (stepFreeFly). Back gives the chase camera back as it was and
    // the ride goes on; B puts the bike down on the ride nearest the camera first. A flown ride keeps no time
    openFreeFly() {
        if (!Game.debugEnabled(window.location.search) || typeof FreeFly === 'undefined') return false;
        const env = this.environment;
        if (!env || !env.isWorld || !this.vehicle || this.freeFly || this.photo || this.stopScene || this.finished || this.worldConfirm) return false;
        const fromRide = !this.paused;
        if (fromRide) this.pauseRace({ panel: false });
        env.trusted = false;
        const cam = this.camera;
        const saved = { position: cam.position.clone(), quaternion: cam.quaternion.clone(), up: cam.up.clone(), fov: cam.fov };
        const euler = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ');
        const ground = env.ground;
        const fly = new FreeFly({ x: cam.position.x, y: cam.position.y, z: cam.position.z, yaw: euler.y, pitch: euler.x, roll: euler.z }, (x, z) => ground.groundY(x, z, null));
        const held = {}, look = { yaw: 0, pitch: 0 }, canvas = this.renderer.domElement, off = [];
        const on = (target, type, handler, options) => {
            target.addEventListener(type, handler, options);
            off.push(() => target.removeEventListener(type, handler, options));
        };
        // (the dialog stack hears every keydown and hands this camera's keys to onKey below; a keyup reaches the page)
        on(window, 'keyup', (event) => { delete held[event.code]; }, true);
        on(window, 'blur', () => { for (const code of Object.keys(held)) delete held[code]; });
        on(canvas, 'mousedown', () => {
            if (document.pointerLockElement !== canvas && canvas.requestPointerLock) canvas.requestPointerLock();
        });
        on(document, 'mousemove', (event) => {
            if (document.pointerLockElement !== canvas && !(event.buttons & 1)) return;
            look.yaw -= (event.movementX || 0) * FreeFly.TURN.mouseRad;
            look.pitch -= (event.movementY || 0) * FreeFly.TURN.mouseRad;
        });
        on(window, 'wheel', (event) => {
            event.preventDefault();
            if (event.deltaY) fly.scaleSpeed(event.deltaY < 0 ? 1 : -1);
        }, { passive: false });
        const bar = FreeFly.bar(document, (name) => {
            if (name === 'ground') fly.hold = !fly.hold;
            else if (name === 'bike') this.closeFreeFly({ putDown: true });
            else if (name === 'done') this.closeFreeFly();
        });
        bar.tabIndex = -1;
        bar.dataset.pad = 'own';
        this.freeFly = { fly, held, look, saved, euler, fromRide, bar, off, at: new THREE.Vector3(), sun: new THREE.Vector3(), near: null, readAt: -Infinity, origin: (env.data && env.data.manifest && env.data.manifest.origin) || FreeFly.ORIGIN };
        document.body.classList.add('free-fly');
        Modals.open(bar, {
            cancel: () => this.closeFreeFly(),
            focus: bar,
            onKey: (event) => {
                if (!FreeFly.reads(event.code)) return false;
                held[event.code] = true;
                if (!event.repeat) {
                    if (FreeFly.BINDINGS.level.includes(event.code)) fly.level();
                    if (FreeFly.BINDINGS.faster.includes(event.code)) fly.scaleSpeed(1);
                    if (FreeFly.BINDINGS.slower.includes(event.code)) fly.scaleSpeed(-1);
                }
                return true;
            }
        });
        this.stepFreeFly(0);
        return true;
    }

    // Back from the free fly: the chase camera as it was when the fly began, the world streamed round the bike again
    // from the next frame, the ride paused only if it was before. `putDown`: the bike first goes to the ride nearest
    // the camera (Game.debugPutDown)
    closeFreeFly({ putDown = false } = {}) {
        const state = this.freeFly;
        if (!state) return false;
        this.freeFly = null;
        state.off.forEach(remove => remove());
        if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
        Modals.close(state.bar);
        document.body.classList.remove('free-fly');
        const cam = this.camera;
        cam.position.copy(state.saved.position);
        cam.quaternion.copy(state.saved.quaternion);
        cam.up.copy(state.saved.up);
        cam.fov = state.saved.fov;
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
        if (putDown) this.debugPutDown(state.fly.x, state.fly.z);
        this.updateShadowCamera();
        if (this.input && this.input.clearActions) this.input.clearActions();
        if (state.fromRide) this.resumeRace();
        return true;
    }

    // One frame of the free fly (the paused branch of Game.animate): the camera moves, and the world streams round
    // it as it streams round the bike in a ride: the tiles, the roads and side roads, the scenery's caps and the
    // window's triangle budget, by the camera's place and the ride's nearest place to it. The stream's clock moves on
    // (a tile left behind is let go) but the ride's does not: dtSec 0 holds the roadworks' lights
    stepFreeFly(dt) {
        const state = this.freeFly;
        if (!state) return;
        const { fly, look } = state;
        const controls = FreeFly.controlsOf(state.held);
        const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
        const pad = pads ? [...pads].find(p => p && p.connected) : null;
        if (pad) FreeFly.addPad(controls, pad);
        fly.step(dt, controls, look);
        look.yaw = look.pitch = 0;

        const cam = this.camera;
        cam.position.set(fly.x, fly.y, fly.z);
        state.euler.set(fly.pitch, fly.yaw, fly.roll, 'YXZ');
        cam.quaternion.setFromEuler(state.euler);
        cam.updateMatrixWorld();

        const env = this.environment;
        const at = state.at.set(fly.x, fly.y, fly.z);
        state.near = env.route.project(fly.x, fly.z, state.near, state.near || {});
        const s = state.near.index >= 0 ? state.near.s : env.startS;
        if (dt > 0) env.streamClockMs += dt * 1000;
        this.watchWindow(dt);
        env.update(at, s, null, Game.SECTION_BUDGET_MS, 0);
        // (the sun's shadow round the ground under the camera)
        const floor = fly.ground(fly.x, fly.z);
        this.updateShadowCamera(Number.isFinite(floor) ? state.sun.set(fly.x, Math.min(fly.y, floor), fly.z) : at);
        if (typeof LandShade !== 'undefined') LandShade.update(this.scene, this.graphics, this.weatherSystem, env.group);
        this.budgetWindow();

        const now = performance.now();
        if (now - state.readAt >= 250) {
            state.readAt = now;
            const readout = state.bar.querySelector('[data-fly-readout]');
            if (readout) readout.textContent = fly.readout(state.origin, state.near.index >= 0 ? state.near.s : null).text;
            const ground = state.bar.querySelector('[data-fly="ground"]');
            if (ground) ground.setAttribute('aria-pressed', fly.hold ? 'true' : 'false');
        }
    }

    // Free roam puts the bike at a destination (FreeRoam.destinations): standing, facing along the ride, the camera, the
    // guide and the crew set again. The promise settles once the land round it is in (WorldStreamer.settle), and the
    // bike is put on that land. `say` tells the rider where they are
    travelTo(dest, say = true) {
        const { environment, vehicle } = this;
        const distanceSoFar = vehicle.distanceTraveled;
        vehicle.reset();
        vehicle.distanceTraveled = distanceSoFar;
        const y = environment.ground.groundY(dest.x, dest.z, null);
        vehicle.position.set(dest.x, Number.isFinite(y) ? y : dest.y, dest.z);
        vehicle.yawAngle = dest.heading;
        vehicle.speed = 0;
        vehicle.findNearestRoadSegment();
        vehicle.updateMesh();
        environment.place(dest.s);
        environment.guide.reset();
        this.worldCamera.reset(dest.heading);
        if (this.roam) this.roam.poses = [];
        this.lastCheckpointPosition = new THREE.Vector3(vehicle.position.x, vehicle.position.y, vehicle.position.z);
        this.lastCheckpointHeading = dest.heading;
        if (this.traffic) {
            this.traffic.clearAround(environment.route.toUnits(dest.s), Math.ceil(Game.RESTART_CLEAR_SEGMENTS * 20 / environment.route.unitM));
            this.traffic.gridBehind(dest.s);
        }
        if (this.atmosphereTrack) this.snapAtmosphere(this.atmosphereTrack, this.atmosphereUnit(dest.s), { environment, weatherSystem: this.weatherSystem });
        if (say) showCallout(dest.name, 'good', Game.CALLOUT_MS.restart);
        return environment.streamer.settle(vehicle.position, dest.s).then(() => {
            const ground = environment.ground.groundY(dest.x, dest.z, null);
            if (Number.isFinite(ground)) vehicle.position.y = ground;
            vehicle.findNearestRoadSegment();
            vehicle.updateMesh();
        });
    }

    // A restart in free roam: back where the bike last was on a road (the ride or a side road), a second before the
    // crash, facing the way it was going; at the edge of the map turned round. No penalty: there is no clock
    restartRoam(reason) {
        const { environment, vehicle } = this;
        const pose = this.roam.restartPose(reason === 'edge');
        this.worldCrash = null;
        this.worldSinceRestartS = 0;
        const distanceSoFar = vehicle.distanceTraveled;
        const start = environment.startPosition();
        const lay = Game.layOf(vehicle, reason);
        this.endWreck();
        vehicle.reset();
        vehicle.distanceTraveled = distanceSoFar;
        if (pose) {
            vehicle.position.set(pose.x, pose.y, pose.z);
            vehicle.yawAngle = pose.heading;
        } else {
            vehicle.position.set(start.x, start.y, start.z);
            vehicle.yawAngle = start.heading;
        }
        vehicle.speed = 0;
        if (lay) vehicle.beginPickup(lay);
        vehicle.findNearestRoadSegment();
        vehicle.updateMesh();
        if (this.input) {
            if (this.input.steerEase) this.input.steerEase.reset();
            if (this.input.clearActions) this.input.clearActions();
        }
        this.removeRunOverlays();
        environment.guide.reset();
        this.worldCamera.reset(vehicle.yawAngle);
        if (this.traffic && vehicle.routeS !== undefined) this.traffic.clearAround(environment.route.toUnits(vehicle.routeS || 0), Math.ceil(Game.RESTART_CLEAR_SEGMENTS * 20 / environment.route.unitM));
        if (reason !== 'crash') showCallout(reason === 'edge' ? Game.ROAM_TEXT['edge-back'] : Game.ROAM_TEXT.key, 'warn', Game.CALLOUT_MS.restart);
    }

    // The gearbox (js/sound.js Gearbox, .agent/system/sound.md) is for the sound and the HUD only: it reads the bike's
    // speed and the rider's hands and changes nothing the physics reads. A crash or the finish leaves it in neutral,
    // and the ride after it starts again in first
    updateGearbox(dt, throttle, brake) {
        const vehicle = this.vehicle;
        if (!vehicle || typeof Gearbox === 'undefined') return null;
        if (!this.gearbox || this.gearbox.bike !== vehicle.model) this.gearbox = new Gearbox(vehicle.model);
        const off = !!(vehicle.crashed || (this.finished && !this.runIn));
        if (this.gearbox.neutral && !off) this.gearbox.reset();
        this.gearbox.neutral = off;
        return this.gearbox.update(dt, vehicle.speed / vehicle.maxSpeed, throttle, brake);
    }

    // What the sound reads this frame, in one object kept from frame to frame
    soundFrame(dt, throttle, brake) {
        const vehicle = this.vehicle;
        const frame = this.soundState || (this.soundState = { dt: 0, gearbox: null, engine: null, throttle: 0, brake: 0, speed: 0, maxSpeed: 0, crashed: false, surface: 'asphalt', wet: false, slide: 0, others: null, x: 0, z: 0, heading: 0, enclosed: 0 });
        frame.dt = dt;
        frame.gearbox = this.gearbox;
        frame.engine = typeof Sound !== 'undefined' ? Sound.engineOf(vehicle.model) : null;
        frame.throttle = throttle;
        frame.brake = brake;
        // (a bike down slides on: its speed is the scrape's)
        frame.speed = vehicle.crashed && vehicle.velocity ? Math.hypot(vehicle.velocity.x, vehicle.velocity.z) : vehicle.speed;
        frame.maxSpeed = vehicle.maxSpeed;
        frame.crashed = !!vehicle.crashed;
        frame.engineOff = !!this.finished && !this.runIn;
        frame.surface = typeof Sound !== 'undefined' ? Sound.surfaceOf(vehicle) : 'asphalt';
        const weather = this.weatherSystem;
        frame.wet = !!weather && typeof weather.weatherPhysics === 'function' && weather.weatherPhysics().lateralFriction < 1;
        frame.slide = vehicle.slideAngle || 0;
        frame.others = this.traffic || null;
        frame.x = vehicle.position.x;
        frame.z = vehicle.position.z;
        frame.heading = vehicle.yawAngle || 0;
        // (how far into a tube the bike is, as its light: a tube's reverb and lift, Sound.MIX.tube)
        const env = this.environment;
        frame.enclosed = env && env.isWorld && env.tubeShareAt && Number.isFinite(vehicle.routeS) ? env.tubeShareAt(Math.max(0, vehicle.routeS)) : 0;
        return frame;
    }

    // The tuning (js/tuning.js, .agent/system/handling.md): multipliers over the handling's numbers, moved with the
    // panel of debug mode (js/tuningpanel.js; T opens it and the ride goes on). Outside debug mode nothing stored is
    // read and no panel is built
    startTuning() {
        if (typeof Tuning === 'undefined') return;
        const debug = Game.debugEnabled(window.location.search);
        let storage = null;
        try {
            storage = window.localStorage;
        } catch (error) {
            console.warn('Tuning: no storage, the values last for this page only:', error);
        }
        Tuning.start({ debug, storage });
        if (debug && typeof TuningPanel !== 'undefined') this.tuningPanel = new TuningPanel(document, Tuning, { quality: this.quality ? this.qualityControl() : null });
    }

    // The key list of debug mode (js/debugkeys.js, .agent/system/ui.md): the keys of what is on the screen, on the
    // left edge. Outside debug mode it is not built
    startDebugKeys() {
        if (typeof DebugKeys === 'undefined' || !Game.debugEnabled(window.location.search)) return;
        this.debugKeys = new DebugKeys(document, window, () => DebugKeys.contextOf(this));
    }

    // The rider mode (js/ridermodes.js): the stored choice is in force from the page's start, and the HUD's tag
    // follows every change
    startRiderModes() {
        if (typeof RiderModes === 'undefined') return;
        let storage = null;
        try {
            storage = window.localStorage;
        } catch (error) {
            console.warn('RiderModes: no storage, the mode lasts for this page only:', error);
        }
        RiderModes.start({ storage });
        const show = (mode) => {
            if (this.hud) this.hud.setMode(mode.name, mode.tone);
            RiderModes.refresh(document);
        };
        RiderModes.watch(show);
        show(RiderModes.get());
    }

    // The mode key in a ride: the next mode while the bike stands, else a call-out that says to stop first. The
    // pause panel's control holds the same rule (WorldCredits.showPause)
    stepRiderMode() {
        if (typeof RiderModes === 'undefined' || !this.vehicle || !this.environment) return false;
        const step = RiderModes.step(this.vehicle.speed);
        showCallout(step.changed ? `Rider mode: ${step.mode.name}` : RiderModes.LOCKED_TEXT, step.changed ? 'info' : 'warn', 1500);
        return step.changed;
    }

    // How much of its shake and its speed blur the camera takes: none for a player whose system asks for reduced motion (the menus and the
    // messages follow the same setting in css/ui.css). Asked once and then read, so a change of the setting counts at once
    static shakeShare(win = typeof window === 'undefined' ? null : window) {
        if (!win || typeof win.matchMedia !== 'function') return 1;
        if (!Game.reducedMotion || Game.reducedMotion.win !== win) Game.reducedMotion = { win, query: win.matchMedia('(prefers-reduced-motion: reduce)') };
        return Game.reducedMotion.query.matches ? 0 : 1;
    }

    // One of the numbers the tuning scales (Tuning.field), or the number itself where the tuning is not loaded
    static tune(on, field, value) {
        return typeof Tuning === 'undefined' ? value : Tuning.field(on, field, value);
    }

    // A ride begins: it is flagged as tuned from the start when a multiplier is off 1 already
    beginTunedRide() {
        const tuned = typeof Tuning !== 'undefined' && Tuning.beginRide();
        // (a ride of the handling test keeps no time either)
        this.rideTuned = tuned || !!this.leanTest;
        if (this.hud) this.hud.setTuned(tuned);
        if (this.leanTest) this.leanTest.ride();
    }

    // The dialog of the handling test, which holds the ride. The race's own clock holds with it
    openLeanTest() {
        if (!this.leanTest || Modals.top()) return;
        const held = !this.paused && !this.finished;
        if (held) this.pauseRace({ panel: false });
        if (this.input && this.input.clearActions) this.input.clearActions();
        LeanTestPanel.open(this.leanTest, (ended) => {
            if (ended) this.leanTest = LeanTest.open('off', window.localStorage);
            LeanTestPanel.show(this.leanTest);
            if (held) this.resumeRace();
        });
    }

    // Each frame: a ride in which a multiplier was off 1 at any moment submits no time, and stays so after Reset
    // until the next ride begins. The world is no longer trusted, as after the debug skip (WorldEnvironment
    // submitAllowed)
    watchTuning() {
        if (typeof Tuning === 'undefined' || !Tuning.ride.tuned) return;
        if (!this.rideTuned) {
            this.rideTuned = true;
            if (this.hud) this.hud.setTuned(true);
        }
        if (this.environment) this.environment.trusted = false;
    }

    // Debug mode (`?debug` in the page's address): every rider, bike and leg is open (TourSystem `unlockAll`), and N puts the bike DEBUG_SKIP_BEFORE_M before the next station of a
    // world ride, on a rolling start, so a place far up the road is seen without the ride to it. The gate ahead is
    // then passed as any other. A ride that skipped never submits a time (the world is no longer trusted)
    static debugEnabled(search) {
        return new URLSearchParams(search || '').has('debug');
    }

    debugSkipToNextGate() {
        const { environment, vehicle, worldRun } = this;
        if (!environment || !environment.isWorld || this.finished || !worldRun) return false;
        const before = Game.DEBUG_SKIP_BEFORE_M;
        // (a station the bike already stands before is skipped: a second press goes on to the one after)
        const at = environment.stationGates.findIndex(st => st.s - before > vehicle.routeS + 10);
        if (at < 0) return false;
        const s = Math.max(environment.startS, environment.stationGates[at].s - before);
        // Every station before the one ahead counts as passed
        this.debugPlace(s, Math.max(worldRun.stationIndex, at - 1));
        showCallout(`Debug: before gate ${at} of ${environment.stationGates.length - 1} (no time is kept)`, 'warn', 2000);
        return true;
    }

    // The free-fly camera's put-down (Game.closeFreeFly): the bike on the ride at the place nearest (x, z), on a
    // rolling start. Every station before it counts as passed and none after, so the gates ahead are passed as any
    // other; a place past the last station's DEBUG_SKIP_BEFORE_M is held to it, so the put-down never ends the stage
    debugPutDown(x, z) {
        const { environment, worldRun } = this;
        if (!environment || !environment.isWorld || this.finished || !worldRun) return false;
        const gates = environment.stationGates, last = gates[gates.length - 1];
        const near = environment.route.project(x, z, null, {});
        if (!(near.index >= 0)) return false;
        const s = Math.max(environment.startS, Math.min(near.s, last.s - Game.DEBUG_SKIP_BEFORE_M));
        let passed = 0;
        while (passed + 1 < gates.length - 1 && gates[passed + 1].s <= s) passed++;
        this.debugPlace(s, passed);
        showCallout(`Debug: the bike put down at s ${Math.round(s)} (no time is kept)`, 'warn', 2000);
        return true;
    }

    // The bike put down at ride s on a rolling start, `stationIndex` the last station passed: the debug skip's and
    // the free fly's put-down. The world is no longer trusted
    debugPlace(s, stationIndex) {
        const { environment, vehicle, worldRun } = this;
        const route = environment.route;
        const point = route.sample(s, {});
        environment.trusted = false;

        const distanceSoFar = vehicle.distanceTraveled;
        vehicle.reset();
        vehicle.distanceTraveled = distanceSoFar;
        vehicle.position.set(point.x, point.y, point.z);
        vehicle.yawAngle = point.heading;
        vehicle.speed = worldRun.restartSpeed(s);
        vehicle.findNearestRoadSegment();
        vehicle.updateMesh();
        environment.place(s);

        this.removeRunOverlays();
        environment.guide.reset();
        // (progress starts again at s: no cut is read)
        worldRun.stationIndex = stationIndex;
        worldRun.restartAt(s);
        this.worldCamera.reset(point.heading);
        if (this.traffic) this.traffic.clearAround(route.toUnits(s), Math.ceil(Game.RESTART_CLEAR_SEGMENTS * 20 / route.unitM));
        this.snapAtmosphere(this.atmosphereTrack, this.atmosphereUnit(s), { environment, weatherSystem: this.weatherSystem });
    }

    // A restart for `reason`: 'key', 'crash', 'off-route', 'cut' (WorldRun's cut rule), 'wrong-way' or 'resume'. None
    // adds time: the rider goes on where the bike was (restartInPlace), so its cost is the ride back and, after a crash,
    // the pick-up. A fallen rider gets up by himself: no other restart cuts a fall or a pick-up short
    // A stuck bike goes back on the road by itself (StuckWatch). Stuck again where it was put back, it goes back further
    // along the road, as a crash does (worldCrashStreak)
    watchStuck(dt, throttle, brake, free) {
        const { vehicle } = this;
        if (typeof StuckWatch === 'undefined' || !vehicle || !this.environment || !this.environment.isWorld) return;
        const watch = this.stuckWatch || (this.stuckWatch = new StuckWatch());
        const rides = free && !this.finished && !this.worldCrash && !vehicle.crashed && !vehicle.pickup && !vehicle.isJumping;
        if (!watch.step(vehicle.position, throttle, brake, rides, dt)) return;
        const at = vehicle.position, last = this.stuckAt, again = last && Math.hypot(at.x - last.x, at.z - last.z) < 30;
        this.stuckAt = { x: at.x, z: at.z };
        if (again) this.worldCrashStreak = Math.max(2, (this.worldCrashStreak || 0) + 1);
        this.restartFromCheckpoint('stuck');
        showCallout('Back on the road', 'info', 1800);
    }

    // The pause panel's button (a touch screen has no C key)
    roadFromPause() {
        this.resumeRace();
        this.restartFromCheckpoint();
    }

    restartFromCheckpoint(reason = 'key') {
        this.closeDrone(false);
        this.closeFoot(false);
        this.closeWorldConfirm();
        // The run is over once the line is crossed; the finish banner owns what happens next
        if (this.finished) return;
        if (reason !== 'crash' && this.vehicle && (this.vehicle.crashed || this.vehicle.pickup || this.worldCrash)) return;
        this.restartInPlace(reason);
    }

    // The chase camera's step to the rider's side while the bike is picked up (m across, the boom's own axis), eased in
    // and out (Game.WORLD_PICKUP swingM, swingS): straight behind, the rider and the half-risen bike are one shape
    pickupSwing() {
        const pickup = this.vehicle && this.vehicle.pickup;
        if (!pickup || typeof Vehicle === 'undefined' || !Vehicle.PICKUP) return 0;
        const rule = Game.WORLD_PICKUP, T = Vehicle.PICKUP.T;
        const ease = x => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
        const share = Math.min(ease(pickup.t / rule.swingS), ease((T - pickup.t) / rule.swingS));
        // (the rider is on the bike's low side: the limbs' x sign, Vehicle.drawPickup)
        return share > 0 ? (pickup.lay > 0 ? -1 : 1) * rule.swingM * share : 0;
    }

    // The side a crashed bike lies on for its pick-up (+1 its right, -1 its left: Vehicle.beginPickup), or 0 when the
    // restart is not a crash's
    static layOf(vehicle, reason) {
        if (reason !== 'crash' && !vehicle.crashed) return 0;
        return vehicle.crashAngle > 0 ? 1 : -1;
    }
}

// The headlight a world rider rides with in rain or snow (the share of the night's beam), and the share of the sun
// (and of the fill light) that comes through a world's rain cloud, and the sky light under it. The owner found the
// rain too dark twice: the sky light now halves the darkening of the first rain (mean luminance 0.40 against 0.46 dry),
// still darker and greyer than dry, and the sun stays at 0.2 (at 0.25 it glinted on the wet road)
Game.WORLD_OVERCAST_HEADLIGHT = 0.5;
Game.WORLD_OVERCAST_SUN = 0.2;
Game.WORLD_OVERCAST_SKY = 3.6;

// Debug mode's N puts the bike this far before the next station
Game.DEBUG_SKIP_BEFORE_M = 40;

// What free roam tells the rider (Game.updateFreeRoam, restartRoam)
// The colours of the side roads' cars (SideTraffic): the plain colours of country cars
Game.SIDE_CAR_COLORS = [0xf2f2f0, 0x2b2f36, 0x8a9199, 0x7a1d1d, 0x1f3f6b, 0x3d5a3a];
Game.ROAM_TEXT = { edge: 'Edge of the map: turn back', key: 'Back on the road', 'edge-back': 'Turned back at the edge of the map' };

// The rider stage's fill and rim (Game.lightShowcase), against the sun's own intensity. The rim is off: from behind it
// flared on the glossy paint of a mudguard's tip under the bloom, a fault all six critics named (bike15, final3)
// (a box this far to each side of the bike, m: its long shadow under the low sun fits)
Game.SHOWCASE_SHADOW = Object.freeze({ half: 5, bias: -0.0002, normalBias: 0.008 });
Game.SHOWCASE_LIGHT = { fill: 2.4, sky: 0xffeede, rim: 0.6 };
// and in the place itself, where the same lamps fall on the car park and the cars in it: the evening's light does most of
// it, and the shadows reach what stands round the bike
Game.PLACE_LIGHT = { fill: 1.1, sky: 0xffeede, rim: 0.3 };
Game.PLACE_SHADOW = Object.freeze({ half: 16, bias: -0.0003, normalBias: 0.02 });
// Where the sun is over the lookout (js/garage.js)
Game.SHOWCASE_SUN = Object.freeze({ x: 48, y: 15, z: -28 });
// The menu's rider: the camera's field of view (degrees)
Game.SHOWCASE_FOV = 38;
// How long a finish card that won a bike waits before it goes to the garage by itself (s)
Game.GARAGE_AFTER_S = 15;
// How far a drag of one pixel on the stage turns the bike (radians)
Game.SHOWCASE_DRAG = 0.008;

// The sky of a new leg's card on the finish screen (Game.buildUnlockPanel), top and bottom
Game.UNLOCK_LEG_SKY = ['#4a9eff', '#1a2a4a'];

// What leaving a world ride for the menu asks
Game.WORLD_MENU_ASK = 'Leave to the menu? Your ride so far is lost.';

// A crash in a world ride: the seconds the fall is shown before the bike is put back (mostS; leastS once the bike has
// lain under stillMs for stillS), the seconds after a restart within which a crash counts against the place (quickS),
// and the metres further back each such crash after the second moves the next place
Game.WORLD_CRASH = { mostS: 2.2, shownS: 10, leastS: 1.5, stillMs: 0.5, stillS: 0.4, quickS: 1, backStepM: 20 };

// The dip to black that hides a crashed bike's move back onto the road: seconds to black as the fall ends, and seconds
// to clear as the pick-up starts (Game.pickupFade), and how far and over how long the chase camera steps to the
// rider's side meanwhile (Game.pickupSwing)
Game.WORLD_PICKUP = { fadeOutS: 0.3, fadeInS: 0.4, swingM: 1.6, swingS: 0.8 };

// How long a call-out that tells the rider what went wrong stays up (ms). These outlast the fall itself: the rider
// reads the cause after the bike is back on the road, where the first half was spent watching the crash
Game.CALLOUT_MS = { crash: 4400, restart: 4000, warning: 5000, collision: 3000, bump: 2400, brush: 1500, foot: 2000 };

// What the rider is told when the tyres brush a wall and the bike rides on (Vehicle.wallTouch)
Game.BRUSH_TEXT = 'Brushed the wall';

// What the rider is told while the land near the bike is still loading (Game.watchLand), and how long the call-out may
// stay up with nothing to take it down (it is taken down when the land comes)
Game.LAND_NOTE = 'Land is still loading';
Game.LAND_NOTE_MS = 10 * 60 * 1000;

// What a rider who cannot reach the ground on a slope is told, nearly stopped on one (Vehicle.footReach)
Game.FOOT_TEXT = 'Too steep for a foot down: keep rolling';

// What a world restart tells the rider, by reason (a crash says its own cause during the fall and the pick-up:
// beginWorldCrash)
Game.WORLD_RESTART_TEXT = {
    key: 'Back on the road',
    'off-route': 'Off route, back on the road',
    cut: 'Cut the road, back where you left it',
    'wrong-way': 'Wrong way, turned round',
    resume: 'Back on the road'
};

// How far past the ride's edge the bike may be and the chase camera still read the ride (WorldCamera.followRider)
Game.CAMERA_RIDE_M = 4;
// The hidden track's camera ends with the bike back on the ride: within this of its carriageway's edge, and within
// CAMERA_TRACK_LEVEL_M of its height (the track climbs over the gallery it leaves)
Game.CAMERA_TRACK_RIDE_M = 1;
Game.CAMERA_TRACK_LEVEL_M = 3;
// A restart on the hidden track (Game.trackRestartPose): the bike's places on it are kept every stepM while it rides
// at leastMs or more, the last `keep` of them, and the place put down on keeps clearM from a building or a fort
Game.TRACK_RESTART = Object.freeze({ stepM: 2, leastMs: 0.5, keep: 120, clearM: 1.5 });
// Cars within this many segments of the rider move ahead on a restart
Game.RESTART_CLEAR_SEGMENTS = 6;
// Underscores the name box shows at most: it is 250 px wide, and a placeholder longer than this only spills past it
Game.NAME_PLACEHOLDER_MAX = 8;
// The most a frame spends on the world's streaming and building (one step at least)
Game.SECTION_BUDGET_MS = 4;

// Short gameplay message in the HUD's call-out stack. tone: info, good, bad, warn or gold
function showCallout(text, tone = 'info', durationMs = 1000) {
    const hud = window.game && window.game.hud;
    if (!hud) {
        console.warn('Call-out before the HUD exists:', text);
        return null;
    }
    return hud.callout(text, tone, durationMs);
}

// Debug key events
document.addEventListener('keydown', (event) => {
    if (event.code === 'KeyC') {
        console.log('Global C key detected');
    }
});

// Debug mode only: N skips to before the next station (Game.debugSkipToNextGate). Not while a dialog is open: the
// dialog stack owns the keys then (js/modals.js)
document.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyN' || event.repeat || !window.game || !Game.debugEnabled(window.location.search)) return;
    if (typeof Modals !== 'undefined' && Modals.top && Modals.top()) return;
    window.game.debugSkipToNextGate();
});

// Fast travel's key in a free-roam ride (Game.openTravel). Not while a dialog is open: there the pause panel's Travel
// button holds the key (js/modals.js). Not while a name is typed
document.addEventListener('keydown', (event) => {
    if (typeof FastTravel === 'undefined' || event.code !== FastTravel.KEY || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !window.game || !window.game.freeRoam) return;
    if (event.target && /^(INPUT|TEXTAREA)$/.test(event.target.tagName) && !event.target.readOnly) return;
    if (typeof Modals !== 'undefined' && Modals.top && Modals.top()) return;
    window.game.openTravel();
});

// The calculated path of debug mode (js/leanline.js). A ride on the plain bike or with another strength keeps no time
document.addEventListener('keydown', (event) => {
    if (typeof LeanLine === 'undefined' || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !window.game || !window.game.worldRun || !Game.debugEnabled(window.location.search)) return;
    if (event.target && /^(INPUT|TEXTAREA)$/.test(event.target.tagName) && !event.target.readOnly) return;
    if (Modals.top() || window.game.freeFly || !LeanLine.press(event.code, !!window.game.leanTest)) return;
    if (LeanLine.changed()) window.game.rideTuned = true;
});

// The handling test's key (Game.openLeanTest). Not while a dialog is open (js/modals.js) or a name is typed
document.addEventListener('keydown', (event) => {
    if (typeof LeanTest === 'undefined' || event.code !== LeanTest.OPEN_KEY || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !window.game || !window.game.leanTest || !window.game.worldRun) return;
    if (event.target && /^(INPUT|TEXTAREA)$/.test(event.target.tagName) && !event.target.readOnly) return;
    if (Modals.top()) return;
    window.game.openLeanTest();
});

// The drone's key (Game.openDrone): only where the spot answers. Not while a dialog is open: the drone's own bar is
// one, and its button answers the key to bring the drone home (js/modals.js). Not while a name is typed
document.addEventListener('keydown', (event) => {
    if (typeof Drone === 'undefined' || event.code !== Drone.KEY || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !window.game) return;
    if (event.target && /^(INPUT|TEXTAREA)$/.test(event.target.tagName) && !event.target.readOnly) return;
    if (typeof Modals !== 'undefined' && Modals.top && Modals.top()) return;
    window.game.openDrone();
});

// The key that gets the rider off the bike (Game.openFoot); on foot the bar's own button answers it (js/modals.js)
document.addEventListener('keydown', (event) => {
    if (typeof OnFoot === 'undefined' || event.code !== OnFoot.KEY || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !window.game) return;
    if (event.target && /^(INPUT|TEXTAREA)$/.test(event.target.tagName) && !event.target.readOnly) return;
    if (typeof Modals !== 'undefined' && Modals.top && Modals.top()) return;
    window.game.openFoot();
});

// The free-fly camera's key, in a world ride in debug mode only (Game.openFreeFly). Not while a dialog is open: its bar
// is one, and it answers the key itself to go back (js/modals.js). Not while a name is typed
document.addEventListener('keydown', (event) => {
    if (typeof FreeFly === 'undefined' || event.code !== FreeFly.KEY || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !window.game || !Game.debugEnabled(window.location.search)) return;
    if (event.target && /^(INPUT|TEXTAREA)$/.test(event.target.tagName) && !event.target.readOnly) return;
    if (typeof Modals !== 'undefined' && Modals.top && Modals.top()) return;
    window.game.openFreeFly();
});

// Photo mode's key in a free-roam ride (Game.openPhoto). Not while a dialog is open: the pause panel's Photo button
// holds the key there (js/modals.js). Not while a name is typed
document.addEventListener('keydown', (event) => {
    if (typeof PhotoMode === 'undefined' || event.code !== PhotoMode.KEY || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !window.game || !window.game.freeRoam) return;
    if (event.target && /^(INPUT|TEXTAREA)$/.test(event.target.tagName) && !event.target.readOnly) return;
    if (typeof Modals !== 'undefined' && Modals.top && Modals.top()) return;
    window.game.openPhoto();
});

// The replay's key in a ride (Game.openReplay); its own bar, the pause panel and the result card answer it themselves
document.addEventListener('keydown', (event) => {
    if (typeof ReplayBar === 'undefined' || event.code !== ReplayBar.KEY || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !window.game) return;
    if (event.target && /^(INPUT|TEXTAREA)$/.test(event.target.tagName) && !event.target.readOnly) return;
    if (typeof Modals !== 'undefined' && Modals.top && Modals.top()) return;
    window.game.openReplay();
});

// The rider mode's key in a ride (Game.stepRiderMode). Not while a dialog is open: the dialog stack owns the keys
// then (js/modals.js), and the menu and the pause panel step the mode themselves. Not while a name is typed
document.addEventListener('keydown', (event) => {
    if (typeof RiderModes === 'undefined' || event.code !== RiderModes.STEP_KEY || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !window.game) return;
    if (event.target && /^(INPUT|TEXTAREA)$/.test(event.target.tagName) && !event.target.readOnly) return;
    if (typeof Modals !== 'undefined' && Modals.top && Modals.top()) return;
    window.game.stepRiderMode();
});

// Start the game when page loads
window.addEventListener('load', async () => {
    try {
        if (window.TWISTY_GPU) {
            window.gpuRenderer = await GpuRenderer.create();
            // (no WebGPU after all: the page again, on WebGL)
            if (!window.gpuRenderer) { location.replace(location.href.replace(/([?&])gpu\b=?[^&#]*&?/, '$1')); return; }
        }
        console.log('Window loaded, creating game...');
        window.game = new Game();
        console.log('Game created successfully');
    } catch (error) {
        console.error('Failed to create game:', error);
        console.error('Stack trace:', error.stack);
        
        // Display error on screen for mobile debugging
        const errorDiv = document.createElement('div');
        errorDiv.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(255, 0, 0, 0.9);
            color: white;
            padding: 20px;
            border-radius: 10px;
            font-family: monospace;
            font-size: 14px;
            max-width: 80%;
            z-index: 10000;
            white-space: pre-wrap;
            word-wrap: break-word;
        `;
        errorDiv.textContent = `Error loading game:\n${error.message}\n\nPlease refresh the page.`;
        document.body.appendChild(errorDiv);
    }
});