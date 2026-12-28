'use strict';
/**
 * gforce.js - the G meter's highest readings: how far it went to each side, and the outline they draw. Node 8.
 *
 *   drive   since the car was last switched on
 *   best    the highest ever, kept in <data>/gforce.json
 * BC on the G page goes from the one to the other, a long BC empties the one shown.
 * env: the outline, 32 directions clockwise from straight ahead, in g; between two readings the way is filled in.
 * It is kept by what the car does (up: ahead); it is drawn as BMW's is, by what is felt: speeding up at the bottom, braking at
 * the top. shown() turns it over.
 */
const fs = require('fs');
const path = require('path');
const N = 32, MOST = 2, SAVE_MS = 20000, KINDS = ['drive', 'best'], TITLE = { drive: 'MAX G', best: 'ALL-TIME MAX G' };
const num = (v) => typeof v === 'number' && isFinite(v), ok = (v) => num(v) && v >= 0 && v <= MOST;
const none = () => ({ up: 0, down: 0, left: 0, right: 0, env: new Array(N).fill(0) });
const SIDES = ['up', 'down', 'left', 'right'];

class GForce {
    constructor(dir, log) {
        this.file = path.join(dir || '.', 'gforce.json'); this.log = log; this.kind = 'drive'; this.drive = none(); this.best = none(); this.was = null; this.dirty = false; this.savedAt = -1e12; this.n = 0;
        try {
            const o = JSON.parse(fs.readFileSync(this.file, 'utf8')) || {}, b = o.best || {};
            if (KINDS.indexOf(o.kind) >= 0) this.kind = o.kind;
            if (SIDES.every((k) => ok(b[k])) && Array.isArray(b.env) && b.env.length === N && b.env.every(ok)) SIDES.concat('env').forEach((k) => { this.best[k] = b[k]; });
        } catch (e) { /* none yet */ }
    }
    save(now) {
        this.dirty = false; this.savedAt = now;
        const r = (v) => Math.round(v * 1000) / 1000, b = this.best;
        try { fs.writeFileSync(this.file + '.new', JSON.stringify({ kind: this.kind, best: { up: r(b.up), down: r(b.down), left: r(b.left), right: r(b.right), env: b.env.map(r) } })); fs.renameSync(this.file + '.new', this.file); } catch (e) { this.log.warn('g: ' + e.message); }
    }
    _put(o, x, y) {
        const r = Math.min(MOST, Math.sqrt(x * x + y * y)), k = ((Math.round(Math.atan2(x, y) / (2 * Math.PI) * N) % N) + N) % N;
        let c = false;
        // the directions beside it a little too: one push alone is a blunt point, not a hair
        [[k, 1], [(k + 1) % N, 0.62], [(k + N - 1) % N, 0.62]].forEach((q) => { if (r * q[1] > o.env[q[0]] + 1e-6) { o.env[q[0]] = r * q[1]; c = true; } });
        return c;
    }
    /** x: to the right, y: ahead, in g and smoothed. */
    add(x, y, now) {
        if (!num(x) || !num(y)) return;
        const w = this.was && now - this.was[2] < 1000 ? this.was : [x, y], far = Math.sqrt((x - w[0]) * (x - w[0]) + (y - w[1]) * (y - w[1])), n = Math.min(12, 1 + Math.floor(far / 0.03));
        this.was = [x, y, now];
        [this.drive, this.best].forEach((o) => {
            let c = false;
            for (let j = 1; j <= n; j++) if (this._put(o, w[0] + (x - w[0]) * j / n, w[1] + (y - w[1]) * j / n)) c = true;
            [['up', y], ['down', -y], ['right', x], ['left', -x]].forEach((v) => { if (v[1] > o[v[0]]) { o[v[0]] = Math.min(MOST, v[1]); c = true; } });
            if (c) { this.n++; if (o === this.best) this.dirty = true; }
        });
        if (this.dirty && now - this.savedAt > SAVE_MS) this.save(now);
    }
    /** The other one; true when it came round to the first. */
    next(now) { const i = (KINDS.indexOf(this.kind) + 1) % KINDS.length; this.kind = KINDS[i]; this.n++; this.save(now); return i === 0; }
    /** The one shown starts anew. */
    clear(now) { this[this.kind] = none(); this.was = null; this.n++; this.save(now); }
    off() { this.drive = none(); this.was = null; this.n++; }
    view() { return Object.assign({ title: TITLE[this.kind], kind: this.kind }, this.shown(this[this.kind])); }
    /** As drawn: speeding up below, braking above. */
    shown(o) { return { up: o.down, down: o.up, left: o.left, right: o.right, env: o.env.map((v, k) => o.env[(N / 2 - k + N) % N]) }; }
}
module.exports = { GForce, KINDS, TITLE, N };
