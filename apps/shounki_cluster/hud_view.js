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
const { ENGINE, LOW_FUEL } = require('./mt_config');
const { marks } = require('./revcap');
const S = require('./shaders');
const { PSI, gearText, join } = require('./view');
const Accent = require('./accent');
const NAMES = require('./art_names');
const W = [1, 1, 1, 1], G = [0.77, 0.86, 0.94, 1], DIMW = [0.77, 0.816, 0.87, 1], RED = [1, 0.27, 0.23, 1], AMBER = [1, 0.8, 0.15, 1];
const num = (v) => typeof v === 'number' && isFinite(v), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const KMH = 1.609344, DASH = '--', X0 = 372, X1 = 668, BESIDE = 478, NEAR_M = 805;
const degF = (c) => (num(c) ? Math.round(c * 1.8 + 32) + '\u00b0F' : DASH), int = (v) => (num(v) ? String(Math.round(v)) : DASH), f1 = (v) => (num(v) ? v.toFixed(1) : DASH);
/** Where the numbers sit: under the rail, 69.8 px to the thousand (shaders.js tach). [middle, baseline] */
const RAIL = { 0: [172, 252], 2: [264, 188], 4: [388.7, 184], 6: [528.3, 184], 8: [660, 184] };

/** The next turn as short words: { dist, road }. */
function turnText(m) {
    const road = m.kind === 'destination' ? (m.flag === false ? 'Stop' : 'Arrive') + (m.road ? ', ' + m.road : '') : m.road || '';
    return { dist: m.dist ? m.dist + ' ' + (m.unit || '') : '', road };
}
/**
 * The simplified view (and revs only): the rev gauge alone, right above BMW's own speed limit and speed. Those begin at y 317,
 * measured on a photo of the windshield; the gauge's numbers end 6 px over them. A near turn stands above it.
 */
