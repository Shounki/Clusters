'use strict';
/**
 * center.js - the app on the centre screen, laid out after iDrive 8. Node 8.
 *
 * Home is a row of slanted tiles: pull it sideways, tap one to open it. Every tile opens a page of its own; the red arrow
 * and the house in the header lead back. Theme (in the header), Widgets and Symbols are pages too. Every control takes a tap and the iDrive
 * controller (the kit's targets). It shows the engine's values and only changes this app's own settings. There is no
 * control here for the music or CarPlay itself: no way to give them orders is known.
 */
const D = require('./draw');
const G = require('./kit/gauges');
const { SHOW_MS } = require('./volume');
const { setImage, setVideo } = require('./kit/record');
const Arrows = require('./rl_arrows');
const { turnText } = require('./hud_view');
const { PSI } = require('./view');
const Accent = require('./accent');
const Roll = require('./roll');
const { LiveMap } = require('./live_map');
const COVER_PX = require('./cover').SIZE;
const { X0, X1, Y0, Y1, LEAN, W, R, CY, GY, T, C, N, NW, NU, I, fit, tone, alpha, num, clamp, E, slab } = D;
const PW = 1600, PH = 520, KMH = 1.609344, RAIL = 12, LEFT = 26, DASH = '--';
const PAGES = ['home', 'theme', 'widgets', 'symbols', 'boxes'];
const WIDGETS = [['nav', 'Navigation'], ['setup', 'Setup'], ['media', 'Media'], ['tires', 'Tires'], ['engine', 'Engine'], ['power', 'Power'], ['car', 'My M4'], ['weather', 'Weather'], ['trip', 'Trip'], ['g', 'G-force'], ['roll', 'Roll timer'], ['clock', 'Clock'], ['temps', 'Temperatures']];
/** The home row: a tile's width, the gap to the next. */
const SHIFT = [-8, 3];      // the lyrics' timing, seconds: over CarPlay without a cable the sound comes seconds after the song's time
const FLAPS = ['AUTO', 'OPEN', 'CLOSED'];
const WIDE = { nav: 785, car: 713 }, TILE = 378, GAP = 182, SLOTS = 13, STRIPED = { setup: 1, tires: 1, engine: 1, power: 1, roll: 1 };
const wide = (w) => WIDE[w] || TILE;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** What the third tile at the bottom of the cluster can show, chosen for Road, Sport and Track apart. */
const TILES = [['valves', 'VALVES'], ['map', 'MHD MAP'], ['ethanol', 'ETHANOL'], ['gsa', 'REV MATCH'], ['none', 'EMPTY']];
const BOXES = [['oil', 'OIL TEMP'], ['map', 'MHD MAP'], ['intake', 'INTAKE'], ['coolant', 'COOLANT'], ['ethanol', 'ETHANOL'], ['tires', 'TIRES'], ['gsa', 'REV MATCH'], ['none', 'EMPTY']];
const LOOKS = [['m', 'M1 / M2'], ['mmode', 'M MODE BUTTON'], ['road', 'ROAD'], ['sport', 'SPORT'], ['track', 'TRACK']], NAMES = [['shounki', 'SHOUNKI'], ['bbc', 'BBC BUILT'], ['shergill', 'SHERGILL'], ['m', 'M'], ['m4', 'M4'], ['none', 'NONE']], FONTS = [['plain', 'STANDARD'], ['brush', 'BRUSH'], ['cut', 'SLICED']];
const COLORS = { kyalami: 'KYALAMI', silverstone: 'SILVERSTONE', yasmarina: 'YAS MARINA', black: 'BLACK', ice: 'ICE WHITE', fjord: 'FJORD', fiona: 'FIONA', tartufo: 'TARTUFO', mblue: 'BLUE / RED', amber: 'NIGHT AMBER' };
const ROWS = [['engine', 'Engine', 'engine', ['EFFICIENT', 'SPORT', 'SPORT PLUS']], ['dsc', 'Gear Shift Assistant', 'gsa', ['ON', 'OFF']], ['damper', 'Chassis', 'chassis', ['COMFORT', 'SPORT', 'SPORT PLUS']], ['wheel', 'Steering', 'steering', ['COMFORT', 'SPORT']], ['brake', 'Brake', 'brakes', ['COMFORT', 'SPORT']]];
const SAVED = { KOMFORT: 1, SPORT: 2, SPORT_PLUS: 3, ON: 1, OFF: 2 };
const BLUE = '#b9d4f7', SOFT = '#d6e8ff', PLATE = '#03184a', ICE = '#7fe0ff', GOLD = '#ffd76a', ROSE = '#ff8a94', GREEN = '#2fd27a';
const int = (v) => (num(v) ? String(Math.round(v)) : DASH), f1 = (v) => (num(v) ? v.toFixed(1) : DASH), f2 = (v) => (num(v) ? v.toFixed(2) : DASH), F = (c) => (num(c) ? c * 1.8 + 32 : null), mi = (km) => (num(km) ? km / KMH : null), mpg = (l) => (num(l) && l > 0 ? 235.2146 / l : null), psi = (b) => (num(b) ? b * 14.5038 : null);
const frac = (v, a, b) => (num(v) ? clamp((v - a) / (b - a), 0, 1) : null), mmss = (s) => Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2);
const COVER = 0x62626333, LIVE = 0x62626334, SIDE = 0x62626335, REAR = 0x62626336, SIDE_T = 0x62626337, REAR_T = 0x62626338, SPIN = 0x62626339, TURNS = 36, SIDE_AT = 15;
let shownCover = 0, frames = null;

/* ---- the tiles: their gradients, worked out once ---- */
const box0 = (w) => slab(0, 0, w, Y0, Y1), corner = (w, u, v) => [u * (w + LEAN), Y0 + v * (Y1 - Y0)];
const GRADS = {
    tile: [null, null, [[0, '#5c5682'], [0.12, '#53598a'], [0.3, '#45598c'], [0.55, '#355b92'], [0.8, '#255f99'], [1, '#2064a2']]],
    active: [[0, 0], [0, 1], [[0, '#0379ea'], [0.15, '#027aea'], [0.3, '#046fe3'], [0.5, '#0366d9'], [0.7, '#0a67cc'], [1, '#1461bf']]],
    nav: [[0, 0], [0, 1], [[0, '#27465f'], [1, '#1b3850']]],
};
const tiles = {};
/** A tile's two corners its gradient runs between; the plain tile's runs square to its leaning edges. */
function run(kind, w) { const g = GRADS[kind], H = Y1 - Y0, k = w * H / (H * H + LEAN * LEAN); return g[0] ? [corner(w, g[0][0], g[0][1]), corner(w, g[1][0], g[1][1])] : [[0, Y1], [H * k, Y1 + LEAN * k]]; }
function tileBands(kind, w) { const k = kind + w; if (!tiles[k]) { const g = run(kind, w); tiles[k] = D.bands(box0(w), g[0], g[1], GRADS[kind][2]); } return tiles[k]; }
/** What lies over a plain tile, thin sheets each: dark at the top and the bottom, red only in the lower left corner. */
const SHEETS = {};
function sheets(w) {
    if (SHEETS[w]) return SHEETS[w];
    const o = [], H = Y1 - Y0;
    for (let k = 1; k <= 11; k++) o.push([slab(0, 0, w, Y0, Y0 + 0.42 * H * k / 11), '#0a1626', 0.056]);
    for (let k = 1; k <= 14; k++) { const u = 0.62 * TILE * k / 14, y = Y1 - 0.44 * H * k / 14; o.push([[[0, Y1], [E(0, y), y], [E(0, y) + 1, y], [u, Y1]], '#a32c4b', 0.066]); }
    for (let k = 1; k <= 8; k++) o.push([slab(0, 0, w, Y1 - 0.3 * H * k / 8, Y1), '#0b1428', 0.048]);
    return SHEETS[w] = o;
}
const inside = (p, x, y) => { let s = 0; for (let k = 0; k < p.length; k++) { const a = p[k], b = p[(k + 1) % p.length], c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); if (Math.abs(c) < 1e-9) continue; if (s && c > 0 !== s > 0) return false; s = c; } return true; };
/** The colour of a tile, x px right of its lower left corner. */
function tileAt(kind, w, x, y) {
    const g = run(kind, w), a = g[0], b = g[1], dx = b[0] - a[0], dy = b[1] - a[1];
    let c = D.stopAt(GRADS[kind][2], ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy));
    if (kind === 'tile') sheets(w).forEach((q) => { if (inside(q[0], x, y)) c = D.mix(c, q[1], q[2]); });
    return c;
}
/** The floor's edge under the car: a light line with a fainter one beside it, x0..x1 from y0 to y1. */
const FLOOR = { tile: [[118, 296, 742, 452], [742, 306, 824, 324]], page: [[640, 268, 1588, 470], [1470, 330, 1588, 352]] };
function floorOn(kind, x, y, c) {
    FLOOR[kind].forEach((f) => { if (x < f[0] || x > f[2]) return; const m = (f[3] - f[1]) / (f[2] - f[0]), d = y - f[1] - (x - f[0]) * m, i = Math.min(1, (x - f[0]) / 160); if (Math.abs(d) < 1.5) c = D.mix(c, '#4fa6f5', 0.6 * i); else if (Math.abs(d - 6) < 1.3) c = D.mix(c, '#4fa6f5', 0.3 * i); });
    return c;
}
function floor(cv, kind, x) { FLOOR[kind].forEach((f) => { for (let k = 0; k < 4; k++) { const a = k * 40, b = k < 3 ? a + 40 : f[2] - f[0], m = (f[3] - f[1]) / (f[2] - f[0]), o = Math.min(1, (a + 20) / 160); if (b <= a) break; cv.line(x + f[0] + a, f[1] + a * m, x + f[0] + b, f[1] + b * m, 2.4, alpha(tone('#4fa6f5'), 0.6 * o)); cv.line(x + f[0] + a, f[1] + 6 + a * m, x + f[0] + b, f[1] + 6 + b * m, 1.8, alpha(tone('#4fa6f5'), 0.3 * o)); } }); }
const GAPS = [[0, '#1d283a'], [0.25, '#21364a'], [0.5, '#244257'], [0.75, '#243c50'], [1, '#162031']];
/** The lines in the gaps, traced from the original's own Home; x: from the lower left corner of the tile after the gap, y in its 427 px. */
const PATTERN = [
    [[[[18, 0], [58, 71], [-12, 183], [-25, 183]], 0], [[[58, 71], [132, 183], [147, 183]], 1], [[[-12, 183], [75, 318]], 0], [[[-65, 270], [-167, 427]], 0], [[[-185, 385], [-158, 427]], 0]],
    [[[[142, 0], [105, 59], [28, 183]], 0], [[[28, 183], [-50, 309], [-95, 309]], 1], [[[-50, 309], [-123, 427]], 2], [[[105, 59], [162, 146]], 0], [[[3, 142], [28, 183], [79, 272]], 0]],
    [[[[119, 16], [22, 180], [-11, 180]], 1], [[[-43, 228], [8, 307], [87, 307]], 0], [[[-125, 350], [-81, 425]], 0]],
].map((L) => L.map((q) => [q[0].map((p) => [p[0], Y0 + p[1] * (Y1 - Y0) / 427]), q[1]]));

/** Redline's arrows want a canvas; this is as much of one as they use. */
const pen = (cv) => ({ line: (a, b, c, d, w, k) => cv.line(a, b, c, d, w, k), circle: (x, y, r, k) => cv.circle(x, y, r, k), arc: (x, y, a, b, c, d, k) => cv.arc(x, y, a, b, c, d, k), fillRect: (x, y, w, h, k) => cv.fillRect(x, y, w, h, k),
    triangle: (p, k) => cv.quad([p[0], p[1], p[2], p[2]], k), text: (s, x, y, z, k, o) => cv.text(s, x, y, z, k, Object.assign({ literal: true }, o)), textWidth: (s, z, o) => cv.textWidth(s, z, Object.assign({ literal: true }, o)) });
const para = (x, y, w, h, k) => [[x + k, y], [x + w + k, y], [x + w, y + h], [x, y + h]];

class Center {
    constructor(ctx, eng) {
        this.ctx = ctx; this.eng = eng; this.page = 'home'; this.note = ''; this.noteAt = 0; this.n = 0; this.sx = 0; this.sTo = 0; this.sAt = 0; this.hot = ''; this.map = new LiveMap(ctx.log); this.wrap = eng ? eng.guard.guard : (n, f) => f; if (eng) eng.liveMap = this.map;
        this.pick = null; this.turn = null; this.spin = false; this.tab = 0; this.which = 'a'; this.runAt = null; this.sel = null; this.more = false; this.seen = {};
    }
    start() {
        this.loop = this.ctx.loop('MAIN', 15, () => this.wrap('page', () => this.draw())());
        this.kick = () => { this.n = 0; if (this.loop && this.loop.kick) this.loop.kick(); };
        const d = this.ctx.display;
        // the wheel menu needs the renderer's word that the car's own list can be held shut; the bench brings its own
        if (this.eng && !this.eng.wheel && d && d.wheel) this.eng.wheel = { hold: (on) => d.wheel(on), available: () => d.wheelAvailable() };
        if (this.ctx.onScroll) this.ctx.onScroll((v, how) => this.pull(v, how));
        if (this.ctx.onTab) this.ctx.onTab((k) => { if (k === 0) this.go('home'); else if (k === 1 && this.page === 'home') this.go('theme'); this.kick(); });
        if (this.eng) this.eng.on('status', () => { if (this.page === 'theme') this.kick(); });
        if (this.eng) this.eng.on('volume', this.wrap('volume', () => { this.kick(); clearTimeout(this.volTo); this.volTo = setTimeout(() => this.kick(), SHOW_MS + 40); if (this.volTo.unref) this.volTo.unref(); }));
        if (this.ctx.settings.onChange) this.ctx.settings.onChange(this.kick);
    }
    go(p) { this.page = p; this.spin = false; this.turn = null; this.more = false; this.snd = false; this.lyMenu = 0; if (p === 'widgets') this.pick = null; if (p !== 'roll') { this.tab = 0; this.runAt = null; } if (p === 'setup') this.sel = null; }
    get(k) { return this.ctx.settings.get(k); }
    /** The lyrics' timing: one for CarPlay, one for Bluetooth and anything else. */
    way() { const s = this.eng && this.eng.source; return s ? s.get() : null; }
    shiftKey() { return this.way() === 'carplay' ? 'lyricsShiftCar' : 'lyricsShift'; }
    shift() { return Number(this.get(this.shiftKey())) || 0; }
    set(k, v) { this.ctx.settings.set(k, v); }
    say(s) { if (s) { this.note = s; this.noteAt = Date.now(); } }
    press(cv, x, y, w, h, key, run, r) { cv.target(x, y, w, h, () => { this.wrap('button ' + key, run)(); this.kick(); }, key, r === undefined ? 4 : r); }

