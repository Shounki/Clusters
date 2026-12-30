'use strict';
/**
 * out.js - the theme on the cluster through cluster-render (target `panel`, 1920 x 720). Node 8.
 *
 *   start() / stop()       connect and make every layer, hidden; close: the service drops them all at once
 *   apply(view)            sends what changed since the last view (view.js build())
 *   setShown(on)           the theme appears and goes whole
 *   watchdog(on)           re-arms the fade the cluster plays if this app stops (needs a cluster that plays animations)
 *   state()                { link, target, holder, quarantine, layerError, hostState, ... }
 *
 * Modelled on markwwd/BMW-Apps' mt_cluster.js (MIT): the error rules, the shared watchdog value and the text fades.
 */
const EventEmitter = require('events');
const zlib = require('zlib');
const C = require('./mt_config');
const F = require('./mt_fonts');
const S = require('./shaders');
const V = require('./view');
const { mono } = require('./mt_clock');
const { Car3d } = require('./car3d');
const COVER = require('./cover').SIZE;
const NAMES = require('./art_names');
let ClusterRender = null;
try { ClusterRender = require('./cluster_render_client').ClusterRender; } catch (e) { /* tested without it */ }

const art = (n) => { const a = require('./art_' + n); return { a, px: () => zlib.inflateSync(Buffer.from(a.z, 'base64')) }; };
const PANEL = [0, 0, C.PANEL.w, C.PANEL.h];
/** The effect layers, bottom to top. */
const EFFECTS = [
    { name: 'plate', fs: S.plate, rect: PANEL, z: 0, one: ['u_plate', ['road', 'panel', 'm', 'simple']] },
    { name: 'side', fs: S.side, rect: [1440, 184, 464, 424], z: 1, tex: ['u_plate', 'side'] },
    { name: 'bandL', fs: S.band, rect: [160, 98, 300, 544], z: 10 },
    { name: 'bandR', fs: S.band, rect: [1460, 98, 300, 544], z: 10 },
    { name: 'bandM', fs: S.band, rect: [1168, 98, 490, 544], z: 10 },
    { name: 'dials', fs: S.dials, rect: [0, 0, 8, 8], z: 11 },
    { name: 'minis', fs: S.bars, rect: [0, 0, 8, 8], z: 11 },
    { name: 'bars', fs: S.bars, rect: [0, 0, 8, 8], z: 12 },
    { name: 'bars2', fs: S.bars, rect: [0, 0, 8, 8], z: 12 },
    { name: 'gm', fs: S.gmeter, rect: [0, 0, 8, 8], z: 12 },
    { name: 'gm2', fs: S.gmeter, rect: [0, 0, 8, 8], z: 12 },
    { name: 'pic', fs: S.pic, rect: [0, 0, 8, 8], z: 12 },
    { name: 'cover', fs: S.cover, rect: [0, 0, 8, 8], z: 12, draw: ['u_pic', COVER, COVER] },
    { name: 'still', fs: S.still, rect: [0, 0, 8, 8], z: 12, late: ['u_pic', 'still'] },
    { name: 'name', fs: S.mask, rect: [0, 0, 8, 8], z: 12, draw: ['u_pic', 560, 150, 'r8'] },
    { name: 'badge', fs: S.marks, rect: [0, 0, 8, 8], z: 12, draw: ['u_pic', 280, 208] },
    { name: 'turn', fs: S.picture, rect: [0, 0, 60, 60], z: 13, draw: ['u_pic', 60, 60] },
    { name: 'sign', fs: S.sign, rect: [622, 656, 48, 56], z: 13 },
    { name: 'mset', fs: S.mset, rect: [0, 0, 8, 8], z: 13 },
    { name: 'lights', fs: S.bars, rect: [0, 0, 8, 8], z: 13 },
    { name: 'tab', fs: S.tab, rect: [0, 0, 8, 8], z: 14 },
    { name: 'menu', fs: S.bars, rect: [0, 0, 8, 8], z: 14 },
    { name: 'boot', fs: S.boot, rect: PANEL, z: 40, draw: ['u_pic', 560, 150, 'r8'] },
    { name: 'test', fs: S.test, rect: PANEL, z: 900 },
];
const ARRAYS = { u_a: 'vec4', u_b: 'vec4', u_env: 'vec4' };
/** Text layers of each face: what any page needs at once, and a few more. The ones under the others are for the dark edge over the map. All apps together have 96 layers. */
const SLOTS = { fat: 2, blk: 10, bar: 18 }, UNDER = { fat: 1, blk: 3, bar: 4 };
const TEXT_W = 640;
/** The backgrounds of a look: only the current look's are held (0.6 MB each). A new look waits PLATE_MS for its own, the old ones go PLATE_OLD_MS later. */
const PLATES = { road: ['road', 'panel'], m: ['m', 'simple'] }, PLATE_MS = 400, PLATE_OLD_MS = 3000, PLATE_AGAIN_MS = 1000;
const pairOf = (look) => PLATES[look === 'road' ? 'road' : 'm'];
/** Pictures the theme can do without: one of these refused is only missing, it never takes the theme off the glass. */
const EXTRA = /^(tex |frame )?(still|cover|name|badge|turn|boot|pic|side|gm|gm2|sign|mset|tab|arrow|lanes|dot|black)$/, LATE_AGAIN_MS = 20000;
const PANEL_DEF = { app: C.RENDERER.app, target: C.PANEL.target, effects: EFFECTS, slots: SLOTS, under: UNDER, max: 128 };
/** The head-up display: its own connection, so that trouble there leaves the cluster alone. */
const HUD_DEF = { app: C.RENDERER.app + '_hud', target: 'hud', slots: { fat: 2, num: 8, lbl: 11 }, trim: { fat: (c) => c < 0x7F, num: (c) => c < 0x7F && !(c > 0x60 && 'gmift'.indexOf(String.fromCharCode(c)) < 0) || c === 0xB0 }, effects: [
    { name: 'black', fs: S.black, rect: [0, 0, 800, 480], z: 5, draw: ['u_pic', 140, 72] },
    { name: 'tach', fs: S.tach, rect: [122, 106, 560, 146], z: 6 },
    { name: 'stripes', fs: S.stripes, rect: [150, 126, 512, 28], z: 6 },
    { name: 'bars', fs: S.bars, rect: [190, 190, 484, 170], z: 7 },
    { name: 'arrow', fs: S.picture, rect: [372, 226, 110, 110], z: 7, draw: ['u_pic', 110, 110] },
    { name: 'lanes', fs: S.picture, rect: [410, 322, 210, 38], z: 7, draw: ['u_pic', 210, 38] },
    { name: 'dot', fs: S.dot, rect: [372, 200, 64, 64], z: 7 },
] };
const CAR = /^car( |$)/;
/** A symbol into an RGBA picture w x h at x: a mask becomes white, the driver's own keeps its colors. */
function stamp(a, out, w, h, x, wide) {
    const px = a.rgba || zlib.inflateSync(Buffer.from(a.z, 'base64'));
    for (let j = 0; j < Math.min(a.h, h); j++) for (let i = 0; i < Math.min(a.w, wide); i++) {
        const o = (j * w + x + i) * 4, s = j * a.w + i;
        if (a.rgba) px.copy(out, o, s * 4, s * 4 + 4); else { out[o] = out[o + 1] = out[o + 2] = 255; out[o + 3] = px[s]; }
    }
    return out;
}
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-4);

