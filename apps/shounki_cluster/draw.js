'use strict';
/**
 * draw.js - what the centre screen's pages are drawn with: slanted shapes and gradients made of the renderer's four-cornered
 * ones, the theme's lettering, the gauges of the cluster, and pictures laid onto their background (the renderer's images
 * have no transparency). Every colour is given as in the Blue / Red theme and turned into the chosen one on the way. Node 8.
 */
const zlib = require('zlib');
const { Recorder, setImage } = require('./kit/record');
const Art = require('./art_pics');
const X0 = 12, X1 = 1588, Y0 = 42, Y1 = 514, LEAN = 262, W = '#ffffff', R = '#ff2338', CY = '#56c1f2', GY = '#8d97a6';
const num = (v) => typeof v === 'number' && isFinite(v), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** Icons: letters of the font "ico". */
const ICONS = {}; 'turbo cool engine damper wheel brake dsc air flag oil pump grid carf note nav sliders home homeo emb_m phone hud limit umb setup'.split(' ').forEach((k, n) => { ICONS[k] = String.fromCharCode(65 + n); });

/* ---- colours ---- */
let acc = null, tones = {};
const rgb = (s) => { const n = parseInt(s.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const hex = (c) => '#' + c.map((v) => ('0' + Math.round(clamp(v, 0, 255)).toString(16)).slice(-2)).join('');
function use(a) { if (a === acc) return false; acc = a; tones = {}; return true; }
/** Words that mean something by their colour keep it. */
const KEEP = {}; ['#5fe39a', '#ffd76a', '#ff8a94', '#2fd27a', '#ff5566'].forEach((k) => { KEEP[k] = 1; });
/**
 * A colour of the Blue / Red theme in the theme's colour: greys stay, everything else takes its hue; surfaces darker, as
 * white has to stand on them; words (ink) and what is brightest as bright as before. Red stays red beside a grey.
 */
function tone(s, ink) {
    if (!acc || acc.mode === 4) return s;
    const id = s + (ink ? '!' : '');
    if (tones[id]) return tones[id];
    const c = rgb(s), mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]), sat = mx ? (mx - mn) / mx : 0, A = acc.rgb, top = Math.max(A[0], A[1], A[2]), grey = top - Math.min(A[0], A[1], A[2]) < 0.2, red = mx >= 0xe0 && c[0] > c[1] * 1.8 && c[0] > c[2] * 1.3;
    let o;
    if (sat < 0.12 || (ink && KEEP[s]) || (red && grey)) o = s; else {
        const lit = red || mx > 0xf8, lum = mx * 0.45 + (c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15) * 0.75, v = ink ? Math.max(lum, 225) : lit ? Math.max(lum, 240) : lum * 0.55, k = Math.min(1, sat * 1.15) * (ink ? 0.7 : 1);
        o = hex(A.map((q) => v * (1 - k) + v * k * q / top)) + s.slice(7);
    }
    tones[id] = o;
    return o;
}
const alpha = (s, a) => s.slice(0, 7) + ('0' + Math.round(clamp(a, 0, 1) * 255).toString(16)).slice(-2);
const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return hex([0, 1, 2].map((k) => p[k] + (q[k] - p[k]) * t)); };
function stopAt(st, t) { if (t <= st[0][0]) return st[0][1]; for (let k = 1; k < st.length; k++) if (t <= st[k][0]) return mix(st[k - 1][1], st[k][1], (t - st[k - 1][0]) / (st[k][0] - st[k - 1][0])); return st[st.length - 1][1]; }

