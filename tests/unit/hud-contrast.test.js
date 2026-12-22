// The HUD's text against the panel it stands on, over the brightest thing a ride puts behind it (a white cloud), by the
// WCAG contrast ratio, from the colours css/ui.css sets. The default look is the owner's; what is held here is that a
// player whose system asks for more contrast gets text over 4.5 to 1 in every tone.
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../css/ui.css', import.meta.url), 'utf8');
const vars = text => Object.fromEntries([...text.matchAll(/(--[a-z-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
const at = css.indexOf('@media (prefers-contrast: more)');
const base = vars(css.slice(css.indexOf(':root {'), at));
const more = { ...base, ...vars(css.slice(at, css.indexOf('\n}\n', at))) };

const rgba = value => value.startsWith('#')
    ? [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16)).concat(1)
    : value.match(/[\d.]+/g).map(Number);
const luminance = ([r, g, b]) => [r, g, b].map(c => c / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (set, tone) => {
    const panel = rgba(set['--panel-bg']);
    const behind = [0, 1, 2].map(i => panel[i] * panel[3] + 255 * (1 - panel[3]));
    const [a, b] = [luminance(rgba(set[tone])), luminance(behind)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};
const TONES = ['--c-text', '--c-text-dim', '--c-text-faint', '--c-accent', '--c-go', '--c-warn', '--c-bad', '--c-gold'];

describe('the HUD over a white cloud', () => {
    test('every tone reads for a player who asks for more contrast', () => {
        for (const tone of TONES) expect([tone, contrast(more, tone) >= 4.5]).toEqual([tone, true]);
    });

    test('the measure tells a faint tone from a clear one', () => {
        expect(contrast(base, '--c-text-faint')).toBeLessThan(3);
        expect(contrast(base, '--c-text')).toBeGreaterThan(4.5);
    });
});