    /* ---- the row ---- */
    slots() { const a = []; for (let n = 1; n <= SLOTS; n++) { const s = this.get('w' + n), w = s === undefined ? WIDGETS[n - 1][0] : s; if (WIDGETS.some((q) => q[0] === w) && !a.some((q) => q.w === w)) a.push({ n, w }); } return a; }
    row() { let x = LEFT; const o = this.slots().map((q) => { const r = { w: q.w, x }; x += wide(q.w) + GAP; return r; }); o.push({ w: '+', x }); return o; }
    stops() { const r = this.row(), l = r[r.length - 1], max = Math.max(0, l.x + TILE + LEAN - 30 - this.right()); return r.map((q) => q.x - LEFT).filter((v) => v < max - 60).concat([max]); }
    /** Home fills a screen without the header by being drawn larger: how much, and where its right edge is then. */
    zoom() { return this.full ? this.full.tall / (Y1 - Y0) : 1; }
    right() { return X0 + (X1 - X0) / this.zoom(); }
    near(v, S) { return S.reduce((b, s, k) => (Math.abs(s - v) < Math.abs(S[b] - v) ? k : b), 0); }
    /** The row pulled by a finger (px) or turned by the controller ('step': tiles). False at its end. */
    pull(v, how) {
        if (this.page !== 'home') return false;
        if (how !== 'step') v /= this.zoom();
        const S = this.stops(), step = how === 'step', to = step ? S[clamp(this.near(this.sTo, S) + (v > 0 ? 1 : -1), 0, S.length - 1)] : clamp(this.sTo + v, 0, S[S.length - 1]), moved = to !== this.sTo;
        this.sTo = to; if (!step) { this.sx = to; this.sAt = Date.now(); }
        if (moved && this.kick) this.kick();
        return moved;
    }
    /** The row as a whole kept in the settings. */
    keep(list) { for (let n = 1; n <= SLOTS; n++) { const w = list[n - 1] || 'none'; if (this.get('w' + n) !== w) this.set('w' + n, w); } }

    draw() {
        const d = this.ctx.display;
        if (d && d.sheet && d.canSheet && d.canSheet()) return null;     // the kit's settings list is over the page
        const p = this.page, home = p === 'home', r = this.eng && this.eng.rolls.get(this.which, this.eng.now()), run = p === 'roll' && r && r.state === 'run';
        // the moving pages 15 times a second, the others 4
        const live = home || p === 'engine' || p === 'power' || p === 'g' || run || (p === 'nav' && this.map.on()) || this.spin || (this.eng && this.eng.volume && this.eng.volume.shown());
        if (this.n++ % (live ? 1 : p === 'lyrics' ? 2 : 4)) return null;
        if (d && d.gpu && d.gpu.dropVideo && !this.map.vid) d.gpu.dropVideo(LIVE);       // the map's page left a while ago
        if (this.spin && this.n % 2) this.turn = ((this.turn === null ? SIDE_AT : this.turn) + 1) % TURNS;
        const acc = Accent.get(this.eng ? this.eng.color() : this.get('color')); D.use(acc); this.light = acc.mode === 3;
        const page = this.ctx.canvas(PW, PH), cv = D.tinted(page), e = this.eng;
        const wants = p === 'engine' || p === 'power' || p === 'roll' || p === 'temps' || (home && this.row().some((q) => (q.w === 'engine' || q.w === 'power' || q.w === 'temps') && q.x - this.sx < X1 && q.x + TILE + LEAN - this.sx > RAIL));
        const i = e ? e.glance(wants) : null, st = e ? e.status() : null;
        // the header out of the way: the page has the whole height (kit/display.js place.hide)
        const pl = page.place && page.place.hide ? page.place : null; this.full = pl && pl.hide;
        D.more[0] = pl ? Y0 : 0; D.more[1] = pl ? pl.hide.tall - Y1 : 0;
        cv.clear('#04070c');
        if (d) d.scrollX = home && !!i;
        page.scroll = home && !!i;
        const show = i ? p : 'theme', head = show === 'setup' ? 'SETUP' + (this.sel ? ', M' + this.sel : '') : show === 'power' ? 'POWER' : show === 'symbols' ? 'SYMBOLS' : show === 'boxes' ? 'BOXES' : show === 'widgets' ? 'WIDGETS' : show === 'theme' ? 'THEME' : '';
        if (show === 'home' && pl) {
            const z = this.zoom(), s = pl.scale, k = s * z, ox = pl.ox + X0 * s - X0 * k, oy = pl.hide.edge - Y0 * k, was = page.textScale, from = page.targets.length;
            page.textScale = was * z; page.xf(k, ox, oy);
            this.homePage(cv, i);
            page.xf(); page.textScale = was;
            for (let n = from; n < page.targets.length; n++) { const q = page.targets[n]; q.x = (q.x * k + ox - pl.ox) / s; q.y = (q.y * k + oy - pl.oy) / s; q.w *= z; q.h *= z; }
        } else if (show === 'home') this.homePage(cv, i); else this[show + 'Page'](cv, i, st);
        const t = Object.assign({}, this.ctx.theme(), { sel: D.warm(tone(CY, true)), accent: D.warm(tone(CY, true)), selText: D.warm(tone(CY, true)), bg: '#04070c' }), car = i && i.t.outside;
        G.frame(page, t, ['\u0001' + D.ICONS.home].concat(head ? [head] : home ? ['Theme'] : []), head ? 1 : 0, [i && i.clock ? { text: i.clock, color: D.warm(W) } : null, num(car) ? { text: Math.round(F(car)) + '\u00b0F', color: D.warm(W) } : null, { text: st && st.showing ? st.look.toUpperCase() : 'BMW CLUSTER', color: st && st.showing ? D.warm(tone(CY, true)) : D.warm('#a9b4c2') }]);
        this.volumeBar(cv, e && e.volume ? e.volume.shown() : null);
        if (this.note && Date.now() - this.noteAt < 4000) { const nv = e && e.volume && e.volume.shown() ? -64 : 0, w = D.TW(cv, this.note, 25) + 70; cv.quad(para(800 - w / 2, 446 + nv, w, 50, 20), tone('#0a3f94')); T(cv, this.note, 810, 480 + nv, 25, W, 'middle'); }
        return this.ctx.ui.image('MAIN_GFX', page);
    }
    /** The volume for a moment after the knob is turned: BMW's own bar is under this page. */
    volumeBar(cv, v) {
        if (!v) return;
        const w = 560, h = 54, x = 800 - w / 2, y = 446, lean = 22, bx = x + 104, bw = w - 146, by = y + 22, f = v.muted ? 0 : Math.max(0, Math.min(1, (v.level || 0) / 100)), c = v.muted ? SOFT : W;
        cv.quad(para(x - 3, y - 3, w + 6, h + 6, lean), tone('#4fa8ee')); cv.quad(para(x, y, w, h, lean), tone('#0a2c66'));
        const sx = x + 48, sy = y + h / 2;
        cv.quad([[sx - 12, sy - 6], [sx - 4, sy - 6], [sx - 4, sy + 6], [sx - 12, sy + 6]], c); cv.quad([[sx - 5, sy - 6], [sx + 5, sy - 14], [sx + 5, sy + 14], [sx - 5, sy + 6]], c);
        if (v.muted) { cv.line(sx + 12, sy - 7, sx + 26, sy + 7, 3, tone(R)); cv.line(sx + 26, sy - 7, sx + 12, sy + 7, 3, tone(R)); T(cv, 'Muted', bx + 14, sy + 10, 28, W, 'start', 500); return; }
        [8, 14, 20].forEach((r) => { const p = []; for (let a = -8; a <= 8; a++) p.push([sx + 5 + r * Math.cos(a * Math.PI / 32), sy + r * Math.sin(a * Math.PI / 32)]); cv.polyline(p, 2.6, c); });
        cv.quad(para(bx, by, bw, 10, 5), tone('#4a6a9c')); if (f > 0) cv.quad(para(bx, by, Math.max(6, bw * f), 10, 5), tone(R)); cv.quad(para(bx + bw * f - 3, by - 5, 7, 20, 9), W);
    }
    /** An opened page: its background and the way back. */
    open(cv, back, to) { D.back(cv, back); cv.polyline([[110, 262], [99, 276], [110, 290]], 4.5, tone(R)); this.press(cv, 60, 226, 90, 100, 'back', () => this.go(to || 'home'), 10); }
    plate(cv, x, y, w, h, o) { cv.fillRect(x, y, w, h, alpha(tone(PLATE), o)); }
    /** The words on the left of an opened page. */
    words(cv, src, title, sub) { T(cv, src, 290, 140, 25, W, 'start', 600); T(cv, fit(cv, title, 50, 690, 400), 290, 196, 50, W, 'start', 400); if (sub) T(cv, fit(cv, sub, 37, 660, 400), 290, 246, 37, '#eaf3ff', 'start', 400); }
    fact(cv, x, y, l, v, u) { T(cv, l, x, y, 28, SOFT, 'start', 400); const w = N(cv, v, x, y + 21, 30); T(cv, u, x + w + 10, y + 49, 29); }
    facts(cv, list) { list.forEach((q, j) => { if (!q) return; const x = 290 + (j % 3) * 212, y = 316 + Math.floor(j / 3) * 98; T(cv, q[0], x, y, 27, SOFT, 'start', 400); const w = N(cv, q[1], x, y + 21, 25); T(cv, q[2], x + w + 9, y + 45, 26); }); }

    rail(cv) {
        cv.fillRect(0, 0, RAIL, PH, '#04070c');
    }

