'use strict';
/**
 * lowfuel.js - little fuel left. Pure, Node 8.
 *
 * The M cars hold the engine back when the tank is nearly empty and BMW's cluster moves its redline down. The car sends that
 * to no one else as far as is known, so this goes by the range: from 15 miles on, as the driver has seen it. An estimate.
 * BMW's own messages about fuel, known by their number or name, show as a notice in the theme; every other one is BMW's.
 */
const KMH = 1.609344, FROM_KM = 15.5 * KMH, UP_KM = 30 * KMH, NEAR_KM = 80 * KMH, SHOW_MS = 10000, LOW_KM = 50.5 * KMH, LOW_UP_KM = 60 * KMH, WAIT_MS = 60000, CUT = 4500;
const IDS = { 275: 1, 286: 1 };      // "Low Fuel" and "Fuel Low / Range" in BMW's list of Check Control numbers
const NAME = /fuel|kraftstoff|tank|refuel|reichweite/i, NOT = /cap|deckel|klappe|flap|pump|press|druck|system|fault|fehler|defekt|def\b|engine|motor/i;
const num = (v) => typeof v === 'number' && isFinite(v);
class LowFuel {
    constructor() { this.on = false; this.want = null; this.wantAt = 0; this.kind = null; this.from = null; this.km = null; this.near = false; }
    /** The range, km. Nothing read: it stays as it was. */
    feed(km, now) {
        if (!num(km)) return this.on;
        this.km = km;
        if (km <= LOW_KM) this.near = true; else if (km > LOW_UP_KM) this.near = false;      // the pump in yellow
        if (!this.on && km <= FROM_KM) { this.on = true; this._ask('cut', now); } else if (this.on && km > UP_KM) { this.on = false; if (this.want === 'cut') this.want = null; if (this.kind === 'cut') this.from = null; }
        return this.on;
    }
    _ask(kind, now) { this.want = kind; this.wantAt = now; }
    /** Is this message BMW's about little fuel? Only while there is little. */
    is(id, name) { return num(this.km) && this.km <= NEAR_KM && (IDS[id] === 1 || (!!name && NAME.test(name) && !NOT.test(name))); }
    /** Such a message came. */
    message(now) { if (this.want !== 'cut') this._ask('left', now); }
    /** free: the theme is on the glass and nothing else has the notice's place. -> 'cut', 'left' or null: the notice to show now. */
    show(free, now) {
        if (this.want && now - this.wantAt > WAIT_MS) this.want = null;
        if (this.want && free) { this.kind = this.want; this.want = null; this.from = now; }
        return this.from !== null && now - this.from < SHOW_MS ? this.kind : null;
    }
}
module.exports = { LowFuel, CUT };