class Out extends EventEmitter {
    constructor(o) {
        super();
        this.log = o.log; this.now = o.now || mono; this.socket = o.socket || C.RENDERER.socket;
        this.Client = o.Client || ClusterRender;
        this.def = o.def || PANEL_DEF;
        this.car = this.def === PANEL_DEF ? new Car3d({ log: this.log, now: this.now }) : null;
        this.cr = null; this.errors = []; this.lost = 0;       // how often the display went away
       
        this._reset();
    }
    _reset() {
        this.wasWarm = false; this.warm = null; this.link = 'off'; this.target = 'idle'; this.holder = ''; this.quarantine = ''; this.layerError = ''; this.hostState = '';
        this.bad = {}; this.refusal = ''; this.refs = {}; this.names = {}; this.sent = {}; this.want = {}; this.slots = []; this.of = {};
        this.on = {}; this.shown = false; this.testOn = false; this.preload = false; this.alive = 0; this.aliveAnim = 0; this.connectAt = 0; this.hosted = null; this.features = {}; this.plateAt = {}; this.pair = null; this.pairAt = 0; this.plateNo = -1e12;
    }
    start() {
        if (this.cr) return;
        if (!this.Client) { this.link = 'unsupported'; return; }
        this._reset();
        const cr = this.cr = new this.Client(this.def.app, this.socket);
        this.link = 'connecting'; this.connectAt = this.now();
        cr.on('ready', () => {
            this.link = cr.texts ? 'ready' : 'unsupported';
            this.features = { text: !!cr.texts, values: !!cr.values, preload: !!cr.preload, map: !!cr.hostLayers };
            if (!cr.texts) this._err('hello', 'this cluster-render is too old: update it to 0.9.0 or newer');
            this.log.info('cluster-render ready: ' + JSON.stringify(this.features));
        });
        cr.on('disconnected', () => {
            this.link = 'connecting'; this.target = 'idle'; this.connectAt = this.now(); this.hostState = ''; this.bad = {}; this.refusal = ''; this._judge(); this._dropCar(cr);
            this.log.warn('cluster-render connection lost: reconnecting');
        });
        cr.on('layer', (ref, state, reason) => {
            const n = this.names[ref] || String(ref);
            if (CAR.test(n)) { if (state === 'error') this._carFail(reason); return; }
            if (state === 'error') {
                if (!this.bad[n]) this._err('layer ' + n, reason || 'refused');
                this.bad[n] = reason || 'error';
            } else delete this.bad[n];
            this._judge();
        });
        cr.on('target', (name, state, holder) => { if (name === this.def.target) { if (state === 'unavailable' && this.target !== 'unavailable') this.lost++; this.target = state; this.holder = holder || ''; } });
        cr.on('status', (text) => { if (this.onSlots) this.onSlots(text); });
        cr.on('quarantine', (reason) => { this.quarantine = reason || ''; });
        cr.on('hosting', (target, ev) => { if (target === 'map') this.hostState = ev.state || ''; });
        cr.on('refused', (op, ref, reason) => {
            const n = this.names[ref] || '';
            if (CAR.test(n)) { this._carFail(op + ' ' + (reason || 'refused')); return; }
            this._err(op + (n ? ' ' + n : ''), reason);
            const pl = /^tex (\w+)$/.exec(n);
            if (pl && this.plateAt[pl[1]] !== undefined && this.shown && this.on.plate !== pl[1]) {      // no room for the next look's background: the look there stays, the hidden 3D car makes room, and it is asked for again
                delete this.refs[n]; delete this.names[ref]; delete this.plateAt[pl[1]]; this.plateNo = this.now(); if (this.car && this.car.ref) this._dropCar(cr); return;
            }
            if (n === 'tex still') { delete this.refs[n]; this.lateAt = this.now(); }
            if (/not supported on this car/.test(reason || '')) this.link = 'unsupported';
            if (n && (!/^t\d/.test(n) || op === 'layer') && n !== 'test' && !EXTRA.test(n) && ['layer', 'bind', 'asset', 'uniform', 'font'].indexOf(op) >= 0) { if (!this.refusal) this.refusal = n + ': ' + (reason || op + ' refused'); this._judge(); }
        });
        this._build();
        cr.connect();
    }
    stop() { if (this.car) this.car.reset(); if (this.cr) { try { this.cr.close(); } catch (e) { /* closing anyway */ } } this.cr = null; this._reset(); }

