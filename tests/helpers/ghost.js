// The ghost's trace (js/world/ghosttrace.js) in node: the game's file is a classic script (the page loads it), so it is
// run here as the server's CommonJS copy is, with a module of its own
import { loadScript } from './load-game.js';

export function loadGhostTrace() {
    const module = { exports: {} };
    new Function('module', loadScript('world/ghosttrace.js'))(module);
    return module.exports;
}
