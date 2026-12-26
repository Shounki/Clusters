'use strict';
/**
 * roll.js - the roll timer: 60 to 130 mph and 100 to 150 mph, from the car's own speed signal. Node 8.
 *
 * A run starts by itself as the speed passes the first figure while rising, and ends at the second one; both moments are
 * interpolated between the two speed samples around them. A run is dropped when the speed falls 3 mph under its highest,
 * after 60 s, or when the speed signal has a gap over 1 s. The best times are kept in <data>/rolls.json.
 */
const fs = require('fs');
const path = require('path');
const MPH = 1.609344, MAX_MS = 60000, DROP = 3, GAP_MS = 1000;
const RUNS = [{ id: 'a', from: 60, to: 130 }, { id: 'b', from: 100, to: 150 }];

class Rolls {
    constructor(dir, log) {
        this.file = path.join(dir || '.', 'rolls.json');
        this.log = log;
        this.best = {};
        try { const b = JSON.parse(fs.readFileSync(this.file, 'utf8')); RUNS.forEach((r) => { if (b[r.id] > 0) this.best[r.id] = b[r.id]; }); } catch (e) { /* none yet */ }
        this.r = {};
        RUNS.forEach((x) => { this.r[x.id] = { state: 'armed', t0: 0, last: null, top: 0 }; });
        this.prev = null;
    }
    /** One new speed value (km/h) at t (ms). */
    feed(kmh, t) {
        if (typeof kmh !== 'number' || !isFinite(kmh)) { this.prev = null; return; }
        const v = kmh / MPH, p = this.prev;
        this.prev = [t, v];
        if (!p || t <= p[0] || t - p[0] > GAP_MS) { RUNS.forEach((x) => { if (this.r[x.id].state === 'run') this.r[x.id].state = 'armed'; }); return; }
        const cross = (goal) => p[0] + (t - p[0]) * (goal - p[1]) / (v - p[1]);
        RUNS.forEach((x) => {
            const r = this.r[x.id];
            if (r.state !== 'run') {
                if (p[1] < x.from && v >= x.from) { r.state = 'run'; r.t0 = cross(x.from); r.top = v; } else if (v < x.from - DROP) r.state = r.state === 'done' ? 'done' : 'armed';
                return;
            }
            r.top = Math.max(r.top, v);
            if (v >= x.to && p[1] < x.to) {
                const s = (cross(x.to) - r.t0) / 1000;
                r.last = s; r.state = 'done';
                if (!(this.best[x.id] > 0) || s < this.best[x.id]) this._keep(x.id, s);
                this.log.info('roll ' + x.from + '-' + x.to + ': ' + s.toFixed(2) + ' s');
            } else if (v < r.top - DROP || t - r.t0 > MAX_MS) r.state = 'armed';
        });
    }
    _keep(id, s) {
        this.best[id] = s;
        fs.writeFile(this.file, JSON.stringify(this.best), (e) => { if (e) this.log.warn('rolls: ' + e.message); });
    }
    /** { state: 'armed' | 'run' | 'done', s: the clock or the last time or null, best } */
    get(id, now) { const r = this.r[id]; return { state: r.state, s: r.state === 'run' ? Math.max(0, (now - r.t0) / 1000) : r.last, best: this.best[id] || null }; }
    reset() { this.best = {}; RUNS.forEach((x) => { this.r[x.id].last = null; this.r[x.id].state = 'armed'; }); fs.unlink(this.file, () => {}); }
}
module.exports = { Rolls, RUNS };
