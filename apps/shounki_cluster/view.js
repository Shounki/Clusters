'use strict';
/**
 * view.js - what is on the cluster right now, as plain data. Pure (no clock, no I/O), Node 8.
 *
 *   build(i) -> { layers: { name: { rect?, u: { uniform: [numbers] } } },   the layers that show, with their uniforms
 *                texts: { name: { s, x, y, fs, face, color, align, w } },   y: the baseline
 *                plate: 'road' | 'panel' | 'm' | 'simple',                  the background
 *                name, badge: '' | an entry of art_names.js,                the picture letters
 *                car: null | { rect, dim, turn },                           the 3D car (car3d.js)
 *                map: null | { x, y, w, h, src_x, src_y, src_w, src_h } }   where the phone's map goes
 *
 * i = { look: 'road' | 'sport' | 'track', page, t (values), rpm (shown), roll: { a, b }, boost: { actual, target, iat, peak },
 *       power: { hp, tq, peakHp, peakTq }, media, nav, cover (its picture is there), mapUp, mapText, dim, gearWin, demo,
 *       ui: { name, font, badge, side }, door }
 * Every place and size is the approved mockup's (1920 x 720). A widget is written once, round its own middle, and put into
 * Road's panel or the left panel of Sport and Track.
 */
const F = require('./mt_fonts');
const { ENGINE: FULL, LOW_FUEL } = require('./mt_config');
const { marks } = require('./revcap');
const S = require('./shaders');
const Accent = require('./accent');
const NAMES = require('./art_names');
const { sweep, NAME_END } = require('./startup');

/** The boost scale's top, psi. */
const PSI = 29, KMH = 1.609344, DASH = '--';
const hexc = (n) => [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
const W = [1, 1, 1, 1], LB = hexc(0xe6eefb), SOFT = hexc(0xdbe8f5), INK = hexc(0x0a1220), PLATE = hexc(0x05060b), SIGN = [0.05, 0.05, 0.06, 1], RED = hexc(0xff3b30), AMBER = hexc(0xffc400), PALE = hexc(0xa9c0da), SKY = hexc(0x86ccff), ICE = hexc(0x4c9bff);
const num = (v) => typeof v === 'number' && isFinite(v);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r1 = (v) => Math.round(v * 100) / 100;
const int = (v) => (num(v) ? String(Math.round(v)) : DASH);
const f1 = (v) => (num(v) ? v.toFixed(1) : DASH);
const f2c = (c) => (num(c) ? c * 1.8 + 32 : null);
const miles = (km) => (num(km) ? String(Math.round(km / KMH)) : DASH);
const mmss = (s) => Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2);

const PAGES = { roll: 'Roll timer', music: 'Media', boost: 'Power', temps: 'Boost', tires: 'Tires', g: 'G-force', trip: 'Trip', map: 'Map', setup: 'Setup', simple: 'Simplified' };
/** The BC button's order; Track starts with the roll timer, Sport with the power. The last page has no widget. */
const ORDER = ['music', 'boost', 'temps', 'tires', 'g', 'trip', 'map', 'setup'];
const pagesFor = (look) => (look === 'track' ? ['roll', 'boost', 'temps', 'music', 'tires', 'g', 'trip', 'map', 'setup', 'simple'] : look === 'sport' ? ['boost', 'temps', 'music', 'tires', 'g', 'trip', 'map', 'setup', 'simple'] : ORDER.concat('simple'));

/** What the head-up display can show by itself, in the wheel menu's order. */
const HUD_NAMES = Object.assign({ same: 'Same page', min: 'Revs only' }, PAGES);
const HUD_PAGES = ['same', 'music', 'boost', 'temps', 'tires', 'g', 'trip', 'map', 'setup', 'roll', 'min'];

/* ---- the scales: 0 at y 625, the top number at y 139; the frame 104..640 ---- */
const T0 = 139, B0 = 625;
const roadY = (f) => B0 - (B0 - T0) * clamp(f, 0, 1);
const mY = (rpm) => roadY(rpm / FULL.max);
/** Road's frame, as shaders.js EDGE. */
const edge = (y, dl, du, r) => { const a = 180.5 + 0.597 * (y - 321) + dl, b = 180.5 + 0.597 * (321 - y) + du, h = (a - b) / 2; return (a + b) / 2 + Math.sqrt(h * h + r * r); };
/** The speed scales' eight even steps, as BMW's: 0, 20 .. 120, 160, 200. */
const spdAt = (mph) => (mph <= 120 ? clamp(mph, 0, 120) / 20 : 6 + clamp(mph - 120, 0, 80) / 40);
const simY = (mph) => B0 - (B0 - T0) * spdAt(mph) / 8;
const simX = (y) => (y > 321 ? 608.6 + (y - 321) * 0.5527 : 608.6 + (321 - y) * 0.568);
/** Where a widget goes: its middle, and how large. */
const FIT = { road: { x: 955, y: 356, k: 1.08 }, menu: { x: 955, y: 318, k: 0.94 }, m: { x: 412, y: 372, k: 0.96 } };
/** The G chart and Sport's widgets, as large as BMW's; the G chart and what else has room keep their size under the directions. */
const AT = {
    road: { g: { x: 955, y: 392, k: 1.04 } },
    m: { g: { x: 414, y: 393, k: 1.08, wide: 10 }, boost: { x: 404, y: 382, k: 1.11 }, track: { x: 408, y: 371, k: 1.05 }, temps: { x: 398, y: 372, k: 1.15 }, setup: { x: 402, y: 374, k: 1.12 }, tires: { x: 412, y: 372, k: 1.06 } },
    roadNav: { g: { x: 955, y: 392, k: 1.04 }, boost: { x: 955, y: 372, k: 1.06 }, temps: { x: 955, y: 372, k: 1.08 }, setup: { x: 955, y: 402, k: 1.04 }, tires: { x: 955, y: 384, k: 1.06 } },
    mNav: { g: { x: 414, y: 393, k: 1.08, wide: 10 }, boost: { x: 404, y: 392, k: 1.11 }, track: { x: 408, y: 380, k: 1.05 }, temps: { x: 398, y: 380, k: 1.15 }, setup: { x: 402, y: 396, k: 1.12 }, tires: { x: 412, y: 384, k: 1.04 } }
};
const fitOf = (road, page, go) => (AT[(road ? 'road' : 'm') + (go ? 'Nav' : '')] || {})[page] || (go ? FIT_NAV : FIT)[road ? 'road' : 'm'];
/** The same with the directions over it: a little lower and smaller. */
const FIT_NAV = { road: { x: 955, y: 378, k: 0.9 }, m: { x: 412, y: 396, k: 0.84 } }, TRIP_NAV = { x: 966, y: 432, k: 1.06 };

/**
 * The four tiles of the bottom row: the driven wheels (DSC OFF in amber while it is off), two the driver picks for each look,
 * and the look. BMW writes MDM itself, in its own block beside the gear, which is open: ours would stand there twice.
 * A tile has one line, or a small label over its value.
 */