    /* ---- Home ---- */
    homePage(cv, i) {
        const X1 = this.right(), S = this.row(), stops = this.stops(), max = stops[stops.length - 1];
        this.sTo = clamp(this.sTo, 0, max);
        if (Date.now() - this.sAt > 220) { this.sTo = stops[this.near(this.sTo, stops)]; this.sx += (this.sTo - this.sx) * 0.45; if (Math.abs(this.sTo - this.sx) < 2) this.sx = this.sTo; }
        const still = this.sx === this.sTo, on = S.filter((q) => q.x - this.sx < X1 && q.x + wide(q.w) + LEAN - this.sx > RAIL), hot = on.some((q) => q.w === this.hot) ? this.hot : on.length ? (on.find((q) => q.x - this.sx > RAIL - 40) || on[0]).w : '';
        // the phone's live map in its tile: pictures are square, so it comes first and the gaps go over its corners
        const nav = on.find((q) => q.w === 'nav');
        if (nav) this.map.ask(Date.now()); if (this.eng) this.eng.mapAskedAt = this.eng.now();
        const live = !!nav && still && this.map.on();
        if (live) {
            const x = nav.x - this.sx, w = WIDE.nav, l = Math.max(RAIL, x), r = Math.min(X1, x + w + LEAN);
            this.mapImage(cv, l, Y0, r - l, Y1 - Y0);
            const side = (p) => { const q = D.half(D.half(p, 1, 0, RAIL), -1, 0, -X1); if (q.length > 2) D.lay(cv, D.bands(q, [0, Y0], [0, Y1], GAPS)); };
            side([[Math.min(RAIL, x), Y0], [E(x, Y0), Y0], [x, Y1], [Math.min(RAIL, x), Y1]]); side([[E(x, Y0) + w, Y0], [X1 + LEAN, Y0], [X1 + LEAN, Y1], [x + w, Y1]]);
        } else cv.gradientRect(RAIL, Y0, X1 - RAIL, Y1 - Y0, GAPS.map((g) => [g[0], tone(g[1])]));
        const ends = S.map((q) => q.x).concat([S[S.length - 1].x + TILE + GAP]), pc = [alpha(tone('#5a93a6'), 0.5), alpha(tone('#d0607e'), 0.8), alpha(tone('#a08a9c'), 0.6)];
        ends.forEach((x, k) => { const dx = x - this.sx; if (dx > RAIL - 180 && dx < X1 + 120) PATTERN[k % 3].forEach((q) => cv.polyline(q[0].map((p) => [p[0] + dx, p[1]]), 1.8, pc[q[1]])); });
        // the one in use last, over the others
        on.slice().sort((a, b) => (a.w === hot ? 1 : 0) - (b.w === hot ? 1 : 0)).forEach((q) => this.tile(cv, i, q, q.w === hot, live && q === nav, still));
        if (!this.full) cv.fillRect(X1, Y0, PW - X1, Y1 - Y0, '#04070c');
        this.rail(cv);
        if (max > 0 && this.sTo > 2) cv.polyline([[24, 262], [33, 276], [24, 290]], 4, tone(R));
    }
    tile(cv, i, q, on, live, still) {
        const w = wide(q.w), x = q.x - this.sx, nav = q.w === 'nav', kind = on && !nav ? 'active' : nav ? 'nav' : 'tile', side = on ? 26 : 0, p = (a, b, c) => cv.quad(slab(x, a, b, Y0, Y1), c);
        [14, 28, 42].forEach((d) => p(w + side, w + side + d, alpha('#04090c', 0.2))); p(-26, 0, alpha('#04090c', 0.22));
        if (!live) D.lay(cv, tileBands(kind, w), x);
        if (!nav && !on) sheets(w).forEach((q) => cv.quad(q[0].map((c) => [c[0] + x, c[1]]), alpha(tone(q[1]), q[2])));
        if (STRIPED[q.w] && !on) { D.fade(cv, x, w - 194, w - 128, Y0, 290, '#3577c8', 0.8, 12); D.fade(cv, x, w - 128, w - 64, Y0, 290, '#22478a', 0.85, 12); D.fade(cv, x, w - 64, w, Y0, 290, '#a83a5e', 0.95, 12); }
        if (!nav && !on) {
            const c = tone('#a9c8ec'), y = (v) => Y0 + v * (Y1 - Y0) / 427;
            cv.polyline([[x + 70, y(300)], [x + 146, Y1], [x + 212, y(311)], [E(x, y(311)) + w, y(311)]], 1.5, alpha(c, 0.2)); cv.line(x + 398, Y0, x + 340, y(104), 1.5, alpha(c, 0.2));
        }
        if (on) { cv.line(E(x, Y0), Y0, x, Y1, 2.5, alpha(tone('#6fdcff'), 0.9)); p(w + 9, w + 29, tone('#3fb4ee')); p(w + 14, w + 24, tone('#66d4fb')); p(w + 17, w + 21, tone('#7fe3ff')); }
        const o = { x, w, on, l: (y) => E(x, y), cx: (y) => E(x, y) + w / 2 };
        if (q.w === '+') { const c = o.cx(276); cv.fillRect(c - 80, 266, 160, 20, W); cv.fillRect(c - 10, 196, 20, 160, W); } else this['w_' + q.w](cv, i, o, live);
        if (!nav) {
            T(cv, q.w === '+' ? 'Add widget' : WIDGETS.find((v) => v[0] === q.w)[1].toUpperCase(), E(x, 412) - 44, 424, 38);
            if (q.w !== '+') T(cv, fit(cv, this.sub(q.w, i), 26, 330), E(x, 412) - 44, 458, 26, on ? '#86dcfa' : CY); const two = this.sub2(q.w, i); if (two) T(cv, fit(cv, two, 26, 330), E(x, 412) - 44, 489, 26, on ? '#86dcfa' : CY);
        }
        if (still) this.press(cv, Math.max(RAIL + 4, x + LEAN / 2), Y0 + 4, Math.min(this.right() - 6, x + LEAN / 2 + w) - Math.max(RAIL + 4, x + LEAN / 2), Y1 - Y0 - 8, 'tile ' + q.w, () => { if (q.w !== '+') this.hot = q.w; this.go(q.w === '+' ? 'widgets' : q.w); }, 0);
    }
    wx() { return this.eng && this.eng.weather && this.get('weather') !== false ? this.eng.weather.get(Date.now()) : null; }
    /** A tile's third line, as BMW's weather and media have it. */
    sub2(w, i) { const x = w === 'weather' ? this.wx() : null; return x ? String(x.now.text || '').toUpperCase() : w === 'media' && i.media && i.media.title ? i.media.artist || '' : ''; }
    sub(w, i) {
        const x = w === 'weather' ? this.wx() : null, b = i.roll.a.best;
        switch (w) {
            case 'media': return i.media && i.media.title ? i.media.title : 'Nothing playing';
            case 'car': return this.messages(i);
            case 'weather': return x ? x.name : 'Temperature outside';
            case 'trip': return 'Since start';
            case 'g': return 'Peak ' + f2(i.gPeak) + ' g';
            case 'roll': return b ? 'Best ' + b.toFixed(2) + ' s' : 'No run yet';
            case 'engine': { const q = i.mhd || {}, m = (q.maps || [])[q.map]; return q.single ? 'One map' : num(q.map) ? 'Map ' + (q.map + 1) + (m ? ', ' + m.fuel : '') : 'Map not read yet'; }
            case 'power': { const p = i.power || {}; return p.peakHp > 0 && this.get('homePeak') !== false ? 'Peak ' + int(p.peakHp) + ' hp, ' + int(p.peakTq) + ' lb-ft' : 'INFO'; }
            case 'clock': return DAYS[new Date().getDay()];
            default: return 'INFO';
        }
    }
    messages(i) { const n = i.messages; return !num(n) ? 'Messages not known yet' : n ? n + (n > 1 ? ' messages' : ' message') : 'No messages'; }
    w_setup(cv, i, b) {
        const x = b.x + 252, L = i.levels || {};
        ROWS.forEach((q, k) => { const n = Math.min(L[q[2]] || 0, q[3].length); D.setrow(cv, x, 126 + k * 56, q[0], n ? q[3][n - 1] : DASH, n, q[3].length, 1); });
    }
    /** The song's cover at x, y; the theme's two colours without one. */
    cover(cv, i, x, y, s, edge) {
        const c = this.eng && this.eng.cover, q = (a) => a.map((p) => [x + p[0] * s, y + p[1] * s]);
        if (i.cover && c && c.img) { if (shownCover !== c.id) { shownCover = c.id; setImage(COVER, COVER_PX, COVER_PX, new Uint8Array(c.img)); } cv.image(COVER, x, y, s, s); } else { cv.fillRect(x, y, s, s, tone('#16345e')); cv.quad(q([[0, 1], [0.54, 0], [1, 0], [1, 0.3]]), tone('#3fa0ff')); cv.quad(q([[0.35, 1], [1, 0.43], [1, 1], [0.35, 1]]), tone(R)); }
        cv.polyline([[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]], 2.2, tone(edge));
    }
    w_media(cv, i, b) {
        const l = this.line(cv, i);
        if (!l) { this.cover(cv, i, b.x + 286, 72, 254, '#8db4e2'); return; }
        // with words: the cover smaller, the line sung under it and the next one dim, all on one upright middle, which the leaning tile leaves room for
        const c = b.cx(236), n = l.now ? this.rows(cv, l.now, 30, 290, 600) : ['...'], y = 262;
        this.cover(cv, i, c - 78, 62, 156, '#8db4e2');
        n.forEach((t, k) => T(cv, t, c, y + k * 33, 30, W, 'middle', 600)); if (l.next) this.rows(cv, l.next, 24, 246, 500).forEach((t, k) => T(cv, t, c, y + n.length * 33 + 6 + k * 27, 24, alpha('#d6e8ff', 0.7), 'middle', 500));
    }
    tireText(i) { const p = i.t.tyreP || {}, t = i.t.tyreT || {}, o = {}; ['FL', 'FR', 'RL', 'RR'].forEach((k) => { const g = this.goal(i, k), v = psi(p[k]); o[k] = [int(v), num(t[k]) ? int(F(t[k])) : DASH, num(g) && num(v) && Math.round(v) < g - 2 ? '#ff5566' : '#e3ef3a']; }); return o; }
    goal(i, k) { const g = i.t.tyreGoal && psi(i.t.tyreGoal[k]); return num(g) && g > 10 ? Math.round(g) : null; }
    w_tires(cv, i, b) { D.tires(cv, b.x + 338, 206, 1.24, this.tireText(i), { top: 113, low: 299, n: 130, u: 114, h: 26, up: 19, t: 7, f: 26, l: 66, lw: 3.6, c: 78 }); }
    /** The tune: MHD's map and the exhaust valves (mhd.js), and the fuel's ethanol. */
    w_engine(cv, i, b) {
        const q = i.mhd || {}, x0 = b.cx(150) - 144; if (this.eng && this.eng.mhd) this.eng.mhd.want(false);
        T(cv, 'Map', b.cx(92) - 142, 100, 27, SOFT); [0, 1, 2, 3].forEach((k) => { const on = q.map === k, x = x0 + k * 72; cv.quad(para(x, 114, 64, 78, 30), tone(on ? '#f4f8ff' : '#0f2c60')); N(cv, String(k + 1), x + 47, 135, 36, 'middle', tone(on ? '#0b3f94' : '#7f9cc8')); });
        T(cv, 'Exhaust valves', b.cx(232) - 142, 240, 27, SOFT); [0, 1].forEach((k) => this.tip(cv, b.cx(286) - 106 + k * 66, 286, 27, q.flap)); C(cv, FLAPS[q.flap] || DASH, b.cx(286) + 2, 298, 36);
        const y = 356; T(cv, 'Ethanol', b.cx(y) - 142, y, 27, SOFT); const w = N(cv, int(i.boost.eth), b.cx(y) - 20, y - 23, 30); T(cv, '%', b.cx(y) - 12 + w, y, 27);
    }
    /** A tailpipe with its valve: 1 open, 2 closed, 0 left to the car (half way), else not known. */
    tip(cv, x, y, r, f) {
        const ring = (q, w, c) => { const p = []; for (let a = 0; a <= 28; a++) p.push([x + q * Math.cos(a * Math.PI / 14), y + q * Math.sin(a * Math.PI / 14)]); cv.polyline(p, w, c); };
        const disc = (k, c) => { for (let a = -r * 0.8; a < r * 0.8; a += 2) { const h = Math.sqrt(Math.max(0, r * r * 0.64 - a * a)) * k; cv.fillRect(x + a, y - h, 2.4, h * 2, c); } };
        disc(1.0, tone('#04102a')); if (f === 0 || f === 1 || f === 2) disc([0.45, 0.1, 1][f], tone(f === 1 ? '#7fe3ff' : f === 2 ? '#8fa3c4' : '#5f86bd'));
        ring(r, r * 0.17, W); ring(r * 0.84, 1.6, tone('#5f7eaf')); cv.line(x - r * 0.8, y, x + r * 0.8, y, Math.max(2, r * 0.07), tone('#dbe8fb'));
    }
    top(i) { const p = i.power || {}; return Math.max(p.peakHp || 0, p.peakTq || 0) > 590 ? 900 : 600; }
    w_power(cv, i, b) {
        const p = i.power || {}, m = this.top(i) - 160, z = 0.98;
        D.redbar(cv, b.cx(120) - 20 - 120 * z, 124, 180, frac(p.tq, 0, m), int(p.tq), 'lb-ft', z); D.redbar(cv, b.cx(190) - 20 - 120 * z, 188, 180, frac(p.hp, 0, m), int(p.hp), 'hp', z);
        D.scale(cv, b.cx(280) + 6 - 110 * 0.92, 286, 220, ['0', '14.5', String(PSI)], 'psi', frac(i.boost.actual, 0, PSI), 'turbo', 0, 0.92);
    }
    /** The still car on its tile. */
    w_car(cv, i, b) {
        const p = D.shine('sideTile', 0.95), kind = b.on ? 'active' : 'tile', dx = 280, dy = 154;
        floor(cv, 'tile', b.x);
        D.onto(SIDE_T, p, kind, (x, y) => floorOn('tile', x + dx, y + dy, tileAt(kind, b.w, x + dx, y + dy))); cv.image(SIDE_T, b.x + dx, dy, p.lw, p.lh);
    }
    w_trip(cv, i, b) {
        const v = mpg(i.t.consumption), x = b.cx(140), q = (a, c, k) => cv.quad([[x + a, 133], [x + c, 133], [x + c - 4, 143], [x + a - 4, 143]], k), h = b.cx(100), w = D.TW(cv, 'Values ', 27) + D.TW(cv, 'since start', 27, 600), kind = b.on ? 'active' : 'tile';
        T(cv, 'Values ', h - w / 2, 100, 27); T(cv, 'since start', h - w / 2 + D.TW(cv, 'Values ', 27), 100, 27, W, 'start', 600);
        N(cv, f1(v), x - 96, 128, 20, 'end'); q(-80, 76, GY); if (num(v)) q(-80, -80 + 156 * clamp(v / 40, 0, 1), W); T(cv, 'mpg', x + 88, 147, 24);
        const p = D.picture('rearTile'), dx = LEAN * (Y1 - 240) / (Y1 - Y0) + b.w / 2 - 118; D.onto(REAR_T, p, kind, (a, c) => tileAt(kind, b.w, a + dx, c + 158)); cv.image(REAR_T, b.x + dx, 158, p.lw, p.lh);
    }
    dot(i) { const a = i.t.gLat, c = i.t.gLong; if (!num(a) || !num(c)) return null; const g = Math.sqrt(a * a + c * c), k = g > 1 ? 1 / g : 1; return [a * k, c * k]; }
    w_g(cv, i, b) { D.gmeter(cv, b.cx(210), 204, 0.78, this.dot(i), i.gMax || {}); }
    w_roll(cv, i, b) {
        const a = i.roll.a, q = i.roll.b, big = (y, r, h) => { const s = num(r.s) && r.state !== 'armed' ? r.s.toFixed(2) : null; if (s) { const w = N(cv, s, b.l(y) + 34, y - h / 2 + 15, h); T(cv, 's', b.l(y) + 46 + w, y + h / 2 + 15, h * 0.62); } else C(cv, 'ARMED', b.l(y + 38) + 40, y + 32, 40, '#ff5566'); };
        T(cv, '60 to 130 mph', b.l(110) + 34, 114, 27); big(190, a, 58); T(cv, '100 to 150 mph', b.l(262) + 40, 270, 27); big(300, q, 34);
    }
    w_weather(cv, i, b) {
        const x = this.wx(), t = num(i.t.outside) ? F(i.t.outside) : x ? x.now.t : null, c = b.x + 338, w = NW(cv, int(t), 122), rain = x && x.hours[0] ? x.hours[0].rain : null;
        if (x) { D.wx(cv, x.now.pic === 'cloud' ? 'two' : x.now.pic, b.x + 392, 254, x.now.pic === 'cloud' ? 2.9 : 2.5); if (num(rain)) { I(cv, 'umb', b.x + 46, 350, 0.85); T(cv, rain + ' %', b.x + 74, 360, 26); } }
        N(cv, int(t), c, 68, 122, 'middle'); T(cv, '\u00b0F', c + w / 2 + 12, 108, 54, W, 'start', 500);
    }
    w_clock(cv, i, b) {
        const d = new Date(), t = this.time(i), x = b.cx(130) - 52;
        N(cv, String(d.getDate()), x, 76, 104, 'middle', '#4fa3dc'); T(cv, MONTHS[d.getMonth()], b.cx(130) + 80, 102, 29, W, 'start', 400); N(cv, String(d.getFullYear()), b.cx(130) + 80, 122, 21);
        const w = NW(cv, t[0], 44); N(cv, t[0], b.cx(290) - 14, 262, 44, 'middle'); T(cv, t[1], b.cx(290) - 4 + w / 2, 306, 28);
    }
    time(i) { const m = /^([0-9:]+) (AM|PM)$/.exec(i.clock || ''); return m ? [m[1], m[2].toLowerCase()] : [DASH, '']; }
    /** The phone's map at x, y, w x h, smoothed up from a part of the size. */
    mapImage(cv, x, y, w, h) {
        // the renderer takes it as a video and does the colours itself: smooth, and next to no work here. Else as pictures
        const d = this.ctx.display, g = d && d.gpu, v = g && g.canVideo && g.canVideo() ? this.map.video(Math.round(w), Math.round(h)) : null;
        if (v) { const k = Math.max(w / v.w, h / v.h), vw = v.w * k, vh = v.h * k; setVideo(LIVE, v.path); cv.image(LIVE, x + (w - vw) / 2, y + (h - vh) / 2, vw, vh); return; }
        this.map.shape = null;
        const k = w > 1100 ? Math.min(0.865, 480 / h) : 0.75, px = this.map.draw(Math.round(w * k), Math.round(h * k)); if (px) setImage(LIVE, Math.round(w * k), Math.round(h * k), px); cv.image(LIVE, x, y, w, h);
    }
    /** The next turn: its arrow, how far, onto which street. */
    turnBox(cv, m, x, y, w) {
        if (!m) return;
        const t = turnText(m), d = /^([0-9.,]+) ?(.*)$/.exec(t.dist || '');
        cv.fillRect(x, y, 78, 78, tone('#7d9cc4')); cv.fillRect(x + 78, y, w, 78, tone('#12366a'));
        Arrows.drawArrow(pen(cv), m, x + 39, y + 39, 0.95, [255, 255, 255, 255], [190, 208, 232, 255]);
        if (d) { const a = N(cv, d[1], x + 94, y + 15, 22); T(cv, d[2], x + 102 + a, y + 36, 27); } else T(cv, t.dist, x + 94, y + 36, 27);
        T(cv, fit(cv, t.road, 27, w - 26), x + 94, y + 66, 27);
    }
    /** Coolant, oil and intake: the number large, a slim scale under it. */
    w_temps(cv, i, b) {
        [['cool', 'Coolant', F(i.t.coolant), 150, 270], ['oil', 'Oil', F(i.t.oil), 120, 300], ['air', 'Intake', F(i.boost.iat), 30, 150]].forEach((q, k) => {
            const y = 96 + k * 86, x = b.cx(y + 16) - 96, w = 236, f = frac(q[2], q[3], q[4]), p = (a, c, k0, k1, col) => cv.quad([[x + a + 5, k0], [x + c + 5, k0], [x + c, k1], [x + a, k1]], tone(col));
            I(cv, q[0], x - 40, y + 2, 0.95); T(cv, q[1], x + 4, y + 7, 27, SOFT); const u = D.TW(cv, '\u00b0F', 25); T(cv, '\u00b0F', x + w + 3, y + 7, 25, W, 'end'); N(cv, int(q[2]), x + w - u - 6, y - 21, 28, 'end');
            for (let n = 0; n < 4; n++) { const a = w * n / 4, c = w * (n + 1) / 4 - 4; p(a, c, y + 20, y + 28, GY); if (f !== null && f * w > a) p(a, Math.min(c, f * w), y + 20, y + 28, W); }
            cv.fillRect(x - 1, y + 32, w * 0.84, 3, W); cv.fillRect(x + w * 0.84 + 4, y + 32, w * 0.16 - 4, 3.4, tone(R));
        });
    }
    tempsPage(cv, i) {
        const oil = F(i.t.oil), cool = F(i.t.coolant), iat = F(i.boost.iat), hot = (num(oil) && oil > 275) || (num(cool) && cool > 250), cold = num(oil) && oil < 160, x0 = 290, x1 = 850;
        this.open(cv, 'stripes'); this.words(cv, 'Temperatures', hot ? 'Running hot' : cold ? 'Still warming up' : num(oil) ? 'Up to temperature' : 'No values yet', cold ? 'Easy on the revs until 160 \u00b0F oil' : 'Oil and coolant in their range');
        const L = this.eng ? this.eng.tLog : [], now = this.eng ? this.eng.now() : 0, Y = (v) => 484 - clamp((v - 30) / 220, 0, 1) * 142, X = (at) => x1 - (now - at) / 600000 * (x1 - x0);
        this.plate(cv, 272, 332, 596, 162, 0.5); [70, 140, 210].forEach((v) => { cv.line(x0, Y(v), x1, Y(v), 1.3, alpha(tone('#8fc4ee'), 0.3)); T(cv, String(v), x0 + 2, Y(v) - 4, 18, BLUE, 'start', 400); });
        [['Coolant', ICE, 290], ['Oil', '#ff5566', 430], ['Intake', GOLD, 520]].forEach((q, k) => { cv.line(q[2], 308, q[2] + 26, 308, 5, q[1]); T(cv, q[0], q[2] + 36, 317, 25); { const P = L.filter((r) => num(r[k + 1])).map((r) => [Math.max(x0, X(r[0])), Y(r[k + 1])]); if (P.length > 1) cv.polyline(P, 3.5, q[1]); } });
        T(cv, 'Last 10 min', 866, 317, 24, BLUE, 'end', 400);
        this.plate(cv, 1010, 58, 560, 442, 0.5);
        [['cool', 'Coolant', cool, ['150', '210', '270']], ['oil', 'Oil', oil, ['120', '210', '300']], ['air', 'Intake', iat, ['30', '90', '150']]].forEach((q, k) => { const y = 74 + k * 146; T(cv, q[1], 1118, y + 34, 31, SOFT, 'start', 400); const u = D.TW(cv, '\u00b0F', 31); T(cv, '\u00b0F', 1478, y + 34, 31, W, 'end'); N(cv, int(q[2]), 1478 - u - 10, y - 4, 38, 'end'); D.scale(cv, 1118, y + 82, 360, q[3], '\u00b0F', frac(q[2], Number(q[3][0]), Number(q[3][2])), q[0], 0.15, 1); });
    }
    w_nav(cv, i, b, live) {
        const m = i.nav.show, x = b.x;
        if (!live) {
            const c = [tone('#3a5c78'), tone('#4c7090')];
            [[[60, 420], [420, 392], [640, 380]], [[210, 230], [520, 196], [820, 170]], [[430, 470], [470, 300], [540, 80]]].forEach((l) => cv.polyline(l.map((p) => [x + p[0], p[1]]), 7, c[1]));
            [[[330, 120], [880, 90]], [[620, 470], [660, 230], [700, 60]], [[150, 330], [700, 300]]].forEach((l) => cv.polyline(l.map((p) => [x + p[0], p[1]]), 4, c[0]));
            I(cv, 'nav', x + 494, 262, 1.7, m ? R : '#9fb6cc');
            if (!m) T(cv, i.nav.routing ? 'Waiting for the next turn' : 'No route running', x + 494, 352, 33, W, 'middle');
        }
        if (!m) return;
        const r = turnText(m).road, w = clamp(r ? D.TW(cv, r, 27) + 34 : 150, 150, 330);
        this.turnBox(cv, m, x + 112, 58, w);
        if (r) { const s = fit(cv, r, 33, 420), k = D.TW(cv, s, 33) + 26; cv.fillRect(x + 494 - k / 2, 390, k, 54, alpha(tone('#0f2c4e'), 0.95)); T(cv, s, x + 494, 427, 33, W, 'middle'); }
    }

