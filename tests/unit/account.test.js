/**
 * The player's game account (js/account.js): the anonymous sign-in on load, the Google link that keeps the uid, the
 * Google account that already exists, sign-out, the deletion, the bests that follow a Google account, and the
 * settings section. Firebase Authentication is a stand-in here; nothing leaves the test.
 */
import { jest } from '@jest/globals';
import { readFileSync } from 'fs';

const source = readFileSync(new URL('../../js/account.js', import.meta.url), 'utf8');
(0, eval)(`${source}\nglobalThis.PlayerAccount = PlayerAccount; globalThis.BestSync = BestSync; globalThis.AccountPanel = AccountPanel; globalThis.Avatar = Avatar;`);

// The trace codec BestSync uses (js/world/ghosttrace.js): bytes as base64
globalThis.GhostTrace = {
    toBase64: bytes => Buffer.from(bytes).toString('base64'),
    fromBase64: text => new Uint8Array(Buffer.from(text, 'base64'))
};

(0, eval)(`${readFileSync(new URL('../../js/leaderboard.js', import.meta.url), 'utf8')}\nglobalThis.RunSession = RunSession;`);

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

// A Firebase compat Auth stand-in: one listener, an anonymous sign-in that makes a user, a popup link
function fakeAuth({ failAnon = null, linkError = null } = {}) {
    const auth = {
        currentUser: null,
        listener: null,
        calls: [],
        onAuthStateChanged(fn) { auth.listener = fn; setTimeout(() => fn(auth.currentUser), 0); return () => {}; },
        emit(user) { auth.currentUser = user; if (auth.listener) auth.listener(user); },
        async signInAnonymously() {
            auth.calls.push('anon');
            if (failAnon) throw failAnon;
            const user = anonUser(`anon-${auth.calls.length}`);
            auth.emit(user);
            return { user };
        },
        async signInWithCredential(credential) {
            auth.calls.push(['credential', credential]);
            auth.emit(googleUser('existing-google'));
        },
        async signOut() { auth.calls.push('signOut'); auth.emit(null); },
        async getRedirectResult() { return null; }
    };
    function anonUser(uid) {
        return {
            uid,
            isAnonymous: true,
            providerData: [],
            async getIdToken() { return 'token'; },
            async linkWithPopup(provider) {
                auth.calls.push(['link', provider]);
                if (linkError) throw linkError;
                const linked = { ...googleUser(uid) };
                auth.currentUser = linked;
                return { user: linked };
            }
        };
    }
    function googleUser(uid) {
        return { uid, isAnonymous: false, providerData: [{ providerId: 'google.com' }], async getIdToken() { return 'token'; } };
    }
    return auth;
}

const make = (auth, options = {}) => new PlayerAccount(auth, { googleProvider: () => 'google-provider', readyMs: 50, ...options });

