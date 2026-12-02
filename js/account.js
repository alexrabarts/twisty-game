// PlayerAccount: the player's game account (Firebase Authentication), which gives the online boards an identity.
//
// Every player gets an anonymous account on the page's load, with no screen and without holding up the ride. The
// player may then sign in with Google: the Google account is linked to the same anonymous account, so its id stays
// the same and the times already sent stay the player's. Initials stay the only name the boards show; the game keeps
// no email and no display name (LEADERBOARD_SETUP.md, "Accounts").
//
//   start()             signs in anonymously when no account is kept in this browser
//   ready()             the account (a Firebase user) once known, or null when there is none (a failure or a time-out)
//   signInWithGoogle()  links Google to the anonymous account; a Google account that already has a game account
//                       is signed in instead, and this browser's own bests are moved to it (BestSync)
//   signOut()           back to a new anonymous account
//   deleteMyData()      the server's deleteMyData, then a new anonymous account
//
// A page with no Firebase Authentication (no SDK, blocked storage) has no account: the ride and the bests kept in the
// browser still work, and a board's name entry says why the time cannot be sent (PlayerAccount.reasonOf).
class PlayerAccount {
    // How long a run's start waits for the account before it gives up on the board
    static get READY_MS() { return 10000; }

    static get STATES() {
        return Object.freeze({ pending: 'pending', anonymous: 'anonymous', google: 'google', failed: 'failed', none: 'none' });
    }

    // auth: a Firebase compat Auth (firebase.auth()); options.functions: the compat Functions (for the bests and the
    // deletion); options.googleProvider: makes the Google provider (firebase.auth.GoogleAuthProvider)
    constructor(auth, options = {}) {
        this.auth = auth || null;
        this.functions = options.functions || null;
        this.googleProvider = options.googleProvider || null;
        this.readyMs = Number.isFinite(options.readyMs) ? options.readyMs : PlayerAccount.READY_MS;
        this.user = null;
        this.state = this.auth ? PlayerAccount.STATES.pending : PlayerAccount.STATES.none;
        this.reason = this.auth ? '' : 'this page has no sign-in';
        this.watchers = new Set();
        this.waiters = [];
        this.signingIn = false;
        this.busy = false;
        this.bests = null;
    }

    // Whether a Firebase user signed in with Google (linked to the anonymous account or not)
    static isGoogle(user) {
        if (!user || user.isAnonymous) return false;
        return Array.isArray(user.providerData) && user.providerData.some(p => p && p.providerId === 'google.com');
    }

    // The words a player reads for an Authentication error
    static reasonOf(error) {
        const code = error && error.code ? String(error.code) : '';
        const words = {
            'auth/operation-not-allowed': 'sign-in is not switched on for this game yet',
            'auth/admin-restricted-operation': 'sign-in is not switched on for this game yet',
            'auth/network-request-failed': 'there is no network connection',
            'auth/too-many-requests': 'too many sign-ins from this device; try again later',
            'auth/unauthorized-domain': 'this site is not allowed to sign in',
            'auth/popup-closed-by-user': 'the Google window was closed',
            'auth/cancelled-popup-request': 'the Google window was closed',
            'auth/popup-blocked': 'the browser blocked the Google window',
            'auth/web-storage-unsupported': 'this browser blocks the storage that sign-in needs',
            'auth/internal-error': 'the sign-in service had a fault',
            'auth/timeout': 'the sign-in service did not answer'
        };
        if (words[code]) return words[code];
        return error && error.message ? String(error.message) : 'the sign-in failed';
    }

    start() {
        if (!this.auth || this.started) return this;
        this.started = true;
        try {
            this.auth.onAuthStateChanged(user => this.onUser(user), error => this.fail(error));
        } catch (error) {
            this.fail(error);
            return this;
        }
        // A sign-in that never answers (a blocked or lost network: the SDK may wait on it for a long time) is a failure
        // after readyMs, so the page says why; a user that comes later still takes the account
        setTimeout(() => {
            if (this.user || this.state !== PlayerAccount.STATES.pending) return;
            this.fail(Object.assign(new Error('the sign-in did not answer in time'), { code: 'auth/timeout' }));
        }, this.readyMs);
        // A Google sign-in that went through a redirect (a phone that blocks the window) ends on the next load
        if (typeof this.auth.getRedirectResult === 'function') {
            this.auth.getRedirectResult()
                .then(result => { if (result && result.user) this.afterGoogle(); })
                .catch(error => this.onGoogleError(error).catch(e => console.warn('Account: the Google sign-in did not end', e)));
        }
        return this;
    }