    /* ---- Widgets: which ones, in what order ---- */
    widgetsPage(cv) {
        const list = this.slots().map((q) => q.w), at = list.indexOf(this.pick);
        this.open(cv, 'blue'); T(cv, 'Tap one to add it, or one with a number to move or remove it.', 172, 84, 27);
        WIDGETS.forEach((q, k) => {
            const x = 172 + (k % 5) * 280, y = 104 + Math.floor(k / 5) * 98, n = list.indexOf(q[0]), sel = q[0] === this.pick;
            this.plain(cv, x, y, 270, 84, sel, n >= 0);
            T(cv, q[1], x + 26, y + 51, 25); if (n >= 0) N(cv, String(n + 1), x + 248, y + 32, 22, 'end', sel ? W : '#8fd0ff');
            this.press(cv, x, y, 270, 84, 'widget ' + q[0], () => { if (n < 0) this.keep(list.concat([q[0]])); this.pick = sel ? null : q[0]; });
        });
        const move = (d) => () => { const l = list.slice(), o = l[at + d]; l[at + d] = l[at]; l[at] = o; this.keep(l); };
        if (at > 0) this.button(cv, 172, 412, 200, 52, 'MOVE LEFT', 0, 'left', move(-1));
        if (at >= 0 && at < list.length - 1) this.button(cv, 392, 412, 200, 52, 'MOVE RIGHT', 0, 'right', move(1));
        if (at >= 0 && list.length > 1) this.button(cv, 612, 412, 180, 52, 'REMOVE', 0, 'remove', () => { this.keep(list.filter((q) => q !== this.pick)); this.pick = null; });
        this.button(cv, 1372, 412, 180, 52, 'DONE', 1, 'done', () => this.go('home'));
    }
    plain(cv, x, y, w, h, on, half) { cv.quad([[x + 16, y], [x + w, y], [x + w - 16, y + h], [x, y + h]], tone(on ? '#2477dc' : half ? '#12458f' : '#0f2c60')); if (on) { cv.line(x + 16, y, x + w, y, 3, tone('#7fe3ff')); cv.line(x, y + h, x + w - 16, y + h, 3, tone('#7fe3ff')); } }
    button(cv, x, y, w, h, s, on, key, run, z) { this.plain(cv, x, y, w, h, on); C(cv, s, x + w / 2, y + h / 2 + 10, z || 27, W, 'middle'); this.press(cv, x, y, w, h, key, run); }