/* ---- shapes ---- */
/** The part of a convex shape where a x + b y >= c. */
function half(p, a, b, c) {
    const o = [];
    for (let k = 0; k < p.length; k++) {
        const u = p[k], v = p[(k + 1) % p.length], du = a * u[0] + b * u[1] - c, dv = a * v[0] + b * v[1] - c;
        if (du >= 0) o.push(u);
        if (du >= 0 !== dv >= 0) { const t = du / (du - dv); o.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]); }
    }
    return o;
}
/** A convex shape of any number of corners. */
function fill(cv, p, c) {
    if (p.length < 3) return;
    const solid = c.length < 9;
    for (let k = 1; k + 1 < p.length; k += 2) {
        cv.quad([p[0], p[k], p[k + 1], p[k + 2] || p[k + 1]], c);
        if (solid && k > 1) { const u = p[0], v = p[k], l = Math.sqrt((v[0] - u[0]) * (v[0] - u[0]) + (v[1] - u[1]) * (v[1] - u[1])), e = Math.min(0.4, 2.4 / (l || 1)), x = (v[0] - u[0]) * e, y = (v[1] - u[1]) * e; cv.line(u[0] + x, u[1] + y, v[0] - x, v[1] - y, 1.6, c); }      // no hairline where two pieces meet
    }
}
/** A gradient over a convex shape, from point a to point b: strips, each one a little over the next one's edge. */
function bands(p, a, b, st) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = p.map((q) => ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l), lo = Math.min.apply(null, t), hi = Math.max.apply(null, t), out = [];
    let far = 0;
    for (let k = 1; k < st.length; k++) { const u = rgb(st[k - 1][1]), v = rgb(st[k][1]); far += Math.max(Math.abs(u[0] - v[0]), Math.abs(u[1] - v[1]), Math.abs(u[2] - v[2])); }
    const n = clamp(Math.ceil(far / 1.6), 1, 72), over = 2.5 / Math.sqrt(l);
    for (let k = 0; k < n; k++) {
        const s0 = k ? lo + (hi - lo) * k / n : lo - 1, s1 = k === n - 1 ? hi + 1 : lo + (hi - lo) * (k + 1) / n + over, off = a[0] * dx + a[1] * dy;
        const q = half(half(p, dx, dy, s0 * l + off), -dx, -dy, -(s1 * l + off));
        if (q.length > 2) out.push([q, stopAt(st, lo + (hi - lo) * (k + 0.5) / n)]);
    }
    return out;
}
const lay = (cv, list, x, own) => list.forEach((q) => fill(cv, x ? q[0].map((p) => [p[0] + x, p[1]]) : q[0], own ? q[1] : tone(q[1])));     // own: its colour in every theme (the three-colour stripes)
const lines = (cv, L, c, w) => L.forEach((p) => cv.polyline(p, w, c));
/** The slanted edge through x at the bottom: its x at height y. */
const E = (x, y) => x + LEAN * (Y1 - y) / (Y1 - Y0);
/** Between two such edges, a and b px right of x, from y0 to y1. */
const slab = (x, a, b, y0, y1) => [[E(x, y0) + a, y0], [E(x, y0) + b, y0], [E(x, y1) + b, y1], [E(x, y1) + a, y1]];
/** A slab that fades out towards the bottom: thin sheets over each other, each one shorter. */
function fade(cv, x, a, b, y0, y1, c, top, n) { let left = 1; for (let k = 0; k < n; k++) { const want = top * (1 - (k + 0.5) / n), under = top * (1 - (k + 1.5) / n), q = k === n - 1 ? want : 1 - (1 - want) / (1 - Math.max(0, under)); left *= 1 - q; cv.quad(slab(x, a, b, y0, y0 + (y1 - y0) * (k + 1) / n), alpha(c, q)); } }

/* ---- lettering ---- */
const clean = (s) => String(s).replace(/[\u2010-\u2012]/g, '-').replace(/[\u0000-\u001f\u007f-\u00a0]/g, ' ');
const FACE = { 400: 'barlowr', 500: 'barlow', 600: 'barlowb', 700: 'barcond' };
const opt = (b, a) => ({ literal: true, font: FACE[b || 500], align: a === 'end' ? 'right' : a === 'middle' ? 'center' : 'left' });
const T = (cv, s, x, y, z, c, a, b) => cv.text(clean(s), x, y, z, tone(c || W, true), opt(b, a));
const TW = (cv, s, z, b) => cv.textWidth(clean(s), z, opt(b));
/** Condensed capitals and units. */
const C = (cv, s, x, y, z, c, a) => T(cv, s, x, y, z, c, a, 700);
/** The blocky digits: y is their top, h their height. */
const NO = { literal: true, font: 'blk' };
const N = (cv, s, x, y, h, a, c) => cv.text(String(s), x, y + h, h, tone(c || W, true), { literal: true, font: 'blk', align: a === 'end' ? 'right' : a === 'middle' ? 'center' : 'left' });
const NW = (cv, s, h) => cv.textWidth(String(s), h, NO);
const I = (cv, k, x, y, z, c) => cv.text(ICONS[k], x, y, z * 50.2, tone(c || W, true), { literal: true, font: 'ico' });
function fit(cv, s, z, w, b) { s = clean(s); if (TW(cv, s, z, b) <= w) return s; while (s.length > 1 && TW(cv, s + '...', z, b) > w) s = s.slice(0, -1); return s.trim() + '...'; }
/** A number and its unit after it. */
const NU = (cv, v, u, x, y, h, z, b, c) => { const w = N(cv, v, x, y, h, 'start', c); if (v !== '--' || u) T(cv, u, x + w + h * 0.35, y + h, z, c || W, 'start', b); return w; };

