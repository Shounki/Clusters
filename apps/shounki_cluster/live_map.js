'use strict';
/**
 * live_map.js - the phone's own map (CarPlay or Android Auto) as pictures for the centre screen. Node 8.
 *
 * Maps on cluster decodes the map for the cluster and shares each picture (cluster_map_pictures.js, its own client,
 * MPL-2.0, unchanged). They come only while its map is on the cluster or the head-up display: many a second while the map is
 * seen there, about one a second while the theme shows another page. So the engine keeps it running behind the cluster's panel
 * while a page here shows it (engine.js _behind). Read only while a page here shows the map.
 *
 *   ask(now)             each time a page wants the map: opens the feed, and keeps it for a while after
 *   on()                 there is a map to show
 *   draw(w, h, aspect)   RGBA of w x h cut from the middle of the newest picture, or null when nothing changed
 *   video(w, h)          the same as a video file of that shape, its path: every new picture goes straight to the renderer,
 *                        whose graphics chip does the colours (map_video.js); null when that cannot be
 */
const Pictures = require('./cluster_map_pictures');
const { MapVideo, piece } = require('./map_video');
const SOCK = process.env.SHOUNKI_MAP_PICTURES || undefined, EVERY_MS = 62, SLOW_MS = 250, KEEP_MS = 8000, FAST_MS = 28, VIDEO_SLOW_MS = 125;
const RV = new Int16Array(256), GV = new Int16Array(256), GU = new Int16Array(256), BU = new Int16Array(256);
for (let k = 0; k < 256; k++) { RV[k] = Math.round(1.402 * (k - 128)); GV[k] = Math.round(-0.714136 * (k - 128)); GU[k] = Math.round(-0.344136 * (k - 128)); BU[k] = Math.round(1.772 * (k - 128)); }

/** A w x h piece round the middle of a 4:2:0 picture, as large as fits, in RGBA. */
function cut(p, w, h) {
    const k = Math.min(p.w / w, p.h / h), x0 = (p.w - w * k) / 2, y0 = (p.h - h * k) / 2, d = p.data, out = new Uint8ClampedArray(w * h * 4), X = new Int32Array(w), u0 = p.stride * p.h, half = p.stride >> 1;
    for (let x = 0; x < w; x++) X[x] = Math.min(p.w - 1, x0 + (x + 0.5) * k | 0);
    for (let y = 0, o = 0; y < h; y++) {
        const sy = Math.min(p.h - 1, y0 + (y + 0.5) * k | 0), row = sy * p.stride, c = u0 + (sy >> 1) * p.stride;
        for (let x = 0; x < w; x++, o += 4) {
            const sx = X[x], l = d[row + sx], u = d[c + (sx >> 1)], v = d[c + half + (sx >> 1)];
            out[o] = l + RV[v]; out[o + 1] = l + GU[u] + GV[v]; out[o + 2] = l + BU[u]; out[o + 3] = 255;
        }
    }
    return new Uint8Array(out.buffer);
}
class LiveMap {
    constructor(log) { this.log = log; this.feed = null; this.shown = false; this.pic = null; this.n = 0; this.at = -1e12; this.asked = 0; this.key = ''; this.timer = null; this.every = EVERY_MS; this.cost = 0; this.vid = null; this.shape = null; this.vEvery = FAST_MS; this.vCost = 0; this.count = 0; this.rate = 0; this.rateAt = 0; }
    ask(now) {
        this.asked = now;
        if (this.feed) return;
        this.feed = Pictures.open({ map: (s) => { this.shown = s; if (!s) this.pic = null; }, picture: (p) => this._take(p) }, { sock: SOCK });
        this.timer = setInterval(() => { if (Date.now() - this.asked > KEEP_MS) this.stop(); }, 2000);
        if (this.timer.unref) this.timer.unref();
    }
    _take(p) {
        const now = Date.now(), vid = this.shape;
        if (now - this.at < (vid ? this.vEvery : this.every) || !(p.w > 1 && p.h > 1) || p.data.length < p.stride * p.h * 3 / 2) return;
        this.at = now; this.n++;
        // for the video the feed's own buffer is good enough (it holds the picture until the next one is read)
        if (vid) this.pic = { data: p.data }; else if (!this.pic || this.pic.data.length !== p.data.length) this.pic = { data: Buffer.alloc(p.data.length) };
        this.pic.w = p.w; this.pic.h = p.h; this.pic.stride = p.stride;
        this.count++; if (now - this.rateAt >= 2000) { this.rate = this.rateAt ? Math.round(this.count * 10000 / (now - this.rateAt)) / 10 : 0; this.count = 0; this.rateAt = now; }
        if (vid) this._send(p); else p.data.copy(this.pic.data);
    }
    /** One picture into the video, never more than about a fifth of the app's time. */
    _send(p) {
        const t = process.hrtime(), q = piece(p.w, p.h, this.shape[0], this.shape[1]);
        if (!this.vid) this.vid = new MapVideo(); this.wasVid = true;
        this.vid.put(p, q[0], q[1]);
        const d = process.hrtime(t); this.vCost += (d[0] * 1000 + d[1] / 1e6 - this.vCost) * 0.2; this.vEvery = Math.min(VIDEO_SLOW_MS, Math.max(FAST_MS, this.vCost * 5));
    }
    /** Asked for with every page: the file to draw at w x h. */
    video(w, h) {
        if (!this.on() || (this.vid && this.vid.bad)) { this.shape = null; return null; }
        const s = this.shape, q = piece(this.pic.w, this.pic.h, w, h), was = s && piece(this.pic.w, this.pic.h, s[0], s[1]);
        this.shape = [w, h];
        if (!s || q[0] !== was[0] || q[1] !== was[1]) this._send(this.pic);      // another shape: the picture at hand in it, now
        return this.vid && this.vid.path ? { path: this.vid.path, w: this.vid.w, h: this.vid.h } : null;
    }
    on() { return !!(this.feed && this.shown && this.pic); }
    draw(w, h) {
        const key = this.n + ' ' + w + 'x' + h;
        if (!this.on() || key === this.key) return null;
        this.key = key;
        // never more than about a sixth of the app's time: the cluster's pointers run in it too
        const t = process.hrtime(), px = cut(this.pic, w, h), d = process.hrtime(t);
        this.cost += (d[0] * 1000 + d[1] / 1e6 - this.cost) * 0.2; this.every = Math.min(SLOW_MS, Math.max(EVERY_MS, this.cost * 6));
        return px;
    }
    stop() { clearInterval(this.timer); if (this.feed) this.feed.close(); this.feed = null; this.shown = false; this.pic = null; this.key = ''; this.shape = null; if (this.vid) { this.vid.close(); this.vid = null; } }
}
module.exports = { LiveMap, cut };
