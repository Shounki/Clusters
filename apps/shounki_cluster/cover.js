'use strict';
/**
 * cover.js - the playing song's cover, for the Music page and the centre screen. Read-only, Node 8.
 *
 * Two places, whichever has it first: HmiMediaState.coverArt (a JPEG or PNG, whole or in pieces: totalSize, offset) and
 * the newest file iDrive writes in /var/cache/mediaramdisk/covers (found by jmwhelan's Cluster-threeads). Decoded once
 * per picture and cut to a square of SIZE px. A new song drops the old picture unless the car sends one for it.
 */
const fs = require('fs'), zlib = require('zlib');
const IFACE = 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState', INSTANCE = 'HMI_CID';
const DIR = process.env.SHOUNKI_COVERS || '/var/cache/mediaramdisk/covers';
const SIZE = 240, MAX_BYTES = 3 << 20, MAX_PIXELS = 4e6, FILE_MS = 2000, KEEP_MS = 5000, FRESH_MS = 1500, ASK_MS = [1200, 4000];
const num = (v) => typeof v === 'number' && isFinite(v);
const bytes = (v) => (Buffer.isBuffer(v) ? v : v instanceof Uint8Array ? Buffer.from(v) : Array.isArray(v) ? Buffer.from(v) : v && Array.isArray(v.data) ? Buffer.from(v.data) : null);
const plain = (v) => (v && typeof v === 'object' ? (v.low !== undefined ? v.high + ':' + v.low : v.value !== undefined ? v.value : v.name) : v);

/** PNG, 8 bits, not interlaced -> { width, height, data: RGBA }. */
function png(b) {
    let at = 8, w = 0, h = 0, type = 0, pal = null, tr = null; const idat = [];
    while (at + 8 <= b.length) {
        const n = b.readUInt32BE(at), t = b.toString('latin1', at + 4, at + 8), d = b.slice(at + 8, at + 8 + n);
        if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); type = d[9]; if (d[8] !== 8 || d[12] !== 0 || !w || !h || w * h > MAX_PIXELS) throw new Error('PNG of a kind not read here'); }
        else if (t === 'PLTE') pal = d; else if (t === 'tRNS') tr = d; else if (t === 'IDAT') idat.push(d); else if (t === 'IEND') break;
        at += 12 + n;
    }
    const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], row = w * ch;
    if (!ch || (type === 3 && !pal)) throw new Error('PNG of a kind not read here');
    const raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: (row + 1) * h }), out = Buffer.alloc(w * h * 4);
    if (raw.length < (row + 1) * h) throw new Error('PNG cut short');
    let up = Buffer.alloc(row);
    for (let y = 0; y < h; y++) {
        const f = raw[y * (row + 1)], l = raw.slice(y * (row + 1) + 1, (y + 1) * (row + 1));
        for (let i = 0; i < row; i++) {
            const a = i >= ch ? l[i - ch] : 0, u = up[i], c = i >= ch ? up[i - ch] : 0;
            let p = 0;
            if (f === 1) p = a; else if (f === 2) p = u; else if (f === 3) p = (a + u) >> 1;
            else if (f === 4) { const q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
            l[i] = (l[i] + p) & 255;
        }
        for (let x = 0; x < w; x++) {
            const o = (y * w + x) * 4, i = x * ch;
            if (type === 3) { const k = l[i]; out[o] = pal[k * 3]; out[o + 1] = pal[k * 3 + 1]; out[o + 2] = pal[k * 3 + 2]; out[o + 3] = tr && k < tr.length ? tr[k] : 255; }
            else { const g = ch < 3; out[o] = l[i]; out[o + 1] = l[g ? i : i + 1]; out[o + 2] = l[g ? i : i + 2]; out[o + 3] = ch === 2 ? l[i + 1] : ch === 4 ? l[i + 3] : 255; }
        }
        up = l;
    }
    return { width: w, height: h, data: out };
}
function decode(b) {
    if (b.length > 8 && b.readUInt32BE(0) === 0x89504e47) return png(b);
    if (b[0] === 0xff && b[1] === 0xd8) return require('./jpeg_decoder')(b, { maxResolutionInMP: MAX_PIXELS / 1e6, maxMemoryUsageInMB: 96 });
    throw new Error('neither JPEG nor PNG');
}
/** The middle square of a picture as size x size RGBA, averaged, opaque. */
function square(img, size) {
    const s = Math.min(img.width, img.height), ox = (img.width - s) / 2, oy = (img.height - s) / 2, k = s / size, out = Buffer.alloc(size * size * 4), d = img.data;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const x0 = Math.floor(ox + x * k), y0 = Math.floor(oy + y * k), x1 = Math.min(img.width, Math.max(x0 + 1, Math.floor(ox + (x + 1) * k))), y1 = Math.min(img.height, Math.max(y0 + 1, Math.floor(oy + (y + 1) * k)));
        let r = 0, g = 0, b = 0, n = 0;
        for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const p = (j * img.width + i) * 4, a = d[p + 3] / 255; r += d[p] * a; g += d[p + 1] * a; b += d[p + 2] * a; n++; }
        const o = (y * size + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
    return out;
}
const hash = (b) => { let h = 2166136261; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619); return (h >>> 0) + ':' + b.length; };