    /* ---- Media, Navigation ---- */
    /** As BMW's: the page takes the cover's own colour, strongest at the top right of the first edge. */
    glow(cv, i) {
        const c = this.eng && this.eng.cover;
        if (!i.cover || !c || !c.img) return;
        if (this.glowId !== c.id) {
            this.glowId = c.id; let r = 0, g = 0, b = 0, n = 0;
            for (let k = 0; k < c.img.length; k += 28) { const q = [c.img[k], c.img[k + 1], c.img[k + 2]], hi = Math.max(q[0], q[1], q[2]), v = (hi - Math.min(q[0], q[1], q[2])) * hi / 255 + hi * 0.06; r += q[0] * v; g += q[1] * v; b += q[2] * v; n += v; }
            const z = n ? Math.min(2, 190 / Math.max(1, Math.max(r, g, b) / n)) / n : 0; this.glowC = z ? '#' + [r, g, b].map((v) => ('0' + Math.round(Math.min(255, v * z)).toString(16)).slice(-2)).join('') : '';
        }
        if (!this.glowC) return;
        const y0 = Y0 - D.more[0], ex = (y) => 408 - 265 * (y - 42) / 472;
        for (let k = 1; k <= 14; k++) { const y = y0 + (400 - y0) * k / 14; cv.quad([[ex(y0), y0], [X1, y0], [X1, y], [ex(y), y]], alpha(this.glowC, 0.072)); }
    }
    mediaPage(cv, i) {
        const m = i.media, l = this.line(cv, i);
        this.open(cv, 'blue');
        this.glow(cv, i);
        if (l) { this.mediaWords(cv, i, l); this.lyricMenu(cv, true); return; }
        for (let k = 0; k < 6; k++) cv.fillRect(988 - 2 - k * 2, 72 + 4 - k, 362 + 4 + k * 4, 362 + 4 + k * 3, alpha('#021a40', 0.06));
        this.cover(cv, i, 988, 72, 362, '#7fd0f5');
        const x0 = 255, on = m && m.title;
        T(cv, fit(cv, on ? m.title : 'Nothing playing', 47, 620, 500), x0, 222, 47, W, 'start', 500);
        if (!on) { this.lyricMenu(cv, true); return; }
        T(cv, fit(cv, m.artist || '', 34, 600, 500), x0, 270, 34, W, 'start', 500);
        if (m.total > 0) {
            const f = clamp(m.elapsed / m.total, 0, 1), w = 590, x = x0 + w * f;
            T(cv, '- ' + mmss(Math.max(0, m.total - m.elapsed)), x0 + w, 402, 29, W, 'end');
            if (f > 0.01) cv.quad([[x0 + 7, 418], [x, 418], [x - 7, 432], [x0, 432]], tone(R)); if (f < 0.99) cv.quad([[x + 6, 422], [x0 + w + 3, 422], [x0 + w, 428], [x + 3, 428]], W); if (f > 0.03) cv.quad([[x - 11, 418], [x + 7, 418], [x, 432], [x - 18, 432]], W);
        }
        this.lyricMenu(cv, true);
    }
    /**
     * The Media page with words: five lines, the one sung lit up. Where the rest goes is the driver's choice (setting mediaLook):
     * a  title, artist and time under the cover   b  only the time under it   c  only title and artist under it
     */
    mediaWords(cv, i, l) {
        const o = this.get('mediaLook') || 'c', A = o === 'a', B = o === 'b', m = i.media, x0 = 172, w = 850, x = 1090, s = A ? 280 : 330, at = this.eng.lyrics.position(), on = m.total > 0;
        for (let k = 0; k < 6; k++) cv.fillRect(x - 2 - k * 2, 56 + 4 - k, s + 4 + k * 4, s + 4 + k * 3, alpha('#021a40', 0.06));
        this.cover(cv, i, x, 56, s, '#7fd0f5');
        const name = (tx, ty, z, tw, b, gap, z2) => { T(cv, fit(cv, m.title, z, tw, b), tx, ty, z, W, 'start', b); T(cv, fit(cv, m.artist || '', z2, tw), tx, ty + gap, z2, SOFT); };
        if (A) { name(x, 382, 36, 430, 600, 34, 27); if (on) this.song(cv, at, m.total, x, 472, 430, 24); } else if (B) { name(x0, 96, 44, 800, 500, 36, 29); if (on) this.song(cv, at, m.total, x, 452, 430, 27); } else { name(x, 436, 40, 430, 600, 38, 29); if (on) this.song(cv, at, m.total, x0, 462, 700, 27); }
        const z = A ? 50 : 46, g = A ? 56 : 50, e = A ? 50 : 44, f = A ? 34 : 32, least = B ? 178 : 80, big = this.rows(cv, l.now, z, w, 600), top = (A ? 290 : B ? 334 : 244) - (big.length - 1) * g / 2, low = top + (big.length - 1) * g + e + 14;
        if (l.now) big.forEach((q, k) => T(cv, q, x0, top + k * g, z, W, 'start', 600)); else [0, 1, 2].forEach((k) => cv.circle(x0 + 12 + k * 34, top - 13, 8, alpha(tone('#8fc4ee'), 0.8)));
        [[l.was[0], top - e - 14, 0.6], [l.was[1], top - 2 * e - 14, 0.38], [l.soon[0], low, 0.6], [l.soon[1], low + e, 0.38]].forEach((q) => { if (q[0] && q[1] > least) T(cv, fit(cv, q[0], f, w), x0, q[1], f, alpha('#d6e8ff', q[2]), 'start', 500); });
    }
    /* ---- Lyrics: on this screen only, never on the cluster or the head-up display ---- */
    /** The words for the Media tile and page: { now, next } while they may show, else null. */
    line(cv, i) {
        const m = i.media, e = this.eng;
        if (!e || !m || !m.title || this.get('mediaLyrics') === false || !(this.get('lyricsRide') === true || e._parked(e.now()))) return null;
        e.lyrics.want(); const q = e.lyrics.get(this.shift()), at = (k) => (q.lines[k] ? q.lines[k].s : '');
        return q.kind === 'synced' ? { now: q.n < 0 ? '' : at(q.n), next: at(q.n + 1), was: [at(q.n - 1), at(q.n - 2)], soon: [at(q.n + 1), at(q.n + 2)] } : null;
    }
    /** A line of words in rows of at most w px, two of them. */
    rows(cv, s, z, w, b) {
        if (D.TW(cv, s, z, b) <= w) return [s];
        const p = s.split(' '); let a = '';
        while (p.length && D.TW(cv, a ? a + ' ' + p[0] : p[0], z, b) <= w) a = a ? a + ' ' + p.shift() : p.shift();
        return a ? [a, fit(cv, p.join(' '), z, w, b)] : [fit(cv, s, z, w, b)];
    }
    /** The song's time as a red and white bar, w px wide: how far it is, and what is left of it. */
    song(cv, at, total, x0, y, w, z) {
        const f = clamp(at / total, 0, 1), x = x0 + w * f;
        T(cv, mmss(at), x0, y - 16, z, SOFT, 'start', 500); T(cv, '- ' + mmss(Math.max(0, total - at)), x0 + w, y - 16, z, W, 'end');
        if (f > 0.01) cv.quad([[x0 + 7, y], [x, y], [x - 7, y + 14], [x0, y + 14]], tone(R)); if (f < 0.99) cv.quad([[x + 6, y + 4], [x0 + w + 3, y + 4], [x0 + w, y + 10], [x + 3, y + 10]], W); if (f > 0.03) cv.quad([[x - 11, y], [x + 7, y], [x, y + 14], [x - 18, y + 14]], W);
    }
    /** The song on the left with its time, its words on the right. Passenger mode and the timing are behind the small button. */
    lyricsPage(cv, i, st) {
        const m = i.media, on = m && m.title;
        this.open(cv, 'blue', 'media'); this.glow(cv, i); this.cover(cv, i, 172, 62, 270, '#7fd0f5');
        T(cv, fit(cv, on ? m.title : 'Nothing playing', 34, 340, 600), 172, 378, 34, W, 'start', 600); if (on) T(cv, fit(cv, m.artist || '', 28, 340), 172, 412, 28, SOFT);
        if (on && m.total > 0) this.song(cv, this.eng.lyrics.position(), m.total, 172, 472, 336, 26);
        this.plate(cv, 536, 58, 1040, 442, 0.5);
        this.words2(cv, i, st);
        this.lyricMenu(cv, false);
    }
    /** All about the lyrics behind one small button, top right on the Media and the Lyrics page; it closes by itself. */
    lyricMenu(cv, media) {
        const up = this.lyMenu > 0 && Date.now() - this.lyMenu < 12000; if (!up) this.lyMenu = 0;
        I(cv, 'sliders', 1540, 88, 0.8, up ? W : SOFT); this.press(cv, 1500, 58, 76, 62, 'lyrics options', () => { this.lyMenu = up ? 0 : Date.now(); }, 10);
        if (!up) { this.cue = null; return; }
        if (this.cue && this.cue.key !== this.eng.lyrics.key) this.cue = null;
        if (this.cue) {
            // the timing by ear: one line stands still, and the tap when it is sung says how late the sound is
            const q = this.cue, X = 1132, l = this.rows(cv, q.s, 34, 396, 600), left = 24000 - (Date.now() - this.cueAt); this.lyMenu = Date.now();
            if (left < 0) { this.cue = null; return; }
            cv.fillRect(X, 124, 444, 330, '#0b1f45'); cv.polyline([[X, 124], [X + 444, 124], [X + 444, 454], [X, 454], [X, 124]], 1.6, alpha('#8fc4ee', 0.5));
            T(cv, 'Tap when you hear this line start', X + 24, 162, 25, SOFT); l.forEach((r, k) => T(cv, r, X + 24, 212 + k * 40, 34, W, 'start', 600));
            this.button(cv, X + 24, 278, 396, 98, 'NOW', 1, 'heard', () => { const v = this.eng.lyrics.heard(q); this.cue = null; this.lyMenu = Date.now(); if (v === null) return; const s = clamp(v, SHIFT[0], SHIFT[1]); this.set(this.shiftKey(), s); this.say(s ? 'Lyrics ' + Math.abs(s).toFixed(1) + ' s ' + (s < 0 ? 'later' : 'sooner') : 'Lyrics in time'); }, 46);
            this.button(cv, X + 24, 390, 396, 46, 'CANCEL', 0, 'no sync', () => { this.cue = null; }, 25);
            return;
        }
        const ride = this.get('lyricsRide') === true, say = this.get('mediaLyrics') !== false, off = this.shift(), x = 1156, look = this.get('mediaLook') || 'c', stay = (f) => () => { this.lyMenu = Date.now(); f(); }, step = (d) => stay(() => this.set(this.shiftKey(), clamp(Math.round((off + d) * 2) / 2, SHIFT[0], SHIFT[1])));
        const rows = media ? 4 : 2, y = (k) => 128 + (media ? k + 2 : k) * 90, end = 124 + rows * 90 + 8;
        cv.fillRect(x - 24, 124, 444, end - 124, '#0b1f45'); cv.polyline([[x - 24, 124], [x + 420, 124], [x + 420, end], [x - 24, end], [x - 24, 124]], 1.6, alpha('#8fc4ee', 0.5));
        const lab = (t, k) => T(cv, t, x, y(k) + 26, 23, SOFT), H = 48;
        if (media) {
            lab('On this page', -2); this.button(cv, x, y(-2) + 34, 194, H, say ? 'LYRICS ON' : 'LYRICS OFF', say, 'media lyrics', stay(() => this.set('mediaLyrics', !say)), 26); this.button(cv, x + 202, y(-2) + 34, 194, H, 'FULL LYRICS', 0, 'lyrics', () => this.go('lyrics'), 26);
            lab('Layout', -1); ['a', 'b', 'c'].forEach((q, k) => this.button(cv, x + k * 134, y(-1) + 34, 128, H, q.toUpperCase(), look === q, 'layout ' + q, stay(() => this.set('mediaLook', q)), 26));
        }
        lab('While driving', 0); this.button(cv, x, y(0) + 34, 396, H, ride ? 'PASSENGER MODE ON' : 'PASSENGER MODE OFF', ride, 'ride', stay(() => { this.set('lyricsRide', !ride); this.say(ride ? 'Lyrics show only while parked' : 'Lyrics stay on while driving, for the passenger'); }), 26);
        lab('Timing' + ({ carplay: ', CarPlay', bluetooth: ', Bluetooth' }[this.way()] || ''), 1); this.button(cv, x, y(1) + 34, 96, H, 'LATER', 0, 'later', step(-0.5), 24); T(cv, off ? (off > 0 ? '+' : '') + off.toFixed(1) + ' s' : 'In time', x + 142, y(1) + 67, 25, W, 'middle'); this.button(cv, x + 186, y(1) + 34, 106, H, 'SOONER', 0, 'sooner', step(0.5), 24);
        this.button(cv, x + 298, y(1) + 34, 98, H, 'SYNC', 1, 'sync', stay(() => { this.cue = this.eng.lyrics.cue(); if (!this.cue || !this.cue.s) { this.cue = null; this.say('Needs a song with timed lyrics, not at its very end'); } else this.cueAt = Date.now(); }), 24);
    }
    words2(cv, i, st) {
        const m = i.media, L = this.eng.lyrics, open = this.get('lyricsRide') === true || !!(st && st.parked), off = this.shift(), x0 = 560, w = 990;
        const note = (a, b) => { T(cv, a, 1056, 268, 38, W, 'middle', 500); if (b) T(cv, fit(cv, b, 27, 960), 1056, 312, 27, SOFT, 'middle', 400); };
        if (!open) { note('Lyrics show while parked', 'Passenger mode, behind the button top right, keeps them on while driving'); return; }
        L.want(); const q = L.get(off);
        if (q.kind === 'idle') { note('Play a song', 'Apple Music or any other over CarPlay'); return; }
        if (q.kind === 'wait') { note('Looking for the lyrics'); return; }
        if (q.kind === 'none') { note('No lyrics for this song', 'LRCLIB, the free database, does not have them'); return; }
        if (q.kind === 'error') { note('No lyrics right now', q.why); return; }
        if (q.kind === 'instrumental') { note('Instrumental'); return; }
        if (q.kind === 'plain') {      // words without times: they follow how far the song is
            const f = m.total > 0 ? clamp(L.position() / m.total, 0, 1) : 0, n = 9, a = clamp(Math.round(f * q.lines.length - n / 2), 0, Math.max(0, q.lines.length - n));
            q.lines.slice(a, a + n).forEach((l, k) => T(cv, fit(cv, l.s, 31, w), x0, 122 + k * 43, 31, '#eaf3ff', 'start', 500)); T(cv, 'Not timed', 1490, 96, 23, BLUE, 'end'); return;
        }
        // the line sung in the middle, large; what came before above it, what comes next under it
        const at = (k) => (q.lines[k] ? q.lines[k].s : ''), now = q.n < 0 ? '' : at(q.n), big = this.rows(cv, now, 50, w, 600), top = 258 - (big.length - 1) * 28;
        if (now) big.forEach((s, k) => T(cv, s, x0, top + k * 56, 50, W, 'start', 600)); else [0, 1, 2].forEach((k) => cv.circle(x0 + 12 + k * 34, 246, 8, alpha(tone('#8fc4ee'), 0.8)));
        [[1, top - 66, 0.7], [2, top - 114, 0.42]].forEach((r) => { if (r[1] > 84) T(cv, fit(cv, at(q.n - r[0]), 34, w), x0, r[1], 34, alpha('#d6e8ff', r[2]), 'start', 500); });
        const low = top + big.length * 56 + 14; [[1, 0.9], [2, 0.62], [3, 0.4]].forEach((r, k) => { const y = low + k * 50; if (y < 492) T(cv, fit(cv, at(q.n + r[0]), 36, w), x0, y, 36, alpha('#d6e8ff', r[1]), 'start', 500); });
    }
    navPage(cv, i) {
        const m = i.nav.show, t = m ? turnText(m) : null, hud = this.get('hud') !== false;
        this.map.ask(Date.now()); if (this.eng) this.eng.mapAskedAt = this.eng.now();
        if (this.map.on()) this.mapImage(cv, X0, Y0 - D.more[0], 1258, Y1 - Y0 + D.more[0] + D.more[1]); else {
            D.back(cv, 'blue'); I(cv, 'nav', 700, 230, 2.6, '#9cc3ee');
            T(cv, i.nav.routing ? 'The map comes with the phone\'s own' : 'No map from the phone', 700, 340, 40, W, 'middle', 400); T(cv, 'It shows while Maps on cluster has the phone\'s map', 700, 384, 27, SOFT, 'middle', 400);
        }
        { const u = Y0 - D.more[0], l = Y1 + D.more[1], sx = (y) => 1480 - 210 * (y - 42) / 472; cv.fillRect(1270, u, 318, l - u, tone('#14509c')); cv.quad([[Math.min(1588, sx(u)), u], [1588, u], [1588, l], [Math.max(1270, sx(l)), l]], tone('#1c74bd')); }
        this.turnBox(cv, m, 180, 62, t && t.road ? clamp(D.TW(cv, t.road, 27) + 34, 170, 520) : 170);
        [['nav', 'Next turn', t ? t.road || t.dist : 'No route'], ['limit', 'Speed limit', i.limit ? i.limit + ' mph' : 'Not known'], ['phone', 'Map from', this.map.on() ? 'CarPlay' : i.mapUp ? 'Phone' : 'No phone'], ['hud', 'Route on HUD', hud ? 'On' : 'Off']].forEach((q, k) => {
            const y = 62 + k * 116; I(cv, q[0], 1310, y + 42, 0.95); if (q[0] === 'limit') C(cv, i.limit ? String(i.limit) : '--', 1310, y + 55, i.limit > 99 ? 17 : 23, '#0b2a5c', 'middle'); T(cv, q[1], 1346, y + 38, 31); T(cv, fit(cv, q[2], 28, 226), 1346, y + 70, 28, '#7fd6ff');
            if (k < 3) cv.line(1294, y + 100, 1564, y + 100, 2, alpha(tone('#8fc4ee'), 0.8));
        });
        this.press(cv, 1282, 404, 294, 100, 'hud route', () => this.set('hud', !hud));
        cv.circle(104, 276, 30, alpha('#04121f', 0.55)); cv.polyline([[110, 262], [99, 276], [110, 290]], 4.5, tone(R)); this.press(cv, 60, 226, 90, 100, 'back', () => this.go('home'), 10);
    }

    /* ---- Setup: now, M1, M2 ---- */
    /** What the car said each one is set to since this app started, else what is saved under All settings. */
    setupPage(cv, i) {
        const now = i.m || 0, L = i.levels || {}, seen = this.seen;
        if (!i.saved && !i.demo) { seen[now] = Object.assign({}, seen[now], L); }
        const s = this.sel === null ? now : this.sel, own = s === now, f = [0, 1, 2].map((k) => (k === s ? CY : W)), v = {};
        ROWS.forEach((q) => { const k = q[2]; v[k] = k === 'gsa' && !own ? SAVED[this.get('m' + s + k) || 'ON'] || 0 : own ? L[k] || 0 : (seen[s] && seen[s][k]) || (s ? SAVED[this.get('m' + s + k)] || 0 : 0); });
        D.back(cv, 'setup');
        cv.fillRect(X0, [70, 216, 358][s], 206, 112, alpha(tone('#0a4f8e'), 0.55)); cv.fillRect(X0, [70, 216, 358][s], 6, 112, tone(CY));
        I(cv, 'setup', 115, 115, 1.05, f[0]); T(cv, 'SETUP', 115, 164, 25, f[0], 'middle');
        [1, 2].forEach((k) => { const y = [0, 252, 394][k]; I(cv, 'emb_m', 113, y, 1.05, f[k]); T(cv, 'M', 112, y + 8, 23, f[k], 'middle', 600); T(cv, String(k), 133, y - 5, 20, f[k], 'middle', 600); T(cv, 'Configuration', 115, y + 56, 25, f[k], 'middle'); });
        [0, 1, 2].forEach((k) => this.press(cv, X0, [60, 206, 348][k], 206, 130, 'setup ' + k, () => { this.sel = k; }, 0));
        cv.quad([[218, 46], [640, 46], [597, 123], [218, 123]], tone('#1a7fe0'));
        ROWS.forEach((q, k) => {
            const y = 85 + k * 76, gsa = q[2] === 'gsa';
            I(cv, q[0], 264, y, 1.18); T(cv, q[1], 312, y + 13, 39);
            q[3].forEach((t, j) => {
                const x = 742 + j * 200, on = v[q[2]] === j + 1;
                if (k === 0 && on) { cv.quad([[x - 94, y - 37], [x + 120, y - 37], [x + 78, y + 37], [x - 136, y + 37]], tone('#1766d6')); cv.line(x - 94, y - 37, x + 120, y - 37, 3, tone('#7fe3ff')); cv.line(x - 136, y + 37, x + 78, y + 37, 3, tone('#7fe3ff')); }
                C(cv, t, x - 8, y + 12, 36, on ? '#ff4454' : W, 'middle');
                if (gsa) this.press(cv, x - 90, y - 37, 170, 74, 'gsa ' + j, () => { if (!on) { this.set('m' + s + 'gsa', ['ON', 'OFF'][j]); this.say('Shown as ' + t.toLowerCase() + '. Change the car itself in BMW\'s own menu'); } });
            });
            if (k < 4) cv.line(244, y + 39, 1230, y + 39, 1.6, alpha(tone('#8fb4de'), 0.6));
        });
        // no arrow on this one: the header's house, or this
        cv.polyline([[1560, 262], [1549, 276], [1560, 290]], 4.5, tone(R)); this.press(cv, 1500, 226, 86, 100, 'back', () => this.go('home'), 10);
    }

