// LeanTestPanel: what the player sees of the handling test (js/world/leantest.js): a small button in the ride that names the
// setting in force (1 or 2), and a dialog to vote, to see the result, to start again or to end the test. The dialog holds
// the ride (`hold` and `go`)
const LeanTestPanel = {
    chip: null,

    // The button of a ride; made once, and gone with the test
    show(test, open) {
        let chip = LeanTestPanel.chip;
        if (!test) {
            if (chip) chip.remove();
            LeanTestPanel.chip = null;
            return;
        }
        if (!chip || !chip.isConnected) {
            chip = LeanTestPanel.chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'lean-test-chip';
            chip.addEventListener('click', (event) => { event.stopPropagation(); chip.blur(); open(); });
            (document.getElementById('hud') || document.body).appendChild(chip);
        }
        const text = `Setting ${test.setting + 1} · vote (${LeanTest.OPEN_KEY.replace('Key', '')})`;
        if (chip.textContent !== text) { chip.textContent = text; chip.dataset.setting = String(test.setting + 1); }
    },

    button(text, act, primary = false, key = '') {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = primary ? 'btn btn-primary' : 'btn';
        button.textContent = text;
        if (key) button.dataset.key = key;
        button.addEventListener('click', (event) => { event.stopPropagation(); act(); });
        return button;
    },

    // `done(ended)` runs once when the dialog closes
    open(test, done) {
        const panel = document.createElement('div');
        panel.id = 'leanTest';
        panel.className = 'settings';
        panel.setAttribute('aria-label', 'Handling test');
        const box = document.createElement('div');
        box.className = 'settings-box panel';
        panel.appendChild(box);
        const close = (ended = false) => { Modals.close(panel); done(ended); };
        const draw = () => {
            const line = (text) => { const p = document.createElement('p'); p.className = 'lean-test-line'; p.textContent = text; return p; };
            const row = (...buttons) => { const div = document.createElement('div'); div.className = 'settings-actions lean-test-row'; div.append(...buttons); return div; };
            const title = document.createElement('h2');
            title.textContent = 'Handling test';
            box.replaceChildren(title);
            const { state } = test;
            if (!state.shown) {
                box.append(
                    line('The bike changes between two settings every kilometre. In one of them it leans faster when you are about to run off the road. Which one is not shown until you ask.'),
                    line(`You ride setting ${test.setting + 1} now. Which one feels better?`),
                    row(LeanTestPanel.button('Setting 1', () => { test.vote(0); close(); }, false, 'Digit1'),
                        LeanTestPanel.button('Setting 2', () => { test.vote(1); close(); }, false, 'Digit2'),
                        LeanTestPanel.button('No difference', () => { test.vote(2); close(); }, false, 'Digit3')),
                    row(LeanTestPanel.button('Show the result', () => { test.show(); draw(); }), LeanTestPanel.button('Ride on', () => close(), true, `Escape,${LeanTest.OPEN_KEY}`)));
            } else {
                const table = document.createElement('table');
                table.className = 'lean-test-table';
                const cells = (tag, values) => { const tr = document.createElement('tr'); values.forEach(value => { const cell = document.createElement(tag); cell.textContent = value; tr.appendChild(cell); }); return tr; };
                table.append(cells('th', ['', 'Setting 1', 'Setting 2']), ...test.rows().map(values => cells('td', values)));
                box.append(line(`Setting ${state.helped + 1} is the one that leans faster. Setting ${2 - state.helped} is the bike as it was.`), table,
                    line(test.enough() ? 'A close call is a moment when the bike was about to run off the road and you steered back.' : 'There are too few close calls so far to trust these numbers. Ride more legs first.'),
                    row(LeanTestPanel.button('End the test', () => close(true)), LeanTestPanel.button('New test', () => { test.begin(); close(); }), LeanTestPanel.button('Ride on', () => close(), true, `Escape,${LeanTest.OPEN_KEY}`)));
            }
            if (Modals.entry(panel)) Modals.focusInto(Modals.entry(panel));
        };
        draw();
        panel.addEventListener('click', (event) => { if (event.target === panel) close(); });
        Modals.open(panel);
        return panel;
    }
};