/* ---- the cluster's gauges ---- */
/** Numbers over a bar of four pieces, a line under it, its red end. f: 0..1 or null. Everything around (x, y), z times the size. */
function scale(cv, x, y, w, labs, unit, f, icon, red, z) {
    const P = (a, b) => [x + a * z, y + b * z], q = (a, b, y0, y1, k, c) => cv.quad([P(a + k, y0), P(b + k, y0), P(b, y1), P(a, y1)], tone(c));
    I(cv, icon, x - 62 * z, y + 2 * z, 1.15 * z);
    labs.forEach((l, i) => N(cv, l, x + w * i / (labs.length - 1) * z, y - 24.5 * z, 18.5 * z, i === 0 ? 'start' : i === labs.length - 1 ? 'end' : 'middle'));
    T(cv, unit, x + (w + 14) * z, y - 5 * z + 1, 27 * z, W, 'start', 400);
    for (let i = 0; i < 4; i++) { const a = w * i / 4, b = w * (i + 1) / 4 - 4; q(a, b, 2, 10, 5, GY); if (num(f) && f * w > a) q(a, Math.min(b, f * w), 2, 10, 5, W); }
    cv.fillRect(x - z, y + 14.5 * z, w * (1 - red) * z, 3 * z, W);
    if (red) cv.fillRect(x + (w * (1 - red) + 4) * z, y + 14.2 * z, (w * red - 4) * z, 3.6 * z, R);
    cv.line(x + (w + 8) * z, y + 7 * z, x + (w + 62) * z, y + 7 * z, 1.8 * z, alpha('#c9d8ec', 0.8));
}
/** The red bar with its white pointer, the number right of it. */
function redbar(cv, x, y, w, f, text, unit, z) {
    const q = (a, b, y0, y1, c) => cv.quad([[a, y0], [b, y0], [b, y1], [a, y1]].map((p) => [x + (p[0] + (11 - p[1]) * 0.55) * z, y + (p[1] - 11) * z]), tone(c)), v = num(f) ? clamp(f, 0, 1) : 0;
    q(0, w, 0, 22, '#ff3a4a'); q(4, w - 4, 2.5, 13.5, '#8c1a30'); if (num(f)) q(4, 4 + (w - 8) * v, 2.5, 13.5, '#f0283c'); q(4, w - 4, 16, 18, '#8c1a30');
    if (num(f)) q((w - 9) * v, (w - 9) * v + 9, 0, 16, W);
    if (text !== '') { const a = N(cv, text, x + (w + 24) * z, y - 12.5 * z, 25 * z); C(cv, unit, x + (w + 32) * z + a, y + 12 * z, 30 * z); }
}
/** The four corners with the strongest g each way, the cross, the dot (-1..1 each way) or none. */
function gmeter(cv, x, y, z, dot, mx) {
    const P = (a, b) => [x + a * z, y + b * z], k = Math.max(z, 0.7);
    [[-1, -1, '#a9c0da'], [1, -1, R], [-1, 1, '#3f9dff'], [1, 1, '#a9c0da']].forEach((q) => {
        const s = q[0], t = q[1], c = tone(q[2]);
        cv.quad([P(s * 165, t * 104), P(s * 154, t * 104), P(s * 134, t * 142), P(s * 142, t * 150)], c); cv.quad([P(s * 142, t * 150), P(s * 128, t * 145), P(s * 66, t * 146), P(s * 66, t * 150)], c);
    });
    const v = (a) => (num(a) ? a.toFixed(2) : '0.00'), h = 25 * z;
    N(cv, v(mx.up), x, y - 150 * z - h / 2, h, 'middle'); N(cv, v(mx.down), x, y + 150 * z - h / 2, h, 'middle'); N(cv, v(mx.left), x - 112 * z, y - h / 2, h, 'end'); N(cv, v(mx.right), x + 112 * z, y - h / 2, h);
    if (mx.env && Math.max.apply(null, mx.env) > 0.04) { const o = mx.env.map((r, j) => { const a = j * Math.PI / 16, q = Math.max(0.01, r) * 84 * z; return [x + q * Math.sin(a), y - q * Math.cos(a)]; }); cv.polyline(o.concat([o[0]]), 3.4 * k, tone(R)); }
    const l = alpha(tone('#a9c0da'), 0.75); cv.line(x - 84 * z, y, x + 84 * z, y, 2.4 * k, l); cv.line(x, y - 84 * z, x, y + 84 * z, 2.4 * k, l);
    if (dot) { const a = x + dot[0] * 84 * z, b = y + dot[1] * 84 * z; cv.circle(a, b, 9 * k, W); }
    C(cv, mx.title || 'MAX G', x - 104 * z, y + 186 * z + 6 * z, 30 * z, '#a9c0da', 'middle');
}
/** One row of the setup: icon, word, n pieces of which the first k are red. */
function setrow(cv, x, y, icon, word, k, n, z) {
    I(cv, icon, x - 52 * z, y - 4 * z, 1.1 * z); C(cv, word, x, y, 33 * z);
    for (let i = 0; i < n; i++) { const a = i * 92; cv.quad([[a + 3, 9], [a + 91, 9], [a + 88, 15], [a, 15]].map((p) => [x + p[0] * z, y + p[1] * z]), i < k ? tone(R) : '#dfe6ef'); }
}
/** The car from above. */
function topcar(cv, x, y, z) {
    const at = (p) => p.map((q) => [x + q[0] * z, y + q[1] * z]);
    fill(cv, at(Art.top.body), tone('#9fc3ea')); Art.top.glass.forEach((g) => fill(cv, at(g), tone('#17335c'))); lines(cv, Art.top.lines.map(at), tone('#6f97c4'), 2.5 * z);
}
/** The four tires round the car, each number over its temperature. v: { FL: [psi, degF], ... } as text. */
function tires(cv, x, y, z, v, m) {
    topcar(cv, x, y, z);
    [['FL', -1, m.top], ['FR', 1, m.top], ['RL', -1, m.low], ['RR', 1, m.low]].forEach((q) => {
        const s = q[1], a = s < 0 ? 'end' : 'start', u = s < 0 ? 'start' : 'end', nx = x + s * m.n, ux = x + s * m.u;
        N(cv, v[q[0]][0], nx, q[2] - m.h / 2 - m.up, m.h, a); T(cv, 'psi', ux, q[2] - m.t, m.f, W, u); N(cv, v[q[0]][1], nx, q[2] + m.up - m.h / 2, m.h, a); T(cv, '\u00b0F', ux, q[2] + m.up + m.h / 2 + 1, m.f, W, u);
        cv.line(nx + s * 2, q[2], nx + s * m.l, q[2], m.lw, v[q[0]][2] || '#e3ef3a'); cv.line(nx, q[2], x + s * m.c, q[2], 2, alpha(tone('#dcebff'), 0.85));
    });
}
/** A weather icon. */
const wx = (cv, k, x, y, z) => (Art.wx[k] || Art.wx.cloud).forEach((g) => lines(cv, g[2].map((p) => p.map((q) => [x + q[0] * z, y + q[1] * z])), g[0], g[1] * z));