const FLAP = ['AUTO', 'OPEN', 'CLOSED'];
function tiles(i, mode, c) {
    const q = i.mhd || {}, b = i.boost || {}, t0 = i.t || {}, gsa = (i.levels || {}).gsa, deg = (v) => (num(v) ? int(f2c(v)) + '\u00b0' : DASH);
    const psi = ['FL', 'FR', 'RL', 'RR'].map((k) => (t0.tyreP || {})[k]).filter(num), PICK = {
        valves: ['VALVES', num(q.flap) ? FLAP[q.flap] : DASH], map: ['MAP', num(q.map) ? String(q.map + 1) : DASH], ethanol: ['ETHANOL', num(b.eth) ? Math.round(b.eth) + '%' : DASH],
        gsa: ['REV MATCH', gsa === 1 ? 'ON' : gsa === 2 ? 'OFF' : DASH], oil: ['OIL', deg(t0.oil)], coolant: ['COOLANT', deg(t0.coolant)], intake: ['INTAKE', deg(b.iat)],
        tires: ['TIRES', psi.length ? Math.round(Math.min.apply(null, psi) * 14.5038) + ' psi' : DASH] };
    // the shapes from a photo of BMW's: the first wide below, the second wide above, the last two leaning. The bars of one
    // layer never show double, so a shape wide on one side is a leaning bar each way and an upright one between them
    const y = 655, h = 54, k = 0.59, d = h * k, box = (x, w, lean) => c.bar('minis', x, y, w, h, lean, 0, 0.55);
    box(775, 54, k); box(775 + d, 54, 0); box(775 + 2 * d, 54, -k);
    box(864 + d, 47, -k); box(864 + d, 47, 0); box(864 + d, 47, k);
    box(946, 97, k); box(1046.5, 73, k);
    [i.dsc === 'off' ? ['DSC', 'OFF', AMBER] : ['', 'RWD'], PICK[i.tile2], PICK[i.tile], ['', mode]].forEach((t, n) => {
        if (!t) return;
        const m = [834, 920, 1010, 1099][n];
        if (t[0]) c.text('tl' + n, t[0], m, 675, 16, t[2] || LB, { align: 'center' });
        c.text('tv' + n, t[1], m, t[0] ? 700 : 691, 25, t[2] || W, { align: 'center' });
    });
}