function alone(i) {
    const ell = i.opt.tach === 'l' || (i.opt.tach !== 'line' && i.look === 'road'), low = ell ? 58 : 136;
    return Object.assign({}, i, { ui: null, gearToo: i.page === 'min' && i.look !== 'road', bare: ell ? -258 : -256, opt: Object.assign({}, i.opt, { speed: false, y: (i.opt.y || 0) + low }) });
}
function buildHud(i) {
    if (i.page === 'simple' || i.page === 'min') i = alone(i);
    const bare = i.bare;
    const t = i.t, L = {}, X = {}, sport = i.look !== 'road', mph = num(t.speed) ? t.speed / KMH : null, rpm = num(i.rpm) ? i.rpm : null, b = i.boost;
    const text = (n, s, x, y, fs, color, align, face) => { if (s) X[n] = { s: String(s), x, y, fs, color, face: face || 'lbl', align: align || 'left', w: 0 }; };
    const big = (n, s, x, y, fs, color, align) => text(n, s, x, y, fs, color, align, 'num');
    const mapPage = i.page === 'map' && !!i.hudMap;      // the phone's map has the HUD: nothing of ours over it but the revs
    L.black = { place: [-(i.opt.x || 0), -(i.opt.y || 0), 800, 480], u: {} };
    const win = mapPage ? [326 + (i.opt.x || 0), 200 + (i.opt.y || 0), 680, 392] : [0, 0, 0, 0];
    // the driver's symbol: over the start of Road's tach, left of Sport's gear, both clear of BMW's own speed
    const mk = i.ui && i.ui.hud && i.ui.hud !== 'none' ? (i.ui.hud === 'outline' ? 'tri join s' : i.ui.hud === 'mine' ? 'my logo hud' : i.ui.hud === 'emblem' ? 'tri s' : i.ui.hud === 'name' ? 'line ' + (i.ui.name === 'none' ? 'shounki' : i.ui.name) : 'hud ' + i.ui.hud) : '', ma = NAMES[mk], ox = i.opt.x || 0, oy = i.opt.y || 0;
    if (L.black) {
        const k = ma ? Math.min(1, 84 / ma.w) : 0, w = ma ? ma.w * k * (/^hud/.test(mk) ? 0.92 : 1) : 1, h = ma ? ma.h * k * (/^hud/.test(mk) ? 0.92 : 1) : 1, c = sport ? [292, i.opt.tach === 'l' ? 236 : 222] : [170, i.opt.tach === 'line' ? 220 : 134];
        L.black.u = { u_win: win, u_a: ma ? [c[0] - w / 2 + ox, c[1] - h / 2 + oy, w, h] : [-9, -9, 1, 1], u_wh: ma ? [ma.w, ma.h] : [1, 1], u_tri: [mk === 'tri s' ? 1 : 0] };
    }
    const ell = i.opt.tach === 'l' || (i.opt.tach !== 'line' && !sport);      // the bent tach, or the straight row of stripes
    const bars = [], bar = (x, y, w, h, k, col, a) => { if (w > 0 && bars.length < S.BARS) bars.push([x, y, w, h, k, col, a === undefined ? 1 : a, 0]); };
    const E = i.low ? LOW_FUEL : i.cut ? marks(ENGINE, i.cut) : ENGINE;
    const red = rpm !== null && rpm >= E.redline, near = rpm !== null && rpm >= E.flash, hue = red ? RED : near ? AMBER : W;
    const up = rpm !== null && rpm >= E.shift;        // the word comes early enough to act on; the lights keep their own marks
    const state = red ? 2 : near ? (i.blink ? 1 : 0) : 0, thousands = rpm === null ? -1 : Math.round(clamp(rpm / 1000, 0, 8) * 200) / 200;
    if (ell) {      // the boxes fill from 4,080 to 6,480; the red ones are the shift light
        L.tach = { u: { u_rev: [thousands, rpm === null ? 0 : clamp(Math.floor((rpm - 3600) / 480), 0, 6), state, 1] } };
        [0, 2, 4, 6, 8].forEach((k) => big('n' + k, String(k), RAIL[k][0], RAIL[k][1], 21, i.cut && k * 1000 > i.cut ? RED : W, 'center'));
    } else {
        L.stripes = { u: { u_rev: [thousands, state] } };
        for (let k = 0; k <= 8; k++) big('n' + k, String(k), 158 + k * 61.6, 175, 17, rpm !== null && Math.floor(rpm / 1000) === k ? W : i.cut && k * 1000 > i.cut ? RED : DIMW, 'center');
    }
    if (bare) {      // nothing beside the gauge; on Revs only, Sport and Track have the gear on it
        if (i.gearToo) text('gear', gearText(t, mph, rpm), 400, ell ? 318 : 108, 56, hue, 'center', 'fat');
    } else if (sport) {
        text('gear', gearText(t, mph, rpm), 400, 268, 62, hue, 'center', 'fat');
        // the boost beside the gear: always in Track, in Sport on the Power and the Boost page only, as the other pages have that place
        if (i.look !== 'track' && i.page !== 'boost' && !(i.page === 'temps' && i.opt.boostBar)) { /* page() */ } else if (i.opt.boostBar) {
            text('b0', 'Boost', 478, 210, 18, G); big('c0', f1(b.actual), 625, 210, 24, W, 'right'); text('d0', 'psi', 632, 210, 16, G);
            boostBar(bar, b, 478, 220, 182, 16);
            if (i.page === 'temps') { const f = (n, s, v, y) => { text('b' + n, s, 478, y, 16, G); big('c' + n, num(v) ? int(v * 1.8 + 32) : DASH, 625, y, 17, W, 'right'); text('d' + n, '\u00b0F', 632, y, 14, G); }; f(1, 'Coolant', t.coolant, 260); f(2, 'Oil', t.oil, 286); } else { text('b1', 'Target', 478, 260, 16, G); big('c1', f1(b.target), 625, 260, 17, W, 'right'); text('d1', 'psi', 632, 260, 14, G);
            text('b2', 'Intake air', 478, 286, 16, G); big('c2', num(b.iat) ? int(b.iat * 1.8 + 32) : DASH, 625, 286, 17, W, 'right'); text('d2', '\u00b0F', 632, 286, 14, G); }
        } else [['Boost', f1(b.actual), 'psi'], ['Target', f1(b.target), 'psi'], ['Intake air', num(b.iat) ? int(b.iat * 1.8 + 32) : DASH, '\u00b0F']].forEach((q, k) => { const y = 210 + k * 32; text('b' + k, q[0], 478, y, 18, G); big('c' + k, q[1], 625, y, 21, W, 'right'); text('d' + k, q[2], 632, y, 16, G); });
        if (i.opt.speed) { big('speed', int(mph), 156, 260, 40, W); text('unit', 'mph', 158, 284, 17, G); }
    } else {
        text('gear', gearText(t, mph, rpm), 250, 237, 32, hue, 'center', 'fat');
        bar(198, 243, 104, 3, 0, 8);
        if (i.opt.speed) { text('speed', int(mph), 250, 291, 32, W, 'center', 'fat'); text('unit', 'mph', 310, 250, 17, G); }
    }
    const n = i.nav, turn = n.show && !mapPage && (i.page === 'map' || (!i.picked && n.metres !== null && n.metres < NEAR_M)) ? n.show : null;
    let key = '';
    if (turn && bare && !ell && X.gear) X.gear.x = 300;       // the turn has the middle
    if (up && turn && sport && !bare) text('shift', 'SHIFT', 400, 293, 24, red ? RED : AMBER, 'center');       // the turn keeps its place
    if (turn) {
        const w = turnText(turn);
        if (sport || bare) {
            const u = bare || 0;
            L.arrow = { place: [X0, 298 + u, 60, 60], rect: [0, 0, 110, 110], u: {} };
            big('t1', w.dist, X0 + 74, 324 + u, 22, W); text('t2', F.fit(F.lbl, w.road, 20, X1 - X0 - 74), X0 + 74, 350 + u, 20, W);
        } else {
            L.arrow = { place: [420, 208, 110, 110], rect: [0, 0, 110, 110], u: {} };
            text('t2', F.fit(F.lbl, w.road, 23, 124), X1, 232, 23, W, 'right'); text('t1', w.dist, X1, 274, 26, W, 'right');
            if (turn.lanes) L.lanes = { place: [410, 322, 210, 38], rect: [0, 0, 210, 38], u: {} };
            // the last quarter mile runs down on a bar, as BMW's does
            if (n.metres !== null && n.metres < 402) { const f = clamp(n.metres / 402, 0, 1); bar(X1 - 110, 288, 110, 7, 0.58, 2); bar(X1 - 110, 288, 110 * f, 7, 0.58, 1); }
        }
        key = JSON.stringify([turn.kind, turn.dir, turn.geom, turn.exit, turn.exitAngle, turn.side, turn.flag, turn.lanes]);
    } else if (up && !mapPage && !bare) text('shift', 'SHIFT', sport ? 400 : 500, sport ? 328 : 286, sport ? 46 : 54, red ? RED : AMBER, 'center');       // in the widget's place for that moment
    else if (!mapPage) page(i, sport, { text, big, bar, L });
    if (bars.length) {
        const a = [], c = [];
        for (let j = 0; j < S.BARS; j++) { const q = bars[j] || [-99, -99, 0, 0, 0, 0, 0, 0]; a.push(q[0], q[1], q[2], q[3]); c.push(q[4], q[5], q[6], 0); }
        L.bars = { rect: [190, 190, 484, 170], u: { u_dim: [1], u_a: a, u_b: c } };
    }
    const acc = i.acc || Accent.get('');
    Object.keys(X).forEach((k) => { X[k].color = Accent.cool(acc, X[k].color); });
    if (key) key += acc.id;
    const pic = i.coverPic && !turn && L.arrow ? i.coverPic : null;      // the cover goes where the turn's arrow is otherwise: one picture for both
    if (pic) key = 'cover ' + pic.id;
    return { cover: pic, mark: L.black && ma ? mk : '', layers: L, texts: join(X), acc, map: null, off: [i.opt.x || 0, i.opt.y || 0], turn, key };
}
/** Boost as a bar of four pieces, the target a white mark. */
function boostBar(bar, b, x, y, w, h) {
    const n = 4, g = 4, s = (w + g) / n, f = num(b.actual) ? clamp(b.actual / PSI, 0, 1) * w : 0;
    for (let k = 0; k < n; k++) { const a = k * s, e = s - g; bar(x + a, y, e, h, 0.25, 3, 0.7); if (f > a) bar(x + a, y, Math.min(e, f - a), h, 0.25, 5); }
    if (num(b.target)) bar(x + clamp(b.target / PSI, 0, 1) * w - 3, y - 5, 6, h + 10, 0.25, 1);
}
/** The BC button's page, the same one as on the cluster, in a few words: beside the gear in Road, under the boost in Sport and Track. */
function page(i, sport, c) {
    const track = i.look === 'track', low = sport && (track || /^(boost|music|setup|roll)$/.test(i.page)), X = sport && !low ? BESIDE : X0, WX = X1 - X;       // Sport: beside the gear, the wide ones under it
    const t = i.t, m = i.media, y0 = low ? 336 : 228, fs = sport ? 25 : 30;
    const one = (s) => c.text('t1', F.fit(F.lbl, s, fs, WX), X, y0, fs, W), two = (s) => c.text('t2', F.fit(F.lbl, s, 21, WX), X, y0 + 28, 21, G);
    const three = (s) => { if (!low) c.text('t3', F.fit(F.lbl, s, 21, WX), X, y0 + 56, 21, G); };
    const p = i.power || {}, b = i.boost;
    if (i.page === 'roll') {
        const a = i.roll.a;
        c.big('t1', num(a.s) ? a.s.toFixed(2) : '0.00', X0, y0 + 20, 40, a.state === 'run' || num(a.s) ? W : G);
        c.text('t2', '60 to 130', X1, y0 - 4, 20, G, 'right'); c.text('t3', 'best ' + (num(a.best) ? a.best.toFixed(2) : DASH), X1, y0 + 21, 20, W, 'right');
    } else if (i.page === 'music') {
        if (!m || !m.title) return;
        const pic = !!i.coverPic;
        if (track && pic) { const a = X0 + 78; c.L.arrow = { place: [X0, 306, 66, 66], rect: [0, 0, 110, 110], u: {} }; c.text('t1', F.fit(F.lbl, m.title, 24, X1 - a), a, 334, 24, W); c.text('t2', F.fit(F.lbl, m.artist || '', 21, X1 - a), a, 361, 21, G); return; }
        if (sport) { if (pic) c.L.arrow = { place: [BESIDE + 2, 194, 104, 104], rect: [0, 0, 110, 110], u: {} }; one(m.title); two(m.artist || ''); return; }
        if (!pic) { one(m.title); two(m.artist || ''); return; }
        // the song's cover, its words beside it
        const a = X0 + 108; c.L.arrow = { place: [X0, 200, 94, 94], rect: [0, 0, 110, 110], u: {} };
        c.text('t1', F.fit(F.lbl, m.title, 26, X1 - a), a, 240, 26, W); c.text('t2', F.fit(F.lbl, m.artist || '', 21, X1 - a), a, 270, 21, G);
    } else if (i.page === 'boost' || i.page === 'temps') {
        const cool = (v) => (num(v) ? int(v * 1.8 + 32) : DASH) + ' \u00b0F', force = int(p.hp) + (sport ? ' hp   ' : ' hp, ') + int(p.tq) + ' lb-ft';
        if (i.page === 'temps' && sport && i.opt.boostBar) { /* beside the gear */ }
        else if (i.page === 'temps' && i.opt.boostBar) { one('Boost ' + f1(b.actual) + ' psi'); boostBar(c.bar, b, X0, 240, 290, 15); c.text('t2', 'Coolant ' + cool(t.coolant), X0, 280, 21, G); c.text('t3', 'Oil ' + cool(t.oil), X0, 308, 21, G); }
        else if (i.page === 'temps' && track) { one('Coolant ' + cool(t.coolant)); two('Oil ' + cool(t.oil)); }
        else if (i.page === 'temps') { one('Boost ' + f1(b.actual) + ' psi'); two('Coolant ' + cool(t.coolant)); three('Oil ' + cool(t.oil)); }
        else if (sport) one(force);
        else if (i.opt.boostBar) { one('Boost ' + f1(b.actual) + ' psi'); boostBar(c.bar, b, X0, 240, 290, 15); c.text('t2', 'Target ' + f1(b.target) + ' psi', X0, 280, 21, G); c.text('t3', force, X0, 308, 21, G); }
        else { one('Boost ' + f1(b.actual) + ' psi'); two('Target ' + f1(b.target) + ' psi'); three(force); }
    } else if (i.page === 'tires') {
        const v = t.tyreP || {}, s = (k) => (num(v[k]) ? String(Math.round(v[k] * 14.5038)) : DASH);
        [['FL', 0, 0], ['FR', 1, 0], ['RL', 0, 1], ['RR', 1, 1]].forEach((q, k) => c.big('p' + k, s(q[0]), X + q[1] * 72, y0 - 4 + q[2] * 32, 24, W));
        c.text('t2', 'psi', X + 146, y0 + 10, 21, G);
    } else if (i.page === 'g') {
        const g = num(t.gLat) && num(t.gLong) ? Math.sqrt(t.gLat * t.gLat + t.gLong * t.gLong) : null, q = g > 1.2 ? 1.2 / g : 1;
        c.L.dot = { rect: [X, y0 - 28, 64, 64], u: { u_dot: g === null ? [0, 0] : [Math.round(t.gLat * q / 1.2 * 22), Math.round(t.gLong * q / 1.2 * 22)] } };
        c.big('t1', (g === null ? DASH : g.toFixed(2)) + ' g', X + 78, y0 + 2, 25, W); c.text('t2', 'peak ' + (num(i.gPeak) ? i.gPeak.toFixed(2) : DASH), X + 78, y0 + 29, 21, G);
    } else if (i.page === 'trip') {
        const p = i.trip || {}, slow = !num(p.km) && num(p.kmh); one(p.kind === 'factory' ? int(num(t.odoKm) ? t.odoKm / KMH : null) + ' mi' : slow ? int(p.kmh / KMH) + ' mph' : (num(p.km) ? (p.km / KMH).toFixed(1) : DASH) + ' mi'); two((num(p.l100) && p.l100 > 0 ? (235.2146 / p.l100).toFixed(1) : DASH) + ' mpg'); three(p.title || '');
    } else if (i.page === 'setup') {
        const l = i.levels || {}, s = (k) => ['', 'C', 'S', 'S+'][l[k]] || DASH;
        [['Engine', 'engine', 0, 0], ['Chassis', 'chassis', 1, 0], ['Steering', 'steering', 0, 1], ['Brakes', 'brakes', 1, 1]].forEach((q, k) => { const x = X0 + q[2] * 152, y = y0 - 4 + q[3] * 30; c.text('q' + k, q[0], x, y, 21, G); c.text('s' + k, s(q[1]), x + 100, y, 21, W); });
    }
}
module.exports = { buildHud, turnText };