/* ---- opened pages: the background ---- */
/* Traced from a photo of the original's own page: its two leaning edges, its lines (all at 60 degrees or level) and its colours. */
const A = 408, B = 143, C1 = 987, E1 = 721.4, EA = A, EB = B, EC = C1, EE = E1, D0 = Y0, D1 = Y1;
const G1 = [[0, 86], [0, 447], [[0, '#045db8'], [0.25, '#005ec5'], [0.5, '#0168da'], [0.75, '#0057c5'], [1, '#0053bc']]], G2 = [[1024, 42], [324, 629], [[0, '#145996'], [0.25, '#056cb7'], [0.5, '#0065bf'], [0.75, '#0064c5'], [1, '#005dc4']]];
/** The field on the right: one colour far from its edge, a paler violet one beside it that goes towards the bottom. */
const FAR = [[0, '#359ce2'], [0.11, '#2890d9'], [0.33, '#1e83cf'], [0.55, '#1172c1'], [0.72, '#076bbf'], [1, '#0365bd']], NEAR = [[0, '#8f8fe0'], [0.09, '#7f97e8'], [0.27, '#6590e6'], [0.42, '#4586e2'], [0.62, '#1f7be2'], [0.77, '#0972e0'], [1, '#0167d4']], SOFT_W = 330;
const nearAt = (d) => { const t = clamp(1 - d / SOFT_W, 0, 1); return t * t * (3 - 2 * t); };
const LIT = '#4aa0ff', DARK = '#063f8c';
/** [points, colour, how strong at its start, at its end] */
const PATTERN = [
    [[[65, 42], [99, 98], [169, 220], [240, 343]], LIT, 0.72, 0.72], [[[99, 98], [240, 97]], LIT, 0.72, 0.72], [[[272, 42], [169, 220]], LIT, 0.72, 0.72], [[[99, 98], [12, 247]], LIT, 0.72, 0.72], [[[240, 343], [102, 346], [12, 504]], LIT, 0.72, 0.72],
    [[[240, 343], [337, 514]], LIT, 0.34, 0.3], [[[271, 514], [397, 293]], LIT, 0.3, 0], [[[490, 300], [613, 514]], LIT, 0, 0.3], [[[536, 514], [644, 340]], LIT, 0.3, 0.22], [[[644, 340], [819, 340]], LIT, 0.22, 0.3],
    [[[467, 46], [503, 110], [545, 176]], DARK, 0.3, 0.1], [[[503, 110], [465, 175]], DARK, 0.3, 0], [[[800, 46], [707, 214]], DARK, 0.34, 0],
    [[[924, 162], [956, 219], [1000, 294], [1040, 362]], DARK, 0.75, 0.6], [[[1059, 42], [956, 219], [887, 339]], DARK, 0.75, 0.7], [[[887, 339], [857, 395]], DARK, 0.7, 0], [[[822, 339], [887, 339]], DARK, 0.75, 0.75],
    [[[1327, 42], [1290, 105]], DARK, 0.75, 0.75], [[[1290, 105], [1332, 160], [1369, 223]], DARK, 0.75, 0.75], [[[1369, 223], [1459, 224]], DARK, 0.75, 0.7], [[[1459, 224], [1552, 60]], DARK, 0.65, 0], [[[1369, 223], [1427, 322]], DARK, 0.75, 0],
];
/** A line's end at the page's edge, taken on to where the page ends now. */
function reach(l, k, y0, y1) { const p = l[k], o = l[k ? k - 1 : 1], top = p[1] <= 46, low = p[1] >= 504; if ((k && k < l.length - 1) || (!top && !low) || Math.abs(p[1] - o[1]) < 2) return p; const y = top ? y0 : y1; return [p[0] + (p[0] - o[0]) * (y - p[1]) / (p[1] - o[1]), y]; }
/** A pattern line that gets weaker along its way: short pieces. */
function trail(cv, q) {
    const p = q[0], c = tone(q[1]);
    if (Math.abs(q[2] - q[3]) < 0.06) { cv.polyline(p, 1.7, alpha(c, q[2])); return; }
    let all = 0, at = 0; for (let k = 1; k < p.length; k++) all += Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]);
    for (let k = 1; k < p.length; k++) {
        const u = p[k - 1], v = p[k], l = Math.hypot(v[0] - u[0], v[1] - u[1]), n = Math.max(1, Math.ceil(l / 18));
        for (let j = 0; j < n; j++) { const f = (at + l * (j + 0.5) / n) / all, a = q[2] + (q[3] - q[2]) * f; if (a > 0.015) cv.line(u[0] + (v[0] - u[0]) * j / n, u[1] + (v[1] - u[1]) * j / n, u[0] + (v[0] - u[0]) * (j + 1) / n, u[1] + (v[1] - u[1]) * (j + 1) / n, 1.7, alpha(c, a)); }
        at += l;
    }
}
/** The page; stripes: the three colours on the right. */
const more = [0, 0];
function page(cv, stripes) {
    const Y0 = D0 - more[0], Y1 = D1 + more[1], q = (a, b, y) => a + (b - a) * (y - D0) / (D1 - D0), A = q(EA, EB, Y0), B = q(EA, EB, Y1), C1 = q(EC, EE, Y0), E1 = q(EC, EE, Y1);
    lay(cv, bands([[X0, Y0], [A, Y0], [B, Y1], [X0, Y1]], G1[0], G1[1], G1[2]));
    lay(cv, bands([[A, Y0], [C1, Y0], [E1, Y1], [B, Y1]], G2[0], G2[1], G2[2]));
    // the soft shadow in front of each edge
    for (let i = 0; i < 4; i++) cv.quad([[A - 3 - i * 4, Y0], [A, Y0], [B, Y1], [B - 3 - i * 4, Y1]], alpha(tone('#032a66'), 0.05));
    for (let i = 0; i < 7; i++) cv.quad([[C1 - 3 - i * 5, Y0], [C1, Y0], [E1, Y1], [E1 - 3 - i * 5, Y1]], alpha(tone('#032a5c'), 0.065));
    const field = [[C1, Y0], [X1, Y0], [X1, Y1], [E1, Y1]];
    lay(cv, bands(field, [0, Y0], [0, Y1], FAR));
    // strips beside the edge, each one a gradient of its own
    const n = 22; for (let k = 0; k < n; k++) { const d0 = SOFT_W * k / n, d1 = SOFT_W * (k + 1) / n + 1.2, w = nearAt((d0 + d1) / 2), st = []; for (let j = 0; j <= 10; j++) st.push([j / 10, mix(stopAt(FAR, j / 10), stopAt(NEAR, j / 10), w)]); lay(cv, bands([[C1 + d0, Y0], [C1 + d1, Y0], [E1 + d1, Y1], [E1 + d0, Y1]], [0, Y0], [0, Y1], st)); }
    PATTERN.forEach((q) => trail(cv, more[0] || more[1] ? [q[0].map((p, k) => reach(q[0], k, Y0, Y1))].concat(q.slice(1)) : q));
    if (stripes) {
        const L = C1 - E1, s = (x, w, c0, c1) => lay(cv, bands(half([[x, Y0], [x + w, Y0], [x + w - L, Y1], [x - L, Y1]], -1, 0, -X1), [0, Y0], [0, Y1], [[0, c0], [1, c1]]), 0, true);
        s(1330, 96, '#4aa3f5', '#2466c9'); s(1426, 92, '#103a86', '#103a86'); s(1518, 520, '#d23a63', '#803a72');
    }
}
/** The page's colour at a point (no stripes), for what is laid onto it. */
function pageAt(x, y) {
    const k = (y - Y0) / (Y1 - Y0), e = C1 + (E1 - C1) * k, at = (g) => { const dx = g[1][0] - g[0][0], dy = g[1][1] - g[0][1]; return stopAt(g[2], ((x - g[0][0]) * dx + (y - g[0][1]) * dy) / (dx * dx + dy * dy)); };
    const right = () => mix(stopAt(FAR, k), stopAt(NEAR, k), nearAt(Math.max(0, x - e)));
    if (Math.abs(x - e) < 0.6) return mix(at(G2), right(), (x - e) / 1.2 + 0.5);
    return x < A + (B - A) * k ? at(G1) : x < e ? at(G2) : right();
}
/** A vertical gradient over the field between two leaning edges, given by their x at the page's top (60 degrees, like the page's own). */
const TILT = 0.5614, lean = (x, y) => x - TILT * (y - Y0);
function field(cv, a, b, st, x0, own) { const y0 = Y0 - more[0], y1 = Y1 + more[1], l = x0 || X0; lay(cv, bands(half(half([[lean(a, y0), y0], [lean(b, y0), y0], [lean(b, y1), y1], [lean(a, y1), y1]], 1, 0, l), -1, 0, -X1), [0, Y0], [0, Y1], st), 0, own); }
/** The soft shadow in front of a leaning edge. */
function shade(cv, x, c, a, n, d, x0) { const y0 = Y0 - more[0], y1 = Y1 + more[1]; for (let i = 0; i < n; i++) { const w = d * (i + 1), p = half(half([[lean(x - w, y0), y0], [lean(x, y0), y0], [lean(x, y1), y1], [lean(x - w, y1), y1]], 1, 0, x0 || X0), -1, 0, -X1); if (p.length > 2) fill(cv, p, alpha(tone(c), a)); } }
const even = (l) => l.map((c, k) => [k / (l.length - 1), c]);
/** Lines whose ends lie on the page's edge go on to where it ends now. */
const net = (cv, L, c, w) => L.forEach((p) => cv.polyline(p.map((q, k) => reach(p, k, Y0 - more[0], Y1 + more[1])), w, c));
const to = (x, y, d) => [x + d * TILT * (Y1 - y), Y1];     // from a point down to the page's lower edge, leaning left (-1) or right (1)
/** The Power page's own, traced from the original's page of four gauges. */
function navy(cv) {
    field(cv, -400, 252, even(['#1b2c4d', '#1f3353', '#1f3554', '#1b3052', '#122a4a'])); field(cv, 252, 1000, even(['#123058', '#103763', '#0f3a66', '#0d355c', '#0a2a4d'])); field(cv, 1000, 2300, even(['#0f2a4b', '#0b2947', '#08283f', '#07263f', '#05203a']));
    shade(cv, 252, '#050d1c', 0.07, 6, 6);
    net(cv, [[[112, 42], [12, 220]], [[12, 220], to(12, 220, 1)], [[12, 92], [84, 92]], [[12, 344], [82, 344]], [[152, 224], [214, 224]], [[380, 170], [411, 224], [504, 224]], [[312, 300], to(312, 300, 1)], [[602, 344], [726, 344]], [[708, 42], [795, 200]], [[864, 356], to(864, 356, 1)], [[912, 224], [1058, 224], [1160, 42]], [[1277, 224], [1314, 224], [1416, 42]], [[1277, 396], to(1277, 396, 1)], [[1304, 344], [1470, 344], [1536, 226], [1588, 226]], [[1470, 344], to(1470, 344, 1)]], alpha(tone('#3f86a8'), 0.42), 1.5);
}
/** The Setup page's own, traced from the original: the column, the leaning fields, the three colours. */
const COL = 218;
function setupBg(cv) {
    const y0 = Y0 - more[0], y1 = Y1 + more[1];
    field(cv, 100, 442, even(['#112a51', '#1a345a', '#1c375c', '#1b3457', '#122448']), COL); field(cv, 442, 1091, even(['#1d3b72', '#24497d', '#235088', '#1f4b86', '#193a78']), COL); field(cv, 1091, 1312, even(['#2a547c', '#2f608f', '#306599', '#2c5b8c', '#254d77']), COL); field(cv, 1312, 1479, even(['#2b7fcb', '#2885e0', '#2478d0', '#2771b8', '#28578a']), COL, true); field(cv, 1479, 1668, even(['#1c4a74', '#1c5085', '#1a4b80', '#1d4875', '#204264']), COL, true); field(cv, 1668, 2300, even(['#8c3f5a', '#96405e', '#7c3b58', '#5c3956', '#472f50']), COL, true);
    [442, 1091, 1312, 1479].forEach((x) => shade(cv, x, '#061430', 0.06, 5, 5, COL));
    const L = [[[205, 214], [265, 107]], [[205, 214], [282, 338]], [[282, 338], [359, 452]], [[359, 452], to(359, 452, 1)], [to(359, 452, -1), [359, 452], [502, 213], [567, 105]], [[367, 213], [502, 213]], [[502, 213], [669, 445]], [[669, 445], to(669, 445, 1)], [to(669, 445, -1), [669, 445], [734, 325], [1002, 323]], [[530, 42], [567, 105], [640, 214], [787, 212]], [[787, 212], [878, 42]], [[787, 212], [867, 325]], [[942, 42], [1032, 167], [1242, 437]], [[1242, 437], to(1242, 437, 1)], [[1002, 323], [1126, 87], [1151, 42]], [to(1002, 323, -1), [1002, 323]], [[1126, 87], [1212, 202]], [[1354, 202], [1517, 427]], [[1517, 427], to(1517, 427, 1)], [[1354, 202], [1441, 42]], [[1232, 202], [1354, 202]]];
    net(cv, L, alpha(tone('#5fa6ea'), 0.42), 1.6);
    lay(cv, bands([[X0, y0], [COL, y0], [COL, y1], [X0, y1]], [0, Y0], [0, Y1], even(['#1268a8', '#1465a6', '#13609f', '#12578f', '#114f84'])));
    lay(cv, bands([[X0, y0], [lean(121, y0), y0], [X0, 236]], [0, Y0], [0, Y1], even(['#0d7ac4', '#0c74ba', '#0b6fb2'])));
    for (let i = 0; i < 5; i++) cv.fillRect(COL, y0, 3 + i * 4, y1 - y0, alpha('#04102a', 0.07));
    net(cv, [[[74, 42], [112, 96], [205, 214], [218, 234]], [[112, 96], [12, 239]], [[112, 96], [218, 95]], [[100, 340], [218, 338]], [[100, 340], to(100, 340, -1)]], alpha(tone('#6fb4f2'), 0.45), 1.6);
}
/** My M4's own, after the original's page of the car: a dark strip, the navy field with its lines. */
const CAR1 = even(['#16264a', '#17294d', '#182c52', '#162749', '#122143']), CAR2 = even(['#223b67', '#264778', '#2c568a', '#2b5486', '#264878', '#223c6b']);
const carAt = (x, y) => stopAt(x < 437 - TILT * (y - Y0) ? CAR1 : CAR2, (y - Y0) / (Y1 - Y0));
function carBg(cv) {
    field(cv, -400, 437, CAR1); field(cv, 437, 2300, CAR2); shade(cv, 437, '#050d1c', 0.07, 6, 6);
    net(cv, [[[60, 42], [110, 110], [250, 110]], [[110, 110], [12, 270]], [[250, 110], [285, 42]], [[110, 110], [185, 236], [250, 340]], [[250, 340], [120, 342], [12, 510]], [[500, 42], [600, 214], [720, 214], [815, 42]], [[600, 214], [505, 380]], [[340, 214], [474, 214], [548, 92], [520, 42]], [[474, 214], [598, 436], to(598, 436, -1)], [[600, 436], [665, 330], [820, 330]], [[870, 42], [958, 190]], [[1050, 100], [1086, 42]]], alpha(tone('#4f8fd8'), 0.4), 1.5);
}
/** Backgrounds are recorded once for each colour and copied into every frame. */
const kept = {};
function back(cv, name) {
    const key = name + ' ' + (acc ? acc.id : '') + ' ' + more, k = kept[name];
    if (!cv.append) { ({ blue: () => page(cv, 0), stripes: () => page(cv, 1), navy: () => navy(cv), setup: () => setupBg(cv), car: () => carBg(cv) })[name](); return; }
    if (!k || k.key !== key) { const rec = new Recorder(cv.w, cv.h, { textScale: cv.textScale }), r = tinted(rec); ({ blue: () => page(r, 0), stripes: () => page(r, 1), navy: () => navy(r), setup: () => setupBg(r), car: () => carBg(r) })[name](); kept[name] = { key, r: rec }; }
    cv.append(kept[name].r);
}