function build(i) {
    const E = i.low ? LOW_FUEL : i.cut ? marks(FULL, i.cut) : FULL;      // the marks of the revs; lower with little fuel or cold oil
    const t = i.t, dim = [i.dim], L = {}, X = {}, road = i.look === 'road', track = i.look === 'track', page = i.page, simple = page === 'simple', ui = i.ui || {};
    const mph = num(t.speed) ? t.speed / KMH : null, rpm = num(i.rpm) ? i.rpm : null, acc = i.acc || Accent.get(''), off = rpm !== null && rpm < 60;
    const shift = rpm === null ? 0 : rpm >= E.redline ? 2 : rpm >= E.flash && i.blink ? 1 : 0, hue = shift === 2 ? RED : rpm !== null && rpm >= E.flash ? AMBER : W;
    const mapOn = page === 'map' && i.mapUp, bmw = page === 'map' && !i.mapUp && !!i.bmwMap, bare = road && (simple || (page === 'map' && !mapOn && !bmw)), open = road && (page === 'trip' || mapOn);
    const text = (n, s, x, y, fs, color, o) => { if (s !== '' && s !== null && s !== undefined) X[n] = Object.assign({ s: String(s), x, y, fs, color, face: 'bar', align: 'left', w: 0 }, o); };
    /** Blocky digits h px tall, cy their middle. */
    const dig = (n, s, x, cy, h, align, color) => text(n, s, x, cy + h / 2, h, color || W, { face: 'blk', align: align || 'left' });
    const fat = (n, s, x, cy, h, color, align, most) => { const w = F.width(F.fat, s, h), k = most && w > most ? most / w : 1; text(n, s, x, cy + h * k / 2, h * k, color || W, { face: 'fat', align: align || 'center' }); };
    /** The middle of a number at x, or as far left of it as three digits need to end at most. */
    const mid_ = (s, h, x, most) => Math.min(x, most - F.width(F.fat, s, h) / 2);
    /** Sport and Track: the speed on the gear's middle, its unit after it. */
    const under = (x) => { const s = int(mph); fat('speed', s, x - 3, 472, 52); text('unit', 'mph', x - 3 + F.width(F.fat, s, 52) / 2 + 9, 496, 28, LB); };
    /** An icon with its middle at x, cy; z: 1 = as drawn, 40 px or so. */
    const icon = (n, k, x, cy, z, color) => { const fs = 50.2 * z; text(n, F.ICON[k], x, cy + 16 * fs / 46, fs, color || W); };
    /** The pump in yellow over the plate's white one, which a dark, wider one hides first. */
    const lowPump = (x, cy, z) => { icon('pump_', 'pump', x, cy, z, PLATE); X.pump_.s = F.wideOf(F.ICON.pump); icon('pump', 'pump', x, cy, z, AMBER); };
    const A = { bars: [], bars2: [], minis: [], menu: [], lights: [] };
    const bar = (to, x, y, w, h, lean, col, a, pieces) => { if (!(w > 0 && h > 0)) return; if (to === 'bars' && A.bars.length >= S.BARS) to = 'bars2'; if (A[to].length < S.BARS) A[to].push([r1(x), r1(y), r1(w), r1(h), lean, col, a === undefined ? 1 : a, pieces || 0]); };
    const gear = gearText(t, mph, rpm), top = (y) => (rpm === null ? 700 : r1(y));
    const hot = (c) => (num(c) ? clamp((f2c(c) - 120) / 180, 0, 1) : 0), oil = hot(t.oil), fuel = num(t.fuel) ? clamp(t.fuel, 0, 1) : 0, oilHue = num(t.oil) && f2c(t.oil) < 160 ? ICE : W;
    const spd = num(mph) ? Math.round(spdAt(mph)) : -1, rv = rpm === null ? -1 : Math.round(clamp(rpm, 0, E.max) / 1000);
    const plate = (kind, map, stripes) => { L.plate = { u: { u_dim: dim, u_gear: i.gearWin, u_map: [map], u_kind: [kind], u_hl: [spd, rv, off ? 1 : 0, stripes === 2 && i.stripe === false ? 0 : stripes] } }; };
    const dials = (a, over) => { const u = [], v = []; for (let k = 0; k < 3; k++) { const q = a[k] || [-900, 0, 1, 1, 0, 0, 0, 0]; u.push(q[0], q[1], q[2], q[3]); v.push(q[4], q[5], q[6], q[7]); } L.dials = { rect: over, u: { u_dim: dim, u_a: u, u_b: v, u_edge: [mapOn && road ? 1 : 0] } }; };
    /** Road's two small gauges; ox moves the right one (the simplified view). */
    const small = (ox) => {
        // as long as BMW's, with their slope; the simplified view of the M looks has its left one further in, by the scale
        const l = ox ? 359.9 : 367.4, r = ox ? 1668.1 : 1552.4, y0 = ox ? 446 : 433.5, y1 = ox ? 622 : 616;
        dials([[l, y0, y1, 1, fuel, 0, 5, 24], [r, y0, y1, -1, oil, 1, 5, 24]], [308, 424, 1304 + ox, 210]);
        icon('oilcan', 'oil', ox ? 1524 : 1411, ox ? 575 : 562, 0.93, oilHue);
    };
    const striped = simple ? (road ? 0 : 2) : ['boost', 'temps', 'tires', 'setup', 'roll'].indexOf(page) >= 0 ? 1 : 0;
    let art = '', logo = '';

    if (road) {
        plate(0, mapOn ? 1 : bmw ? 2 : open ? 3 : 0, striped);
        L.bandL = { u: { u_dim: dim, u_rev: [mph === null ? 700 : r1(simY(mph)), 0, 0, 0], u_side: [0, 0], u_mode: [0] } };
        L.bandR = { u: { u_dim: dim, u_rev: [top(mY(rpm)), shift, 0, 0], u_side: [1, 1], u_mode: [0] } };
        if (off) text('off', 'OFF', 1920 - edge(B0, 0, 0, 6) + 22, 636, 31, W);
        const s = int(mph);
        if (open) {
            const o = mapOn;
            if (o) { fat('speed_', F.wideOf(s), 460, 342, 68, INK); fat('gear_', F.wideOf(gear), 1460, 342, 68, INK); text('units_', F.wideOf('mph'), 460, 412, 29, INK, { align: 'center' }); text('unitg_', F.wideOf('gear'), 1460, 412, 29, INK, { align: 'center' }); }
            fat('speed', s, 460, 342, 68); fat('gear', gear, 1460, 342, 68, hue);
            text('units', 'mph', 460, 412, 29, o ? W : LB, { align: 'center' }); text('unitg', 'gear', 1460, 412, 29, o ? W : LB, { align: 'center' });
            {
                // the gauges' numbers, over a map with their dark edge
                const q = [['1', 419, 443, 'left'], ['300', 1495.5, 443, 'right'], ['1/2', 466.5, 524, 'left'], ['210', 1449, 524, 'right'], ['0', 517, 604, 'left'], ['120', 1412, 604, 'right']];
                q.forEach((v, k) => { if (o) dig('q_' + k, F.wideOf(v[0]), v[1], v[2], 21, v[3], INK); dig('q' + k, v[0], v[1], v[2], 21, v[3]); });
                if (o) text('deg_', F.wideOf('\u00b0F'), 1473, 491, 25, INK, { align: 'right' }); text('deg', '\u00b0F', 1473, 491, 25, LB, { align: 'right' });
                icon('pump', 'pump', 507, 562, 0.93, i.fuelLow ? AMBER : W);
                if (o) { icon('pump_', 'pump', 507, 562, 0.93, INK); X.pump_.s = F.wideOf(F.ICON.pump); icon('oil_', 'oil', 1411, 562, 0.93, INK); X.oil_.s = F.wideOf(F.ICON.oil); }
            }
        } else if (bare) { fat('speed', s, mid_(s, 63, 600, 668), 344, 63); fat('gear', gear, 1402, 344, 63, hue); }
        else { fat('speed', s, mid_(s, 63, 508, 575), 350, 63); fat('gear', gear, 1495, 360, 63, hue); }
        small(0);
        if (!open && i.fuelLow) lowPump(507, 561, 0.93);
        if (bare && !(i.menu)) {
            art = nameKey(ui, true);
            const q = NAMES[art], plain = /^plain/.test(art), h = q && (/ m4?$/.test(art) ? 58 : plain ? 44 : /^cut/.test(art) ? 50 : /^stack/.test(art) ? 122 : 104);
            if (q) L.name = { rect: put(950, / m4?$/.test(art) ? 158 : plain ? 150 : /^cut/.test(art) ? 152 : /^stack/.test(art) ? 188 : 178, h, 560, q), u: { u_dim: dim, u_uv: [q.w / 560, q.h / 150] } };
        }
    } else {
        plate(simple ? 2 : 1, mapOn ? 1 : bmw ? 2 : 0, striped);
        L.bandM = { u: { u_dim: dim, u_rev: [top(mY(rpm)), shift, 0, 0], u_side: [0, 1], u_mode: [1] } };
        if (off) text('off', 'OFF', 1370, 636, 31, W);
        if (simple) {
            fat('gear', gear, 1046, 338, 108, hue); under(1046);
            if (mph !== null) { const y = simY(mph); bar('minis', simX(y) - 6, y - 3, 40, 6, 0, 1); }
        } else { const gx = bmw ? 418 : 1050; fat('gear', gear, gx, 340, 108, hue); under(gx); }
        if (ui.side !== false) {
            // the G chart and the three dials beside the revs
            const g = gNow(t), z = 0.55, h = 13.5, mx = i.gTrip || i.gMax || {};      // always this drive's, whichever the large chart shows
            L.side = { u: { u_dim: dim, u_low: [page === 'g' ? 0.55 : 0], u_tri: [i.stripe === false ? 0 : 1] } };      // the large G chart is up: the small one goes, as in BMW's
            if (page !== 'g') {
            L.gm2 = { rect: [1668, 184, 208, 196], u: { u_dim: dim, u_dot: gDot(g, t, 100 * z), u_z: [z], u_mode: [0], u_env: envOf(mx), u_one: [r1(100 * z)] } };
            dig('g0', gf(mx.up), 1772, 282 - 150 * z, h, 'center'); dig('g3', gf(mx.down), 1772, 282 + 150 * z, h, 'center'); dig('g1', gf(mx.left), 1772 - 112 * z, 282, h, 'right'); dig('g2', gf(mx.right), 1772 + 112 * z, 282, h);
            }
            dials([[1634, 430, 592, -1, hot(t.coolant), 1, 5, 22], [1767, 430, 592, -1, oil, 1, 5, 22], [1900, 430, 592, -1, fuel, 0, 5, 22]], [1488, 424, 424, 174]);
            icon('oilcan', 'oil', 1630.2, 547.6, 0.78, oilHue);
            if (i.fuelLow) lowPump(1762.2, 547.6, 0.78);
        } else if (simple) {
            small(108);
            [['1', 414.7, 455, 'left'], ['300', 1623.3, 455, 'right'], ['1/2', 461.8, 534, 'left'], ['210', 1576.2, 534, 'right'], ['0', 509, 613, 'left'], ['120', 1529, 613, 'right']].forEach((v, k) => dig('q' + k, v[0], v[1], v[2], 21, v[3]));
            icon('pump', 'pump', 502, 575, 0.93, i.fuelLow ? AMBER : W); text('deg', '\u00b0F', 1590, 503, 25, LB, { align: 'right' });
        }
        art = nameKey(ui, false);
        const q = NAMES[art];
        if (q) L.name = { rect: simple ? put(1022, 205, / m4?$/.test(art) ? 58 : /^plain/.test(art) ? 30 : /^cut/.test(art) ? 32 : 74, 276, q) : put(bmw ? 418 : 1018, bmw ? 212 : 207, / m4?$/.test(art) ? 58 : /^plain/.test(art) ? 30 : /^cut/.test(art) ? 31 : 70, 280, q), u: { u_dim: dim, u_uv: [q.w / 560, q.h / 150] } };
    }
    // the next turn on every page but the map, which has its own: the arrow, how far, the road (CarPlay's or BMW's route)
    const go = i.nav && i.nav.show && !mapOn && !bmw && !i.menu && !(i.tab > 0) && !(i.boot !== null && i.boot !== undefined) ? i.nav.show : null;
    if (go) {
        const name = String(go.road || ''), h = 66, y = simple && !road ? 88 : 146, d = String(go.dist || ''), a = d ? d + ' ' + (go.unit || '') : '', o = a ? F.width(F.bar, a, 37) + 26 : 0;
        // as wide as in BMW's; a long name first gets more room, then smaller letters, and is cut only then
        const need = 104 + o, w = road ? clamp(need + F.width(F.bar, name, 37), 470, 580) : 440, fs = clamp(37 * (w - need) / Math.max(1, F.width(F.bar, name, 37)), 28, 37), x = road ? 955 - w / 2 : simple ? 128 : 214;
        bar('minis', x, y, w, h, 0, 1, 0.17); bar('minis', x, y, 4, h, 0, 1, 0.55); bar('minis', x + w - 4, y, 4, h, 0, 1, 0.55);
        L.turn = { rect: [x + 14, y + 4, 54, 54], u: { u_dim: dim } };
        if (a) text('nav1', a, x + 80, y + 46, 37, W); text('nav2', F.fit(F.bar, name, fs, w - need + 2), x + 80 + o, y + 46 - (37 - fs) / 3, fs, W);
        if (bare) { delete L.name; art = ''; }
    }
    // M1 or M2 is on: the car's sign for it, over the gear
    if (i.mset === 1 || i.mset === 2) {
        const c = road ? (open ? [1492, 268] : bare ? [1406, 268] : [1514, 276]) : [(bmw ? 418 : simple ? 1046 : 1050) + (simple ? 84 : 90), 310];
        L.mset = { rect: [c[0] - 26, c[1] - 30, 64, 56], u: { u_dim: dim, u_n: [i.mset] } };
    }
    if (!simple) content(i, page, i.menu && road ? FIT.menu : fitOf(road, track && page === 'boost' ? 'track' : page, go), { text, dig, icon, bar, L, dim, road, track, mapOn, bmw, nav: !!go });
    // the shift lights. Top: BMW's, thin bars on the two top lines, yellow from the outside in, a red tip, then all red. Middle: in the gap
    const high = i.lights === 'top';
    if ((high || i.lights === 'middle') && rpm !== null && rpm >= (high ? E.lit : E.lit - 200)) {
        const red = rpm >= E.redline, lit = !red || rpm < E.limit || i.red, col = red ? 4 : 7, cut = i.lightStyle === 'block', n = (k) => (cut ? k + 0.999 : 0);
        const f = red ? (lit ? 1 : 0) : rpm < E.lit ? 0 : 0.12 + 0.88 * clamp((rpm - E.lit) / (E.full - E.lit), 0, 1), on = f > 0 ? Math.min(8, 1 + Math.floor(7 * f)) : 0;
        const q = high ? (road ? [306, 680, 1240, 1614] : [702, 1004, 1330, 1640]) : road ? [700, 898, 1022, 1220] : simple ? [822, 1020, 1180, 1378] : [788, 986, 1180, 1378];
        const y = high ? 94 : 101, h = high ? 14 : 13, w = q[1] - q[0], v = cut ? w * on / 8 : w * f, lr = high && road ? -0.59 : 0.59;
        if (v > 0.5) { bar('lights', q[0], y, v, h, 0.59, col, 1, n(on)); bar('lights', q[3] - v, y, v, h, lr, col, 1, n(on)); }
        if (!red && rpm >= E.flash) { bar('lights', q[1] - 26, y, 26, h, 0.59, 4, 1); bar('lights', q[2], y, 26, h, lr, 4, 1); }
        if (!high && w - v > 0.5) { const up = clamp((rpm - E.lit + 200) / 200, 0, 1), a = up * (red ? 0.4 : cut ? 0.4 : 0.5), dark = cut ? 8 : 3; bar('lights', q[0] + v, y, w - v, h, 0.59, dark, a, n(8 - on)); bar('lights', q[2], y, w - v, h, lr, dark, a, n(8 - on)); }
    }
    // the bottom row
    const ck = String(i.clock || '').split(' '), after = (n, s, x, u, un) => { if (!s) return; dig(n, s, x, 690, 18); text(un, u, x + F.width(F.blk, s, 18) + 10, 698, 24, LB); };
    after('clock', ck[0], 70, (ck[1] || '').toLowerCase(), 'pm');
    after('range', num(t.rangeKm) ? int(t.rangeKm / KMH) : '', 330, 'mi', 'rng');
    const mode = i.demo ? 'DEMO' : i.look.toUpperCase();
    if (road && num(t.odoKm)) { text('tot', 'TOTAL', 1556, 698, 24, LB); after('odo', miles(t.odoKm), 1618, 'mi', 'odou'); }
    tiles(i, mode, { text, bar });
    if (num(t.outside)) { dig('temp', int(f2c(t.outside)), 1812, 690, 18, 'right', i.cold ? AMBER : W); text('tempu', '\u00b0F', 1820, 698, 24, i.cold ? AMBER : LB); }
    if (i.door) text('door', 'Door open', 520, 698, 24, AMBER, { align: 'center' });
const pickOf = (v, top) => (v === 'none' || !v ? '' : v === 'outline' ? 'tri join s' : v === 'mine' ? 'my logo' : v === 'emblem' ? 'tri s' : v === 'name' ? 'line ' + (ui.name === 'none' || !ui.name ? 'shounki' : ui.name) : (top ? 'small ' : 'symbol ') + v);
    const lo = pickOf(ui.badge), hi = pickOf(ui.mark, true), wh = [1, 1, 1, 1], at = [[-9, -9, 1, 1], [-9, -9, 1, 1]];
    if (NAMES[lo]) { const q = NAMES[lo], S = /^symbol/.test(lo), tall = road || simple ? 1 : /ashtbhuj/.test(lo) ? 190 / 206 : /khanda/.test(lo) ? 0.8 : 1, h = S ? q.h * tall : /^tri/.test(lo) ? 38 : /^emblem/.test(lo) ? 45 : 24 * Math.min(1, 150 / (24 * q.w / q.h)), w = h * q.w / q.h; at[0] = S ? [(/ashtbhuj/.test(lo) && tall < 1 ? 90 : road || simple ? 112 : 94) - w / 2, 666 - h, w, h] : [68, /^emblem/.test(lo) ? 614 : /^tri/.test(lo) ? 616 : 652 - h, w, h]; wh[0] = q.w; wh[1] = q.h; }
    if (lo === 'my logo' && NAMES[lo]) { const q = NAMES[lo]; at[0] = [112 - q.w / 2, 660 - q.h, q.w, q.h]; }
    if (NAMES[hi]) { const q = NAMES[hi], k = Math.min(1, 88 / q.w, 90 / q.h), w = q.w * k, h = q.h * k; at[1] = [(road ? 98 : simple ? 130 : 118) - w / 2, (road ? 197 : 202) - h / 2, w, h]; wh[2] = q.w; wh[3] = q.h; }
    if (NAMES[lo] || NAMES[hi]) { logo = (NAMES[lo] ? lo : '') + '|' + (NAMES[hi] ? hi : '') + '|' + ((NAMES[lo] || {}).key || (NAMES[hi] || {}).key || ''); L.badge = { rect: [24, 150, 176, 520], u: { u_dim: dim, u_a: at[0], u_b: at[1], u_wh: wh, u_tri: [lo === 'tri s' ? 1 : 0, hi === 'tri s' ? 1 : 0] } }; }
    if (i.limit) {      // the speed limit, as an American sign
        L.sign = { rect: [622, 656, 48, 56], u: { u_dim: dim } };
        text('lim1', 'LIMIT', 646, 674, 15, SIGN, { align: 'center' }); text('lim2', String(i.limit), 646, 704, 34, SIGN, { align: 'center' });
    }
    // the name of the widget just changed to, for a moment
    if (i.tab && !i.menu) {
        const w = simple ? (road ? 420 : 330) : 468, x = simple ? (road ? 740 : 868) : road ? 764 : 290, y = simple && road ? 122 : road ? 154 : 148, h = track && page === 'boost' && !simple ? 64 : 82, s2 = i.tabText || PAGES[page];
        if (i.tab > 0.5) Object.keys(X).forEach((n) => { const q = X[n], v = F.width(F[q.face], q.s, q.fs), l = q.align === 'right' ? q.x - v : q.align === 'center' ? q.x - v / 2 : q.x; if (q.y > y && q.y - q.fs * 0.8 < y + h && l < x + w && l + v > x) delete X[n]; });
        if (simple) delete L.name;
        L.tab = { rect: [x, y, w, h + 22], u: { u_dim: dim, u_t: [h, 44], u_fade: [i.tab] } };
        const fs = Math.min(35, 35 * (w - 56) / Math.max(1, F.width(F.bar, s2, 35))); if (i.tab > 0.5) text('tab', s2, x + w / 2, y + h / 2 + fs * 0.343, fs, W, { align: 'center' });
    }
    // the start's animation: the name on its way to its place, the revs up and back (startup.js)
    if (i.boot !== null && i.boot !== undefined) {
        const n = nameKey(ui, false), q = NAMES[n], to = L.name && L.name.rect, y = r1(mY(1000 * sweep(i.boot, rpm === null ? 0 : clamp(rpm, 0, E.max) / 1000)));
        if (i.boot < NAME_END) { delete L.name; L.boot = { u: { u_dim: dim, u_gear: i.gearWin, u_t: [i.boot], u_kind: [!q ? 0 : / m4?$/.test(n) ? 2 : 1], u_uv: q ? [q.w / 560, q.h / 150] : [1, 1], u_to: to ? [to[0] + to[2] / 2, to[1] + to[3] / 2, to[3], 1] : [960, 360, 1, 0] } }; }
        ['bandL', 'bandR', 'bandM'].forEach((b) => { if (L[b]) { L[b].u.u_rev = L[b].u.u_rev.slice(); L[b].u.u_rev[0] = y; if (b !== 'bandL') L[b].u.u_rev[1] = 0; } });
    }
    // the steering wheel's menu: the cluster's page on the left, the head-up display's on the right
    if (i.menu) {
        const mx = road ? 690 : 170, on = i.menu.side;
        Object.keys(X).forEach((n) => { const q = X[n], w = F.width(F[q.face], q.s, q.fs), l = q.align === 'right' ? q.x - w : q.align === 'center' ? q.x - w / 2 : q.x; if (q.y > 508 && q.y < 645 && l < mx + 540 && l + w > mx) delete X[n]; });
        bar('menu', mx, 516, 540, 116, 0, 9);
        if (on) bar('menu', mx + 266, 588, 274, 44, 0, 0); else bar('menu', mx, 588, 266, 44, 0.59, 0);
        const c = mx + (on ? 405 : 136);
        bar('menu', c - 92, 526, 184, 54, 0, 1); bar('menu', c - 89, 529, 178, 48, 0, 6);
        [['Content', i.menu.page], ['Head-up', i.menu.hud]].forEach((q, k) => {
            const x = mx + (k ? 405 : 136), me = k === on;
            text('m' + k, q[0], x, 619, 26, me ? acc.ink : LB, { align: 'center' }); text('n' + k, q[1], x, 562, 26, me ? W : LB, { align: 'center' });
        });
        const ax = on ? mx + 514 : mx + 22;
        text('m8', '\u2191', ax, 550, 24, W, { align: 'center' }); text('m9', '\u2193', ax, 578, 24, W, { align: 'center' });
        L.menu = { rect: [mx, 516, 540, 116] };
    }
    /** A notice for some seconds, at the top between the two tachs' lines, clear of the shift lights (under them where they are in the middle). mark '': a snowflake. */
    const notice = (mark, a, b) => {
        const w = 304, h = 64, mx = road ? 960 - w / 2 : 1015, y = i.lights === 'middle' ? 120 : 76, cx = mx + 40, cy = y + h / 2;
        Object.keys(X).forEach((n) => { const q = X[n], v = F.width(F[q.face], q.s, q.fs), l = q.align === 'right' ? q.x - v : q.align === 'center' ? q.x - v / 2 : q.x; if (q.y > y - 6 && q.y - q.fs * 0.8 < y + h && l < mx + w && l + v > mx) delete X[n]; });
        bar('menu', mx, y, w, h, 0, 9); bar('menu', mx, y, 5, h, 0, 7);
        if (mark) icon('note', mark, cx, cy, 0.95, AMBER);
        else { bar('menu', cx - 2, cy - 19, 4, 38, 0, 7); bar('menu', cx - 4 - 16.5, cy - 9.5, 8, 19, 1.733, 7); bar('menu', cx - 4 + 16.5, cy - 9.5, 8, 19, -1.733, 7); }
        text('ice1', a, mx + 76, y + 29, 28, AMBER); text('ice2', b, mx + 76, y + 54, 23, W);
    };
    // little fuel or cold oil (i.cut, rpm): the redline comes down, 500 of yellow under it, where the scale has its own
    if (i.cut) {
        const y1 = mY(7900), ym = mY(i.cut), y0 = mY(i.cut - 500), k = road ? 0.597 : 0.5862, w = 13;
        // a piece of the scale from y a (upper) to b; Road's bends at 321
        const strip = (a, b, col) => {
            if (!road) { bar('bars2', 1334 + k * (640 - b) - 31, a, w, b - a, k, col); return; }
            if (a < 321) { const q = Math.min(b, 321); bar('bars2', 1739.5 - k * (321 - q) - 34, a, w, q - a, -k, col); }
            if (b > 321) bar('bars2', 1739.5 - k * (b - 321) - 31, Math.max(a, 321), w, b - Math.max(a, 321), k, col);
        };
        // open round every notch, as the scale's own
        const open = (a, b, col) => {
            let top = a;
            for (let n = 8; n >= 0; n--) { const y = mY(1000 * n); if (y + 5.5 <= top || y - 5.5 >= b) continue; if (y - 5.5 - top > 1) strip(top, y - 5.5, col); top = y + 5.5; }
            if (b - top > 1) strip(top, b, col);
        };
        open(y1, ym, 4); open(ym + 4, y0, 7);
    }
    if (i.lowSay && !i.ice && !i.menu) notice('pump', 'Low fuel', i.lowSay === 'cut' ? 'Shift by 4,500 rpm' : num(t.rangeKm) ? miles(t.rangeKm) + ' miles left' : 'Refuel soon');
    // 37 degrees and under: ice is possible (ice.js). The wheel's menu, in the same place, goes first
    if (i.ice && !i.menu && num(t.outside)) notice('', int(f2c(t.outside)) + '\u00b0F outside', 'Roads may be icy');
    ['bars', 'bars2', 'minis', 'menu', 'lights'].forEach((k) => {
        if (!A[k].length) { delete L[k]; return; }
        const a = [], b = [];
        let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
        for (let j = 0; j < S.BARS; j++) {
            const q = A[k][j] || [-99, -99, 0, 0, 0, 0, 0, 0];
            a.push(q[0], q[1], q[2], q[3]); b.push(r1(q[4]), q[5], q[6], q[7]);
            if (A[k][j]) { const l = q[4] * q[3]; x0 = Math.min(x0, q[0], q[0] + l); x1 = Math.max(x1, q[0] + q[2], q[0] + q[2] + l); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1] + q[3]); }
        }
        // no larger than its bars, in steps of 16 px so that a moving bar does not move the layer
        L[k] = { rect: [Math.floor((x0 - 2) / 16) * 16, Math.floor((y0 - 2) / 16) * 16, 0, 0], u: { u_dim: dim, u_a: a, u_b: b } };
        const r = L[k].rect; r[2] = Math.ceil((x1 + 2 - r[0]) / 16) * 16; r[3] = Math.ceil((y1 + 2 - r[1]) / 16) * 16;
    });
    Object.keys(X).forEach((n) => { X[n].color = Accent.cool(acc, X[n].color); });
    const car = i.car !== false && page === 'trip', f = i.menu && road ? FIT.menu : road ? (go ? TRIP_NAV : { x: 966, y: 374, k: 1.38 }) : fitOf(false, 'trip', go), box = [f.x - 150 * f.k, f.y - 108 * f.k, 300 * f.k, 226 * f.k];
    if (page === 'trip' && i.car === false) L.still = { rect: box, u: { u_dim: dim } };
    return { layers: L, texts: room(join(X)), acc, plate: road ? (bare ? 'road' : 'panel') : simple ? 'simple' : 'm', name: L.name || L.boot ? art : '', boot: i.bootArt === false ? '' : nameKey(ui, false), badge: logo, turn: L.turn ? i.nav.show : null, car: car ? { rect: box, dim: i.dim, turn: !!i.still } : null,
        map: page === 'map' ? (road ? { x: 228, y: 106, w: 1464, h: 532, src_x: 0, src_y: 42, src_w: 1088, src_h: 396 } : { x: 56, y: 146, w: 1258, h: 456, src_x: 0, src_y: 43, src_w: 1088, src_h: 394 }) : null };
}
/** Which picture letters: the name (or none) in the font chosen. Road has BBC Built on two lines, as on its badge. */
function nameKey(ui, big) {
    const n = ui.name || 'none', f = ui.font || 'brush';
    if (n === 'm' || n === 'm4') return 'plain ' + n;      // one lettering of their own: slanted
    return n === 'none' ? '' : f === 'brush' && n === 'bbc' && big ? 'stack bbc' : f + ' ' + n;
}
/** A picture h high round x, y, no wider than most. */
const put = (x, y, h, most, q) => { let w = h * q.w / q.h; if (w > most) { h *= most / w; w = most; } return [x - w / 2, y - h / 2, w, h]; };
/** out.js has 18 layers for these texts. With a notice on Setup there are more: the least needed go while it is up. */
function room(T) {
    const n = () => Object.keys(T).filter((k) => T[k].face === 'bar' && !T[k].under).length;
    ['pump', 'unit'].forEach((k) => { if (T[k] && T.note && n() > 18) { delete T[k]; delete T[k + '_']; } });
    return T;
}
/** Texts of one face, size and colour on one line become one layer: the service has only so many. */
function join(X) {
    const by = {}, out = {};
    Object.keys(X).forEach((n) => { const q = X[n], k = [q.face, r1(q.fs), Math.round(q.y), q.color.map(r1).join(), /_/.test(n) ? 1 : 0].join('|'); (by[k] = by[k] || []).push(n); });
    Object.keys(by).forEach((k) => {
        const l = by[k].map((n) => { const q = X[n], w = F.width(F[q.face], q.s, q.fs); return { n, q, w, x: q.align === 'right' ? q.x - w : q.align === 'center' ? q.x - w / 2 : q.x }; }).sort((a, b) => a.x - b.x);
        const f = F[l[0].q.face], z = l[0].q.fs / f.size;
        let cur = null;
        l.forEach((v) => {
            const g = cur ? (v.x - cur.end) / z : 0;
            if (cur && g >= 0 && cur.s.length + v.q.s.length < 100) { const p = Math.round(g); cur.s += F.gap(p) + v.q.s; cur.end += p * z + v.w; cur.n++; } else { if (cur) flush(cur); cur = { s: v.q.s, x: v.x, end: v.x + v.w, first: v, n: 1 }; }
        });
        if (cur) flush(cur);
        function flush(c) { const q = c.first.q; out[c.first.n] = c.n === 1 ? q : Object.assign({}, q, { s: c.s, x: c.x, align: 'left', w: Math.ceil(c.end - c.x) + 60 }); if (/_/.test(c.first.n)) out[c.first.n].under = true; }
    });
    return out;
}

