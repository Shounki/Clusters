'use strict';
/**
 * ice.js - BMW's warning of ice, at 3 degrees C (37 degrees F) and under, as a notice in the theme instead of BMW's own display. Pure, Node 8.
 *
 * The car may send a Check Control message with it. One message, a new one, close to the moment the temperature gets there counts
 * as that and is not given way to; a second one, or two at once, is something else: BMW's own display then, as for every other.
 * What BMW puts over the theme by itself is not stopped here.
 */
const COLD_C = 3, BEFORE_MS = 2500, AFTER_MS = 4000, SHOW_MS = 10000, WAIT_MS = 60000;
class Ice {
    constructor() { this.cold = false; this.at = null; this.want = null; this.from = null; this.seen = []; this.used = {}; this.id = ''; }
    /** The temperature outside, degrees C. -> true when the message that came just before was this one. */
    temp(c, now) {
        const was = this.cold;
        if (c <= COLD_C) this.cold = true; else if (c > COLD_C + 1) this.cold = false;
        if (!this.cold || was) return false;
        this.at = this.want = now; this.used = {};
        const near = this.seen.filter((s) => now - s.at <= BEFORE_MS), by = {};
        near.forEach((s) => { by[s.kind] = (by[s.kind] || 0) + s.n; });
        if (!near.length || Object.keys(by).some((k) => by[k] > 1)) return false;
        near.forEach((s) => this._mine(s.kind, s.id));
        return true;
    }
    _mine(kind, id) { this.used[kind] = true; if (id) this.id = String(id); }
    /** A new Check Control message (kind: which signal told, n: how many at once). -> true when it is the one about ice. */
    message(kind, n, id, now) {
        this.seen = this.seen.filter((s) => now - s.at <= BEFORE_MS).concat([{ kind, n, id, at: now }]);
        if (this.at === null || now - this.at > AFTER_MS || n !== 1 || this.used[kind]) return false;
        this._mine(kind, id);
        return true;
    }
    /** up: the theme is on the glass. -> is the notice to show now? It waits up to a minute for the theme. */
    show(up, now) {
        if (this.want !== null && now - this.want > WAIT_MS) this.want = null;
        if (this.want !== null && up && this.cold) { this.want = null; this.from = now; }
        return this.from !== null && now - this.from < SHOW_MS;
    }
}
module.exports = { Ice, COLD_C, SHOW_MS };
