'use strict';
/**
 * roll.js - the roll timer: 60 to 130 mph and 100 to 150 mph, from the car's own speed signal. Node 8.
 *
 * A run starts by itself as the speed passes the first figure while rising, and ends at the second one; both moments are
 * interpolated between the two speed samples around them. A run is dropped when the speed falls 3 mph under its highest,
 * after 60 s, or when the speed signal has a gap over 1 s. A finished run keeps its trace (speed and g every 50 ms or so),
 * its shifts, and what the car said about the air: the last 40 are in <data>/runs.json. One that went downhill by more
 * than 2 % is kept but is no best time.
 */
const fs = require('fs');
const path = require('path');
const MPH = 1.609344, FT = 3.28084, MAX_MS = 60000, DROP = 3, GAP_MS = 1000, STEP_MS = 45, KEEP = 40, DOWNHILL = -2;
const RUNS = [{ id: 'a', from: 60, to: 130 }, { id: 'b', from: 100, to: 150 }];
const num = (v) => typeof v === 'number' && isFinite(v), r2 = (v) => (num(v) ? Math.round(v * 100) / 100 : null);

class Rolls {
    /** o: { slope (t0, t1) -> % or null, info () -> what is kept with a run, sample () -> { g, gear, hp, tq, boost } } */
    constructor(dir, log, o) {
        this.old = path.join(dir || '.', 'rolls.json'); this.file = path.join(dir || '.', 'runs.json');
        this.log = log; this.o = o || {}; this.best = {}; this.runs = []; this.n = 0;
        try { const j = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (Array.isArray(j.runs)) this.runs = j.runs.filter((r) => r && num(r.s) && Array.isArray(r.t)).slice(0, KEEP); this.best = j.best || {}; } catch (e) {
            // the times an older version kept
            try { const b = JSON.parse(fs.readFileSync(this.old, 'utf8')); RUNS.forEach((r) => { if (b[r.id] > 0) this.best[r.id] = b[r.id]; }); } catch (e2) { /* none yet */ }
        }
        this.r = {};
        RUNS.forEach((x) => { this.r[x.id] = { state: 'armed', t0: 0, last: null, top: 0, tr: null }; });
        this.prev = null;
    }
    /** One new speed value (km/h) at t (ms). */
    feed(kmh, t) {
        if (!num(kmh)) { this.prev = null; return; }
        const v = kmh / MPH, p = this.prev;
        this.prev = [t, v];
        if (!p || t <= p[0] || t - p[0] > GAP_MS) { RUNS.forEach((x) => { if (this.r[x.id].state === 'run') this.r[x.id].state = 'armed'; }); return; }
        const cross = (goal) => p[0] + (t - p[0]) * (goal - p[1]) / (v - p[1]);
        RUNS.forEach((x) => {
            const r = this.r[x.id];
            if (r.state !== 'run') {
                if (p[1] < x.from && v >= x.from) {
                    r.state = 'run'; r.t0 = cross(x.from); r.top = v;
                    r.tr = { t: [0], v: [x.from], g: [null], sh: [], d: 0, lastV: x.from, lastT: r.t0, gear: null, hp: null, tq: null, boost: null };
                    this._add(r, v, t);
                } else if (v < x.from - DROP && r.state !== 'done') r.state = 'armed';
                return;
            }
            r.top = Math.max(r.top, v);
            if (v >= x.to && p[1] < x.to) {
                const at = cross(x.to);
                this._add(r, x.to, at, true);
                r.last = (at - r.t0) / 1000; r.state = 'done';
                this._done(x, r, at);
            } else if (v < r.top - DROP || t - r.t0 > MAX_MS) r.state = 'armed'; else this._add(r, v, t);
        });
    }
    _add(r, v, t, end) {
        const q = r.tr, s = this.o.sample ? this.o.sample() : {}, dt = (t - q.lastT) / 1000;
        q.d += (v + q.lastV) / 2 * MPH / 3.6 * dt; q.lastV = v; q.lastT = t;
        if (num(s.gear) && s.gear > 0) { if (num(q.gear) && s.gear === q.gear + 1) q.sh.push([r2((t - r.t0) / 1000), s.gear]); q.gear = s.gear; }
        [['hp', s.hp], ['tq', s.tq], ['boost', s.boost]].forEach((k) => { if (num(k[1]) && !(q[k[0]] > k[1])) q[k[0]] = k[1]; });
        const at = (t - r.t0) / 1000;
        if (end || at - q.t[q.t.length - 1] >= STEP_MS / 1000) { q.t.push(Math.round(at * 1000) / 1000); q.v.push(r2(v)); q.g.push(r2(s.g)); }
    }
    _done(x, r, at) {
        let slope = null, info = {};
        try { slope = this.o.slope ? this.o.slope(r.t0, at) : null; info = this.o.info ? this.o.info() : {}; } catch (e) { this.log.warn('roll: ' + (e && e.message)); }
        const q = r.tr, s = r2(r.last), down = num(slope) && slope < DOWNHILL;
        const run = Object.assign({ id: x.id, from: x.from, to: x.to, s, at: Date.now(), t: q.t, v: q.v, g: q.g, sh: q.sh, ft: Math.round(q.d * FT), slope: num(slope) ? Math.round(slope * 10) / 10 : null, down, hp: num(q.hp) ? Math.round(q.hp) : null, tq: num(q.tq) ? Math.round(q.tq) : null, boost: num(q.boost) ? Math.round(q.boost * 10) / 10 : null }, info);
        this.runs.unshift(run); this.n++;
        // the fastest one's trace stays, however old it is
        const b = this.fastest(x.id);
        if (!down && (!(this.best[x.id] > 0) || r.last < this.best[x.id])) this.best[x.id] = s;
        while (this.runs.length > KEEP) { const k = this.runs.length - 1; this.runs.splice(this.runs[k] === b ? k - 1 : k, 1); }
        r.tr = null;
        this._save();
        this.log.info('roll ' + x.from + '-' + x.to + ': ' + r.last.toFixed(2) + ' s' + (down ? ', downhill' : ''));
    }
    _save() { fs.writeFile(this.file, JSON.stringify({ best: this.best, runs: this.runs }), (e) => { if (e) this.log.warn('runs: ' + e.message); }); }
    list(id) { return this.runs.filter((r) => r.id === id); }
    /** The run with the best time, its trace with it (null: none, or it was timed by an older version). */
    fastest(id) { let b = null; this.runs.forEach((r) => { if (r.id === id && !r.down && (!b || r.s < b.s)) b = r; }); return b; }
    /** { state: 'armed' | 'run' | 'done', s: the clock or the last time or null, best } */
    get(id, now) { const r = this.r[id]; return { state: r.state, s: r.state === 'run' ? Math.max(0, (now - r.t0) / 1000) : r.last, best: this.best[id] || null }; }
    reset() { this.best = {}; this.runs = []; this.n++; RUNS.forEach((x) => { this.r[x.id].last = null; this.r[x.id].state = 'armed'; }); [this.file, this.old].forEach((f) => fs.unlink(f, () => {})); }
}
/** Seconds into a run at which it passed mph; null outside it. */
function when(run, mph) {
    const v = run.v, t = run.t;
    for (let k = 1; k < v.length; k++) if (v[k - 1] <= mph && v[k] >= mph && v[k] > v[k - 1]) return t[k - 1] + (t[k] - t[k - 1]) * (mph - v[k - 1]) / (v[k] - v[k - 1]);
    return null;
}
/** Every 10 mph: { from, to, s, best, total, ft, shift }. */
function splits(run, best) {
    const o = [];
    let ft = 0, k = 1;
    for (let a = run.from; a < run.to; a += 10) {
        const x = when(run, a), y = when(run, a + 10), p = best && when(best, a), q = best && when(best, a + 10);
        if (x === null || y === null) continue;
        while (k < run.t.length && run.t[k] <= y + 0.001) { ft += (run.v[k] + run.v[k - 1]) / 2 * MPH / 3.6 * (run.t[k] - run.t[k - 1]) * FT; k++; }
        o.push({ from: a, to: a + 10, s: y - x, best: num(p) && num(q) ? q - p : null, total: y, ft: Math.round(ft), shift: (run.sh || []).some((z) => z[0] >= x && z[0] < y) });
    }
    return o;
}
module.exports = { Rolls, RUNS, splits, when };