    /** The 3D car is an extra: what goes wrong there stays there. */
    _carFail(why) { if (this.car && !this.car.failed) { this.car.fail(why); if (this.cr) this._dropCar(this.cr);      // what it had taken goes back to the others; the first word is the cause: what follows only follows from it
            this.errors.push('3D car: ' + why); if (this.errors.length > 12) this.errors.shift(); } }
    /** Made again bit by bit when its page is next open, not all at once with the theme after a lost connection. */
    _dropCar(cr) { const c = this.car; if (!c || !c.ref) return; cr.drop(c.ref); if (c.tex) cr.drop(c.tex); c.reset(); }
    /** An effect layer in error, or any refused: half a theme is never shown. A label in error is only missing. */
    _judge() {
        const k = Object.keys(this.bad).filter((n) => !/^t\d/.test(n) && n !== 'test' && !EXTRA.test(n));
        this.layerError = this.refusal || (k.length ? k[0] + ': ' + this.bad[k[0]] : '');
    }
    _err(what, reason) { this.errors.push(what + ': ' + reason); if (this.errors.length > 12) this.errors.shift(); this.log.warn('cluster-render: ' + what + ': ' + reason); }

    /** A face as this display uses it: the head-up display needs a few letters of two of them. */
    _face(k) { const d = this.def, t = d.trim && d.trim[k]; if (!t) return F[k]; const m = d.cut || (d.cut = {}); return m[k] || (m[k] = F.subset(F[k], t)); }
    _build() {
        const cr = this.cr, target = this.def.target, add = (n, ref) => { this.refs[n] = ref; this.names[ref] = n; return ref; };
        const fonts = {};
        Object.keys(this.def.slots).map((k) => this._face(k)).forEach((f) => {
            const a = add('atlas ' + f.name, cr.asset({ target, format: 'r8', w: f.w, h: f.h, sampling: 'bilinear' }));
            cr.pixels(a, null, f.pixels());
            fonts[f.name] = add('font ' + f.name, cr.font(a, { line: f.line, glyphs: F.glyphTable(f), kerning: F.kerningTable(f), sdf: f.sdf }));
        });
        const alive = this.alive = add('alive', cr.value({ target, type: 'float', v: 1 }));
        this.def.effects.forEach((e) => {
            const r = e.rect, ref = add(e.name, cr.effect({ target, klass: 'content', z: e.z, x: r[0], y: r[1], w: r[2], h: r[3], visible: false, fs: e.fs() }));
            cr.uniform(ref, 'u_alive', [1]);
            if (e.tex) {
                const p = art(e.tex[1]), as = add('tex ' + e.tex[1], cr.asset({ target, format: p.a.format, w: p.a.w, h: p.a.h, sampling: 'bilinear' }));
                cr.pixels(as, null, p.px());
                cr.bind(ref, e.tex[0], as);
            }
            if (e.one) {      // one of several pictures at a time
                const l = this.pair = pairOf(this.look); l.forEach((k) => this._plate(k));
                cr.bind(ref, e.one[0], this.refs['tex ' + l[0]]);
                this.on = Object.assign(this.on || {}, { [e.name]: l[0] });
            }
            if (e.draw) {     // a picture the app draws while it runs: clear at first
                const as = add('tex ' + e.name, cr.asset({ target, format: e.draw[3] || 'rgba8', w: e.draw[1], h: e.draw[2], sampling: 'bilinear' }));
                cr.pixels(as, null, Buffer.alloc(e.draw[1] * e.draw[2] * (e.draw[3] ? 1 : 4)));
                cr.bind(ref, e.draw[0], as);
            }
            if (alive) cr.link(ref, 'u_alive', alive);
            this.sent[e.name] = { rect: r.slice(), u: {}, vis: false };
            this._uniform(e.name, 'u_rect', r);
        });
        let n = 0;
        [this.def.under || {}, this.def.slots].forEach((set, top) => Object.keys(set).forEach((face) => {
            for (let k = 0; k < set[face]; k++) {
                const name = 't' + n++;
                const ref = add(name, cr.text({ target, klass: 'content', z: top ? 30 : 29, x: 0, y: 0, w: TEXT_W, h: 40, visible: false, font: fonts[face], max: this.def.max || 32, align: 'left', spacing: 0, size: 40, color: [1, 1, 1, 1], text: '' }));
                this.slots.push({ name, ref, face, under: !top, id: null, s: '', key: '', color: null, vis: false, anim: 0, armAt: -1e12 });
            }
        }));
    }
    _plate(k) {
        if (this.refs['tex ' + k]) return;
        const p = art(k), as = this.cr.asset({ target: this.def.target, format: p.a.format, w: p.a.w, h: p.a.h, sampling: 'bilinear' });
        this.refs['tex ' + k] = as; this.names[as] = 'tex ' + k; this.plateAt[k] = this.now();
        this.cr.pixels(as, null, p.px());
    }
    /** Whether the look's backgrounds are with the cluster (sent now if not): until then the old look stays, whole. */
    holds(look) {
        if (!this.cr || this.def !== PANEL_DEF) return true;
        const l = pairOf(look), now = this.now();
        if (l !== this.pair) { this.pair = l; this.pairAt = now; }
        if (now - this.plateNo < PLATE_AGAIN_MS) return false;
        l.forEach((k) => this._plate(k));
        if (now - this.pairAt > PLATE_OLD_MS) Object.keys(this.plateAt).forEach((k) => {
            const ref = this.refs['tex ' + k];
            if (l.indexOf(k) >= 0 || !ref || this.on.plate === k) return;
            this.cr.drop(ref); delete this.refs['tex ' + k]; delete this.names[ref]; delete this.plateAt[k];
        });
        return !this.shown || l.every((k) => now - this.plateAt[k] >= PLATE_MS);
    }
    _uniform(layer, name, v) {
        const s = this.sent[layer];
        if (same(s.u[name], v)) return;
        s.u[name] = v.slice();
        this.cr.uniform(this.refs[layer], name, v, ARRAYS[name] ? { type: ARRAYS[name] } : undefined);
    }
    /** The background, the name and the badge the view asks for. */
    _pictures(view) {
        const cr = this.cr, on = this.on || (this.on = {});
        if (view.plate && on.plate !== view.plate && this.refs['tex ' + view.plate]) { on.plate = view.plate; cr.bind(this.refs.plate, 'u_plate', this.refs['tex ' + view.plate]); }
        if (view.badge && on.badge !== view.badge) {
            on.badge = view.badge; const out = Buffer.alloc(280 * 208 * 4);
            view.badge.split('|').slice(0, 2).forEach((k, n) => { const a = NAMES[k]; if (a) stamp(a, out, 280, 208, n * 150, n ? 130 : 150); });
            this.paint('badge', out);
        }
        [['name', 560, 150], ['boot', 560, 150]].forEach((q) => {
            const k = view[q[0]];
            if (!k || on[q[0]] === k) return;
            on[q[0]] = k;
            const a = NAMES[k], px = zlib.inflateSync(Buffer.from(a.z, 'base64')), out = Buffer.alloc(q[1] * q[2]);
            for (let y = 0; y < Math.min(a.h, q[2]); y++) px.copy(out, y * q[1], y * a.w, y * a.w + Math.min(a.w, q[1]));
            this.paint(q[0], out);
        });
        this.def.effects.forEach((e) => {       // a picture that is wanted once in a while: made then
            if (!e.late || this.now() - (this.lateAt === undefined ? -1e12 : this.lateAt) < LATE_AGAIN_MS || !view.layers[e.name] || this.refs['tex ' + e.name]) return;
            const p = art(e.late[1]), as = cr.asset({ target: this.def.target, format: p.a.format, w: p.a.w, h: p.a.h, sampling: 'bilinear' });
            this.refs['tex ' + e.name] = as; this.names[as] = 'tex ' + e.name;
            cr.pixels(as, null, p.px()); cr.bind(this.refs[e.name], e.late[0], as);
        });
    }
    /** Runs fn and sends all it sends in one write, so the cluster gets a frame whole. */
    batch(fn) {
        const k = this.cr && this.cr.sock;
        if (!k || !k.cork) { fn(); return; }
        k.cork();
        try { fn(); } finally { k.uncork(); }
    }
    /** What the cluster shows, slot by slot: the answer comes to onSlots(text). */
    askSlots() { if (this.cr && this.link === 'ready') this.cr.status(); }
    busy() { return !!(this.cr && this.cr.blocked); }

