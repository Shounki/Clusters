'use strict';
/**
 * gear.js - the gear a manual is in. Pure, Node 8, read-only.
 *
 * The car's own first: DisplayDataServer.functionalLibraryData.currentGear, what its cluster shows. The kit's car.js (MIT)
 * learned the numbers from a G82 M4 manual: 3 neutral, 100 first gear .. 105 sixth; 2 is reverse on a G21.
 * Without it, from revs and speed: a gear only while the two move together, as they must with the clutch out. Rolling out of
 * gear the engine idles while the car slows, so their ratio drifts through one gear after the other: that is neutral.
 */
const num = (v) => typeof v === 'number' && isFinite(v);
function carGear(n) {
    if (typeof n === 'string' && /^\d+$/.test(n)) n = Number(n);
    if (n === 3) return 'N';
    if (n === 2) return 'R';
    return num(n) && n >= 100 && n <= 108 ? String(n - 99) : null;
}
const FIT = 0.05, WINDOW_MS = 700, TAKE_MS = 260, HOLD_MS = 1200, IDLE_HOLD_MS = 450, IDLE = 1050;
class Guess {
    constructor(ratios, perMph) { this.ratios = ratios; this.perMph = perMph; this.log = []; this.shown = 'N'; this.cand = 0; this.since = 0; this.seen = 0; }
    /** Each tick: now ms, mph, rpm. The gear to show: '1'..'6' or 'N'. */
    at(now, mph, rpm) {
        const L = this.log;
        if (!(mph > 4) || !(rpm > 500)) { L.length = 0; this.cand = 0; this.shown = 'N'; return this.shown; }
        L.push([now, Math.log(mph), Math.log(rpm)]);
        while (L.length > 2 && now - L[0][0] > WINDOW_MS) L.shift();
        const r = rpm / (mph * this.perMph);
        let k = 0, d = FIT; this.ratios.forEach((x, n) => { const e = Math.abs(r / x - 1); if (e < d) { d = e; k = n + 1; } });
        // do they move together? By how much each changed over the window
        const a = L[0], ds = L[L.length - 1][1] - a[1], dr = L[L.length - 1][2] - a[2], apart = Math.abs(dr - ds), idle = rpm < IDLE;
        if (apart > 0.03 || (idle && Math.abs(ds) > 0.008 && apart > 0.006) || (idle && Math.abs(ds) <= 0.008 && String(k) !== this.shown)) k = 0;
        if (k !== this.cand) { this.cand = k; this.since = now; }
        if (k && (now - this.since >= TAKE_MS || String(k) === this.shown)) { this.shown = String(k); this.seen = now; } else if (!k && now - this.seen > (idle ? IDLE_HOLD_MS : HOLD_MS)) this.shown = 'N';
        return this.shown;
    }
}
module.exports = { carGear, Guess };
