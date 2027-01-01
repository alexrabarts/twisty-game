// Boards: the online boards on the front page. A podium of the three best riders over the whole tour, and the dialog
// that shows every leg's full board (js/tours.js mounts the podium; the rows come from LeaderboardService).
//
// The podium counts points: the ten fastest riders of each leg score (POINTS), each rider once a leg, by their name on
// the board. A total of times would leave out everyone who has not ridden all ten legs. Two people who type the same
// name count as one rider: the server sends no account with a row.
const Boards = {
    POINTS: Object.freeze([25, 18, 15, 12, 10, 8, 6, 4, 2, 1]),
    KEY: 'twistyBoards',
    // The podium's rows are asked for again after this long (ms), or after a time is sent
    FRESH_MS: 5 * 60 * 1000,
    // Rows of a leg for the podium: one rider may hold many of the top rows. The dialog asks for all the server gives
    ROWS: 50,
    ROWS_ALL: 100,
    // Calls open at once
    LANES: 4,

    legs() {
        return typeof WorldTour !== 'undefined' ? WorldTour.built() : [];
    },

    // What is kept of a row
    row(entry) {
        return {
            name: String(entry.playerName), time: entry.totalTime, bike: typeof entry.bike === 'string' ? entry.bike : '',
            verified: entry.verified === true, restarts: entry.restarts > 0 ? entry.restarts : 0,
            ...(typeof entry.picture === 'string' ? { picture: entry.picture } : {})
        };
    },

    kept(now = Date.now()) {
        try {
            const kept = JSON.parse(localStorage.getItem(Boards.KEY) || 'null');
            return kept && kept.rows && now - kept.at >= 0 && now - kept.at < Boards.FRESH_MS ? kept.rows : null;
        } catch (error) {
            console.warn(`boards: the kept rows are unreadable (${error.message})`);
            return null;
        }
    },

    keep(rows, now = Date.now()) {
        try {
            localStorage.setItem(Boards.KEY, JSON.stringify({ at: now, rows }));
        } catch (error) {
            console.warn(`boards: the rows are not kept (${error.message})`);
        }
    },

    // A time was sent: the next look asks the server
    forget() {
        try {
            localStorage.removeItem(Boards.KEY);
        } catch (error) {
            console.warn(`boards: the kept rows stay (${error.message})`);
        }
    },

    // Every leg's top rows: { rows: { <leg id>: [row] }, missing: <legs that did not answer> }
    async load(service) {
        const kept = Boards.kept();
        if (kept) return { rows: kept, missing: 0 };
        const legs = Boards.legs(), rows = {};
        if (!service || !service.fetchLeaderboard) return { rows, missing: legs.length };
        const queue = legs.slice();
        let missing = 0;
        const lane = async () => {
            for (let leg = queue.shift(); leg; leg = queue.shift()) {
                const result = await service.fetchLeaderboard(WorldTour.boardId(leg.id), Boards.ROWS);
                if (result.success) rows[leg.id] = (result.entries || []).map(Boards.row);
                else if (result.unknown) rows[leg.id] = [];
                else missing++;
            }
        };
        await Promise.all(Array.from({ length: Boards.LANES }, lane));
        if (!missing) Boards.keep(rows);
        return { rows, missing };
    },

    // The riders by points: [{ name, points, records, legs }]. Equal points: more leg records, then more legs, then the name
    standings(rows) {
        const riders = new Map();
        for (const board of Object.values(rows)) {
            const seen = new Set();
            for (const { name, picture } of board.slice().sort((a, b) => a.time - b.time)) {
                if (seen.has(name)) continue;
                const rider = riders.get(name) || { name, points: 0, records: 0, legs: 0 };
                rider.points += Boards.POINTS[seen.size] || 0;
                if (seen.size === 0) rider.records++;
                rider.legs++;
                if (picture && !rider.picture) rider.picture = picture;
                riders.set(name, rider);
                seen.add(name);
            }
        }
        return [...riders.values()].sort((a, b) => b.points - a.points || b.records - a.records || b.legs - a.legs || (a.name < b.name ? -1 : 1));
    },

    el(tag, className, text) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (text !== undefined) el.textContent = text;
        return el;
    },

    // The podium on the front page, in `box`: second, first and third as they stand, and the way to every board
    async mount(box, service) {
        if (!box) return;
        const steps = Boards.el('ol', 'podium-steps'), says = Boards.el('p', 'podium-says');
        says.setAttribute('role', 'status');
        const open = Boards.el('button', 'podium-open', 'LEADERBOARDS');
        open.id = 'boardsBtn';
        open.type = 'button';
        open.addEventListener('click', () => Boards.open(service));
        const draw = (top) => {
            steps.replaceChildren(...[0, 1, 2].map((k) => {
                const rider = top[k], step = Boards.el('li', `podium-step place-${k + 1}${rider ? '' : ' empty'}`);
                const face = rider && Boards.face(rider.picture);
                if (face) step.append(face);
                const name = Boards.el('span', 'podium-name', rider ? rider.name : '–');
                // (a long name is written smaller, so that it stands whole)
                if (rider) name.style.setProperty('--fit', Math.max(0.5, Math.min(1, 5.5 / [...rider.name].length)).toFixed(2));
                step.append(name, Boards.el('span', 'podium-points', rider ? `${rider.points} pts` : ''), Boards.el('span', 'podium-block', String(k + 1)));
                return step;
            }));
        };
        draw([]);
        says.textContent = 'Reading the boards…';
        box.replaceChildren(Boards.el('h2', 'podium-title', 'TOP RIDERS, ALL LEGS'), steps, says, open);
        const { rows, missing } = await Boards.load(service);
        if (!box.isConnected) return;
        // (points from a part of the legs would put the wrong rider on top)
        const top = missing ? [] : Boards.standings(rows);
        draw(top);
        says.textContent = missing ? 'The online boards are not reachable now.' : top.length ? '' : 'No times yet. The top step is free.';
        box.dataset.state = missing ? 'away' : top.length ? 'ready' : 'empty';
    },

    // Every leg's board, and the riders over all of them. The arrow keys step through them
    open(service) {
        if (typeof Modals === 'undefined') return null;
        const legs = Boards.legs(), trails = typeof WorldTour !== 'undefined' && WorldTour.TRAILS ? WorldTour.TRAILS : [], pages = [null, ...legs, ...trails];
        // (a mountain bike trail has a board and no points: the podium is the tour's)
        const named = leg => (leg.trail ? `Trail ${trails.indexOf(leg) + 1}` : `Leg ${leg.n}`);
        const box = Boards.el('div', 'finish-banner boards');
        box.id = 'leaderboards';
        box.setAttribute('aria-label', 'Leaderboards');
        const tabs = Boards.el('div', 'boards-tabs'), name = Boards.el('div', 'boards-name'), note = Boards.el('div', 'boards-note');
        const list = Boards.el('div', 'boards-list'), close = Boards.el('button', 'finish-btn secondary', 'CLOSE');
        tabs.setAttribute('role', 'group');
        tabs.setAttribute('aria-label', 'Legs');
        list.tabIndex = 0;
        list.setAttribute('role', 'region');
        list.setAttribute('aria-label', 'Times');
        close.dataset.boardsClose = '';
        close.dataset.key = 'Escape';
        close.addEventListener('click', () => Modals.close(box));
        let at = 0;
        const show = async (k) => {
            at = k;
            const leg = pages[k];
            [...tabs.children].forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === k)));
            const on = tabs.children[k];
            tabs.scrollLeft = on.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2;
            name.textContent = leg ? leg.name : 'All legs';
            const best = leg && typeof WorldMap !== 'undefined' ? WorldMap.best(leg.id) : null;
            note.textContent = leg ? `${named(leg)}, ${leg.km} km.${best ? ` Your best here: ${Boards.time(best)}` : ''}` : `The ten fastest riders of each leg score ${Boards.POINTS.join(', ')} points.`;
            list.replaceChildren(Boards.el('p', 'boards-says', 'Reading the board…'));
            const rows = leg ? await Boards.legRows(service, leg) : await Boards.allRows(service);
            // (another leg was chosen, or the dialog closed, while the board was read)
            if (at !== k || !box.isConnected) return;
            list.replaceChildren(typeof rows === 'string' ? Boards.el('p', 'boards-says', rows) : rows);
            list.scrollTop = 0;
        };
        pages.forEach((leg, k) => {
            const tab = Boards.el('button', 'boards-tab', leg ? (leg.trail ? `T${trails.indexOf(leg) + 1}` : String(leg.n)) : 'ALL');
            tab.type = 'button';
            tab.title = leg ? leg.name : 'All legs';
            tab.setAttribute('aria-label', leg ? `${named(leg)}: ${leg.name}` : 'All legs');
            tab.addEventListener('click', () => show(k));
            tabs.append(tab);
        });
        const foot = Boards.el('div', 'finish-buttons');
        foot.append(close);
        box.append(Boards.el('div', 'finish-title', 'LEADERBOARDS'), tabs, name, note, list, foot);
        Modals.open(box, {
            cancel: () => Modals.close(box),
            focus: tabs.firstChild,
            onKey: (event) => {
                const by = { ArrowLeft: -1, ArrowRight: 1 }[event.code];
                if (!by) return false;
                const k = Math.max(0, Math.min(pages.length - 1, at + by));
                if (k !== at) {
                    show(k);
                    tabs.children[k].focus({ preventScroll: true });
                }
                return true;
            }
        });
        show(0);
        return box;
    },

    // A rider's picture, where they show it (Avatar), or null
    face(picture) {
        return picture && typeof Avatar !== 'undefined' ? Avatar.el(picture) : null;
    },

    // The rider's cell: the picture, the name and the ✓
    who({ name, picture, verified }) {
        const who = document.createDocumentFragment(), face = Boards.face(picture);
        if (face) who.append(face);
        who.append(name);
        if (verified && typeof AccountPanel !== 'undefined') who.append(AccountPanel.mark());
        return who;
    },

    time(ms) {
        return RaceTiming.formatTime(ms);
    },

    table(heads, lines) {
        const table = Boards.el('table', 'boards-table'), head = Boards.el('tr');
        heads.forEach(([text, className]) => {
            const th = Boards.el('th', className, text);
            th.scope = 'col';
            head.append(th);
        });
        const thead = Boards.el('thead'), body = Boards.el('tbody');
        thead.append(head);
        lines.forEach((cells, i) => {
            const tr = Boards.el('tr', i < 3 ? `place-${i + 1}` : '');
            cells.forEach((cell, k) => {
                const td = Boards.el('td', heads[k][1]);
                td.append(cell);
                tr.append(td);
            });
            body.append(tr);
        });
        table.append(thead, body);
        return table;
    },

    // A leg's whole board as a table, or the line that says why there is none
    async legRows(service, leg) {
        const result = service && service.fetchLeaderboard ? await service.fetchLeaderboard(WorldTour.boardId(leg.id), Boards.ROWS_ALL) : { success: false };
        if (!result.success) return 'The online board is not reachable now.';
        const rows = result.entries.map(Boards.row);
        if (!rows.length) return 'No times on this leg yet. The record is free.';
        const bike = id => (id && typeof TourSystem !== 'undefined' ? TourSystem.bikeTitle(id) : '') || '';
        return Boards.table([['', 'at'], ['Rider', 'who'], ['Bike', 'bike'], ['Time', 'time']], rows.map((row, i) => {
            return [String(i + 1), Boards.who(row), bike(row.bike), Boards.time(row.time)];
        }));
    },

    async allRows(service) {
        const { rows, missing } = await Boards.load(service);
        if (missing) return 'The online boards are not reachable now.';
        const riders = Boards.standings(rows);
        if (!riders.length) return 'No times yet. The top step is free.';
        return Boards.table([['', 'at'], ['Rider', 'who'], ['Records', 'num'], ['Legs', 'num'], ['Points', 'time']], riders.map((r, i) => [String(i + 1), Boards.who(r), String(r.records), String(r.legs), String(r.points)]));
    }
};
