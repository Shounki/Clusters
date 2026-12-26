'use strict';
/**
 * hud_view.js - what is on the head-up display, as plain data like view.js's. Pure, Node 8. After the approved mockups:
 * Road has BMW's rising tach with the shift boxes over it, Sport and Track the row of stripes, a large gear and the boost.
 *
 * cluster-render's hud target is 800 x 480; the windshield shows about x 120..680, y 95..385 of it. BMW's own speed and
 * speed limit stay at the bottom left (x 120..350, y 250..380) and cannot be moved: everything here keeps clear of them,
 * and in Road the gear stands on a line right above BMW's speed.
 * i = view.js's, and nav { show, metres, routing }, opt { speed, x, y }.
 */
const F = require('./mt_fonts');
const { ENGINE: E } = require('./mt_config');
const S = require('./shaders');
const { PSI, gearText } = require('./view');
const Accent = require('./accent');
const W = [1, 1, 1, 1], G = [0.77, 0.86, 0.94, 1], DIMW = [0.77, 0.816, 0.87, 1], RED = [1, 0.27, 0.23, 1], AMBER = [1, 0.8, 0.15, 1];
const num = (v) => typeof v === 'number' && isFinite(v), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const KMH = 1.609344, DASH = '--', X0 = 372, X1 = 668, NEAR_M = 805;
const degF = (c) => (num(c) ? Math.round(c * 1.8 + 32) + '\u00b0F' : DASH), int = (v) => (num(v) ? String(Math.round(v)) : DASH), f1 = (v) => (num(v) ? v.toFixed(1) : DASH);
/** Where the numbers sit: under the rail, 69.8 px to the thousand (shaders.js tach). [middle, baseline] */
const RAIL = { 0: [172, 252], 2: [264, 188], 4: [388.7, 184], 6: [528.3, 184], 8: [660, 184] };