beforeAll(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('PlayerAccount', () => {
    test('a page with no account signs in anonymously at once, and ready() gives the user', async () => {
        const auth = fakeAuth();
        const account = make(auth).start();
        const user = await account.ready();
        expect(user.uid).toBe('anon-1');
        expect(account.status()).toMatchObject({ state: 'anonymous', google: false });
        expect(account.blockedReason()).toBe('');
        expect(auth.calls).toEqual(['anon']);
    });

    test('a sign-in that fails leaves no account and says why, without throwing', async () => {
        const auth = fakeAuth({ failAnon: Object.assign(new Error('x'), { code: 'auth/operation-not-allowed' }) });
        const account = make(auth).start();
        expect(await account.ready()).toBeNull();
        expect(account.status().state).toBe('failed');
        expect(account.blockedReason()).toBe('sign-in is not switched on for this game yet');
    });

    test('a sign-in that never answers gives up after readyMs', async () => {
        const auth = fakeAuth();
        auth.onAuthStateChanged = () => () => {};
        const account = make(auth).start();
        expect(await account.ready()).toBeNull();
        expect(account.status().state).toBe('failed');
        expect(account.blockedReason()).toBe('the sign-in service did not answer');
    });

    test('a page without Firebase Authentication has no account and says so', async () => {
        const account = new PlayerAccount(null);
        expect(await account.ready()).toBeNull();
        expect(account.blockedReason()).toBe('this page has no sign-in');
    });

    test('Sign in with Google links the anonymous account: the uid stays the same', async () => {
        const auth = fakeAuth();
        const account = make(auth).start();
        await account.ready();
        const result = await account.signInWithGoogle();
        expect(result.ok).toBe(true);
        expect(auth.calls).toContainEqual(['link', 'google-provider']);
        expect(auth.currentUser.uid).toBe('anon-1');
        expect(account.status()).toMatchObject({ state: 'google', google: true });
    });

    test('a Google account that already has a game account is signed in, and this device\'s bests move to it', async () => {
        const error = Object.assign(new Error('in use'), { code: 'auth/credential-already-in-use', credential: 'google-credential' });
        const auth = fakeAuth({ linkError: error });
        const account = make(auth).start();
        await account.ready();
        account.bests = { sync: jest.fn(async () => ({ taken: 1, sent: 2 })) };
        const result = await account.signInWithGoogle();
        expect(result).toMatchObject({ ok: true, switched: true, bests: { taken: 1, sent: 2 } });
        expect(auth.calls).toContainEqual(['credential', 'google-credential']);
        expect(auth.currentUser.uid).toBe('existing-google');
        expect(account.status().state).toBe('google');
        await flush();
        expect(account.bests.sync).toHaveBeenCalledTimes(1);
    });

    test('a closed Google window is no failure of the account', async () => {
        const auth = fakeAuth({ linkError: Object.assign(new Error('closed'), { code: 'auth/popup-closed-by-user' }) });
        const account = make(auth).start();
        await account.ready();
        expect(await account.signInWithGoogle()).toEqual({ ok: false, reason: 'the Google window was closed' });
        expect(account.status().state).toBe('anonymous');
    });

    test('sign-out goes back to a new anonymous account', async () => {
        const auth = fakeAuth();
        const account = make(auth).start();
        await account.ready();
        await account.signInWithGoogle();
        expect((await account.signOut()).ok).toBe(true);
        await flush();
        expect(auth.calls.filter(c => c === 'anon')).toHaveLength(2);
        expect(account.status().state).toBe('anonymous');
        expect(auth.currentUser.uid).not.toBe('anon-1');
    });

    test('Delete my data calls the server, then the page gets a new anonymous account', async () => {
        const auth = fakeAuth();
        const callable = jest.fn(async () => ({ data: { rows: 2, bests: 1 } }));
        const functions = { httpsCallable: jest.fn(() => callable) };
        const account = make(auth, { functions }).start();
        await account.ready();
        const result = await account.deleteMyData();
        expect(functions.httpsCallable).toHaveBeenCalledWith('deleteMyData');
        expect(result).toMatchObject({ ok: true, rows: 2, bests: 1 });
        expect(auth.calls).toContain('signOut');
        await flush();
        expect(account.status().state).toBe('anonymous');
    });
});

describe('BestSync', () => {
    // A GhostStore stand-in: rows keyed 'board|bike', kept when faster
    function store(rows = {}) {
        return {
            rows,
            key: (boardId, bike) => `${boardId}|${bike || ''}`,
            async keep(key, bytes, timeMs) {
                if (rows[key] && rows[key].timeMs <= timeMs) return false;
                rows[key] = { timeMs, bytes };
                return true;
            },
            async all() { return Object.entries(rows).map(([boardId, row]) => ({ boardId, timeMs: row.timeMs, bytes: row.bytes })); }
        };
    }

    test('only a Google account syncs: the server\'s faster bests come in, this browser\'s faster ones go out', async () => {
        const local = store({ 'world-a-v1|cb500': { timeMs: 90000, bytes: Uint8Array.of(1, 2) }, 'world-b-v1|cb500': { timeMs: 50000, bytes: Uint8Array.of(3) } });
        const sent = [];
        const functions = {
            httpsCallable: name => async data => {
                if (name === 'getMyBests') return { data: { bests: [{ boardId: 'world-a-v1', bike: 'cb500', timeMs: 80000, trace: Buffer.from([9]).toString('base64') }, { boardId: 'world-b-v1', bike: 'cb500', timeMs: 60000, trace: 'AA==' }] } };
                sent.push(...data.bests);
                return { data: { kept: data.bests.length } };
            }
        };
        let state = 'anonymous';
        const sync = new BestSync({ status: () => ({ google: state === 'google' }) }, functions, () => local);
        expect(await sync.sync()).toBeNull();
        state = 'google';
        expect(await sync.sync()).toEqual({ taken: 1, sent: 1 });
        expect(local.rows['world-a-v1|cb500'].timeMs).toBe(80000);
        expect(sent).toEqual([{ boardId: 'world-b-v1', bike: 'cb500', timeMs: 50000, trace: Buffer.from([3]).toString('base64') }]);
    });

    test('many bests go in batches the server takes', async () => {
        const rows = {};
        for (let i = 0; i < BestSync.BATCH * 2 + 3; i++) rows[`world-${i}-v1|cb500`] = { timeMs: 60000, bytes: Uint8Array.of(i) };
        const batches = [];
        const functions = { httpsCallable: name => async data => (name === 'getMyBests' ? { data: { bests: [] } } : (batches.push(data.bests.length), { data: { kept: data.bests.length } })) };
        const sync = new BestSync({ status: () => ({ google: true }) }, functions, () => store(rows));
        expect((await sync.sync()).sent).toBe(BestSync.BATCH * 2 + 3);
        expect(batches).toEqual([BestSync.BATCH, BestSync.BATCH, 3]);
    });
});

describe('AccountPanel', () => {
    function account(state, extra = {}) {
        const watchers = new Set();
        return {
            current: { state, reason: '', google: state === 'google', busy: false, ...extra },
            status() { return this.current; },
            watch(fn) { watchers.add(fn); return () => watchers.delete(fn); },
            set(next) { this.current = { ...this.current, ...next, google: next.state === 'google' }; for (const fn of watchers) fn(this.current); },
            signInWithGoogle: jest.fn(async () => ({ ok: true })),
            signOut: jest.fn(async () => ({ ok: true })),
            deleteMyData: jest.fn(async () => ({ ok: true }))
        };
    }
    const visible = (section, selector) => !section.querySelector(selector).hidden;

    test('a guest sees Sign in with Google and Delete my data; a Google account sees Sign out; the privacy text is there', () => {
        const a = account('anonymous');
        const section = AccountPanel.section(a);
        expect(visible(section, '[data-account-google]')).toBe(true);
        expect(visible(section, '[data-account-signout]')).toBe(false);
        expect(visible(section, '[data-account-delete]')).toBe(true);
        expect(section.textContent).toContain('keeps no family name and no email');
        a.set({ state: 'google' });
        expect(visible(section, '[data-account-google]')).toBe(false);
        expect(visible(section, '[data-account-signout]')).toBe(true);
        expect(section.querySelector('[data-account-state]').textContent).toContain('Signed in with Google');
    });

    test('a failed account says why, and offers no button', () => {
        const section = AccountPanel.section(account('failed', { reason: 'there is no network connection' }));
        expect(section.querySelector('[data-account-state]').textContent).toContain('there is no network connection');
        for (const s of ['[data-account-google]', '[data-account-signout]', '[data-account-delete]']) expect(visible(section, s)).toBe(false);
    });

    test('Delete my data asks once more before it deletes', async () => {
        const a = account('anonymous');
        const section = AccountPanel.section(a);
        const del = section.querySelector('[data-account-delete]');
        del.click();
        expect(a.deleteMyData).not.toHaveBeenCalled();
        expect(section.querySelector('[data-account-note]').textContent).toContain('cannot be undone');
        del.click();
        await flush();
        expect(a.deleteMyData).toHaveBeenCalledTimes(1);
        expect(section.querySelector('[data-account-note]').textContent).toContain('new guest');
    });

    test('the name entry\'s line offers Google to a guest and shows the mark for a Google account', () => {
        const a = account('anonymous');
        const line = document.createElement('p');
        AccountPanel.line(line, a);
        expect(line.querySelector('[data-account-google]').hidden).toBe(false);
        a.set({ state: 'google' });
        expect(line.querySelector('[data-account-google]').hidden).toBe(true);
        expect(line.querySelector('.lb-verified').textContent).toBe('✓');
    });
});

describe('the sign-in where the player is', () => {
    const code = name => Object.assign(new Error('x'), { code: name });

    test.each(['auth/credential-already-in-use', 'auth/popup-blocked'])('with a time still to send, %s changes no account and loads no page', async (name) => {
        const auth = fakeAuth({ linkError: Object.assign(code(name), { credential: 'c' }) });
        const account = make(auth).start();
        await account.ready();
        const result = await account.signInWithGoogle({ keepRun: true });
        expect(result).toMatchObject({ ok: false, later: true });
        expect(auth.currentUser.uid).toBe('anon-1');
        expect(auth.calls.some(call => call[0] === 'credential')).toBe(false);
    });

    test('the front page offers a guest the Google button, then says they are signed in', async () => {
        const account = make(fakeAuth()).start();
        const box = document.createElement('div');
        AccountPanel.chip(box, account);
        const shown = () => [...box.querySelectorAll('button')].filter(b => !b.hidden).map(b => b.textContent.trim());
        expect(shown()).toEqual([]);
        await account.ready();
        expect(shown()).toEqual(['Sign in with Google']);
        box.querySelector('.google-btn').click();
        await flush();
        await flush();
        expect(shown()).toEqual(['✓ Signed in']);
        AccountPanel.chip(box, null);
        expect(box.childNodes).toHaveLength(0);
    });

    test('a guest who posts a time is offered the sign-in; a signed-in player and a page with no account are not', async () => {
        const account = make(fakeAuth()).start();
        await account.ready();
        const box = document.createElement('div');
        expect(AccountPanel.offer(box, account, 'Keep it')).toBe(true);
        expect(box.hidden).toBe(false);
        expect(box.textContent).toContain('Keep it');
        box.querySelector('.google-btn').click();
        await flush();
        await flush();
        expect(box.querySelector('.google-btn').hidden).toBe(true);
        expect(box.textContent).toContain('✓ Signed in with Google');
        expect(AccountPanel.offer(box, account, 'Keep it')).toBe(false);
        expect(box.hidden).toBe(true);
        expect(AccountPanel.offer(box, null, 'Keep it')).toBe(false);
    });
});

// The owner: "use the user's Google profile name rather than asking them to type something in"
describe('the name on the boards', () => {
    const rule = { min: 1, max: 12 };
    const named = displayName => ({ uid: 'g', isAnonymous: false, displayName: null, providerData: [{ providerId: 'google.com', displayName }] });
    const nameOf = (displayName, r = rule) => { const account = new PlayerAccount(fakeAuth()); account.onUser(named(displayName)); return account.boardName(r); };

    test('it is the first name of the Google profile, in capitals and in the length the server takes', () => {
        expect(nameOf('Maria Example')).toBe('MARIA');
        expect(nameOf('  Zoe\u0308  Example')).toBe('ZO\u00cb');
        expect(nameOf('Maximiliana-Josephine')).toBe('MAXIMILIANA');
        expect(nameOf('Charlotte Example', { min: 1, max: 5 })).toBe('CHARL');
        expect(nameOf('Jo', { min: 4, max: 4 })).toBe('');
        expect(nameOf(null)).toBe('');
        expect(nameOf('')).toBe('');
    });

    test('a guest has none, whatever the user holds', () => {
        const account = new PlayerAccount(fakeAuth());
        expect(account.boardName(rule)).toBe('');
        account.onUser({ ...named('Maria Example'), isAnonymous: true });
        expect(account.boardName(rule)).toBe('');
    });
});

describe('the Google picture', () => {
    const photo = 'https://lh3.googleusercontent.com/a/x=s96-c';
    const google = { uid: 'g', isAnonymous: false, photoURL: null, providerData: [{ providerId: 'google.com', photoURL: photo }] };

    test('only an address of Google\'s picture server is ever a picture', () => {
        expect(Avatar.url(photo)).toBe(photo);
        for (const bad of [null, '', 'http://lh3.googleusercontent.com/a/x', 'https://lh3.googleusercontent.com.evil.example/a', 'https://evil.example/a.png', 'javascript:1', 'https://lh3.googleusercontent.com/a" onerror="x']) expect(Avatar.url(bad)).toBe('');
    });

    test('the account has its provider\'s picture when it is a Google account, a guest has none', () => {
        const account = new PlayerAccount(fakeAuth());
        expect(account.picture()).toBe('');
        account.onUser({ uid: 'a', isAnonymous: true, photoURL: photo, providerData: [] });
        expect(account.picture()).toBe('');
        account.onUser(google);
        expect(account.picture()).toBe(photo);
    });

    test('the switch asks the server, and a failure says why and changes nothing', async () => {
        const sent = [];
        let fail = false;
        const functions = { httpsCallable: name => async (data) => {
            sent.push([name, data]);
            if (fail) throw new Error('no answer');
            return { data: { shown: data.show === true } };
        } };
        const account = new PlayerAccount(fakeAuth(), { functions });
        expect(await account.showPicture(true)).toEqual({ ok: true, shown: true });
        expect(await account.showPicture()).toEqual({ ok: true, shown: false });
        expect(sent).toEqual([['myPicture', { show: true }], ['myPicture', {}]]);
        fail = true;
        expect(await account.showPicture(true)).toEqual({ ok: false, reason: 'no answer' });
    });
});
