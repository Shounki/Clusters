'use strict';
/**
 * volume.js - the loudness the head unit's audio manager tells, for a bar on the centre screen. Node 8. Only listens.
 * BMW draws its own bar under a page that has the whole screen, so a turn of the knob showed nothing there.
 * Property 44 of the cabin's output is taken for 0 to 100 as BMW shows it: not seen in this car yet, so the last raw
 * values stand under Details.
 */
const SHOW_MS = 2000, LEVEL = 44, CABIN = [1, 1024], KEEP = 3;
const number = (v) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() && isFinite(Number(v)) ? Number(v) : null);
const inner = (v, k) => (v && typeof v === 'object' && v[k] && typeof v[k] === 'object' ? v[k] : v);
class Volume {
    constructor(now) { this.now = now; this.level = null; this.muted = false; this.at = -1e12; this.raw = []; }
    /** A broadcast; true when there is something new to show. */
    feed(f, v) {
        const o = inner(v, f);
        const said = (f === 'volumeChanged' ? 'v ' : f === 'sinkMuteStateChanged' ? 'm ' : 'p ') + String(JSON.stringify(o)).replace(/["{}]/g, '').slice(0, 60);
        if (this.raw[0] !== said) { this.raw.unshift(said); this.raw.length = Math.min(this.raw.length, KEEP); }
        const sink = o && typeof o === 'object' ? number(o.sinkID) : null;
        if (sink !== null && CABIN.indexOf(sink) < 0) return false;
        if (f === 'mainSinkSoundPropertyChanged') {
            const p = inner(o, 'soundProperty'), x = p && number(p.value);
            if (!p || number(p.type) !== LEVEL || x === null || x < 0 || x > 100) return false;
            if (x === this.level) return false;
            this.level = x; this.at = this.now(); return true;
        }
        if (f === 'sinkMuteStateChanged') {
            const s = String(o && typeof o === 'object' ? o.muteState : o), on = /(^1$|_MUTED$)/.test(s) ? true : /(^2$|_UNMUTED$)/.test(s) ? false : null;
            if (on === null || on === this.muted) return false;
            this.muted = on; this.at = this.now(); return true;
        }
        return false;
    }
    /** null, or { level: 0..100 or null, muted } for a moment after a change. */
    shown() { return this.now() - this.at < SHOW_MS && (this.level !== null || this.muted) ? { level: this.level, muted: this.muted } : null; }
    text() { return this.raw.length ? (this.level === null ? 'no level' : this.level) + (this.muted ? ', muted' : '') + ' | ' + this.raw.join(' | ') : 'nothing heard yet: turn the knob'; }
}
module.exports = { Volume, SHOW_MS };