class Cover {
    /** o: { source (bg.signals), log, now, wrap (the error guard), dir } */
    constructor(o) {
        this.src = o.source; this.log = o.log; this.now = o.now; this.wrap = o.wrap; this.dir = o.dir || DIR;
        this.img = null; this.id = 0; this.text = 'none yet'; this.key = ''; this.title = null; this.trackAt = -1e12; this.gotAt = -1e12; this.part = null; this.file = ''; this.timers = []; this.wall = Date.now(); this.first = true;
    }
    start() {
        Promise.resolve().then(() => this.src.watch(IFACE, INSTANCE, { coverArt: this.wrap('cover', (v) => this.feed(v)) }, this.log)).then((s) => { this.sub = s; if (this.stopped) this.stop(); }, (e) => this.log.warn('cover: ' + e));
        this.poll = setInterval(this.wrap('cover file', () => this._files()), FILE_MS);
        if (this.poll.unref) this.poll.unref();
    }
    stop() { this.stopped = true; clearInterval(this.poll); this.timers.forEach(clearTimeout); try { if (this.sub && this.sub.shutdown) this.sub.shutdown(); } catch (e) { /* closing */ } this.sub = null; }

    /** Another song plays (title and artist in one string, '' for none). */
    track(t) {
        if (t === this.title) return;
        this.first = this.title === null; this.title = t; this.trackAt = this.now(); this.wall = Date.now();
        this.timers.forEach(clearTimeout);
        this.timers = ASK_MS.map((ms) => setTimeout(this.wrap('cover ask', () => this._ask()), ms));
        // its picture may have come a moment before the title; else the old one goes, once the car had time to send one
        this.timers.push(setTimeout(this.wrap('cover old', () => { if (this.gotAt < this.trackAt - FRESH_MS) this._none(); }), t ? KEEP_MS : 0));
        this.timers.forEach((x) => { if (x.unref) x.unref(); });
    }
    _none() { if (this.img) { this.img = null; this.id++; } this.key = ''; this.text = 'the car has none for this song'; }
    _ask() {
        const p = this.sub && this.sub.proxy;
        if (!p || typeof p.getValue !== 'function') return;
        Promise.resolve(p.getValue('coverArt', 4000)).then(this.wrap('cover', (v) => this.feed(v)), () => {});
    }
    /** One coverArt value: a whole picture or a piece of one. An empty one says nothing. */
    feed(v) {
        const sink = plain(v && v.sink), b = bytes(v && v.coverArt);
        if (!b || !b.length || !(sink === undefined || sink === 0 || sink === 'FRONT')) return;
        const total = num(v.totalSize) && v.totalSize > 0 ? v.totalSize : b.length, at = num(v.offset) && v.offset > 0 ? v.offset : 0, id = [plain(v.coverArtId), plain(v.trackId), total].join(' ');
        if (total > MAX_BYTES) { this.text = 'too big: ' + total; return; }
        if (at === 0 && b.length >= total) { this.part = null; this.take(b.slice(0, total), 'car'); return; }
        if (at === 0 || !this.part || this.part.id !== id) this.part = { id, buf: Buffer.alloc(total), got: {}, n: 0 };
        const p = this.part;
        if (at + b.length > total || p.got[at]) return;
        b.copy(p.buf, at); p.got[at] = true; p.n += b.length;
        if (p.n >= total) { this.part = null; this.take(p.buf, 'car'); }
    }
    take(b, from) {
        const key = hash(b);
        this.gotAt = this.now();
        if (key === this.key) return;
        this.key = key;
        try {
            const t = Date.now(), img = decode(b);
            this.img = square(img, SIZE); this.id++;
            this.text = 'from the ' + from + ', ' + img.width + ' x ' + img.height + ', ' + (Date.now() - t) + ' ms';
            this.log.info('cover: ' + this.text);
        } catch (e) { this.text = from + ': ' + String(e && e.message || e).slice(0, 60); this.log.warn('cover: ' + this.text); }
    }
    /** The newest picture file, when it was written for this song. */
    _files() {
        if (!this.title || this.reading) return;
        this.reading = true;
        const done = () => { this.reading = false; };
        fs.readdir(this.dir, (e, names) => {
            const l = e ? [] : names.filter((n) => /\.(jpe?g|png)$/i.test(n)).slice(0, 50);
            if (!l.length) { done(); return; }
            let left = l.length, best = null;
            l.forEach((n) => fs.stat(this.dir + '/' + n, (e2, st) => {
                if (!e2 && st.isFile() && st.size > 100 && st.size <= MAX_BYTES && (!best || st.mtime > best.at)) best = { n, at: st.mtime };
                if (--left) return;
                const key = best && best.n + best.at.getTime();
                if (!best || key === this.file || (!this.first && best.at.getTime() < this.wall - KEEP_MS) || (this.gotAt >= this.trackAt - FRESH_MS && this.img)) { done(); return; }
                fs.readFile(this.dir + '/' + best.n, this.wrap('cover file', (e3, b) => { done(); if (!e3 && !this.stopped) { this.file = key; this.take(b, 'head unit'); } }));
            }));
        });
    }
}
module.exports = { Cover, SIZE, decode, square, png };