    /* ---- Tires, Trip, My M4, Clock ---- */
    tiresPage(cv, i) {
        const K = [['FL', 'Front left'], ['FR', 'Front right'], ['RL', 'Rear left'], ['RR', 'Rear right']], p = i.t.tyreP || {}, t = i.t.tyreT || {}, was = i.tyre0 || {}, v = K.map((k) => psi(p[k[0]])), g = K.map((k) => this.goal(i, k[0])), temps = K.map((k) => F(t[k[0]])).filter(num).map(Math.round);
        const low = K.map((k, n) => (num(v[n]) && num(g[n]) ? Math.round(v[n]) - g[n] : null)), worst = low.reduce((a, d, n) => (num(d) && (a < 0 || d < low[a]) ? n : a), -1);
        this.open(cv, 'stripes');
        this.words(cv, 'Tires', !v.some(num) ? 'No values yet' : worst < 0 ? 'Front ' + int(v[0]) + ', rear ' + int(v[2]) + ' psi' : low[worst] < -2 ? K[worst][1] + ' ' + -low[worst] + ' psi low' : 'All at target', temps.length ? Math.min.apply(null, temps) + ' to ' + Math.max.apply(null, temps) + ' \u00b0F' : 'They come after a short drive');
        [['Now', 520], ['Target', 650], ['Since start', 800]].forEach((q) => T(cv, q[0], q[1], 314, 24, SOFT, 'end', 400));
        K.forEach((k, n) => {
            const y = 354 + n * 41, d = num(v[n]) && num(psi(was[k[0]])) ? Math.round(v[n]) - Math.round(psi(was[k[0]])) : null, a = String(num(d) ? Math.abs(d) : DASH);
            T(cv, k[1], 290, y, 28); N(cv, int(v[n]), 520, y - 22, 23, 'end'); N(cv, num(g[n]) ? String(g[n]) : DASH, 650, y - 22, 23, 'end', '#a9cdf5');
            N(cv, a, 764, y - 22, 23, 'end', '#a9cdf5'); if (d) T(cv, d > 0 ? '+' : '-', 764 - NW(cv, a, 23) - 5, y, 30, '#a9cdf5', 'end'); T(cv, 'psi', 772, y, 24, '#a9cdf5');
        });
        D.tires(cv, 1215, 268, 1.5, this.tireText(i), { top: 150, low: 386, n: 160, u: 150, h: 31, up: 22, t: 9, f: 29, l: 85, lw: 4, c: 98 });
    }
    tripPage(cv, i) {
        const t = i.t, range = mi(t.rangeKm), odo = mi(t.odoKm), p = D.picture('rear');
        this.open(cv, 'blue'); this.words(cv, 'Trip', f1(mpg(t.consumption)) + ' mpg', 'Average since start');
        this.facts(cv, [['Distance', f1(mi(t.tripKm)), 'mi'], ['Drive time', num(t.tripMin) ? Math.floor(t.tripMin / 60) + ':' + ('0' + Math.floor(t.tripMin % 60)).slice(-2) : DASH, 'h'], ['Average', int(mi(t.avgSpeed)), 'mph'], ['Range', int(range), 'mi'], ['Total', int(odo), 'mi'], ['At empty', num(range) && num(odo) ? int(range + odo) : DASH, 'mi']]);
        D.onto(REAR, p, 'page', (x, y) => D.pageAt(x + p.x, y + p.y), D.under()); cv.image(REAR, p.x, p.y, p.lw, p.lh);
    }
    carPage(cv, i) {
        const t = i.t, s = i.sba, p = D.shine('side', 0.98), warn = /low|minimum|over/i.test(t.oilLevel || '');
        this.open(cv, 'car'); floor(cv, 'page', 0); this.words(cv, 'My M4', this.messages(i), i.door === null ? '' : i.door ? 'A door is open' : 'All doors closed');
        this.facts(cv, [['Range', int(mi(t.rangeKm)), 'mi'], ['Battery', int(t.battery), '%'], ['Total', int(mi(t.odoKm)), 'mi']]);
        T(cv, 'Oil level', 290, 414, 28, SOFT, 'start', 400); T(cv, t.oilLevel || DASH, 290, 462, t.oilLevel && t.oilLevel.length > 5 ? 30 : 36, t.oilLevel ? (warn ? '#ff8a94' : '#5fe39a') : W, 'start', 600);
        T(cv, 'Next service', 495, 414, 28, SOFT, 'start', 400);
        if (s) { const n = fit(cv, s.text, 33, 250), w = D.TW(cv, n, 33); T(cv, n, 495, 460, 33); T(cv, fit(cv, s.date || s.way, 30, 900 - 507 - w, 400), 507 + w, 460, 30, '#a9cdf5', 'start', 400); } else T(cv, 'Not sent by the car', 495, 460, 29, '#a9cdf5', 'start', 400);
        const at = (q) => (x, y) => floorOn('page', x + q.x, y + q.y, D.carAt(x + q.x, y + q.y));
        if (this.turn === null) { D.onto(SIDE, p, 'page', at(p)); cv.image(SIDE, p.x, p.y, p.lw, p.lh); } else {
            const f = frames || (frames = require('./art_car')), pal = f.bin || (f.bin = Buffer.from(f.pal, 'base64')), q = { w: f.w, h: f.h, lw: 632, lh: 316, x: 922, y: 104, pal, ix: null };
            if (this.lastTurn !== this.turn || !this.lastIx) { this.lastIx = require('zlib').inflateSync(Buffer.from(f.z[this.turn], 'base64')); this.lastTurn = this.turn; }
            q.ix = this.lastIx; D.onto(SPIN, q, 'turn' + this.turn, at(q)); cv.image(SPIN, q.x, q.y, q.lw, q.lh);
        }
        const by = (d) => () => { this.spin = false; this.turn = ((this.turn === null ? SIDE_AT : this.turn) + d + TURNS) % TURNS; }, c = tone('#0a3f94');
        cv.quad([[1108, 436], [1188, 436], [1172, 488], [1092, 488]], c); cv.polyline([[1146, 447], [1131, 462], [1146, 477]], 5, W); cv.quad([[1200, 436], [1312, 436], [1296, 488], [1184, 488]], c); T(cv, this.spin ? 'Stop' : 'Spin', 1248, 472, 31, W, 'middle'); cv.quad([[1324, 436], [1404, 436], [1388, 488], [1308, 488]], c); cv.polyline([[1349, 447], [1364, 462], [1349, 477]], 5, W);
        this.press(cv, 1096, 436, 86, 52, 'car left', by(-1)); this.press(cv, 1190, 436, 114, 52, 'car spin', () => { this.spin = !this.spin; }); this.press(cv, 1314, 436, 86, 52, 'car right', by(1));
    }
    clockPage(cv, i) { const d = new Date(), t = this.time(i); this.open(cv, 'blue'); this.words(cv, 'Clock', DAYS[d.getDay()], MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear()); const w = N(cv, t[0], 1190, 153, 122, 'middle'); T(cv, t[1], 1200 + w / 2, 275, 60, W, 'start', 400); }

    /* ---- Sport gauges, Power, G-force ---- */
    enginePage(cv, i) {
        const q = i.mhd || {}, e = this.eng, X = 172, P = 600, lab = (t, x, y) => T(cv, t, x, y, 27, SOFT, 'start', 400), M = q.maps || [], m = M[q.map], known = num(q.map), one = q.single;
        if (e && e.mhd) e.mhd.want(true); this.open(cv, 'stripes'); T(cv, 'MHD', X, 96, 25, W, 'start', 600);
        T(cv, one ? 'One map' : known ? 'Map ' + (q.map + 1) : 'Map not read', X, 156, 54, W, 'start', 400); T(cv, fit(cv, one ? 'No map switching' : m ? m.fuel : q.name || (known ? '' : 'Tap one to choose it'), 29, 350, 400), X, 198, 29, '#eaf3ff', 'start', 400);
        this.fact(cv, X, 254, 'Ethanol', int(i.boost.eth), '%'); this.fact(cv, X + 180, 254, 'Boost', f1(i.boost.actual), 'psi');
        const fx = this.get('ethanol') !== false; lab('Ethanol on the cluster', X, 392); [['ON', true], ['OFF', false]].forEach((b, k) => this.button(cv, X + k * 128, 408, 134, 56, b[0], fx === b[1], 'eth ' + b[0], () => this.set('ethanol', b[1]), 30));
        this.plate(cv, 540, 58, 1036, 442, 0.5);
        lab('Map', P, 104); [0, 1, 2, 3].forEach((k) => {
            const x = P + k * 236, on = q.map === k, ask = q.ask === k, off = one, c = off ? tone('#6f87ad') : W;
            this.plain(cv, x, 120, 230, 122, on, ask); N(cv, String(k + 1), x + 62, 151, 52, 'middle', off ? c : undefined);
            T(cv, fit(cv, ask ? 'Tap again' : M[k] ? M[k].fuel : off ? DASH : 'Map ' + (k + 1), 25, 112), x + 104, 176, 25, ask ? tone(GOLD) : c); T(cv, ask ? 'to switch' : M[k] ? M[k].power + ' %' : '', x + 104, 210, 25, ask ? tone(GOLD) : SOFT, 'start', 400);
            if (!off) this.press(cv, x, 120, 230, 122, 'map ' + (k + 1), () => { if (e && e.mhd) e.mhd.askMap(k); });
        });
        lab('Exhaust valves', P, 300); [[0, 0], [1, q.flap], [2, q.flap], [3, 0]].forEach((t) => this.tip(cv, P + 48 + t[0] * 78 + (t[0] > 1 ? 18 : 0), 372, 34, t[0] === 1 || t[0] === 2 ? q.flap : 1));
        [[0, 'AUTO', 'Stock'], [1, 'OPEN', 'Loud'], [2, 'CLOSED', 'Quiet']].forEach((f, k) => { const x = P + 346 + k * 200; this.plain(cv, x, 318, 194, 108, q.flap === f[0]); C(cv, f[1], x + 97, 372, 36, W, 'middle'); T(cv, f[2], x + 95, 406, 22, SOFT, 'middle', 400); this.press(cv, x, 318, 194, 108, 'flap ' + f[1], () => { if (e && e.mhd) e.mhd.setFlap(f[0]); }); });
        T(cv, fit(cv, q.text || '', 24, 940), P, 474, 24, SOFT, 'start', 400);
    }
    /** Five slanted gauges after the driver's own picture: no scale, the value under each. */
    powerPage(cv, i) {
        const p = i.power || {}, hd = i.held || {}, t = i.t, m = this.top(i), y0 = 98, y1 = 392, sl = 0.53;
        this.open(cv, 'navy');
        [[int(p.tq), 'lb-ft', frac(p.tq, 0, m), 1], [int(p.hp), 'hp', frac(p.hp, 0, m), 1], [f1(i.boost.actual), 'psi', frac(i.boost.actual, 0, 30), 1], [int(F(t.coolant)), '\u00b0F', frac(F(t.coolant), 150, 270), 0], [int(F(t.oil)), '\u00b0F', frac(F(t.oil), 120, 300), 0]].forEach((g, k) => {
            const xb = 222 + k * 268, X = (y, d) => xb + d + sl * (y1 - y), q = (a, b, da, db, c) => cv.quad([[X(a, da), a], [X(a, db), a], [X(b, db), b], [X(b, da), b]], c), v = (a, b, da, db, c0, c1) => D.lay(cv, D.bands(D.half(D.half([[X(a, da), a], [X(a, db), a], [X(b, db), b], [X(b, da), b]], 1, 0, X0), -1, 0, -X1), [0, 42], [0, 514], [[0, c0], [0.62, c0], [1, c1]]));
            const U = Y0 - D.more[0], D_ = Y1 + D.more[1];
            v(U, 300, -96, -58, '#222f5c', '#3a2a4c'); v(U, D_, -58, -6, '#544f93', '#6f2c54'); v(U, D_, -6, 58, '#445fa8', '#9a2e4b'); v(U, D_, 58, 104, '#2d5fb1', '#65477b'); v(U, D_, 104, 146, '#27549f', '#3b4982'); v(380, D_, 146, 180, '#1b3160', '#33274a');
        });
        [[int(hd.tq || p.tq), 'lb-ft', frac(p.tq, 0, m), 1, hd.tq / m], [int(hd.hp || p.hp), 'hp', frac(p.hp, 0, m), 1, hd.hp / m], [f1(hd.boost || i.boost.actual), 'psi', frac(i.boost.actual, 0, 30), 1, hd.boost / 30], [int(F(t.coolant)), '\u00b0F', frac(F(t.coolant), 150, 270), 0], [int(F(t.oil)), '\u00b0F', frac(F(t.oil), 120, 300), 0]].forEach((g, k) => {
            const xb = 222 + k * 268, X = (y, d) => xb + d + sl * (y1 - y), q = (a, b, da, db, c) => cv.quad([[X(a, da), a], [X(a, db), a], [X(b, db), b], [X(b, da), b]], c), red = g[3], c1 = tone(red ? '#ff1f35' : '#efe9e0'), lv = y1 - (g[2] || 0) * (y1 - y0), sh = '#00061868';
            cv.quad([[X(y0, 0), y0 + 10], [X(y0, 64), y0 + 10], [X(y1, 64), y1 + 12], [X(y1, 0), y1 + 12]], sh);
            q(y0, y1, 0, 62, red ? tone('#b3283a') : '#5c5450'); if (num(g[2])) q(lv, y1, 0, 62, red ? tone('#f0263a') : '#ebe5dc');
            q(y0 - 12, y1 + 15, 78, 88, c1); q(y0 - 12, y0 - 9, 8, 84, c1); q(y1 + 12, y1 + 15, -52, 84, c1);
            if (!red) { q(y0 - 1, y0 + 3, 0, 62, '#ff3040'); q(y1 - 3, y1 + 1, 0, 62, '#3f9dff'); }
            if (num(g[2])) q(lv - 2.5, lv + 2.5, -5, 96, W);
            // the best of a pull stays for some seconds: its mark on the gauge, its number in amber, PEAK under it
            const pk = g[4] > 0 ? tone('#ffb224') : null, lp = pk ? y1 - Math.min(1, g[4]) * (y1 - y0) : 0;
            if (pk) { q(lp - 3.5, lp + 3.5, -5, 96, pk); C(cv, 'PEAK', X(486, 0) + 36, 494, 24, pk, 'middle'); }
            const w = NW(cv, g[0], 33), x = X(455, 0) + 36 - (w + 9 + g[1].length * 11) / 2; N(cv, g[0], x, 437, 33, 'start', pk || undefined); T(cv, g[1], x + w + 9, 466, 29);
            if (!red) I(cv, k === 3 ? 'cool' : 'oil', X(378, 0) + 142, 372, 0.95);
        });
        const pt = this.get('homePeak') !== false; T(cv, 'Peak on Home', 1574, 440, 22, SOFT, 'end', 400); this.button(cv, 1436, 450, 140, 48, pt ? 'ON' : 'OFF', pt, 'homePeak', () => this.set('homePeak', !pt), 28);
    }
    gPage(cv, i) {
        const t = i.t, g = num(t.gLat) && num(t.gLong) ? Math.sqrt(t.gLat * t.gLat + t.gLong * t.gLong) : null, L = i.gLog || [], now = this.eng ? this.eng.now() : 0, x0 = 290, x1 = 850, ym = 408, X = (at) => x1 - (now - at) / 60000 * (x1 - x0), Y = (v) => ym - clamp(v, -0.65, 0.65) * 110, A = L.filter((q) => now - q[0] < 60000);
        this.open(cv, 'blue'); this.words(cv, 'G-force', f2(g) + ' g now', 'Peak ' + f2(i.gPeak) + ' g');
        this.plate(cv, 272, 332, 596, 162, 0.5); [-0.5, 0, 0.5].forEach((v) => cv.line(x0, Y(v), x1, Y(v), 1.3, alpha(tone('#8fc4ee'), v ? 0.25 : 0.6)));
        cv.line(290, 308, 316, 308, 5, '#ff5566'); T(cv, 'Accel and brake', 326, 317, 25); cv.line(520, 308, 546, 308, 5, ICE); T(cv, 'Cornering', 556, 317, 25); T(cv, 'Last 60 s', 866, 317, 24, BLUE, 'end', 400);
        if (A.length > 1) { cv.polyline(A.map((q) => [X(q[0]), Y(q[2])]), 3.5, '#ff5566'); cv.polyline(A.map((q) => [X(q[0]), Y(q[1])]), 3.5, ICE); }
        const z = 1.08, tr = L.filter((q) => now - q[0] < 20000).map((q) => { const k = Math.max(1, Math.sqrt(q[1] * q[1] + q[2] * q[2])); return [1240 + q[1] / k * 84 * z, 256 + q[2] / k * 84 * z]; });
        if (tr.length > 1) cv.polyline(tr, 4, alpha(tone('#bfe6ff'), 0.5));
        D.gmeter(cv, 1240, 256, z, this.dot(i), i.gMax || {});
    }