    apply(view) {
        if (!this.cr) return;
        this.want = {};
        const off = this.off = view.off || [0, 0];
        Object.keys(view.layers).forEach((n) => {
            const l = view.layers[n], s = this.sent[n];
            this.want[n] = true;
            if (l.rect) {
                const r = l.rect.map((v) => Math.round(v));
                if (!same(s.rect, r)) { s.rect = r; if (!l.place && !view.off) this.cr.set(this.refs[n], { x: r[0], y: r[1], w: r[2], h: r[3] }); this._uniform(n, 'u_rect', r); }
            }
            if (view.off) {        // where it goes on the glass, apart from the place it was laid out at
                const e = this.def.effects.find((x) => x.name === n), p = (l.place || l.rect || e.rect).map((v, k) => Math.round(v + (k < 2 ? off[k] : 0)));
                if (!same(s.at, p)) { s.at = p; this.cr.set(this.refs[n], { x: p[0], y: p[1], w: p[2], h: p[3] }); }
            }
            Object.keys(l.u || {}).forEach((u) => this._uniform(n, u, l.u[u]));
        });
        if (view.acc) this.def.effects.forEach((e) => { if (!e.draw) this._uniform(e.name, 'u_acc', this.def === HUD_DEF && view.acc.uHud || view.acc.u); });
        { const w = view.acc && view.acc.warm, c = w ? w.map((v) => Math.round((1 - v) * 100) / 100) : [0, 0, 0]; this.warm = w || null; if (w || this.wasWarm) this.def.effects.forEach((e) => this._uniform(e.name, 'u_cold', c)); if (w) this.wasWarm = true; }
        if (this.def === PANEL_DEF) this._pictures(view);
        this._texts(view.texts);
        this._map(view.map);
        this._visible();
        if (this.car) this.car.want(this.cr, view.car && this.shown && !this.testOn && this.link === 'ready' ? view.car : null, this.alive, (n, ref) => { this.names[ref] = n; });
    }
    /** New pixels for a drawn picture (RGBA, whole). */
    paint(name, px) { if (this.cr) this.cr.pixels(this.refs['tex ' + name], null, px); }
    /** The rev pointer alone, between two whole views. */
    move(layer, v) { if (this.cr && this.want[layer]) this._uniform(layer, 'u_rev', v); }