/* ---- pictures ---- */
const pics = {}, laid = {};
function picture(name) {
    if (!pics[name]) { const p = Art.pics[name]; pics[name] = { w: p.w, h: p.h, lw: p.lw, lh: p.lh, x: p.x, y: p.y, pal: Buffer.from(p.pal, 'base64'), ix: zlib.inflateSync(Buffer.from(p.z, 'base64')) }; }
    return pics[name];
}
/** A picture with its reflection on the floor under it: every column mirrored where the car ends, fainter with the depth. z: its size. */
function shine(name, z) {
    const id = name + ' shine';
    if (pics[id]) return pics[id];
    const p = picture(name), add = Math.round(p.h * 0.2), h = p.h + add, ix = Buffer.alloc(p.w * h), mul = Buffer.alloc(p.w * h, 255), low = [];
    p.ix.copy(ix, 0);
    const lit = (x, y) => { if (x < 0 || y < 0 || x >= p.w || y >= p.h) return false; const e = p.ix[y * p.w + x] * 4; return e && p.pal[e + 3] > 235; };
    for (let x = 0; x < p.w; x++) { let y = p.h - 1; while (y >= 0 && !lit(x, y)) y--; low.push(y); }
    // the floor's line: through where the two tyres stand, and back up past them
    const foot = (a, b) => { let m = a; for (let x = a; x < b; x++) if (low[x] > low[m]) m = x; return [m, low[m]]; }, f = foot(0, Math.round(p.w * 0.35)), r = foot(Math.round(p.w * 0.4), p.w);
    const on = (x) => (x < f[0] ? f[1] - (f[0] - x) * 0.4 : x > r[0] ? r[1] - (x - r[0]) * 0.4 : f[1] + (r[1] - f[1]) * (x - f[0]) / (r[0] - f[0]));
    for (let x = 0; x < p.w; x++) for (let k = 1; k < add; k++) {
        const F = on(x), y = Math.round(F) + k, s = Math.round(F) - k, o = y * p.w + x;
        if (y >= h) break;
        if (lit(x, y) || !lit(x, s)) continue;
        const v = 0.4 * Math.pow(1 - k / add, 1.5); if (v < 0.02) break;
        ix[o] = p.ix[s * p.w + x]; mul[o] = Math.round(v * 255);
    }
    pics[id] = { w: p.w, h, lw: p.lw * z, lh: p.lh * z * h / p.h, x: p.x + p.lw * (1 - z) / 2, y: p.y, pal: p.pal, ix, mul };
    return pics[id];
}
/** p's pixels over the colour at(x, y) (logical px in the picture), as image id; done again only for another key. */
function onto(id, p, key, at, ls) {
    key += acc ? acc.id : '';
    if (laid[id] === key) return;
    laid[id] = key;
    const out = new Uint8Array(p.w * p.h * 4), kx = p.lw / p.w, ky = p.lh / p.h, step = 4;
    // the background changes slowly: worked out every fourth pixel along a row
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x += step) {
        const a = at((x + 0.5) * kx, (y + 0.5) * ky), b = at((x + 3.5) * kx, (y + 0.5) * ky), u = rgb(a), v = rgb(b), edge = Math.abs(u[0] - v[0]) + Math.abs(u[1] - v[1]) > 14;
        let c = rgb(tone(a));
        for (let j = x; j < x + step && j < p.w; j++) { if (edge) c = rgb(tone(at((j + 0.5) * kx, (y + 0.5) * ky))); const o = (y * p.w + j) * 4; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; }
    }
    // the background's lines go on under the picture
    (ls || []).forEach((l) => { const c = rgb(l[1]); l[0].forEach((q) => { for (let k = 1; k < q.length; k++) line(out, p.w, p.h, (q[k - 1][0] - p.x) / kx, (q[k - 1][1] - p.y) / ky, (q[k][0] - p.x) / kx, (q[k][1] - p.y) / ky, l[3] / kx, c, l[2]); }); });
    // the shadow (half clear, blue in the drawing) goes on dark
    for (let i = 0; i < p.ix.length; i++) { const e = p.ix[i] * 4, o = i * 4, a = e ? p.pal[e + 3] / 255 : 0; const m = p.mul ? a * p.mul[i] / 255 : a, dark = a < 0.92 && p.pal[e + 2] > p.pal[e] * 1.4 ? 0.16 : 1; if (m > 0) for (let j = 0; j < 3; j++) out[o + j] += (p.pal[e + j] * dark - out[o + j]) * m; out[o + 3] = 255; }
    if (acc && acc.warm) for (let o = 0; o < out.length; o += 4) for (let j = 0; j < 3; j++) out[o + j] *= acc.warm[j];
    setImage(id, p.w, p.h, out);
}
function line(d, w, h, xa, ya, xb, yb, t, c, a) {
    const dx = xb - xa, dy = yb - ya, l = Math.sqrt(dx * dx + dy * dy) || 1, x0 = Math.max(0, Math.floor(Math.min(xa, xb) - 2)), x1 = Math.min(w - 1, Math.ceil(Math.max(xa, xb) + 2)), y0 = Math.max(0, Math.floor(Math.min(ya, yb) - 2)), y1 = Math.min(h - 1, Math.ceil(Math.max(ya, yb) + 2));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const u = clamp(((x + 0.5 - xa) * dx + (y + 0.5 - ya) * dy) / (l * l), 0, 1), ex = x + 0.5 - xa - dx * u, ey = y + 0.5 - ya - dy * u, k = clamp(t / 2 + 0.5 - Math.sqrt(ex * ex + ey * ey), 0, 1) * a;
        if (k > 0) { const o = (y * w + x) * 4; for (let j = 0; j < 3; j++) d[o + j] += (c[j] - d[o + j]) * k; }
    }
}
const under = () => PATTERN.filter((q) => q[2] > 0.5 && q[1] === DARK).map((q) => [[q[0]], tone(q[1]), (q[2] + q[3]) / 2, 1.7]);
/** Night Amber takes the blue out of everything: a colour, and a canvas that does it to every colour drawn on it. */
function warm(c) { if (!acc || !acc.warm || typeof c !== 'string') return c; const v = rgb(c); return hex(v.map((q, k) => q * acc.warm[k])) + c.slice(7); }
const AT = { clear: 0, fillRect: 4, roundRect: 5, circle: 3, arc: 6, line: 5, polyline: 2, quad: 1, fillUnder: 2, text: 4 };
function tinted(cv) {
    if (!acc || !acc.warm) return cv;
    const o = { textScale: cv.textScale, w: cv.w, h: cv.h };
    ['image', 'append', 'target', 'textWidth'].forEach((k) => { if (cv[k]) o[k] = (...a) => cv[k](...a); });
    Object.keys(AT).forEach((k) => { o[k] = (...a) => { a[AT[k]] = warm(a[AT[k]]); return cv[k](...a); }; });
    o.gradientRect = (x, y, w, h, st) => cv.gradientRect(x, y, w, h, st.map((q) => [q[0], warm(q[1])]));
    return o;
}
module.exports = { more, warm, tinted, X0, X1, Y0, Y1, LEAN, W, R, CY, GY, ICONS, use, tone, alpha, rgb, mix, stopAt, half, fill, bands, lay, lines, E, slab, fade, T, TW, C, N, NW, NU, I, fit, scale, redbar, gmeter, setrow, topcar, tires, wx, pageAt, back, carAt, shine, picture, onto, under, num, clamp };