    /* ---- Roll timer ---- */
    rollPage(cv, i) {
        const e = this.eng, id = this.which, a = e.rolls, x = Roll.RUNS.find((q) => q.id === id), st = a.get(id, e.now()), all = a.list(id), going = st.state === 'run' && a.r[id].tr, run = going ? null : all.find((q) => q.at === this.runAt) || all[0] || null, best = a.fastest(id), b = st.best;
        this.open(cv, 'stripes');
        T(cv, 'Roll timer', 172, 96, 25, W, 'start', 600); const w = T(cv, x.from + ' to ' + x.to + ' mph', 172, 144, 42, W, 'start', 400); cv.polyline([[172 + w + 18, 118], [172 + w + 28, 130], [172 + w + 18, 142]], 4, tone(ICE)); this.press(cv, 160, 100, w + 60, 60, 'which', () => { this.which = id === 'a' ? 'b' : 'a'; this.runAt = null; });
        const s = going ? st.s : run ? run.s : null, n = N(cv, s === null ? '0.00' : s.toFixed(2), 172, 176, 74, 'start', s === null ? '#8fb9e8' : W); T(cv, 's', 184 + n, 249, 48, W, 'start', 400);
        T(cv, 'Best', 172, 316, 28, SOFT, 'start', 400); if (b) { const k = N(cv, b.toFixed(2), 240, 295, 27); T(cv, 's', 248 + k, 320, 26); } else T(cv, DASH, 240, 316, 28);
        if (going) T(cv, 'Running', 172, 356, 28, GOLD); else if (run && b) { const d = Math.round((run.s - b) * 100) / 100; T(cv, d > 0 ? d.toFixed(2) + ' s off your best' : run.down ? 'Faster, but downhill' : 'Your best', 172, 356, 28, GOLD); }
        const ok = run && !run.down;
        if (run) { cv.circle(183, 398, 11, ok ? GREEN : '#ff5566'); if (ok) cv.polyline([[178, 398], [182, 402], [189, 393]], 3, '#03235a'); else cv.line(183, 392, 183, 404, 3, '#3a0610'); T(cv, ok ? 'Valid run' : 'Downhill: no best', 204, 408, 28); } else if (!going) T(cv, 'Starts by itself at ' + x.from + ' mph', 172, 408, 27);
        let tx = 172; ['Graph', 'Splits', 'Runs'].forEach((t, k) => { const tw = [116, 116, 104][k], on = this.tab === k; cv.quad(para(tx, 452, tw, 44, 22), tone(on ? (this.light ? '#2477dc' : '#2f8bff') : '#0a3f94')); if (on) cv.line(tx + 22, 452, tx + tw + 22, 452, 3, tone(ICE)); T(cv, t, tx + tw / 2 + 11, 483, 28, W, 'middle', on ? 600 : 500); this.press(cv, tx + 6, 448, tw + 10, 52, 'roll tab ' + k, () => { this.tab = k; }); tx += tw + 10; });
        if (this.tab === 1) this.rollSplits(cv, run, best, x); else if (this.tab === 2) this.rollRuns(cv, all, best, run); else { this.rollGraph(cv, going ? a.r[id].tr : run, best, x, going ? st.s : 0); this.rollInfo(cv, i, going ? null : run); }
    }
    rollGraph(cv, run, best, x, live) {
        const other = best && best !== run ? best : null, len = Math.max(run ? run.t[run.t.length - 1] : 0, other ? other.s : 0, live, 4), end = Math.ceil(len + 0.001), x0 = 622, x1 = 1148, y0 = 106, y1 = 352, X = (t) => x0 + t / end * (x1 - x0), Y = (v) => y1 - (v - x.from) / (x.to - x.from) * (y1 - y0), bl = tone('#8fc4ee'), thin = (r) => r.t.map((t, k) => [t, r.v[k], r.g ? r.g[k] : null]).filter((q, k, l) => k % Math.max(1, Math.floor(l.length / 90)) === 0 || k === l.length - 1);
        this.plate(cv, 536, 58, 650, 442, 0.52); T(cv, 'mph', 566, 87, 24, BLUE, 'start', 400);
        cv.line(690, 80, 718, 80, 5, tone(ICE)); T(cv, 'This run', 728, 89, 25); if (other) { cv.line(842, 80, 870, 80, 3, '#ffffffa6'); T(cv, 'Best', 880, 89, 25); }
        for (let v = x.from; v <= x.to; v += (v + 20 > x.to && v < x.to ? x.to - v : 20)) { const k = v === x.from || v === x.to; cv.line(x0, Y(v), x1, Y(v), 1.3, alpha(bl, k ? 0.55 : 0.25)); N(cv, String(v), x0 - 10, Y(v) - 9, 18, 'end', k ? W : BLUE); }
        for (let t = 0; t <= end; t++) cv.line(X(t), y1, X(t), y1 + 7, 1.5, alpha(bl, 0.8));
        for (let t = 0, d = end > 16 ? 5 : end > 5 ? 2 : 1; t <= end; t += d) N(cv, String(t), X(t), 465, 17, 'middle', BLUE);
        T(cv, 's', x1 + 16, 483, 24, BLUE, 'start', 400);
        const g0 = 386, g1 = 452, Yg = (g) => g1 - clamp(g, 0, 0.8) / 0.8 * (g1 - g0);
        cv.line(x0, g1, x1, g1, 1.3, alpha(bl, 0.55)); cv.line(x0, g0, x1, g0, 1.3, alpha(bl, 0.25)); T(cv, 'g', x0 - 12, 428, 27, W, 'end');
        if (other) cv.polyline(thin(other).map((q) => [X(q[0]), Y(q[1])]), 3, '#ffffffbf');
        if (!run) { if (!other) T(cv, 'Your first run draws its graph here', (x0 + x1) / 2, 236, 28, BLUE, 'middle', 400); return; }
        const P = thin(run), L = P.map((q) => [X(q[0]), Y(q[1])]), H = P.filter((q) => num(q[2])).map((q) => [X(q[0]), Yg(q[2])]), top = Math.max.apply(null, P.map((q) => (num(q[2]) ? q[2] : 0)));
        cv.fillUnder(L, y1, alpha(tone('#2f8bff'), 0.28)); cv.polyline(L, 4.5, tone(ICE));
        (run.sh || []).forEach((q, k) => { const a = X(q[0]); for (let y = y0; y < y1; y += 13) cv.line(a, y, a, Math.min(y1, y + 7), 2.5, tone(R)); const s = 'Shift to ' + q[1] + (['', 'st', 'nd', 'rd'][q[1]] || 'th'), left = a - x0 > 160; T(cv, s, left ? a - 10 : a + 10, y0 + 30 + (k % 3) * 30, 25, ROSE, left ? 'end' : 'start'); });
        const z = L[L.length - 1]; cv.circle(z[0], z[1], 9.5, tone(PLATE)); cv.circle(z[0], z[1], 6.5, tone(ICE));
        if (H.length > 1) { cv.fillUnder(H, g1, alpha(tone(R), 0.3)); cv.polyline(H, 3.5, tone('#ff5566')); T(cv, top.toFixed(2) + ' peak', x0 + 76, Yg(top) - 4, 24, '#ffb3ba'); }
    }
    rollInfo(cv, i, r) {
        this.plate(cv, 1200, 58, 376, 442, 0.58);
        const a = this.eng._air(), n = r || {}, v = (k) => (num(n[k]) ? n[k] : r ? null : a[k]);
        [['Density alt.', int(v('da')), 'ft'], ['Altitude', int(v('alt')), 'ft'], ['Air pressure', f1(v('psi')), 'psi'], ['Outside', int(v('out')), '\u00b0F'], ['Intake', int(v('iat')), '\u00b0F'], ['Slope', f1(n.slope), '%'], ['Distance', int(n.ft), 'ft'], ['Peak boost', f1(n.boost), 'psi'], ['Peak power', int(n.hp), 'hp']].forEach((q, k) => {
            const y = 98 + k * 47.2; T(cv, q[0], 1220, y + 3, 28, SOFT, 'start', 400); N(cv, q[1], 1506, y - 18.5, 23, 'end'); T(cv, q[2], 1514, y + 3, 24);
            if (k < 8) cv.line(1216, y + 17, 1560, y + 17, 1.2, alpha(tone('#8fc4ee'), 0.3));
        });
    }
    rollSplits(cv, run, best, x) {
        this.plate(cv, 536, 58, 1040, 442, 0.56);
        [[752, 'This run'], [900, 'Best'], [1050, 'Gap'], [1200, 'Total'], [1360, 'Distance']].forEach((q) => T(cv, q[1], q[0] + 56, 94, 25, BLUE, 'end'));
        if (!run) { T(cv, 'No run yet', 1056, 280, 34, W, 'middle', 400); return; }
        Roll.splits(run, best).forEach((q, k) => {
            const y = 136 + k * 49, gap = num(q.best) ? Math.round(q.s * 100) / 100 - Math.round(q.best * 100) / 100 : null, g = num(gap) ? Math.abs(gap).toFixed(2) : DASH, c = !num(gap) || Math.abs(gap) < 0.005 ? '#cfe2fb' : gap > 0 ? GOLD : '#5fe39a';
            if (k % 2 === 0) cv.fillRect(548, y - 30, 1016, 46, alpha(tone('#2f6fd0'), 0.28));
            T(cv, q.from + ' to ' + q.to, 564, y + 3, 29); N(cv, f2(q.s), 808, y - 18, 23, 'end'); N(cv, f2(q.best), 956, y - 18, 23, 'end', '#cfe2fb'); N(cv, g, 1106, y - 18, 23, 'end', c); if (num(gap) && Math.abs(gap) >= 0.005) T(cv, gap > 0 ? '+' : '-', 1106 - NW(cv, g, 23) - 8, y + 3, 30, c, 'end');
            N(cv, f2(q.total), 1256, y - 18, 23, 'end'); N(cv, int(q.ft), 1416, y - 18, 23, 'end'); T(cv, 'ft', 1424, y + 3, 24); if (q.shift) T(cv, 'Shift', 1484, y + 3, 26, ROSE);
        });
        T(cv, 'Seconds for each 10 mph', 564, 486, 25, BLUE, 'start', 400);
    }
    rollRuns(cv, all, best, run) {
        this.plate(cv, 536, 58, 1040, 442, 0.56);
        [[888, 'Time'], [1046, 'Dens. alt.'], [1184, 'Outside'], [1306, 'Slope']].forEach((q) => T(cv, q[1], q[0], 94, 25, BLUE, 'end')); T(cv, 'Result', 1346, 94, 25, BLUE);
        if (!all.length) { T(cv, 'No run yet', 1056, 280, 34, W, 'middle', 400); return; }
        all.slice(0, 6).forEach((r, k) => {
            const y = 142 + k * 56, d = new Date(r.at), h = d.getHours(), on = r === run, res = r === best ? ['Best', GOLD] : r.down ? ['Downhill', ROSE] : ['Valid', GREEN];
            if (on || k % 2 === 0) cv.fillRect(548, y - 34, 1016, 51, alpha(tone(on ? '#2f8bff' : '#2f6fd0'), on ? 0.5 : 0.24));
            T(cv, MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate(), 564, y + 3, 29); T(cv, (h % 12 || 12) + ':' + ('0' + d.getMinutes()).slice(-2) + (h < 12 ? ' am' : ' pm'), 664, y + 3, 27, '#cfe2fb', 'start', 400); N(cv, r.s.toFixed(2), 888, y - 18, 23, 'end');
            [[1018, int(r.da), 'ft'], [1152, int(r.out), '\u00b0F'], [1280, f1(r.slope), '%']].forEach((q) => { N(cv, q[1], q[0], y - 17, 21, 'end', '#e3eefc'); T(cv, q[2], q[0] + 6, y + 3, 23); });
            cv.circle(1356, y - 7, 8, res[1]); T(cv, res[0], 1376, y + 3, 28); this.press(cv, 548, y - 34, 1016, 51, 'run ' + k, () => { this.runAt = r.at; this.tab = 0; });
        });
        T(cv, 'Tap a run to open its graph', 564, 486, 25, BLUE, 'start', 400);
    }

