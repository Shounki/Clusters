'use strict';
/**
 * view.js - what is on the cluster right now, as plain data. Pure (no clock, no I/O), Node 8.
 *
 *   build(i) -> { layers: { name: { rect?, u: { uniform: [numbers] } } },   the layers that show, with their uniforms
 *                texts: { name: { s, x, y, fs, face, color, align } },      y: the baseline
 *                car: null | { rect, dim, turn },                          the 3D car (car3d.js)
 *                map: null | { x, y, w, h, src_x, src_y, src_w, src_h } }   where the phone's map goes
 *
 * i = { look: 'road' | 'sport' | 'track', page, t (values), rpm (shown), roll: { a, b }, boost: { actual, target, iat },
 *       power: { hp, tq, peakHp, peakTq }, media, nav, cover (its picture is there), mapUp, mapText, dim, gearWin, demo }
 * Every place and size is the approved mockup's (1920 x 720). A page is written once, on the mockup's 600 x 370 board,
 * and put into Road's middle panel or the left panel of Sport and Track.
 */
const F = require('./mt_fonts');
const { ENGINE: E } = require('./mt_config');
const S = require('./shaders');
const Accent = require('./accent');

/** The boost scale's top, psi. */
const PSI = 28, KMH = 1.609344, DASH = '--';
const hexc = (n) => [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
const W = [1, 1, 1, 1], LB = hexc(0xb9d4ee), FT = hexc(0xb9c4d2), SOFT = hexc(0xdbe8f5), INK = hexc(0x04101d), SIGN = [0.05, 0.05, 0.06, 1], RED = hexc(0xff3b30), AMBER = hexc(0xffc400);
const num = (v) => typeof v === 'number' && isFinite(v);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r1 = (v) => Math.round(v * 100) / 100;
const int = (v) => (num(v) ? String(Math.round(v)) : DASH);
const f1 = (v) => (num(v) ? v.toFixed(1) : DASH);
const f2c = (c) => (num(c) ? c * 1.8 + 32 : null);
const miles = (km) => (num(km) ? String(Math.round(km / KMH)).replace(/\B(?=(\d{3})+$)/g, ',') : DASH);

const PAGES = { roll: 'Roll timer', music: 'Media', boost: 'Power', tires: 'Tires', g: 'G-force', trip: 'Trip', map: 'Map', setup: 'Setup', simple: 'Simple' };
/** The BC button's order; Track starts with the roll timer, Sport with the power, Road has Simple (the gear and the speed alone) last. */
const ORDER = ['music', 'boost', 'tires', 'g', 'trip', 'map', 'setup'];
const pagesFor = (look) => (look === 'track' ? ['roll'].concat(ORDER) : look === 'sport' ? ['boost', 'music', 'tires', 'g', 'trip', 'map', 'setup'] : ORDER.concat('simple'));

/** What the head-up display can show by itself, in the wheel menu's order. */
const HUD_NAMES = Object.assign({ same: 'Same page', min: 'Revs only' }, PAGES);
const HUD_PAGES = ['same'].concat(ORDER, ['roll', 'min']);

/* ---- the scales: 0 at y 640, the top at y 60, the same step for every number ---- */
const ROAD = { u_x: [358, 192, 348], u_w: [44, 44, 43], u_y: [633, 350, 67] };
const MB = { u_x: [1179.5, 1346, 1512.5], u_w: [114, 114, 114], u_y: [634, 350, 66] };
const SB = { u_x: [1267.5, 1434, 1600.5], u_w: [86, 86, 86], u_y: [634, 350, 66] };
/** y at f (0..1 of the scale). */
const roadY = (f) => 640 - 580 * clamp(f, 0, 1);
const mY = (rpm) => roadY(rpm / E.max);
/** Where the 600 x 370 board of a page goes: its middle, and how large. */
const FIT = { road: { x: 960, y: 342, k: 1.3 }, menu: { x: 960, y: 307, k: 1.12 }, m: { x: 425, y: 356, k: 1.05 } };

function build(i) {
    const t = i.t, dim = [i.dim], L = {}, X = {}, road = i.look === 'road', track = i.look === 'track', page = i.page, simple = road && page === 'simple';
    const mph = num(t.speed) ? t.speed / KMH : null, rpm = num(i.rpm) ? i.rpm : null, acc = i.acc || Accent.get('');
    const shift = rpm === null ? 0 : rpm >= E.redline ? 2 : rpm >= E.flash && i.blink ? 1 : 0, hue = shift === 2 ? RED : rpm !== null && rpm >= E.flash ? AMBER : W;
    const mapOn = page === 'map' && i.mapUp, bmw = road && page === 'map' && !i.mapUp && !!i.bmwMap;
    const text = (n, s, x, y, fs, color, o) => { if (s !== '' && s !== null && s !== undefined) X[n] = Object.assign({ s: String(s), x, y, fs, color, face: 'lbl', align: 'left', w: 0 }, o); };
    const wide = (n, s, x, y, fs, align, color) => text(n, s, x, y, fs, color || W, { face: 'num', align: align || 'left' });
    const big = (n, s, x, y, fs, color) => text(n, s, x, y, fs, color || W, { face: 'big', align: 'center' });
    const A = { bars: [], minis: [], menu: [] };
    const bar = (to, x, y, w, h, lean, col, a) => { if (w > 0 && h > 0 && A[to].length < S.BARS) A[to].push([r1(x), r1(y), r1(w), r1(h), lean, col, a === undefined ? 1 : a, 0]); };
    const gear = gearText(t, mph, rpm), top = (y) => (rpm === null ? 720 : r1(y));
    const hot = (c) => (num(c) ? clamp((f2c(c) - 120) / 180, 0, 1) : 0), oil = hot(t.oil), fuel = num(t.fuel) ? clamp(t.fuel, 0, 1) : 0, oilText = num(t.oil) ? 'Oil ' + int(f2c(t.oil)) + '\u00b0F' : 'Oil';
    const band = (g, y, ext, sideR, mir, sh) => ({ u: { u_dim: dim, u_x: g.u_x, u_w: g.u_w, u_y: g.u_y, u_rev: [y, sh, ext, 0], u_side: [mir, sideR] } });

    if (simple) {
        L.plateSimple = { u: { u_dim: dim, u_gear: i.gearWin, u_map: [0] } };
        L.bandM = band(SB, top(mY(rpm)), 6, 1, 0, shift);
        if (mph !== null) { const y = roadY(mph / 200); bar('minis', (y > 350 ? 736 - 170 * (640 - y) / 290 : 566 + 170 * (350 - y) / 290) - 4, y - 3, 70, 6, 0, 1); }
        big('gear', gear, 960, 374, 140, hue);
        big('speed', int(mph), 872, 556, 66);
        bar('minis', 424, 612 - 172 * fuel, 14, 172 * fuel, -101 / 172, 1);
        bar('minis', 1682, 612 - 172 * oil, 14, 172 * oil, 101 / 172, 1);
        text('oil', oilText, 1706, 524, 20, SOFT, { align: 'right' });
        L.minis = { rect: [322, 50, 1480, 570] };
    } else if (road) {
        L.plateRoad = { u: { u_dim: dim, u_gear: i.gearWin, u_map: [mapOn ? 1 : bmw ? 2 : 0] } };
        L.bandL = band(ROAD, mph === null ? 720 : r1(roadY(mph / 200)), 17, 0, 0, 0);
        L.bandR = band(ROAD, top(mY(rpm)), 17, 1, 1, shift);
        big('speed', int(mph), 450, 372, 84);
        big('gear', gear, 1470, 372, 84, hue);
        bar('minis', 499, 612 - 112 * fuel, 14, 112 * fuel, -66 / 112, 1);
        bar('minis', 1407, 612 - 112 * oil, 14, 112 * oil, 66 / 112, 1);
        text('oil', oilText, 1418, 562, 20, SOFT, { align: 'right' });
        L.minis = { rect: [430, 494, 1060, 122] };
    } else {
        L.plateM = { u: { u_dim: dim, u_gear: i.gearWin, u_map: [mapOn ? 1 : 0] } };
        L.bandM = band(MB, top(mY(rpm)), 5, 1, 0, shift);
        big('gear', gear, 1018, 392, 150, hue);
        big('speed', int(mph), 930, 560, 86);
        if (track) {
            [['Oil', num(t.oil) ? int(f2c(t.oil)) : DASH, '\u00b0F'], ['Coolant', num(t.coolant) ? int(f2c(t.coolant)) : DASH, '\u00b0F'], ['Fuel', num(t.fuel) ? ['0', '1/4', '1/2', '3/4', '1'][Math.round(fuel * 4)] : DASH, '']].forEach((q, k) => {
                const y = 430 + k * 70;
                text('s' + k, q[0], 1580, y, 22, FT); wide('o' + k, q[1], 1806, y, 28, 'right'); text('u' + k, q[2], 1816, y, 20, FT);
            });
            if (page !== 'roll') { wide('name', 'Shounki', 1752, 250, 34, 'center'); bar('minis', 1642, 272, 220, 5, 0, 5); L.minis = { rect: [1632, 262, 240, 24] }; }
        } else {
            // the G circle and the three dials beside the revs
            const g = gNow(t);
            L.side = { u: { u_dim: dim } };
            L.pic2 = { rect: [1664, 91, 228, 228], u: { u_dim: dim, u_page: [5], u_size: [228, 228], u_dot: gDot(g, t, 108) } };
            text('g', (g === null ? DASH : g.toFixed(2)) + ' g', 1778, 352, 28, W, { align: 'center' });
            [[1502, hot(t.coolant)], [1642, oil], [1772, fuel]].forEach((q) => bar('minis', q[0], 582 - 178 * q[1], 20, 178 * q[1], 0.586, 1));
            L.minis = { rect: [1494, 398, 412, 190] };
        }
    }
    if (!simple) content(i, page, FIT[!road ? 'm' : i.menu ? 'menu' : 'road'], { text, wide, bar, L, dim, road, track, mapOn, bmw });
    // the bottom row
    const ck = String(i.clock || '').split(' '), by = road ? 698 : 700, after = (n, s, x, u, un) => { if (!s) return; wide(n, s, x, by, 23); text(un, u, x + F.width(F.num, s, 23) + 14, by, 20, FT); };
    after('clock', ck[0], 70, (ck[1] || '').toLowerCase(), 'pm');
    after('range', num(t.rangeKm) ? Math.round(t.rangeKm / KMH) + ' mi' : '', 330, 'range', 'rng');
    const mode = i.demo ? 'Demo' : i.look.charAt(0).toUpperCase() + i.look.slice(1);
    if (road) { wide('odo', num(t.odoKm) ? miles(t.odoKm) + ' mi' : '', 900, by, 23, 'center'); text('mode', mode, 1130, by, 20, FT); } else wide('mode', mode, 960, by, 23, 'center');
    wide('temp', num(t.outside) ? int(f2c(t.outside)) + '\u00b0F' : '', 1850, by, 23, 'right');
    if (i.limit) {      // the speed limit, as an American sign
        L.sign = { rect: [622, 656, 48, 56], u: { u_dim: dim } };
        text('lim1', 'LIMIT', 646, 673, 12, SIGN, { align: 'center' }); text('lim2', String(i.limit), 646, 702, 27, SIGN, { align: 'center' });
    }
    // the steering wheel's menu: the cluster's page on the left, the head-up display's on the right
    if (i.menu) {
        const mx = road ? 690 : 190, on = i.menu.side;
        Object.keys(X).forEach((n) => { const q = X[n], w = F.width(F[q.face], q.s, q.fs), l = q.align === 'right' ? q.x - w : q.align === 'center' ? q.x - w / 2 : q.x; if (q.y > 500 && q.y < 645 && l < mx + 540 && l + w > mx) delete X[n]; });
        bar('menu', mx, 516, 540, 116, 0, 9);
        if (on) bar('menu', mx + 266, 588, 274, 44, 0, 0); else bar('menu', mx, 588, 266, 44, 0.59, 0);
        const c = mx + (on ? 405 : 136);
        bar('menu', c - 92, 526, 184, 54, 0, 1); bar('menu', c - 89, 529, 178, 48, 0, 6);
        [['Content', i.menu.page], ['Head-up', i.menu.hud]].forEach((q, k) => {
            const x = mx + (k ? 405 : 136), me = k === on;
            text('m' + k, q[0], x, 618, 21, me ? acc.ink : LB, { align: 'center' }); text('n' + k, q[1], x, 561, 21, me ? W : LB, { align: 'center' });
        });
        const ax = on ? mx + 514 : mx + 22;
        text('m8', '\u2191', ax, 550, 24, W, { align: 'center' }); text('m9', '\u2193', ax, 578, 24, W, { align: 'center' });
        L.menu = { rect: [mx, 516, 540, 116] };
    }
    if (A.bars.length) L.bars = { rect: road ? [600, 100, 720, 520] : [100, 84, 720, 540] };
    ['bars', 'minis', 'menu'].forEach((k) => {
        if (!L[k]) return;
        const a = [], b = [];
        for (let j = 0; j < S.BARS; j++) { const q = A[k][j] || [-99, -99, 0, 0, 0, 0, 0, 0]; a.push(q[0], q[1], q[2], q[3]); b.push(r1(q[4]), q[5], q[6], 0); }
        L[k].u = { u_dim: dim, u_a: a, u_b: b };
    });
    Object.keys(X).forEach((n) => { X[n].color = Accent.cool(acc, X[n].color); });
    const car = i.car !== false && page === 'trip';
    return { layers: L, texts: X, acc, turn: L.turn ? i.nav.show : null, car: car ? { rect: road ? [610, 214, 700, 346] : [185, 262, 460, 228], dim: i.dim, turn: !!i.still } : null,
        map: page === 'map' ? (road ? { x: 236, y: 67, w: 1448, h: 566, src_x: 0, src_y: 27, src_w: 1088, src_h: 425 } : { x: 60, y: 78, w: 814, h: 544, src_x: 185, src_y: 0, src_w: 718, src_h: 480 }) : null };
}

const gNow = (t) => (num(t.gLat) && num(t.gLong) ? Math.sqrt(t.gLat * t.gLat + t.gLong * t.gLong) : null);
/** The dot's place in a circle of r px, 1.2 g at its edge. */
const gDot = (g, t, r) => { const q = g > 1.2 ? 1.2 / g : 1; return g === null ? [0, 0] : [r1(t.gLat * q / 1.2 * r), r1(-t.gLong * q / 1.2 * r)]; };
/** One page, on its 600 x 370 board, put where f says and k times the size. */
function content(i, page, f, o) {
    const X = (v) => f.x + (v - 300) * f.k, Y = (v) => f.y + (v - 185) * f.k, k = f.k, t = i.t, b = i.boost, m = i.media, L = o.L;
    const lab = (n, s, x, y, fs, al, col) => o.text(n, s, X(x), Y(y), fs * k, col || LB, { align: al || 'left' });
    const val = (n, s, x, y, fs, al) => o.wide(n, s, X(x), Y(y), fs * k, al);
    const bar = (x, y, w, h, col, a, lean) => o.bar('bars', X(x), Y(y), w * k, h * k, lean === undefined ? 0.58 : lean, col, a);
    const pic = (n, r, page_, dot) => { L.pic = { rect: [X(r[0]), Y(r[1]), r[2] * k, r[3] * k], u: { u_dim: o.dim, u_page: [n], u_size: [r[2] * (page_ || 1), r[3] * (page_ || 1)], u_dot: dot || [0, 0] } }; };
    const own = page === 'trip' && o.road ? 0 : !o.road && (page === 'boost' || page === 'roll') ? 0 : o.mapOn || o.bmw ? 0 : 1;
    if (own) {      // the panel (Road's; the other two have theirs in the picture) and its tab
        const tx = o.road ? 960 : 520, ty = o.road ? 92 : 78, tw = o.road ? 190 : 150;
        L.hex = { rect: o.road ? [580, 88, 760, 528] : [360, 74, 320, 56], u: { u_dim: o.dim, u_poly: [o.road ? 1 : 0, i.menu ? 500 : 612], u_tab: [tx, ty, tw, 48] } };
        o.text('title', page === 'trip' ? 'Since start' : PAGES[page] || '', tx, ty + 34, 24, (i.acc || Accent.get('')).ink, { align: 'center' });
    }
    if (page === 'boost') {
        const w = i.power || {}, most = Math.max(w.peakHp || 0, w.peakTq || 0, w.hp || 0, w.tq || 0), top = most > 790 ? 1200 : most > 550 ? 800 : 560;
        const fr = (v, n) => (num(v) ? clamp(v / n, 0, 1) : 0);
        if (!o.road) {      // the first page of Sport, along the panel's slant
            const row = (n, s, v, u, x, y, val_, peak, col, lx) => {
                o.text('l' + n, s, lx, y, 24, LB); o.wide('v' + n, v, x + 356, y, 38, 'right'); o.text('w' + n, u, x + 368, y, 22, LB);
                o.bar('bars', x, y + 20, 430, 14, 0.58, 2); o.bar('bars', x, y + 20, 430 * val_, 14, 0.58, col); if (peak > 0.005) o.bar('bars', x + 430 * peak - 3, y + 14, 6, 26, 0.55, 1);
            };
            row(1, 'Horsepower', int(w.hp), 'hp', 244, 186, fr(w.hp, top), fr(w.peakHp, top), 5, 250); row(2, 'Torque', int(w.tq), 'lb-ft', 214, 278, fr(w.tq, top), fr(w.peakTq, top), 5, 220);
            row(3, 'Boost', f1(b.actual), 'psi', 164, 392, fr(b.actual, PSI), fr(b.target, PSI), 0, 170);
            [['Target', f1(b.target), 'psi', 190, 480], ['Intake air', num(b.iat) ? int(f2c(b.iat)) : DASH, '\u00b0F', 220, 560]].forEach((q, n) => { o.text('l' + (4 + n), q[0], q[3], q[4], 24, LB); o.wide('v' + (4 + n), q[1], 520, q[4], 30, 'right'); o.text('w' + (4 + n), q[2], 532, q[4], 22, LB); });
            return;
        }
        [['Boost', f1(b.actual), 'psi', fr(b.actual, PSI), fr(b.target, PSI), 0], ['Horsepower', int(w.hp), 'hp', fr(w.hp, top), fr(w.peakHp, top), 5], ['Torque', int(w.tq), 'lb-ft', fr(w.tq, top), fr(w.peakTq, top), 5]].forEach((q, n) => {
            const y = 100 + n * 86;
            lab('l' + n, q[0], 92, y, 23); val('v' + n, q[1], 440, y, 30, 'right'); lab('w' + n, q[2], 452, y, 21);
            bar(84, y + 16, 430, 12, 2); bar(84, y + 16, 430 * q[3], 12, q[5]); if (q[4] > 0.005) bar(84 + 430 * q[4] - 2, y + 11, 4, 22, 1);
        });
    } else if (page === 'roll') {
        const a = i.roll.a, s = num(a.s) ? a.s.toFixed(2) : '0.00', v = num(t.speed) ? clamp((t.speed / KMH - 60) / 70, 0, 1) : 0;
        o.wide('l1', 'Shounki', 236, 190, 46); o.bar('bars', 240, 213, 450, 6, 0, 5);
        o.text('l2', 'Roll, 60 to 130 mph', 190, 296, 24, LB); o.text('l7', num(a.best) ? 'Best ' + a.best.toFixed(2) + ' s' : '', 590, 296, 24, LB, { align: 'right' });
        o.wide('v1', s, 150, 400, 84); o.text('l3', 's', 150 + F.width(F.num, s, 84) + 22, 400, 28, LB);
        o.bar('bars', 144, 432, 420, 18, 0.58, 2); if (a.state === 'run' || num(a.s)) o.bar('bars', 144, 432, 420 * (a.state === 'run' ? v : 1), 18, 0.58, 5);
        [['Boost', f1(b.actual), 'psi', 190, 516], ['Intake air', num(b.iat) ? int(f2c(b.iat)) : DASH, '\u00b0F', 216, 574]].forEach((q, n) => { o.text('l' + (4 + n), q[0], q[3], q[4], 24, LB); o.wide('v' + (4 + n), q[1], 520, q[4], 30, 'right'); o.text('w' + (4 + n), q[2], 532, q[4], 22, LB); });
    } else if (page === 'music') {
        if (!m || !m.title) { pic(1, [226, 70, 150, 150]); lab('l1', 'Nothing playing', 300, 262, 28, 'center', W); return; }
        if (i.cover) L.cover = { rect: [X(226), Y(70), 150 * k, 150 * k], u: { u_dim: o.dim } }; else pic(1, [226, 70, 150, 150]);
        lab('l1', F.fit(F.lbl, m.title, 28 * k, 400 * k), 300, 262, 28, 'center', W); lab('l2', F.fit(F.lbl, m.artist || '', 23 * k, 380 * k), 300, 298, 23, 'center');
        if (m.total > 0) { bar(130, 326, 340, 10, 2); bar(130, 326, 340 * clamp(m.elapsed / m.total, 0, 1), 10, 5); }
    } else if (page === 'tires') {
        pic(3, [240, 75, 120, 270], 1 / 1.12);
        const p = t.tyreP || {}, q = t.tyreT || {};
        [['FL', 208, 140, 'right'], ['FR', 392, 140, 'left'], ['RL', 208, 284, 'right'], ['RR', 392, 284, 'left']].forEach((c, n) => {
            val('v' + n, num(p[c[0]]) ? String(Math.round(p[c[0]] * 14.5038)) : DASH, c[1], c[2], 26, c[3]); lab('l' + n, 'psi' + (num(q[c[0]]) ? ', ' + int(f2c(q[c[0]])) + '\u00b0F' : ''), c[1], c[2] + 28, 20, c[3]);
        });
    } else if (page === 'g') {
        const g = gNow(t), x = num(t.gLat) ? t.gLat : 0, y = num(t.gLong) ? t.gLong : 0, n = (v) => (g === null ? DASH : v.toFixed(2));
        pic(4, [165, 71, 270, 270], 1, gDot(g, t, 132));
        val('v1', n(Math.max(0, -x)), 148, 214, 26, 'right'); lab('l1', 'left', 148, 242, 20, 'right'); val('v2', n(Math.max(0, x)), 452, 214, 26); lab('l2', 'right', 452, 242, 20);
        val('v3', n(Math.abs(y)), 452, 96, 26); lab('l3', y >= 0 ? 'accel' : 'braking', 452, 122, 20); val('v4', num(i.gPeak) ? i.gPeak.toFixed(2) : DASH, 148, 96, 26, 'right'); lab('l4', 'peak', 148, 122, 20, 'right');
    } else if (page === 'trip') {
        const mpg = num(t.consumption) && t.consumption > 0 ? 235.2146 / t.consumption : null, full = clamp((mpg || 0) / 50, 0, 1), trip = num(t.tripKm) ? (t.tripKm / KMH).toFixed(1) : DASH;
        if (o.road) {
            o.text('title', 'Values since start', 960, 132, 32, W, { align: 'center' });
            o.wide('v1', f1(mpg), 776, 206, 28, 'right'); o.bar('bars', 796, 188, 330, 16, 0.58, 3); o.bar('bars', 796, 188, 330 * full, 16, 0.58, 1); o.text('l1', 'mpg', 1150, 206, 25, SOFT);
        } else { val('v1', f1(mpg), 128, 96, 22, 'right'); bar(140, 82, 250, 12, 3); bar(140, 82, 250 * full, 12, 1); lab('l1', 'mpg', 410, 96, 21); }
        // Total ... mi  .->| ... mi, in the middle of the panel
        const z = o.road ? 1 : 0.76, y = o.road ? 604 : Y(336), all = miles(t.odoKm), wt = F.width(F.lbl, 'Total', 25 * z), w1 = F.width(F.num, all, 27 * z), wm = F.width(F.lbl, 'mi', 23 * z), w2 = F.width(F.num, trip, 27 * z), sum = wt + w1 + 2 * wm + w2 + 122 * z;
        let x = (o.road ? 960 : 405) - sum / 2;
        o.text('l2', 'Total', x, y, 25 * z, SOFT); x += wt + 12 * z; o.wide('v2', all, x, y, 27 * z); x += w1 + 10 * z; o.text('l3', 'mi', x, y, 23 * z, SOFT); x += wm + 32 * z;
        o.bar('bars', x, y - 11 * z, 32 * z, 4 * z, 0, 1); [8, 6, 4, 2].forEach((h, n) => o.bar('bars', x + (18 + n * 4) * z, y - (9 + h) * z, 4 * z, 2 * h * z, 0, 1)); o.bar('bars', x + 40 * z, y - 21 * z, 4 * z, 24 * z, 0, 1); x += 58 * z;
        o.wide('v3', trip, x, y, 27 * z); x += w2 + 10 * z; o.text('l4', 'mi', x, y, 23 * z, SOFT);
        if (i.car === false) lab('l5', num(t.avgSpeed) ? int(t.avgSpeed / KMH) + ' mph average' : '', 300, 210, 30, 'center', W);
    } else if (page === 'map') {
        if (!o.mapOn && !o.bmw) {
            lab('l1', i.mapText === 'Moving the map in' ? 'Moving the map in' : 'No map right now', 300, 195, 25, 'center', W);
            lab('l2', o.road ? 'Start CarPlay, or set BMW\'s display to Map view' : 'Start CarPlay. BMW\'s own map shows in Road', 300, 228, 17, 'center'); return;
        }
        const n = i.nav && i.nav.show;
        if (n) {        // the next turn, over the map
            const x = o.road ? 800 : 330, y = o.bmw ? 134 : o.road ? 104 : 92;
            o.bar('bars', x, y, 320, 76, 0, 9, o.bmw ? 1 : 0.92);
            L.turn = { rect: [x + 14, y + 8, 60, 60], u: { u_dim: o.dim } };
            o.wide('v1', n.dist ? n.dist + ' ' + (n.unit || '') : '', x + 86, y + 33, 22); o.text('l1', F.fit(F.lbl, n.road || '', 20, 222), x + 86, y + 61, 20, LB);
        }
    } else if (page === 'setup') {
        const lv = i.levels || {};
        [['Engine', 'engine', 3], ['Chassis', 'chassis', 3], ['Steering', 'steering', 2], ['Brake', 'brakes', 2]].forEach((q, n) => {
            const y = 100 + n * 60, v = lv[q[1]] >= 1 && lv[q[1]] <= 3 ? lv[q[1]] : 0, w = q[2] === 3 ? 62 : 97;
            lab('l' + n, q[0], 96, y, 22); lab('v' + n, [DASH, 'Comfort', 'Sport', 'Sport Plus'][v], 286, y, 22, 'left', v ? W : LB);
            for (let s = 0; s < q[2]; s++) bar(287 + s * (w + 8), y + 10, w, 6, s < Math.min(v, q[2]) ? 5 : 8, 1, 0.5);
        });
        lab('l9', i.m ? 'M' + i.m + (i.saved ? ' on, saved setup' : ' on') : 'M1 and M2 off', 300, 336, 20, 'center');
    }
}

/**
 * The gear. The car's own when it sends one; a manual that does not gets an estimate from revs and speed, shown only
 * while they fit one of the six ratios within 6 %: with the clutch in, a dash.
 */
function gearText(t, mph, rpm) {
    if (t.gear === -1 || t.stage === 'R') return 'R';
    if (num(t.gear) && t.gear >= 1) return String(t.gear);
    if (!(mph > 4) || !(rpm > 700)) return t.stage === 'P' ? 'P' : 'N';
    const r = rpm / (mph * E.rpmPerMph);
    let best = 0, d = 0.06;
    E.ratios.forEach((x, k) => { const e = Math.abs(r / x - 1); if (e < d) { d = e; best = k + 1; } });
    return best ? String(best) : '\u2013';
}
module.exports = { build, HUD_PAGES, HUD_NAMES, PSI, pagesFor, PAGES, gearText, roadY, mY };