/** The next turn as short words: { dist, road }. */
function turnText(m) {
    const road = m.kind === 'destination' ? (m.flag === false ? 'Stop' : 'Arrive') + (m.road ? ', ' + m.road : '') : m.road || '';
    return { dist: m.dist ? m.dist + ' ' + (m.unit || '') : '', road };
}
function buildHud(i) {
    const t = i.t, L = {}, X = {}, sport = i.look !== 'road', mph = num(t.speed) ? t.speed / KMH : null, rpm = num(i.rpm) ? i.rpm : null, b = i.boost;
    const text = (n, s, x, y, fs, color, align, face) => { if (s) X[n] = { s: String(s), x, y, fs, color, face: face || 'lbl', align: align || 'left', w: 0 }; };
    const big = (n, s, x, y, fs, color, align) => text(n, s, x, y, fs, color, align, 'num');
    const mapPage = i.page === 'map' && !!i.hudMap;      // the phone's map has the HUD: nothing of ours over it but the revs
    if (!mapPage) L.black = { place: [-(i.opt.x || 0), -(i.opt.y || 0), 800, 480], u: {} };
    const bars = [], bar = (x, y, w, h, k, col, a) => { if (w > 0 && bars.length < S.BARS) bars.push([x, y, w, h, k, col, a === undefined ? 1 : a, 0]); };
    const red = rpm !== null && rpm >= E.redline, near = rpm !== null && rpm >= E.flash, hue = red ? RED : near ? AMBER : W;
    const state = red ? 2 : near ? (i.blink ? 1 : 0) : 0, thousands = rpm === null ? -1 : Math.round(clamp(rpm / 1000, 0, 8) * 200) / 200;
    if (sport) {
        L.stripes = { u: { u_rev: [thousands, state] } };
        for (let k = 0; k <= 8; k++) big('n' + k, String(k), 158 + k * 61.6, 175, 17, rpm !== null && Math.floor(rpm / 1000) === k ? W : DIMW, 'center');
        text('gear', gearText(t, mph, rpm), 400, 268, 84, hue, 'center', 'big');
        if (red) text('shift', 'Shift', 400, 300, 24, RED, 'center');
        [['Boost', f1(b.actual), 'psi'], ['Target', f1(b.target), 'psi'], ['Intake air', num(b.iat) ? int(b.iat * 1.8 + 32) : DASH, '\u00b0F']].forEach((q, k) => { const y = 210 + k * 32; text('b' + k, q[0], 478, y, 18, G); big('c' + k, q[1], 625, y, 21, W, 'right'); text('d' + k, q[2], 632, y, 16, G); });
        if (i.opt.speed) { big('speed', int(mph), 156, 260, 40, W); text('unit', 'mph', 158, 284, 17, G); }
    } else {
        // the boxes fill from 4,080 to 6,480; the red ones are the shift light
        L.tach = { u: { u_rev: [thousands, rpm === null ? 0 : clamp(Math.floor((rpm - 3600) / 480), 0, 6), state, 1] } };
        [0, 2, 4, 6, 8].forEach((k) => big('n' + k, String(k), RAIL[k][0], RAIL[k][1], 21, W, 'center'));
        text('gear', gearText(t, mph, rpm), 250, 236, 42, hue, 'center', 'big');
        bar(198, 243, 104, 3, 0, 8);
        if (i.opt.speed) { text('speed', int(mph), 250, 291, 42, W, 'center', 'big'); text('unit', 'mph', 310, 250, 17, G); }
    }
    const n = i.nav, turn = n.show && !mapPage && (i.page === 'map' || (!i.picked && n.metres !== null && n.metres < NEAR_M)) ? n.show : null;
    let key = '';
    if (turn) {
        const w = turnText(turn);
        if (sport) {
            L.arrow = { place: [X0, 298, 60, 60], rect: [0, 0, 110, 110], u: {} };
            big('t1', w.dist, X0 + 74, 324, 22, W); text('t2', F.fit(F.lbl, w.road, 20, X1 - X0 - 74), X0 + 74, 350, 20, W);
        } else {
            L.arrow = { place: [420, 208, 110, 110], rect: [0, 0, 110, 110], u: {} };
            text('t2', F.fit(F.lbl, w.road, 23, 124), X1, 232, 23, W, 'right'); text('t1', w.dist, X1, 274, 26, W, 'right');
            if (turn.lanes) L.lanes = { place: [410, 322, 210, 38], rect: [0, 0, 210, 38], u: {} };
            // the last quarter mile runs down on a bar, as BMW's does
            if (n.metres !== null && n.metres < 402) { const f = clamp(n.metres / 402, 0, 1); bar(X1 - 110, 288, 110, 7, 0.58, 2); bar(X1 - 110, 288, 110 * f, 7, 0.58, 1); }
        }
        key = JSON.stringify([turn.kind, turn.dir, turn.geom, turn.exit, turn.exitAngle, turn.side, turn.flag, turn.lanes]);
    } else if (!mapPage) page(i, sport, { text, big, bar, L });
    if (bars.length) {
        const a = [], c = [];
        for (let j = 0; j < S.BARS; j++) { const q = bars[j] || [-99, -99, 0, 0, 0, 0, 0, 0]; a.push(q[0], q[1], q[2], q[3]); c.push(q[4], q[5], q[6], 0); }
        L.bars = { rect: [190, 236, 484, 124], u: { u_dim: [1], u_a: a, u_b: c } };
    }
    const acc = i.acc || Accent.get('');
    Object.keys(X).forEach((k) => { X[k].color = Accent.cool(acc, X[k].color); });
    if (key) key += acc.id;
    return { layers: L, texts: X, acc, map: null, off: [i.opt.x || 0, i.opt.y || 0], turn, key };
}
/** The BC button's page, the same one as on the cluster, in a few words: beside the gear in Road, under the boost in Sport and Track. */
function page(i, sport, c) {
    const t = i.t, m = i.media, y0 = sport ? 326 : 228, fs = sport ? 25 : 30;
    const one = (s) => c.text('t1', F.fit(F.lbl, s, fs, X1 - X0), X0, y0, fs, W), two = (s) => c.text('t2', F.fit(F.lbl, s, 21, X1 - X0), X0, y0 + 28, 21, G);
    const three = (s) => { if (!sport) c.text('t3', F.fit(F.lbl, s, 21, X1 - X0), X0, y0 + 56, 21, G); };
    const p = i.power || {}, b = i.boost;
    if (i.page === 'roll') {
        const a = i.roll.a;
        c.big('t1', num(a.s) ? a.s.toFixed(2) : '0.00', X0, y0 + 20, 40, a.state === 'run' || num(a.s) ? W : G);
        c.text('t2', '60 to 130', X1, y0 - 4, 20, G, 'right'); c.text('t3', 'best ' + (num(a.best) ? a.best.toFixed(2) : DASH), X1, y0 + 21, 20, W, 'right');
    } else if (i.page === 'music') {
        if (m && m.title) { one(m.title); two(m.artist || ''); }
    } else if (i.page === 'boost' || i.page === 'temps') {
        // Sport and Track have the boost already
        if (sport) { one(int(p.hp) + ' hp   ' + int(p.tq) + ' lb-ft'); } else { one('Boost ' + f1(b.actual) + ' psi'); two('Target ' + f1(b.target) + ' psi'); three(int(p.hp) + ' hp, ' + int(p.tq) + ' lb-ft'); }
    } else if (i.page === 'tires') {
        const v = t.tyreP || {}, s = (k) => (num(v[k]) ? String(Math.round(v[k] * 14.5038)) : DASH);
        [['FL', 0, 0], ['FR', 1, 0], ['RL', 0, 1], ['RR', 1, 1]].forEach((q, k) => c.big('p' + k, s(q[0]), X0 + q[1] * 72, y0 - 4 + q[2] * 32, 24, W));
        c.text('t2', 'psi', X0 + 146, y0 + 10, 21, G);
    } else if (i.page === 'g') {
        const g = num(t.gLat) && num(t.gLong) ? Math.sqrt(t.gLat * t.gLat + t.gLong * t.gLong) : null, q = g > 1.2 ? 1.2 / g : 1;
        c.L.dot = { rect: [X0, y0 - 28, 64, 64], u: { u_dot: g === null ? [0, 0] : [Math.round(t.gLat * q / 1.2 * 22), Math.round(-t.gLong * q / 1.2 * 22)] } };
        c.big('t1', (g === null ? DASH : g.toFixed(2)) + ' g', X0 + 78, y0 + 2, 25, W); c.text('t2', 'peak ' + (num(i.gPeak) ? i.gPeak.toFixed(2) : DASH), X0 + 78, y0 + 29, 21, G);
    } else if (i.page === 'trip') {
        one((num(t.tripKm) ? (t.tripKm / KMH).toFixed(1) : DASH) + ' mi'); two((num(t.consumption) && t.consumption > 0 ? (235.2146 / t.consumption).toFixed(1) : DASH) + ' mpg'); three(int(num(t.avgSpeed) ? t.avgSpeed / KMH : null) + ' mph average');
    } else if (i.page === 'setup') {
        const l = i.levels || {}, s = (k) => ['', 'C', 'S', 'S+'][l[k]] || DASH;
        [['Engine', 'engine', 0, 0], ['Chassis', 'chassis', 1, 0], ['Steering', 'steering', 0, 1], ['Brakes', 'brakes', 1, 1]].forEach((q, k) => { const x = X0 + q[2] * 152, y = y0 - 4 + q[3] * 30; c.text('q' + k, q[0], x, y, 21, G); c.text('s' + k, s(q[1]), x + 100, y, 21, W); });
    }
}
module.exports = { buildHud, turnText };