const gNow = (t) => (num(t.gLat) && num(t.gLong) ? Math.sqrt(t.gLat * t.gLat + t.gLong * t.gLong) : null);
const gf = (v) => (num(v) ? v.toFixed(2) : '0.00');
/** The dot's place, r px at 1 g and no further: down when the car speeds up, up when it brakes. */
const ZERO = new Array(32).fill(0), envOf = (m) => (m.env ? m.env.map((v) => Math.round(v * 100) / 100) : ZERO);
const gDot = (g, t, r) => { const q = g > 1 ? 1 / g : 1; return g === null ? [0, 0] : [r1(t.gLat * q * r), r1(t.gLong * q * r)]; };
/** One widget, written round 0,0 and put at f.x, f.y, f.k times the size. */
function content(i, page, f, o) {
    const k = f.k, X = (v) => f.x + v * k, Y = (v) => f.y + v * k, t = i.t, b = i.boost, m = i.media, L = o.L;
    const lab = (n, s, x, y, fs, al, col) => o.text(n, s, X(x), Y(y), fs * k, col || LB, { align: al || 'left' });
    const val = (n, s, x, cy, h, al, col) => o.dig(n, s, X(x), Y(cy), h * k, al, col);
    const bar = (x, y, w, h, col, lean, pieces, a) => o.bar('bars', X(x), Y(y), w * k, h * k, lean === undefined ? 0.6 : lean, col, a, pieces);
    const fr = (v, a, z) => (num(v) ? clamp((v - a) / (z - a), 0, 1) : 0);
    /** BMW's red bar: x, y its lower left and middle, v how full, then the figure and its unit. */
    const rbar = (n, x, y, w, v, s, u, peak) => {
        bar(x, y - 11, w, 22, 5, 0.55); bar(x + 4 + 4.7, y - 8.5, w - 8, 11, 11, 0.55); bar(x + 4 + 4.7, y - 8.5, (w - 8) * v, 11, 12, 0.55); bar(x + 6.200, y + 5, w - 8, 2, 11, 0.55); bar(x + 3.300 + (w - 9) * v, y - 11, 9, 16, 1, 0.55);
        if (peak > 0.01) bar(x + 3.3 + (w - 6) * peak, y - 11, 3, 16, 7, 0.55);
        if (s) { val('v' + n, s, x + w + 24, y, 25); lab('u' + n, u, x + w + 32 + F.width(F.blk, s, 25), y + 12, 30); }
    };
    /** Its thin scale in four pieces: an icon, three numbers, a line whose end can be red. */
    const scale = (n, x, y, w, l, u, v, ic, red, mark, now, peak) => {
        if (/^[A-Z]/.test(ic)) lab('i' + n, ic, x - 62, y + 13, 34, 'center', W); else o.icon('i' + n, ic, X(x - 62), Y(y + 2), 1.15 * k);
        val('a' + n, l[0], x, y - 16, 21); val('b' + n, l[1], x + w / 2, y - 16, 21, 'center'); val('c' + n, l[2], x + w, y - 16, 21, 'right'); if (now === undefined) lab('u' + n, u, x + w + 16, y - 5, 27); else { val('r' + n, now, x + w + 22, y - 1, 25); lab('u' + n, u, x + w + 30 + F.width(F.blk, now, 25), y + 11, 30); }
        bar(x, y + 2, w, 8, 1, 0.6, 4 + clamp(v, 0, 0.99)); bar(x - 1, y + 14.5, w * (1 - red), 3, 1, 0); if (red) bar(x + w * (1 - red) + 4, y + 14.2, w * red - 4, 3.6, 5, 0); if (now === undefined) bar(x + w + 8, y + 6, 54, 1.8, 13, 0);
        if (num(mark)) bar(x + clamp(mark, 0, 1) * w - 9, y - 3, 10, 16, 5, 0.45);
        if (peak > 0.01) bar(x + clamp(peak, 0, 1) * w - 3, y - 1, 3, 12, 7, 0.45);
    };
    /** The boost: the target in red, this drive's best as a thin amber line. A pull's best is held on the centre screen only. */
    const boost = (x, y) => scale(3, x, y, 250, ['0', '14.5', '29'], 'psi', fr(b.actual, 0, PSI), 'turbo', 0, num(b.target) ? b.target / PSI : null, num(b.actual) ? b.actual.toFixed(1) : '- -', num(i.boostPeak) ? i.boostPeak / PSI : 0);
    if (page === 'boost') {
        const w = i.power || {}, most = Math.max(w.peakHp || 0, w.peakTq || 0, w.hp || 0, w.tq || 0), top = most > 790 ? 1200 : most > 550 ? 800 : 560;
        const two = (x, y, g) => { rbar(1, x, y, 250, fr(w.tq, 0, top), int(w.tq), 'lb-ft', fr(w.peakTq, 0, top)); rbar(2, x - (o.road ? 24 : 26), y + g, 250, fr(w.hp, 0, top), int(w.hp), 'hp', fr(w.peakHp, 0, top)); };
        // Road and Sport: torque and power, as BMW's page. Track: the boost and the intake air as well
        if (o.road) two(-170, -6, 58);
        else if (!o.track) two(-155, -34, 62); else { two(-150, -126, 64); boost(-150, 64); scale(4, -150, 150, 250, ['30', '90', '150'], '\u00b0F', fr(f2c(b.iat), 30, 150), 'air', 0.15, undefined, num(b.iat) ? int(f2c(b.iat)) : '- -'); }
    } else if (page === 'temps') {
        const y = i.flex === false ? [-32, 62] : [-72, 12, 96];
        boost(-140, y[0]); scale(4, -140, y[1], 250, ['150', '210', '270'], '\u00b0F', fr(f2c(t.coolant), 150, 270), 'cool', 0.17, undefined, num(t.coolant) ? int(f2c(t.coolant)) : '- -');
        // a flex fuel sensor's ethanol: dashes until the engine unit gives a reading
        if (y.length > 2) scale(5, -140, y[2], 250, ['0', '50', '100'], '%', fr(b.eth, 0, 100), 'E%', 0, undefined, num(b.eth) ? int(b.eth) : '- -');
    } else if (page === 'roll') {
        const a = i.roll.a, s = num(a.s) ? a.s.toFixed(2) : '0.00', v = num(t.speed) ? clamp((t.speed / KMH - 60) / 70, 0, 1) : 0;
        o.icon('i1', 'flag', X(-172), Y(-118), 1.2 * k); lab('l1', 'ROLL, 60-130 MPH', -135, -108, 33, 'left', W);
        val('v1', s, -190, -30, 80); lab('l2', 's', -190 + F.width(F.blk, s, 80) + 14, 10, 44);
        rbar(5, -190, 62, 330, a.state === 'run' ? v : num(a.s) ? 1 : 0, '', ''); if (num(a.best)) { lab('l3', 'Best ' + a.best.toFixed(2), 190, 74, 28); }
        scale(3, -150, 146, 250, ['0', '14.5', '29'], 'psi', fr(b.actual, 0, PSI), 'turbo', 0, num(b.target) ? b.target / PSI : null);
    } else if (page === 'music') {
        const z = o.road ? 1 : 1, cx = o.road ? 955 : 396, top = o.nav ? 234 : (o.road ? (i.menu ? 122 : 170) : 176), q = o.nav ? 0.85 : (o.road && i.menu ? 0.82 : z), px = (v) => cx + v * q, py = (v) => top + v * q, r = o.road || o.nav ? [px(-122), py(0), 244 * q, 244 * q] : [cx - 128, 163, 256, 256];
        if (m && m.title && i.cover) L.cover = { rect: r, u: { u_dim: o.dim } }; else L.pic = { rect: r, u: { u_dim: o.dim, u_page: [1], u_size: [244, 244] } };
        if (!m || !m.title) { o.text('l1', 'Nothing playing', px(0), py(291), 41 * q, W, { align: 'center' }); return; }
        o.text('l1', F.fit(F.bar, m.title, 44 * q, 470 * q), px(0), py(291), 44 * q, W, { align: 'center' }); o.text('l2', F.fit(F.bar, m.artist || '', 36 * q, 440 * q), px(0), py(334), 36 * q, SKY, { align: 'center' });
        if (m.total > 0) {
            const e = clamp(m.elapsed / m.total, 0, 1), w = o.road ? 500 : 410, x0 = -w / 2 - 5;
            o.text('l3', '- ' + mmss(Math.max(0, m.total - m.elapsed)), px(w / 2), py(378), 33 * q, SOFT, { align: 'right' });
            if (e > 0.008) o.bar('bars', px(x0), py(392), Math.max(4, w * e - 2) * q, 13 * q, 0.385, 5); if (e < 0.992) o.bar('bars', px(x0 + w * e + 4), py(396), (w * (1 - e) - 4) * q, 5 * q, 0.4, 1);
        }
    } else if (page === 'tires') {
        L.pic = { rect: [X(-62), Y(-134), 124 * k, 268 * k], u: { u_dim: o.dim, u_page: [3], u_size: [124, 268] } };
        const p = t.tyreP || {}, q = t.tyreT || {};
        [['FL', -1, -88], ['FR', 1, -88], ['RL', -1, 76], ['RR', 1, 76]].forEach((c, n) => {
            const x = c[1], y = c[2], al = x < 0 ? 'right' : 'left', ub = x < 0 ? 'left' : 'right', nx = 128 * x;
            val('v' + n, num(p[c[0]]) ? String(Math.round(p[c[0]] * 14.5038)) : DASH, nx, y - 17, 24, al); lab('l' + n, 'psi', 120 * x, y - 7, 27, ub);
            val('w' + n, num(q[c[0]]) ? int(f2c(q[c[0]])) : DASH, nx, y + 17, 24, al); lab('m' + n, '\u00b0F', 120 * x, y + 27, 27, ub);
            bar(x < 0 ? -190 : 130, y - 1.7, 60, 3.4, 14, 0); bar(x < 0 ? -128 : 68, y - 0.9, 60, 1.8, 13, 0);
        });
    } else if (page === 'g') {
        const g = gNow(t), mx = i.gMax || {};
        L.gm = { rect: [X(-172), Y(-156), 344 * k, 312 * k], u: { u_dim: o.dim, u_dot: gDot(g, t, 100 * k), u_z: [k], u_mode: [1], u_env: envOf(mx), u_one: [r1(100 * k)] } };
const e = 124 + (f.wide || 0);
        val('v0', gf(mx.up), 0, -150, 21, 'center'); val('v3', gf(mx.down), 0, 150, 21, 'center'); val('v1', gf(mx.left), -e, 0, 21, 'right'); val('v2', gf(mx.right), e, 0, 21); if (mx.kind === 'best') lab('l1', mx.title, 0, 187, 24, 'center', PALE); else lab('l1', mx.title || 'MAX G', -146, 181, 33, 'left', PALE);      // the long one goes under the number
    } else if (page === 'trip') {
        const z = o.road && !i.menu ? (o.nav ? TRIP_NAV : { x: 966, y: 374, k: 1.38 }) : f, tx = (v) => z.x + v * z.k, ty = (v) => z.y + v * z.k, q = z.k, e = o.road ? 1 : 1.2, bx = e > 1 ? -142 : -102, bw = e > 1 ? 288 : 220;
        // the period BC has chosen (trip.js): its name, its average, then the odometer and what was driven in it
        const p = i.trip || { title: 'since factory', l100: null, km: null, kmh: null, end: null }, mpg = num(p.l100) && p.l100 > 0 ? 235.2146 / p.l100 : null, full = clamp((mpg || 0) / 50, 0, 1);
        o.text('title', p.kind === 'individual' ? 'Individual values' : 'Values ' + p.title, tx(0), ty(e > 1 ? -169 : -172), 36 * e * q, SOFT, { align: 'center' });
        o.dig('v1', f1(mpg), tx(bx - 16), ty(-134), 20 * e * q, 'right'); o.bar('bars', tx(bx), ty(-140), bw * q, 11 * q, 0.36, 10); o.bar('bars', tx(bx), ty(-140), bw * full * q, 11 * q, 0.36, 1); o.text('l1', 'mpg', tx(bx + bw + 20), ty(-126 + (e > 1 ? 2 : 0)), 27 * e * q, LB);
        // factory: the pump and the odometer at which the tank is empty; the others BMW's  .->|  and the miles of the period, or its average speed
        const empty = p.kind === 'factory' || !p.kind, slow = !empty && !num(p.km) && num(p.kmh), unit = slow ? 'mph' : 'mi';
        const all = miles(t.odoKm), end = empty ? miles(p.end) : slow ? int(p.kmh / KMH) : num(p.km) ? (p.km / KMH).toFixed(1) : DASH, wa = F.width(F.blk, all, 17), we = F.width(F.blk, end, 17), wm = F.width(F.bar, 'mi', 26), wu = F.width(F.bar, unit, 26), wt = F.width(F.bar, 'Total', 27) + 10;
        let x = -(wt + wa + we + wm + wu + 14 + 22 + 58) / 2;
        const add = (n, s, w, dg) => { if (dg) o.dig(n, s, tx(x * e), ty(139), 17 * e * q); else o.text(n, s, tx(x * e), ty(148), (s === 'mi' || s === 'mph' ? 26 : 27) * e * q, LB); x += w; };
        add('l2', 'Total', wt); add('v2', all, wa + 7, true); add('l3', 'mi', wm + 22);
        if (empty) o.icon('ipump', 'pump', tx((x + 18) * e), ty(139), 0.68 * e * q);
        else if (slow) o.text('l5', 'avg', tx((x - 2) * e), ty(148), 26 * e * q, LB);
        else { o.bar('bars', tx(x * e), ty(137.2), 20 * e * q, 3.6 * q, 0, 1); [6, 4, 2].forEach((h, n) => o.bar('bars', tx((x + 17 + n * 4.5) * e), ty(139 - h), 4.6 * e * q, 2 * h * q, 0, 1)); o.bar('bars', tx((x + 33.5) * e), ty(130), 3.5 * q, 18 * q, 0, 1); }
        x += 58 - 6;
        add('v3', end, we + 7, true); add('l4', unit, wu);
    } else if (page === 'map') {
        if (!o.mapOn && !o.bmw) {
            if (o.road) return;     // Road without any map: its page without a widget
            lab('l1', i.mapText === 'Moving the map in' ? 'Moving the map in' : 'No map right now', 0, -10, 36, 'center', W);
            lab('l2', 'Start CarPlay, or BMW\'s Map view (see Details)', 0, 30, 27, 'center'); return;
        }
        const n = i.nav && i.nav.show;
        if (n) {        // the next turn, over the map
            const x = o.road ? 815 : o.bmw ? 830 : 250, y = o.bmw && o.road ? 152 : o.road ? 128 : 166;
            o.bar('bars', x, y, 290, 70, 0, 9, o.bmw ? 1 : 0.94);
            L.turn = { rect: [x + 14, y + 6, 58, 58], u: { u_dim: o.dim } };
            const d = String(n.dist || ''); if (d) { o.dig('v1', d.replace(/[^0-9.\/]/g, ''), x + 82, y + 22, 20); o.text('u1', n.unit || '', x + 90 + F.width(F.blk, d, 20), y + 32, 25, LB); } o.text('l1', F.fit(F.bar, String(n.road || '').toUpperCase(), 25, 196), x + 82, y + 60, 25, LB);
        }
    } else if (page === 'setup') {
        const lv = i.levels || {}, D3 = ['', 'COMFORT', 'SPORT', 'SPORT PLUS'];
        const skip = i.menu, rows = [['engine', 'engine', 3], ['dsc', 'gsa', 2], ['damper', 'chassis', 3], ['wheel', 'steering', 2], ['brake', 'brakes', 2]];      // 'dsc': the shift assistant's gauge stands in its place in the font
        rows.forEach((q, n) => {
            const y = o.road ? -128 + n * 64 : -112 + n * 58, v = lv[q[1]] >= 1 && lv[q[1]] <= q[2] ? lv[q[1]] : 0, w = q[2] * (o.road ? 92 : 106);
            if (!skip) o.icon('i' + n, q[0], X(-162), Y(y - 4), 1.1 * k); lab('l' + n, !v ? DASH : q[1] === 'gsa' ? ['', 'ON', 'OFF'][v] : v === 1 && n === 0 ? 'EFFICIENT' : D3[v], -110, y, 34, 'left', W);
            bar(-110, y + 9, w, 6, 5, 0.5, q[2] + Math.min(0.99, v / q[2]));
        });
    }
}

/**
 * The gear. The car's own when it sends one; a manual that does not gets an estimate from revs and speed, shown only
 * while they fit one of the six ratios within 6 %: with the clutch in, a dash.
 */
function gearText(t, mph, rpm) {
    if (t.now) return t.now;      // engine.js: the car's own, or worked out over time (gear.js)
    if (t.gear === -1 || t.stage === 'R') return 'R';
    if (num(t.gear) && t.gear >= 1) return String(t.gear);
    if (!(mph > 4) || !(rpm > 700)) return t.stage === 'P' ? 'P' : 'N';
    const r = rpm / (mph * FULL.rpmPerMph);
    let best = 0, d = 0.06;
    FULL.ratios.forEach((x, k) => { const e = Math.abs(r / x - 1); if (e < d) { d = e; best = k + 1; } });
    return best ? String(best) : '-';
}
module.exports = { build, join, HUD_PAGES, HUD_NAMES, PSI, pagesFor, PAGES, gearText, roadY, mY };
