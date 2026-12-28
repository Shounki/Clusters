'use strict';
/**
 * hud.js - the head-up display beside the cluster theme: when it shows, and what goes out. Node 8.
 *
 * It shows only while the cluster theme does (the same safety rules) and the panel has been up for a moment, never while
 * another app holds the HUD (kit/hud_claim.js) or while a BMW route runs whose turns cannot be read: BMW's own
 * directions are hidden behind an app's HUD. cluster-render gives way to BMW's HUD lists and calls by itself.
 * Its errors stay here: the HUD goes for a minute, the cluster theme carries on.
 */
const { Canvas } = require('./kit/canvas');
const { HudClaim } = require('./kit/hud_claim');
const { Out, HUD_DEF, stamp } = require('./out');
const { buildHud } = require('./hud_view');
const NAMES = require('./art_names');
const Arrows = require('./rl_arrows');
const Accent = require('./accent');
const ID = 'shounki_cluster', AFTER_MS = 2000, REST_MS = 60000, FULL_MS = 15000, ARM_MS = 1000;
const WH = [255, 255, 255, 255], DIM = [95, 108, 122, 255];

/** The square cover (240 px, RGBA) as n x n. */
function small(px, n) {
    const m = Math.round(Math.sqrt(px.length / 4)), o = Buffer.alloc(n * n * 4), k = m / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const x0 = Math.floor(x * k), x1 = Math.max(x0 + 1, Math.floor((x + 1) * k)), y0 = Math.floor(y * k), y1 = Math.max(y0 + 1, Math.floor((y + 1) * k)); let r = 0, g = 0, b = 0, c = 0;
        for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const q = (j * m + i) * 4; r += px[q]; g += px[q + 1]; b += px[q + 2]; c++; }
        const w = (y * n + x) * 4; o[w] = r / c; o[w + 1] = g / c; o[w + 2] = b / c; o[w + 3] = 255;
    }
    return o;
}
class Hud {
    constructor(o) { this.log = o.log; this.now = o.now; this.socket = o.socket; this.OutClass = o.Out || Out; this.out = null; this.why = 'off'; this.upAt = null; this.restAt = -1e12; this.key = ''; this.claim = new HudClaim(ID, o.log); this.view = null; this.armAt = 0; this.err = ''; this.rest = REST_MS; this.othersAt = -1e12; this.others = []; }
    /** want: the setting. panelUp: the cluster theme is on the panel. i: the view's data. */
    tick(want, panelUp, i) {
        const now = this.now();
        try {
            if (!want || now - this.restAt < this.rest) { this.why = want ? (this.err || 'an error') + ', trying again' : 'off'; this._close(); return; }
            if (!panelUp) { this.upAt = null; this.why = 'waiting for the cluster theme'; this._hide(); return; }
            if (this.upAt === null) this.upAt = now;
            if (now - this.upAt < AFTER_MS) return;
            if (now - this.othersAt > 2000) { this.othersAt = now; this.others = HudClaim.others(ID); }
            if (this.others.length) { this.why = 'another app has the HUD: ' + this.others.join(', '); this._hide(); return; }
            if (i.nav.giveWay) { this.why = 'BMW\'s own directions'; this._hide(); return; }
            if (!this.out) { this.out = new this.OutClass({ log: this.log, now: this.now, socket: this.socket, def: HUD_DEF }); this.out.start(); }
            const s = this.out.state();
            if (s.quarantine) { this.why = s.quarantine; this._hide(); return; }
            // refused, mostly because the apps' shared memory was full for a moment: everything is given back and asked for anew
            if (s.layerError) { this.why = this.err = s.layerError; this.restAt = now; this.rest = FULL_MS; this._close(); return; }
            if (s.link !== 'ready') { this.why = s.link; return; }
            this.why = s.target;
            this.claim.hold(true);
            this.view = buildHud(i);
            this.out.batch(() => {
                if (this.view.turn && this.view.key !== this.key) { this.key = this.view.key; this._draw(this.view.turn, Accent.at(Accent.get(this.view.acc.id), 480, true).rgb.map((v) => Math.round(v * 255)).concat([255])); }
                if (this.view.cover && this.view.key !== this.key) { this.key = this.view.key; this.out.paint('arrow', small(this.view.cover.img, 110)); }
                const mk = this.view.mark && NAMES[this.view.mark], id = mk ? this.view.mark + (NAMES['my logo'] ? NAMES['my logo'].key : '') : '';
                if (mk && id !== this.mark) { this.mark = id; this.out.paint('black', stamp(mk, Buffer.alloc(140 * 72 * 4), 140, 72, 0, 140)); }
                this.out.setShown(true, false);
                this.out.apply(this.view);
                if (now - this.armAt >= ARM_MS) { this.armAt = now; this.out.watchdog(true); }
            });
        } catch (e) { this.log.error('HUD: ' + (e && e.stack || e)); this.restAt = now; this.rest = REST_MS; this.err = 'an error'; this._close(); }
    }
    /** The arrow and the lanes, only when the turn changes. */
    _draw(m, col) {
        const a = new Canvas(110, 110);
        Arrows.drawArrow(a, m, 55, 55, 1.3, WH, DIM);
        this.out.paint('arrow', Buffer.from(a.d.buffer, a.d.byteOffset, a.d.length));
        if (m.lanes) {       // a box a lane, the ones to take light
            const l = new Canvas(210, 38), n = Math.min(6, m.lanes.lanes.length), x0 = (210 - n * 35) / 2;
            m.lanes.lanes.slice(0, n).forEach((q, k) => {
                const x = x0 + k * 35, hi = !!q.hi;
                l.fillRect(x + 1, 0, 32, 38, hi ? [223, 231, 240, 255] : [54, 65, 77, 255]);
                Arrows.drawLanes(l, { lanes: [q] }, x + 5, 19, 24, [11, 15, 22, 255], hi ? [150, 160, 172, 255] : [195, 205, 216, 255]);
                [x + 3, x + 27].forEach((e) => l.fillRect(e, 0, 4, 38, hi ? [223, 231, 240, 255] : [54, 65, 77, 255]));
            });
            this.out.paint('lanes', Buffer.from(l.d.buffer, l.d.byteOffset, l.d.length));
        }
    }
    _hide() { this.claim.hold(false); if (this.out && this.out.shown) this.out.setShown(false, false); }
    _close() { this.claim.hold(false); if (this.out) { this.out.stop(); this.out = null; this.key = ''; this.mark = ''; } }
    /** The cluster comes first: what the HUD holds is given back while the cluster's own layers are refused. */
    yield() { if (this.out) { this.restAt = this.now(); this.rest = FULL_MS; this.err = 'the cluster needs the memory'; this._close(); } }
    stop() { this._close(); }
}
module.exports = { Hud };
