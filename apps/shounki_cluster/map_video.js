'use strict';
/**
 * map_video.js - the phone's map handed to the centre screen's renderer as a video, so that the graphics chip turns its
 * colours into the screen's and this app only copies rows. Node 8.
 *
 * mgu-render's "Video" (its PROTOCOL.md): a file /dev/shm/mgu-video-<name>, a 64 byte head and frames of 4:2:0 after it,
 * three in turn, so that the one being read is never the one being written.
 *
 *   put(p, w, h)   the piece w x h (both even) from the middle of picture p; false when the file cannot be written
 *   path           the file, a new one for each size
 *   close()
 */
const fs = require('fs');
const HEAD = 64, SLOTS = 3, DIR = process.env.SHOUNKI_SHM || '/dev/shm';
const NAME = 'mgu-video-shounki-', GONE_MS = 3000;
let made = 0;
/** Files an app before this one left behind when it was killed. */
function sweep() { try { fs.readdirSync(DIR).filter((f) => f.indexOf(NAME) === 0 && f.indexOf(NAME + process.pid + '-') !== 0).forEach((f) => { try { fs.unlinkSync(DIR + '/' + f); } catch (e) { /* not ours */ } }); } catch (e) { /* no such folder */ } }
/** Later: the renderer may only now be on its way to open it. */
function remove(path, now) { const f = () => { try { fs.unlinkSync(path); } catch (e) { /* gone */ } }; if (now) f(); else { const t = setTimeout(f, GONE_MS); if (t.unref) t.unref(); } }

class MapVideo {
    constructor() { this.fd = -1; this.path = ''; this.w = 0; this.h = 0; this.seq = 0; this.slot = 0; this.buf = null; this.head = Buffer.alloc(HEAD); this.bad = false; }
    _open(w, h) {
        if (!made) sweep();
        this.close();
        this.path = DIR + '/' + NAME + process.pid + '-' + (++made % 1000);
        try { fs.unlinkSync(this.path); } catch (e) { /* none there */ }
        this.fd = fs.openSync(this.path, 'wx+', 0o644);
        this.w = w; this.h = h; this.seq = 0; this.slot = 0; this.buf = Buffer.alloc(w * h * 3 / 2);
        fs.ftruncateSync(this.fd, HEAD + SLOTS * this.buf.length);
    }
    put(p, w, h) {
        if (this.bad) return false;
        try {
            if (this.fd < 0 || w !== this.w || h !== this.h) this._open(w, h);
            const x0 = (p.w - w >> 2) * 2, y0 = (p.h - h >> 2) * 2, d = p.data, s = p.stride, b = this.buf, u0 = s * p.h, half = s >> 1, cw = w >> 1, ch = h >> 1, u1 = w * h, v1 = u1 + cw * ch;
            if (x0 === 0 && s === w) d.copy(b, 0, y0 * s, (y0 + h) * s); else for (let y = 0; y < h; y++) { const o = (y0 + y) * s + x0; d.copy(b, y * w, o, o + w); }
            for (let y = 0; y < ch; y++) { const o = u0 + ((y0 >> 1) + y) * s + (x0 >> 1); d.copy(b, u1 + y * cw, o, o + cw); d.copy(b, v1 + y * cw, o + half, o + half + cw); }
            this.slot = (this.slot + 1) % SLOTS; this.seq = this.seq + 1 >>> 0;
            if (fs.writeSync(this.fd, b, 0, b.length, HEAD + this.slot * b.length) !== b.length) throw new Error('short write');
            // "MGVF", version 1, size, frames so far, the newest one's place, places, BT.601, full range, planes
            [0x4656474d, 1, w, h, this.seq, this.slot, SLOTS, 0, 1, 0].forEach((v, k) => this.head.writeUInt32LE(v, k * 4));
            fs.writeSync(this.fd, this.head, 0, HEAD, 0);
            return true;
        } catch (e) { this.bad = true; this.close(); return false; }
    }
    close() { if (this.fd >= 0) { try { fs.closeSync(this.fd); } catch (e) { /* closed */ } remove(this.path); } this.fd = -1; this.path = ''; this.w = this.h = 0; }
}
/** The largest even piece of a pw x ph picture with the shape of w x h. */
function piece(pw, ph, w, h) {
    const k = Math.min(pw / w, ph / h), even = (v, most) => Math.max(16, Math.min(most & ~1, Math.round(v / 2) * 2));
    return [even(w * k, pw), even(h * k, ph)];
}
module.exports = { MapVideo, piece };
