'use strict';
/**
 * loss.js - the theme's own way out when the instrument cluster drops out under it. Node 8.
 *
 * Layers that the cluster cannot take make it restart, and mapped again they can do so again and again (cluster-render's README,
 * "Loss guard"). So: the display gone while the theme was on it or had just asked for it, with the engine running, and the theme
 * switches itself off. It stays off, through a restart too, until the driver switches it on (Theme > CLUSTER).
 * With the engine off the display also goes when the car sleeps, so only the third such loss in five minutes counts there.
 */
const RUN_RPM = 400, FRESH_MS = 6000, RUN_MS = 10000, ON_MS = 15000, MANY = 3, MANY_MS = 300000;
const ON = { shown: 1, lingering: 1, acquiring: 1, loading: 1, loaded: 1, parked: 1 };
const num = (v) => typeof v === 'number' && isFinite(v);

class Loss {
    constructor() { this.runAt = null; this.runFrom = null; this.onAt = null; this.gone = false; this.list = []; this.n = 0; }
    /** Forget what was: the driver has switched the theme on again. */
    clear() { this.onAt = null; this.gone = false; this.list = []; }
    /**
     * s: { target: the panel's state, lost: how often the renderer has said that the display went (out.js), quarantined, rpm, rpmAt }.
     * -> true once when the theme has to go.
     */
    feed(s, now) {
        if (num(s.rpm) && num(s.rpmAt) && now - s.rpmAt < 1500) {
            if (s.rpm > RUN_RPM) { if (this.runFrom === null) this.runFrom = now; this.runAt = now; } else { this.runFrom = null; this.runAt = null; }
        }
        const more = s.lost > this.n, gone = more || s.target === 'unavailable'; this.n = s.lost || 0;
        let trip = false;
        if (gone && (more || !this.gone) && this.onAt !== null && now - this.onAt < ON_MS) {
            const run = this.runAt !== null && now - this.runAt < FRESH_MS && now - this.runFrom >= RUN_MS;
            this.list = this.list.filter((t) => now - t < MANY_MS).concat([now]);
            trip = run || this.list.length >= MANY;
            this.onAt = null;
        }
        this.gone = gone;
        if (!gone && ON[s.target]) this.onAt = now;
        return trip || (s.quarantined === true);
    }
}
module.exports = { Loss, RUN_MS };