    /** One value of the start's animation, between two whole views. */
    step(layer, name, v) { if (this.cr && this.want[layer]) this._uniform(layer, name, v); }

    _texts(T) {
        this.slots.forEach((q) => { if (q.id !== null && (!T[q.id] || T[q.id].face !== q.face || !!T[q.id].under !== q.under)) { delete this.of[q.id]; q.id = null; } });
        Object.keys(T).forEach((id) => {
            const t = this.warm ? Object.assign({}, T[id], { color: T[id].color.map((v, k) => (k < 3 ? v * this.warm[k] : v)) }) : T[id];
            let q = this.of[id];
            if (!q) {
                q = this.slots.find((x) => x.id === null && x.face === t.face && x.under === !!t.under);
                if (!q) { if (!this.full) { this.full = true; this.log.warn('no text layer left for ' + id); } return; }
                q.id = id; this.of[id] = q;
            }
            const f = this._face(t.face), k = t.fs / f.size, size = Math.round(f.line * k * 100) / 100, h = Math.ceil(size), top = Math.round(t.y - f.ascent * k) + this.off[1];
            const gap = !f.glyphs[0xF000] ? 0 : Math.ceil((/[\ue200-\ue3ff]/.test(t.s) ? 46 * k : 10) / k), room = gap * k, str = t.align === 'center' ? t.s : t.align === 'right' ? t.s + F.gap(gap) : F.gap(gap) + t.s;
            const tw = Math.max(TEXT_W, t.w || 0) + (t.w ? 2 * room : 0), x = Math.round(t.align === 'right' ? t.x + room - tw : t.align === 'center' ? t.x - tw / 2 : t.x - room) + this.off[0], key = [x, top, tw, h, t.align, size].join(' ');
            if (q.key !== key) {
                q.key = key;
                this.cr.set(q.ref, { x, y: top, w: tw, h });
                this.cr.textStyle(q.ref, { size, align: t.align });
            }
            if (q.s !== str) { q.s = str; this.cr.setText(q.ref, str); }
            if (!same(q.color, t.color)) { q.color = t.color.slice(); this.cr.textStyle(q.ref, { color: t.color }); if (this.dimText !== undefined) q.armAt = -1e12; }
        });
    }
    /** Where the phone's map goes in the theme, or null: back to its own place. */
    _map(r) {
        const want = r && this.shown ? JSON.stringify(r) : null;
        if (want === this.hosted || this.def.target !== C.PANEL.target) return;
        this.hosted = want;
        if (!this.cr.host) return;
        if (r && want) this.cr.host(C.PANEL.target, Object.assign({ target: 'map' }, r)); else { this.cr.unhost('map'); this.hostState = ''; }
    }
    _visible() {
        const cr = this.cr;
        this.def.effects.forEach((e) => {
            const s = this.sent[e.name], v = e.name === 'test' ? this.testOn && this.shown : this.shown && !this.testOn && !!this.want[e.name];
            if (s.vis !== v) { s.vis = v; cr.set(this.refs[e.name], { visible: v }); }
        });
        this.slots.forEach((q) => { const v = this.shown && !this.testOn && q.id !== null; if (q.vis !== v) { q.vis = v; cr.set(q.ref, { visible: v }); if (!v && q.anim) { cr.stop(q.ref, q.anim); q.anim = 0; } } });
    }
    setShown(on, test) {
        if (!this.cr || (this.shown === !!on && this.testOn === !!test)) return;
        if (this.shown !== !!on) this.log.info(on ? 'theme shown' : 'theme hidden');
        this.shown = !!on; this.testOn = !!test;
        if (!on) { this._map(null); this.watchdog(false); }
        this._visible();
        if (this.car && (!on || test)) this.car.want(this.cr, null);
    }
    setPreload(on) { if (this.cr && this.refs.plate && this.preload !== on) { this.preload = on; this.cr.set(this.refs.plate, { preload: on }); } }

