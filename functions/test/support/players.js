// The callable contexts of test players: what firebase-functions/v1 passes as context.auth. The ids are made up and
// the tokens carry no email or name, as the game never reads one (a token with them is built by withProfile).
const ANON = Object.freeze({ auth: { uid: 'anon-player-1', token: { firebase: { sign_in_provider: 'anonymous', identities: {} } } } });
const GOOGLE = Object.freeze({ auth: { uid: 'google-player-1', token: { firebase: { sign_in_provider: 'google.com', identities: { 'google.com': ['google-id-1'] } } } } });

// A context of its own uid: anonymous, or a Google account
function playerContext(uid, google = false) {
    return { auth: { uid, token: { firebase: google ? { sign_in_provider: 'google.com', identities: { 'google.com': [`${uid}-google`] } } : { sign_in_provider: 'anonymous', identities: {} } } } };
}

// A Google token as Firebase issues it, with the profile claims the game must never keep
function withProfile(context, email, name) {
    const token = { ...context.auth.token, email, email_verified: true, name, picture: 'https://example.invalid/p.png' };
    token.firebase = { ...token.firebase, identities: { ...token.firebase.identities, email: [email] } };
    return { auth: { ...context.auth, token } };
}

// The handlers with a player's context passed by default, so a test that is not about accounts reads as before
function asPlayer(handlers, context = ANON) {
    const wrapped = { ...handlers };
    for (const name of ['startRun', 'submitRun', 'getMyBests', 'saveBests', 'deleteMyData']) {
        if (typeof handlers[name] === 'function') wrapped[name] = (data, ctx = context) => handlers[name](data, ctx);
    }
    wrapped.raw = handlers;
    return wrapped;
}

module.exports = { ANON, GOOGLE, playerContext, withProfile, asPlayer };