    /* ---- Weather ---- */
    weatherPage(cv, i) {
        const x = this.wx(), t = num(i.t.outside) ? F(i.t.outside) : x ? x.now.t : null;
        this.open(cv, 'blue'); T(cv, 'Current location', 172, 96, 25, W, 'start', 600); T(cv, fit(cv, x ? x.name : 'Not known yet', 40, 340, 400), 172, 142, 40, W, 'start', 400);
        const w = N(cv, int(t), 172, 173, 86); T(cv, '\u00b0F', 182 + w, 208, 46, W, 'start', 400);
        this.plate(cv, 540, 58, 1036, 224, 0.55); this.plate(cv, 540, 292, 1036, 208, 0.55);
        if (!x) { const off = this.get('weather') === false; T(cv, off ? 'The forecast is off in the settings' : 'No forecast yet', 1058, 180, 34, W, 'middle', 400); T(cv, off ? '' : fit(cv, this.eng ? this.eng.weather.state : '', 27, 960), 1058, 402, 27, SOFT, 'middle', 400); return; }
        T(cv, fit(cv, x.now.text, 31, 240), 172, 304, 31); D.wx(cv, x.now.pic === 'cloud' ? 'two' : x.now.pic, 452, 290, 1.15);
        [['High', x.today.hi, '\u00b0F'], ['Low', x.today.lo, '\u00b0F'], ['Feels like', x.now.feels, '\u00b0F'], ['Wind', x.now.wind, 'mph'], ['Humidity', x.now.rh, '%']].forEach((q, k) => { const y = 344 + k * 34; T(cv, q[0], 172, y, 26, SOFT, 'start', 400); N(cv, int(q[1]), 400, y - 19, 20, 'end'); T(cv, q[2], 409, y, 23); });
        T(cv, 'Next hours', 560, 90, 25, BLUE); T(cv, 'Next 7 days', 560, 322, 25, BLUE); if (x.age > 45) T(cv, 'From ' + (x.age < 120 ? x.age + ' min' : Math.round(x.age / 60) + ' h') + ' ago', 1556, 90, 24, x.old ? GOLD : BLUE, 'end', 400);
        const sep = alpha(tone('#8fc4ee'), 0.25);
        x.hours.forEach((q, k) => { const a = 610 + k * 128, v = int(q.t), b = NW(cv, v, 25); T(cv, q.h, a, 130, 27, k ? W : '#7fe3ff', 'middle', k ? 500 : 600); D.wx(cv, q.pic, a, 170, 1.35); N(cv, v, a - 5, 209, 25, 'middle'); T(cv, '\u00b0', a - 1 + b / 2, 228, 30); if (num(q.rain)) T(cv, q.rain + ' %', a, 264, 23, '#8fd0ff', 'middle'); if (k) cv.line(a - 64, 112, a - 64, 264, 1.2, sep); });
        x.days.forEach((q, k) => { const a = 614 + k * 147; T(cv, q.d, a, 358, 28, W, 'middle'); D.wx(cv, q.pic, a, 396, 1.3); N(cv, int(q.hi), a - 32, 431, 22, 'middle'); N(cv, int(q.lo), a + 36, 431, 22, 'middle', '#8fb9e8'); if (num(q.rain)) T(cv, q.rain + ' %', a, 484, 23, '#8fd0ff', 'middle'); if (k) cv.line(a - 73, 342, a - 73, 484, 1.2, sep); });
    }

    /** The cluster's two left corners, each with a symbol of its own. */
    symbolsPage(cv) {
        const Names = require('./art_names'), who = this.get('name') || 'shounki', L = [['none', 'NOTHING'], ['khanda', 'KHANDA', 'symbol khanda'], ['ik', 'IK ONKAR', 'symbol ik'], ['chand', 'AAD CHAND', 'symbol chand'], ['ashtbhuj', 'ASHTBHUJ', 'symbol ashtbhuj'], ['emblem', 'TRICOLOR S', 'tri s'], ['outline', 'OUTLINE S', 'tri join s'], ['name', 'NAME', 'line ' + (who === 'none' ? 'shounki' : who)], ['mine', 'MY LOGO', 'my logo']];
        this.open(cv, 'blue'); T(cv, 'My logo: logo.png on a USB stick, then', 1216, 62, 23, SOFT, 'end', 400); this.button(cv, 1236, 39, 330, 34, 'LOAD FROM USB', 0, 'load logo', () => this.say(this.eng.loadLogo()), 25);
        [['mark', 'Cluster, top left', 46, 'ik'], ['badge', 'Cluster, bottom left', 202, 'ashtbhuj'], ['hudMark', 'Head-up display', 358, 'none']].forEach((r, n) => {
            T(cv, r[1], 172, r[2] + 20, 25, W, 'start', 600); const now = this.get(r[0]) || r[3];
            L.forEach((q, k) => {
                const x = 172 + k * 156, y = r[2] + 34, on = q[0] === now, bg = on ? '#2477dc' : '#0f2c60', a = q[2] && Names[q[2]];
                this.plain(cv, x, y, 149, 114, on); C(cv, q[1], x + 72, y + 105, 21, W, 'middle'); if (q[0] === 'mine' && !a) C(cv, '+', x + 78, y + 66, 60, SOFT, 'middle');
                if (a) { const id = 0x62626350 + (on ? 16 : 0) + k, h = Math.min(74, a.h), w = a.w * h / a.h, f = Math.min(1, 122 / w), p = { w: a.w, h: a.h, lw: w * f, lh: h * f }; const kk = q[2] + (a.key || '') + tone(bg); if (this['sy' + id] !== kk) { this['sy' + id] = kk; const own = a.rgba, px = own ? Buffer.alloc(a.w * a.h) : require('zlib').inflateSync(Buffer.from(a.z, 'base64')), c = D.rgb(D.warm(tone(bg))), ink = D.rgb(D.warm(W)), out = new Uint8Array(a.w * a.h * 4); for (let i = 0; i < px.length; i++) { const v = (own ? own[i * 4 + 3] : px[i]) / 255, u = i % a.w - 0.58 * (44 - Math.floor(i / a.w)), k3 = q[0] === 'emblem' && u < 58 ? D.rgb(D.warm(u < 17.5 ? '#3f97f0' : u < 37.5 ? '#2159bd' : '#db2e59')) : ink; for (let j = 0; j < 3; j++) out[i * 4 + j] = c[j] + ((own ? own[i * 4 + j] : k3[j]) - c[j]) * v; out[i * 4 + 3] = 255; } setImage(id, a.w, a.h, out); } cv.image(id, x + 76 - p.lw / 2, y + 43 - p.lh / 2, p.lw, p.lh); }
                this.press(cv, x, y, 149, 114, r[0] + ' ' + q[0], () => { if (q[0] === 'mine' && !a) this.say(this.eng.loadLogo()); if (q[0] !== 'mine' || Names['my logo']) this.set(r[0], q[0]); });
            });
        });
    }
    /** The two boxes at the bottom of the cluster the driver picks, each for every look. */
    boxesPage(cv) {
        this.open(cv, 'blue');
        [['Second box', 'box', BOXES, 'oil', 78], ['Third box', 'tile', TILES, 'valves', 302]].forEach((b) => {
            T(cv, b[0], 172, b[4], 27, W, 'start', 600);
            ['Road', 'Sport', 'Track'].forEach((l, n) => {
                const y = b[4] + 16 + n * 58, key = b[1] + l, now = this.get(key) || b[3]; T(cv, l, 172, y + 33, 26, SOFT, 'start', 400);
                b[2].forEach((q, k) => this.button(cv, 262 + k * 163, y, 158, 48, q[1], now === q[0], key + q[0], () => this.set(key, q[0]), 24));
            });
        });
        T(cv, 'First box: RWD, or DSC OFF while it is off', 1098, 352, 24, SOFT, 'start', 400); T(cv, 'Last box: ROAD, SPORT or TRACK', 1098, 386, 24, SOFT, 'start', 400);
    }
    /* ---- the theme's own switches ---- */
    themePage(cv, i, st) {
        const e = this.eng, on = this.get('enabled') !== false, hud = this.get('hud') !== false, X = 172, lab = (s, x, y) => T(cv, s, x, y, 24, SOFT, 'start', 400);
        this.open(cv, 'blue');
        if (this.more && st) {
            this.button(cv, 1372, 52, 180, 46, 'BACK', 0, 'less', () => { this.more = false; }, 25); T(cv, this.snd ? 'Engine sound from the speakers' : 'What the car and the renderer say', X, 84, 27);
            this.button(cv, 1130, 52, 230, 46, this.snd ? 'THE REST' : 'ENGINE SOUND', 0, 'sound list', () => { this.snd = !this.snd; }, 25);
            if (this.snd) {
                const a = st.asd || {};
                T(cv, 'BMW plays an engine sound through the speakers. These ask the car to turn it off, or for one of its own four sounds.', X, 140, 25, W, 'start', 400);
                [['off', 'OFF'], [1, 'SOUND 1'], [2, 'SOUND 2'], [3, 'SOUND 3'], [4, 'SOUND 4']].forEach((q, k) => this.button(cv, X + k * 218, 172, 210, 60, q[1], a.k === q[0], 'asd ' + q[0], () => this.say(e.askSound(q[0])), 30));
                T(cv, a.text || 'Nothing asked for since the app started', X, 286, 28, W, 'start', 500);
                T(cv, 'The car does not say which one is on now, so listen for the difference. Only while parked.', X, 330, 24, SOFT, 'start', 400);
                return;
            }
            st.lines.forEach((l, k) => { const w3 = k < 6, q = k - 6, x = w3 || q % 2 === 0 ? X : 880, y = 126 + (w3 ? k : 6 + (q >> 1)) * 31; T(cv, l[0], x, y, 22, '#a9cdf5'); T(cv, fit(cv, l[1], 22, w3 ? 1220 : 520, 400), x + 160, y, 22, W, 'start', 400); });
            return;
        }
        this.button(cv, X, 50, 230, 50, on ? 'CLUSTER ON' : 'CLUSTER OFF', on, 'on', () => this.set('enabled', !on), 30); this.button(cv, X + 238, 50, 190, 50, hud ? 'HUD ON' : 'HUD OFF', hud, 'hud', () => this.set('hud', !hud), 30);
        T(cv, fit(cv, st ? st.reason + (st.detail ? ': ' + st.detail : '') : 'Not started: see the log', 26, 380), X + 450, 72, 26); T(cv, st && st.lost !== null && st.lost !== undefined ? (st.lost ? 'At ' + st.lost + '. ' : '') + 'Park before you switch it on' : 'Off brings BMW\'s display back', X + 450, 98, 22, SOFT, 'start', 400);
        const row = (list, key, x, y, w, now) => list.forEach((q, k) => this.button(cv, x + k * (w + 4), y, w, 44, q[1], (this.get(key) || now) === q[0], key + q[0], () => this.set(key, q[0]), 26));
        lab('Cluster look', X, 134); row(LOOKS, 'look', X, 142, 190, 'm');
        T(cv, 'Shift lights', 1144, 81, 24, SOFT, 'end', 400); row([['top', 'TOP'], ['middle', 'MIDDLE'], ['off', 'OFF']], 'shiftLights', 1160, 52, 132, 'top');
        const blk = this.get('shiftStyle') === 'block'; lab('Style', 1160, 134); this.button(cv, 1160, 142, 90, 44, blk ? 'BLOCK' : 'BAR', 0, 'shiftStyle', () => this.set('shiftStyle', blk ? 'bar' : 'block'), 26);
        T(cv, 'Bottom of the cluster', 1258, 134, 24, SOFT, 'start', 400); this.button(cv, 1258, 142, 308, 44, 'BOXES', 0, 'boxes', () => this.go('boxes'), 26);
        lab('Name', X, 218); row(NAMES, 'name', X, 226, 132, 'shounki'); lab('Lettering', 1000, 218); row(FONTS, 'nameFont', 1000, 226, 180, 'brush');
        lab('Color', X, 302); const now = Accent.get(this.get('color')).id;
        Accent.LIST.forEach((a, k) => { const x = X + k * 139, h = '#' + a.rgb.map((v) => ('0' + Math.round(v * 255).toString(16)).slice(-2)).join(''); this.plain(cv, x, 310, 135, 44, a.id === now); cv.quad([[x + 26, 322], [x + 46, 322], [x + 38, 343], [x + 18, 343]], h); if (a.red) cv.quad([[x + 36, 322], [x + 46, 322], [x + 38, 343], [x + 28, 343]], a.red); C(cv, COLORS[a.id], x + 46, 340, 18); this.press(cv, x, 310, 150, 44, 'color ' + a.id, () => this.set('color', a.id)); });
        
        const flip = (l, key, x, w, off) => { const v = off ? this.get(key) === true : this.get(key) !== false; lab(l, x, 386); this.button(cv, x, 394, w, 44, v ? 'ON' : 'OFF', v, key, () => this.set(key, !v), 26); };
        flip('M1, M2 gauges', 'sideGauges', X, 160); flip('Weather', 'weather', 380, 150); flip('Wheel menu', 'wheelMenu', 578, 150); flip('Amber at night', 'autoAmber', 776, 160, true); lab('HUD boost', 1000, 386); row([['num', 'NUMBERS'], ['bar', 'BAR']], 'hudBoost', 1000, 394, 122, 'bar'); lab('HUD rev gauge', 1256, 386); row([['auto', 'AUTO'], ['l', 'L'], ['line', 'STRAIGHT']], 'hudTach', 1256, 394, 106, 'auto');
        if (!e || !st) return;
        this.button(cv, X, 456, 200, 44, st.demo ? 'STOP DEMO' : 'PLAY DEMO', st.demo, 'demo', () => (st.demo ? e.stopDemo() : this.say(e.startDemo())), 26); this.button(cv, X + 208, 456, 200, 44, 'TEST GRID', st.test, 'test', () => this.say(e.testPattern(!st.test)), 26); this.button(cv, X + 416, 456, 200, 44, 'DETAILS', 0, 'more', () => { this.more = true; }, 26); this.button(cv, X + 624, 456, 200, 44, 'WIDGETS', 0, 'widgets', () => this.go('widgets'), 26); this.button(cv, X + 832, 456, 200, 44, 'SYMBOLS', 0, 'symbols', () => this.go('symbols'), 26);
        const st2 = this.get('stripe') !== false; this.button(cv, X + 1040, 456, 160, 44, st2 ? 'STRIPE ON' : 'STRIPE OFF', st2, 'stripe', () => this.set('stripe', !st2), 26);
        const bo = this.get('startup') !== false; this.button(cv, X + 1208, 456, 200, 44, bo ? 'STARTUP ON' : 'STARTUP OFF', bo, 'startup', () => { this.set('startup', !bo); if (!bo) e.playStartup(); }, 26);
    }
}
module.exports = { Center, WIDGETS, PAGES };