    onUser(user) {
        if (user) {
            this.user = user;
            this.state = PlayerAccount.isGoogle(user) ? PlayerAccount.STATES.google : PlayerAccount.STATES.anonymous;
            this.reason = '';
            this.settle(user);
            this.notify();
            // A Google account's bests come to this browser once a page (another device's bests included)
            if (this.state === PlayerAccount.STATES.google && this.bests && this.syncedFor !== user.uid) {
                this.syncedFor = user.uid;
                this.syncBests().catch(error => console.warn('Account: the bests were not synced', error));
            }
            return;
        }
        this.user = null;
        this.signInAnonymously();
    }

    // A new anonymous account, quietly: a failure leaves the page without an account and says why
    signInAnonymously() {
        if (this.signingIn) return;
        this.signingIn = true;
        this.state = PlayerAccount.STATES.pending;
        this.notify();
        Promise.resolve()
            .then(() => this.auth.signInAnonymously())
            .catch(error => this.fail(error))
            .finally(() => { this.signingIn = false; });
    }

    fail(error) {
        console.warn('Account: no game account:', error);
        this.user = null;
        this.state = PlayerAccount.STATES.failed;
        this.reason = PlayerAccount.reasonOf(error);
        this.settle(null);
        this.notify();
    }

    settle(user) {
        const waiters = this.waiters;
        this.waiters = [];
        for (const resolve of waiters) resolve(user);
    }

    // The account once known; null at once on a page without one, or after readyMs
    ready() {
        if (this.user) return Promise.resolve(this.user);
        if (this.state === PlayerAccount.STATES.none || this.state === PlayerAccount.STATES.failed) return Promise.resolve(null);
        return new Promise(resolve => {
            let done = false;
            const finish = user => {
                if (done) return;
                done = true;
                resolve(user);
            };
            this.waiters.push(finish);
            setTimeout(() => {
                if (done) return;
                if (!this.reason) this.reason = 'the sign-in did not answer in time';
                finish(null);
            }, this.readyMs);
        });
    }

    // What the account is, for the settings and the name entry: {state, reason, google, busy}
    status() {
        return { state: this.state, reason: this.reason, google: this.state === PlayerAccount.STATES.google, busy: this.busy };
    }

    // Why a run cannot go on the board, or '' when it can
    blockedReason() {
        if (this.user) return '';
        if (this.state === PlayerAccount.STATES.pending) return 'the game account is still being made';
        return this.reason || 'there is no game account';
    }

    watch(fn) {
        this.watchers.add(fn);
        return () => this.watchers.delete(fn);
    }

    notify() {
        for (const fn of this.watchers) {
            try {
                fn(this.status());
            } catch (error) {
                console.warn('Account: a watcher failed', error);
            }
        }
    }

    async withBusy(work) {
        this.busy = true;
        this.notify();
        try {
            return await work();
        } finally {
            this.busy = false;
            this.notify();
        }
    }

    provider() {
        if (this.googleProvider) return this.googleProvider();
        return new firebase.auth.GoogleAuthProvider();
    }

    // Links Google to this account (the id stays the same). {ok: true} or {ok: false, reason}
    signInWithGoogle() {
        return this.withBusy(async () => {
            if (!this.auth) return { ok: false, reason: this.reason };
            const user = this.auth.currentUser || await this.ready();
            try {
                if (user && user.isAnonymous) await user.linkWithPopup(this.provider());
                else await this.auth.signInWithPopup(this.provider());
            } catch (error) {
                return this.onGoogleError(error);
            }
            return this.afterGoogle();
        });
    }

