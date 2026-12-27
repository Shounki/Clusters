'use strict';
/**
 * accent.js - the theme's colour, by the G82's interior colours. Pure, Node 8.
 *
 * Everything is drawn in Kyalami Orange; for another colour, what is orange (and the browns made of it) is turned into it
 * on the way out: the same sum here and in shaders.js. Greys, white and the red of the redline stay, but with a red
 * interior the warnings turn yellow: red on red would hide the shift light.
 * rgb: how it looks on a black screen, not a leather sample. mode: 0 as drawn, 1 tinted, 2 red (yellow warnings), 3 light
 * (a dark edge beside the white pointer), 4 two colours: blue on the left, red (as mode 2) on the right. ink: the text on a filled patch.
 */
const DARK = [0.06, 0.06, 0.065, 1], LIGHT = [1, 1, 1, 1];
const LIST = [
    ['kyalami', 'Kyalami Orange', [0.957, 0.416, 0.122], 0, [0.11, 0.04, 0.015, 1]],
    ['silverstone', 'Silverstone', [0.80, 0.82, 0.84], 3, DARK],
    ['yasmarina', 'Yas Marina Blue', [0.15, 0.65, 0.92], 1, DARK],
    ['black', 'Black', [0.52, 0.54, 0.57], 1, DARK],
    ['ice', 'Ice White', [0.90, 0.965, 1], 3, DARK],
    ['fjord', 'Fjord Blue', [0.27, 0.45, 0.80], 1, LIGHT],
    ['fiona', 'Fiona Red', [0.80, 0.16, 0.24], 2, LIGHT],
    ['tartufo', 'Tartufo', [0.70, 0.47, 0.31], 1, DARK],
    ['amber', 'Night Amber', [1, 0.60, 0.08], 1, DARK],
    ['mblue', 'Blue / Red', [0.22, 0.66, 1], 4, DARK],
].map((q) => ({ id: q[0], name: q[1], rgb: q[2], mode: q[3], ink: q[4], u: q[2].concat([q[3]]) }));
/** Blue / Red: where one turns into the other, x of the middle and the half width of the change: the cluster, the HUD. */
const SPLIT = { panel: [930, 70], hud: [330, 80] }, BLUE = [0.22, 0.66, 1], RED = [1, 0.137, 0.22];
const SIDES = [{ id: 'mblue', rgb: BLUE, mode: 1 }, { id: 'mblue', rgb: RED, mode: 1 }];
LIST.filter((a) => a.mode === 4).forEach((a) => { a.red = '#ff2338'; a.u = SPLIT.panel.concat([0, 4]); a.uHud = SPLIT.hud.concat([0, 4]); });
/** The accent at x of the cluster (or the HUD): itself but for Blue / Red. */
const at = (a, x, hud) => (a.mode === 4 ? SIDES[x > SPLIT[hud ? 'hud' : 'panel'][0] ? 1 : 0] : a);
const WARN = [1, 0.82, 0.12];
/** Night Amber: white and everything else warm, too (what each of red, green and blue keeps). */
const WARM = [0.96, 0.76, 0.46];
LIST.filter((a) => a.id === 'amber').forEach((a) => { a.warm = WARM; });
/** Ivory White was there before Ice White: whoever had it gets the new one. */
const get = (id) => LIST.find((a) => a.id === (id === 'ivory' ? 'ice' : id)) || LIST[0];
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** [r, g, b(, a)] 0..1 in the theme's orange -> the same in accent a. */
function tint(a, c) {
    if (!a.mode) return c;
    if (a.mode === 4) return tint(SIDES[0], c);
    const mx = Math.max(c[0], c[1], c[2]), d = mx - Math.min(c[0], c[1], c[2]);
    if (mx > c[0] || d < 0.0001) return c;
    const s = d / mx, h = (c[1] - c[2]) / d, o = ss(0.1, 0.22, h), wo = o * (1 - ss(0.55, 0.7, h)) * ss(0.06, 0.2, s), wr = (1 - o) * ss(0.2, 0.4, s) * (a.mode === 2 ? 1 : 0), k = Math.min(1, s / 0.873);
    const out = [0, 1, 2].map((j) => { const t = mx * (1 + (a.rgb[j] / 0.957 - 1) * k), w = mx * (1 + (WARN[j] - 1) * k); return Math.min(1, c[j] * (1 - wo - wr) + t * wo + w * wr); });
    return c.length > 3 ? out.concat([c[3]]) : out;
}
/** '#rrggbb' the same way. */
function hex(a, s) {
    if (!a.mode) return s;
    const n = parseInt(s.slice(1), 16);
    return '#' + tint(a, [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]).map((v) => ('0' + Math.round(v * 255).toString(16)).slice(-2)).join('');
}
const GLSL = `uniform vec4 u_acc;
const vec3 TRI_L = vec3(0.247, 0.592, 0.941), TRI_M = vec3(0.106, 0.290, 0.580), TRI_R = vec3(0.86, 0.18, 0.35);     // the three-colour stripes: the same in every colour
vec3 tintAt(vec3 c, float x) {
    if (u_acc.w < 0.5) return c;
    float mx = max(c.r, max(c.g, c.b)), d = mx - min(c.r, min(c.g, c.b));
    if (mx > c.r + 0.0005 || d < 0.0005) return c;
    float two = step(3.5, u_acc.w), r = two * smoothstep(u_acc.x - u_acc.y, u_acc.x + u_acc.y, x);
    vec3 A = mix(u_acc.rgb, mix(vec3(0.22, 0.66, 1.0), vec3(1.0, 0.137, 0.22), r), two);
    float s = d / mx, h = (c.g - c.b) / d, o = smoothstep(0.1, 0.22, h);
    float wo = o * (1.0 - smoothstep(0.55, 0.7, h)) * smoothstep(0.06, 0.2, s);
    float wr = (1.0 - o) * smoothstep(0.2, 0.4, s) * step(1.5, u_acc.w) * step(u_acc.w, 2.5);
    float k = min(1.0, s / 0.873);
    vec3 t = mx * mix(vec3(1.0), A / 0.957, k), w = mx * mix(vec3(1.0), vec3(1.0, 0.82, 0.12), k);
    return c * (1.0 - wo - wr) + t * wo + w * wr;
}
vec3 tint(vec3 c) { return tintAt(c, u_rect.x + v_uv.x * u_rect.z); }
/** The theme's two colours, and the drawing's cool blues: neutral with a touch of the accent unless the theme is Blue / Red. */
vec3 accL() { return mix(u_acc.rgb, vec3(0.22, 0.66, 1.0), step(3.5, u_acc.w)); }
vec3 accR() { return mix(u_acc.rgb, vec3(1.0, 0.137, 0.22), step(3.5, u_acc.w)); }
vec3 cool(vec3 c) {
    float g = dot(c, vec3(0.3, 0.5, 0.2)), k = step(u_acc.w, 3.5) * smoothstep(0.005, 0.03, c.b - c.r);
    return mix(c, mix(vec3(g), u_acc.rgb * g * 1.5, 0.4), k);
}
`;
/** The same for a text's colour. */
const cool = (a, c) => { if (a.mode === 4 || c[2] - c[0] < 0.03) return c; const g = c[0] * 0.3 + c[1] * 0.5 + c[2] * 0.2; return [g, g, g, c.length > 3 ? c[3] : 1]; };
module.exports = { LIST, get, at, tint, hex, cool, GLSL };
