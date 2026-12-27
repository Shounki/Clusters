'use strict';
/**
 * startup.js - the animation when the theme first comes up, how long the way there took, and the widget each look was left on. Node 8.
 *
 * The animation plays once after the car was asleep, only while it stands: three stripes bring the name (for M and M4 a beam of
 * light), the gauges come in behind a line, the revs go to 8 and back. Its times are those of the drawing, played SPEED times as fast.
 */
const fs = require('fs'), path = require('path');
const SPEED = 1.44, NAME_END = 2.55, END = 3.75, ASLEEP_MS = 20000, MAX = 8;
const GLASS_MS = 4000;
const SLEPT_MS = 5000;     // so much longer than our own clock: the head unit slept
const COLD = { starting: 1, renderer: 1, nospeed: 1, norpm: 1, ccSignal: 1 };
const sm = (x) => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };
/** Thousands of revs shown at time t of the drawing, r the real ones. */
function sweep(t, r) {
    const d = t - NAME_END;
    if (d < 0) return 0;
    return d < 0.55 ? MAX * sm(d / 0.5) : r + (MAX - r) * (1 - sm((d - 0.55) / 0.6));
}
class Startup {
    constructor(dir, log, now) {
        this.log = log; this.now = now; this.cold = true; this.downAt = null; this.at = null; this.marks = {}; this.t0 = now(); this.up = null;
        this.file = path.join(dir || '.', 'pages.json'); this.saved = ''; this.changedAt = null;
        this.up = this._uptime(); this.gap = null; this.lookAt = -1e12; this.woke = false; this.dark = false;
    }
    _uptime() { try { const v = Number(fs.readFileSync('/proc/uptime', 'utf8').split(' ')[0]); return isFinite(v) ? v : null; } catch (e) { return null; } }
    /** The head unit sleeps between drives and this app sleeps with it: its uptime goes on then, our clock does not. A jump between them is a wake. */
    watch() {
        const now = this.now(); if (now - this.lookAt < 500) return; this.lookAt = now;
        const u = this._uptime(); if (u === null) return;
        const g = u * 1000 - now, was = this.gap; this.gap = g;
        if (was !== null && g - was > SLEPT_MS) this.wake();
    }
    /** A new start is timed from here, and its animation may play. */
    wake() { this.cold = true; this.woke = true; this.t0 = this.now(); this.marks = {}; this.downAt = null; this.at = null; this.dark = false; }
    /** Waking up, for a minute at most. */
    early(ms) { return this.cold && this.now() - this.t0 < ms; }
    fresh(at, now) { return at !== null && at !== undefined && now - at < 500; }
    since(at) { return at !== null && at !== undefined && at >= this.t0; }
    mark(k) { if (this.marks[k] === undefined) this.marks[k] = this.now() - this.t0; }
    /** Called with each decision; standing: the car's own speed says so. */
    feed(d, standing, on, glass) {
        const now = this.now();
        if (d.show) { if (this.cold && on && standing) { this.at = this.askedAt = now; this.rolling = false; } this.cold = false; this.downAt = null; } else {
            this.at = null;
            if (!COLD[d.reason]) this.downAt = null; else if (this.downAt === null) this.downAt = now; else if (now - this.downAt >= ASLEEP_MS && !this.cold) { this.cold = true; this.dark = true; }
        }
        if (this.at !== null && !standing) this.at = null;
        // it begins once the panel is really on: until then its first, dark picture waits
        if (this.at !== null && !this.rolling) { this.rolling = glass || now - this.askedAt > GLASS_MS; this.at = now; }
    }
    play() { this.at = this.now(); this.rolling = true; }
    /** The time in the drawing, or null when it is not playing. */
    time() { if (this.at === null) return null; const t = (this.now() - this.at) / 1000 * SPEED; if (t >= END) { this.at = null; return null; } return t; }
    /** The widget of each look, as it was left: { road, sport, track } gets the pages it still has. */
    load(pages, has) {
        try { const j = JSON.parse(fs.readFileSync(this.file, 'utf8')); Object.keys(pages).forEach((k) => { if (typeof j[k] === 'string' && has(k).indexOf(j[k]) >= 0) pages[k] = j[k]; }); } catch (e) { /* none yet */ }
        this.saved = JSON.stringify(pages);
    }
    /** Written a second after the last change, whole or not at all. */
    keep(pages, atOnce) {
        const s = JSON.stringify(pages), now = this.now();
        if (s === this.saved) { this.changedAt = null; return; }
        if (this.last !== s) { this.last = s; this.changedAt = now; }
        if (!atOnce && now - this.changedAt < 1000) return;
        this.saved = s;
        try { fs.writeFileSync(this.file + '.new', s); fs.renameSync(this.file + '.new', this.file); } catch (e) { this.log.warn('pages: ' + e.message); }
    }
    text() {
        const m = this.marks, n = (k) => (m[k] === undefined ? '--' : (m[k] / 1000).toFixed(1));
        return (this.woke ? 'woke from sleep' : 'app started ' + (this.up === null ? '--' : Math.round(this.up)) + ' s after the head unit') + ', seconds from there: renderer ' + n('renderer') + ', speed ' + n('speed') + ', revs ' + n('rpm') + ', warnings ' + n('cc') + ', sent ' + n('show') + ', on screen ' + n('glass');
    }
}
module.exports = { Startup, sweep, NAME_END, END, SPEED };