    // credential-already-in-use: this Google account already has a game account. Sign in to it; the anonymous one is
    // left behind with the rows it sent, and this browser's own bests go to the Google one (BestSync)
    async onGoogleError(error) {
        const code = error && error.code;
        if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
            const credential = error.credential || (firebase.auth.GoogleAuthProvider && firebase.auth.GoogleAuthProvider.credentialFromError
                ? firebase.auth.GoogleAuthProvider.credentialFromError(error) : null);
            if (!credential) return { ok: false, reason: PlayerAccount.reasonOf(error) };
            try {
                await this.auth.signInWithCredential(credential);
            } catch (inner) {
                return { ok: false, reason: PlayerAccount.reasonOf(inner) };
            }
            return this.afterGoogle({ switched: true });
        }
        // A phone or a browser that blocks the window: the same link by a redirect, which reloads the page
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
            const user = this.auth.currentUser;
            try {
                if (user && user.isAnonymous) await user.linkWithRedirect(this.provider());
                else await this.auth.signInWithRedirect(this.provider());
                return { ok: true, redirect: true };
            } catch (inner) {
                return { ok: false, reason: PlayerAccount.reasonOf(inner) };
            }
        }
        return { ok: false, reason: PlayerAccount.reasonOf(error) };
    }

    // A fresh ID token (the server reads the provider from it), the state, and the bests both ways
    async afterGoogle(extra = {}) {
        const user = this.auth.currentUser;
        if (user && typeof user.getIdToken === 'function') {
            try { await user.getIdToken(true); } catch (error) { console.warn('Account: the token was not renewed', error); }
        }
        if (user) {
            this.syncedFor = user.uid;
            this.onUser(user);
        }
        let moved = null;
        if (this.bests) {
            try {
                moved = await this.syncBests();
            } catch (error) {
                console.warn('Account: the bests were not synced', error);
            }
        }
        return { ok: true, ...extra, bests: moved };
    }

    // One sync of the bests at a time: a sign-in's own and the one a new Google user starts are the same
    syncBests() {
        if (!this.bests) return Promise.resolve(null);
        if (!this.syncing) this.syncing = Promise.resolve().then(() => this.bests.sync()).finally(() => { this.syncing = null; });
        return this.syncing;
    }

    signOut() {
        return this.withBusy(async () => {
            if (!this.auth) return { ok: false, reason: this.reason };
            try {
                await this.auth.signOut();
            } catch (error) {
                return { ok: false, reason: PlayerAccount.reasonOf(error) };
            }
            // (onAuthStateChanged sees no user and makes a new anonymous account)
            return { ok: true };
        });
    }

    // The server removes this account's rows, ghosts, bests and the account itself; the page then gets a new one
    deleteMyData() {
        return this.withBusy(async () => {
            if (!this.functions || !this.user) return { ok: false, reason: this.blockedReason() || 'there is no game account' };
            try {
                const result = await this.functions.httpsCallable('deleteMyData')({});
                try { await this.auth.signOut(); } catch (error) { console.warn('Account: sign-out after the deletion failed', error); }
                return { ok: true, ...(result && result.data ? result.data : {}) };
            } catch (error) {
                return { ok: false, reason: error && error.message ? error.message : 'the deletion failed' };
            }
        });
    }
}

// BestSync: the player's best of each world stage and bike, kept on the server for a Google account so it follows the
// player to other devices. This browser's GhostStore (js/world/ghost.js) stays the anonymous fallback and the copy the
// ghost rides from. sync() takes the server's bests into the browser where they are faster, and sends the browser's
// where they are faster; keep() sends one new best.
class BestSync {
    // How many bests go in one call: a trace is up to 96 KB of text
    static get BATCH() { return 10; }

    // store: the GhostStore, or a function that returns it (js/world/ghost.js loads after this file)
    constructor(account, functions, store) {
        this.account = account;
        this.functions = functions;
        this.storeOf = typeof store === 'function' ? store : () => store;
    }

    get store() {
        return this.storeOf() || null;
    }

    active() {
        return !!(this.functions && this.store && typeof GhostTrace !== 'undefined' && this.account && this.account.status().google);
    }