    /** While shown, re-armed every watchdogArmMs: 1 is held for watchdogHoldMs, then fades to 0 unless it is armed again. */
    watchdog(on) {
        const T = C.TIMING, cr = this.cr;
        if (!cr || !this.alive || !this.features.values) return;
        if (!on) {
            if (this.aliveAnim) { cr.stop(this.alive, this.aliveAnim); this.aliveAnim = 0; }
            this.slots.forEach((q) => { if (q.anim) { cr.stop(q.ref, q.anim); q.anim = 0; } q.armAt = -1e12; });
            return;
        }
        this.aliveAnim = cr.animate(this.alive, { property: 'value', anim: this.aliveAnim || undefined, keys: '0:1 ' + T.watchdogHoldMs + ':1 ' + (T.watchdogHoldMs + T.watchdogFadeMs) + ':0' });
        // text layers cannot follow the shared value: a fade of their own colour (premultiplied), a few at a time
        const now = this.now();
        this.slots.filter((q) => q.vis && q.color && now - q.armAt >= T.textArmMs).sort((a, b) => a.armAt - b.armAt).slice(0, T.textsAtOnce).forEach((q) => {
            const c = q.color.map((v) => Math.round(v * 1000) / 1000).join(',');
            q.armAt = now;
            q.anim = cr.animate(q.ref, { property: 'uniform', name: 'u_color', anim: q.anim || undefined, keys: '0:' + c + ' ' + T.textHoldMs + ':' + c + ' ' + (T.textHoldMs + T.watchdogFadeMs) + ':0,0,0,0' });
        });
    }
    state() {
        // no service after 10 s: say so
        const down = this.link === 'connecting' && this.now() - this.connectAt > 10000;
        return { link: down ? 'down' : this.link, target: this.target, holder: this.holder, quarantine: this.quarantine, layerError: this.layerError, hostState: this.hostState, features: this.features, errors: this.errors.slice(-3), shown: this.shown, lost: this.lost };
    }
}
module.exports = { Out, EFFECTS, SLOTS, HUD_DEF, stamp };
