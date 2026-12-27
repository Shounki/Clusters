'use strict';
/**
 * logo.js - the driver's own symbol: a picture from a USB stick, kept in the app's data folder. Node 8.
 *
 *   load()     Theme > Symbols > Load: logo.png or logo.jpg from the stick's main folder; returns a line for the page
 *   names()    adds it to art_names as 'my logo' (cluster) and 'my logo hud', drawn in its own colors
 *
 * The stick is only read (the MGU apps find it at /media/usb, /media/usb1...). The file is copied to <data>/logo.img, so the
 * stick can go and an update of the theme keeps it. Nothing leaves the car. Clear edges are cut off; where a picture has a
 * black ground from corner to corner, the black counts as clear.
 */
const fs = require('fs'), path = require('path'), { decode } = require('./cover'), NAMES = require('./art_names');
const MAX_BYTES = 3 << 20, FILE = /^logo\.(png|jpe?g)$/i, DARK = 26, BOX = [118, 126], HUD = [84, 60];
function sticks(mounts) {
    let t = mounts;
    if (t === undefined) { try { t = fs.readFileSync('/proc/mounts', 'utf8'); } catch (e) { return []; } }
    return t.split('\n').map((l) => l.split(' ')[1] || '').filter((p) => /^\/media\/usb\d*$/.test(p));
}
/** What is not clear, as a box; a black ground is made clear first. */
function trim(img) {
    const w = img.width, h = img.height, d = img.data, at = (x, y) => (y * w + x) * 4, black = (o) => d[o + 3] > 250 && Math.max(d[o], d[o + 1], d[o + 2]) < DARK;
    if ([at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)].every(black)) for (let o = 0; o < d.length; o += 4) { const m = Math.max(d[o], d[o + 1], d[o + 2]); if (m < DARK * 2) d[o + 3] = m < DARK ? 0 : Math.round((m - DARK) / DARK * 255); }
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[at(x, y) + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
    if (x1 < 0) throw new Error('empty');
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
/** The box's part of the picture, as large as fits, each pixel the average of what it covers. */
function scale(img, b, box) {
    const k = Math.min(box[0] / b.w, box[1] / b.h), w = Math.max(1, Math.round(b.w * k)), h = Math.max(1, Math.round(b.h * k)), out = Buffer.alloc(w * h * 4), d = img.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const xa = b.x + Math.floor(x * b.w / w), ya = b.y + Math.floor(y * b.h / h), xb = Math.max(xa + 1, b.x + Math.floor((x + 1) * b.w / w)), yb = Math.max(ya + 1, b.y + Math.floor((y + 1) * b.h / h));
        let r = 0, g = 0, l = 0, a = 0, n = 0;
        for (let j = ya; j < yb; j++) for (let i = xa; i < xb; i++) { const o = (j * img.width + i) * 4, q = d[o + 3]; r += d[o] * q; g += d[o + 1] * q; l += d[o + 2] * q; a += q; n++; }
        const o = (y * w + x) * 4; if (a) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = l / a; out[o + 3] = a / n; }
    }
    return { w, h, rgba: out };
}
class Logo {
    constructor(dir, log, mounts) { this.file = path.join(dir || '.', 'logo.img'); this.log = log; this.mounts = mounts; this.id = 0; this.text = 'none'; }
    start() { let b; try { b = fs.readFileSync(this.file); } catch (e) { return; } try { this._take(b); } catch (e) { this.text = 'not read: ' + (e && e.message); this.log.warn('logo: ' + this.text); } }
    _take(b) {
        const img = decode(b), box = trim(img), a = scale(img, box, BOX), h = scale(img, box, HUD);
        this.id++; a.key = 'my' + this.id; NAMES['my logo'] = a; NAMES['my logo hud'] = h; this.text = img.width + ' x ' + img.height;
    }
    ready() { return !!NAMES['my logo']; }
    load() {
        const s = typeof this.mounts === 'function' ? this.mounts() : sticks();
        if (!s.length) return 'No USB stick found';
        let at = '';
        for (const d of s) { let l = []; try { l = fs.readdirSync(d); } catch (e) { /* gone */ } const n = l.filter((q) => FILE.test(q)).sort().reverse()[0]; if (n) { at = path.join(d, n); break; } }
        if (!at) return 'No logo.png or logo.jpg on the stick';
        try {
            if (fs.statSync(at).size > MAX_BYTES) return 'The picture is over 3 MB: save it smaller';
            const b = fs.readFileSync(at);
            this._take(b); fs.writeFileSync(this.file + '.new', b); fs.renameSync(this.file + '.new', this.file);
        } catch (e) { this.log.warn('logo: ' + (e && e.message)); return e && e.message === 'empty' ? 'The picture is empty' : 'This picture can\'t be read: save it as PNG, under 2000 x 2000'; }
        return 'Logo loaded: pick MY LOGO';
    }
}
module.exports = { Logo, sticks, trim, scale };