    async sync() {
        if (!this.active()) return null;
        const reply = await this.functions.httpsCallable('getMyBests')({});
        const server = Array.isArray(reply && reply.data && reply.data.bests) ? reply.data.bests : [];
        const theirs = new Map();
        let taken = 0;
        for (const best of server) {
            if (!best || typeof best.boardId !== 'string' || typeof best.trace !== 'string') continue;
            const key = this.store.key(best.boardId, best.bike);
            theirs.set(key, best.timeMs);
            try {
                if (await this.store.keep(key, GhostTrace.fromBase64(best.trace), best.timeMs)) taken++;
            } catch (error) {
                console.warn('Bests: a best from the server was not kept', error);
            }
        }
        const mine = typeof this.store.all === 'function' ? await this.store.all() : [];
        const send = [];
        for (const row of mine || []) {
            const [boardId, bike = ''] = String(row.boardId).split('|');
            const known = theirs.get(row.boardId);
            if (known !== undefined && known <= row.timeMs) continue;
            send.push({ boardId, bike, timeMs: row.timeMs, trace: GhostTrace.toBase64(row.bytes) });
        }
        let sent = 0;
        for (let i = 0; i < send.length; i += BestSync.BATCH) {
            const result = await this.functions.httpsCallable('saveBests')({ bests: send.slice(i, i + BestSync.BATCH) });
            sent += result && result.data && Number.isInteger(result.data.kept) ? result.data.kept : 0;
        }
        return { taken, sent };
    }

    // One new best of this browser (GhostStore.keep said it was kept)
    async keep(boardId, bike, timeMs, bytes) {
        if (!this.active()) return false;
        const result = await this.functions.httpsCallable('saveBests')({ bests: [{ boardId, bike: bike || '', timeMs, trace: GhostTrace.toBase64(bytes) }] });
        return !!(result && result.data && result.data.kept);
    }
}

// AccountPanel: the account in the game's own UI. The settings dialog's Account section (the state, Sign in with
// Google, Sign out, Delete my data, what is kept), the line on the board's name entry, and the mark beside a verified
// row's initials. No email or name is ever shown: the account has none the game reads.
const AccountPanel = {
    TEXT: Object.freeze({
        pending: 'Making your game account…',
        anonymous: 'You ride as a guest on this device. Your initials go on the boards; nothing else about you is shown.',
        google: 'Signed in with Google. Your rows on the boards carry a ✓, and your best of each stage and bike follows you to other devices.',
        none: 'This page has no sign-in. You can ride, and your bests stay on this device.',
        privacy: 'What the game keeps: an account ID made for this game, and with Google sign-in the ID of your Google account. The game keeps no email and no name, and shows neither (Google\'s sign-in service, which the game uses, holds the email of a Google account). Your initials and times show on the boards. Delete my data removes your times, ghosts and bests, and the account.',
        confirm: 'Delete your times, ghosts and bests from the online boards, and this game account? This cannot be undone.',
        deleted: 'Your data is deleted. You now ride as a new guest.',
        googleShort: 'Signed in with Google',
        guestShort: 'Guest',
        verified: 'Signed in with Google'
    }),

    stateText(status) {
        const text = AccountPanel.TEXT;
        if (status.state === 'failed') return `No game account: ${status.reason}. You can ride, and your bests stay on this device; the online boards cannot take your times.`;
        return text[status.state] || text.none;
    },

    button(label, className, onClick) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = className;
        button.textContent = label;
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            onClick(button);
        });
        return button;
    },

    // The settings dialog's section. Returns the section; section.unwatch() stops it following the account
    section(account) {
        const section = document.createElement('section');
        section.className = 'settings-section account-section';
        section.dataset.section = 'account';
        const head = document.createElement('h3');
        head.textContent = 'Account';
        const state = document.createElement('p');
        state.className = 'account-state';
        state.dataset.accountState = '';
        const note = document.createElement('p');
        note.className = 'account-note';
        note.dataset.accountNote = '';
        note.setAttribute('aria-live', 'polite');
        const actions = document.createElement('div');
        actions.className = 'account-actions';
        const say = (text) => { note.textContent = text || ''; };
        const google = AccountPanel.button('Sign in with Google', 'btn btn-primary account-google', async () => {
            say('');
            const result = await account.signInWithGoogle();
            if (!result.ok) say(`Google sign-in did not finish: ${result.reason}.`);
            else if (result.switched) say('Signed in to your Google account. This device\'s bests are now on it too.');
        });
        google.dataset.accountGoogle = '';
        const out = AccountPanel.button('Sign out', 'btn account-signout', async () => {
            say('');
            const result = await account.signOut();
            if (!result.ok) say(`Sign-out did not finish: ${result.reason}.`);
        });
        out.dataset.accountSignout = '';
        let armed = false;
        const del = AccountPanel.button('Delete my data', 'btn btn-danger account-delete', async () => {
            if (!armed) {
                armed = true;
                del.textContent = 'Yes, delete it';
                say(AccountPanel.TEXT.confirm);
                return;
            }
            armed = false;
            del.textContent = 'Delete my data';
            say('Deleting…');
            const result = await account.deleteMyData();
            say(result.ok ? AccountPanel.TEXT.deleted : `The deletion did not finish: ${result.reason}.`);
        });
        del.dataset.accountDelete = '';
        actions.append(google, out, del);
        const privacy = document.createElement('p');
        privacy.className = 'account-privacy settings-hint';
        privacy.textContent = AccountPanel.TEXT.privacy;
        section.append(head, state, actions, note, privacy);
        const show = (status) => {
            state.textContent = AccountPanel.stateText(status);
            const has = status.state === 'anonymous' || status.state === 'google';
            google.hidden = status.state !== 'anonymous';
            out.hidden = status.state !== 'google';
            del.hidden = !has;
            for (const b of [google, out, del]) b.disabled = !!status.busy;
        };
        if (!account) {
            show({ state: 'none' });
            section.unwatch = () => {};
            return section;
        }
        show(account.status());
        section.unwatch = account.watch(show);
        return section;
    },

    // The name entry's line: a guest may sign in with Google there; a Google account is said to be one
    line(element, account) {
        if (element.unwatch) element.unwatch();
        element.replaceChildren();
        if (!account) return;
        const text = document.createElement('span');
        const google = AccountPanel.button('Sign in with Google', 'leaderboard-google-btn', async () => {
            const result = await account.signInWithGoogle();
            if (!result.ok) text.textContent = `Google sign-in did not finish: ${result.reason}.`;
        });
        google.dataset.accountGoogle = '';
        element.append(text, google);
        const show = (status) => {
            google.hidden = status.state !== 'anonymous';
            google.disabled = !!status.busy;
            if (status.state === 'google') {
                text.replaceChildren(AccountPanel.mark(), ` ${AccountPanel.TEXT.googleShort}`);
            } else if (status.state === 'anonymous') {
                text.textContent = `${AccountPanel.TEXT.guestShort} · optional: `;
            } else {
                text.textContent = status.state === 'pending' ? AccountPanel.TEXT.pending : '';
            }
        };
        show(account.status());
        element.unwatch = account.watch(show);
    },

    // The mark beside a verified row's initials
    mark() {
        const mark = document.createElement('span');
        mark.className = 'lb-verified';
        mark.textContent = '✓';
        mark.title = AccountPanel.TEXT.verified;
        mark.setAttribute('aria-label', AccountPanel.TEXT.verified);
        return mark;
    }
};

// The page's account: made once Firebase is up (js/firebase-config.js), and signed in at once
if (typeof window !== 'undefined' && window.firebaseAuth) {
    try {
        window.playerAccount = new PlayerAccount(window.firebaseAuth, { functions: window.firebaseFunctions });
        window.playerAccount.bests = new BestSync(window.playerAccount, window.firebaseFunctions, () => (typeof GhostStore !== 'undefined' ? GhostStore : null));
        window.playerAccount.start();
    } catch (error) {
        console.warn('Account: not started', error);
    }
}

if (typeof window !== 'undefined') {
    window.PlayerAccount = PlayerAccount;
    window.AccountPanel = AccountPanel;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { PlayerAccount, BestSync, AccountPanel };
}
