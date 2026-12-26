'use strict';
/**
 * power.js - torque and horsepower at the crankshaft, from the engine unit's own torque figure. Pure, Node 8.
 *
 * FES statusActualValueTorque2: 12 bits, 0.5 Nm each, 0 Nm at 2047, 4095 and up "no value" (the kit's car.js, MIT).
 * It is what the engine unit calculates, not a dyno: a tune that does not rescale its torque model reads wrong here.
 * Horsepower = lb-ft x rpm / 5252. Both are smoothed over some 0.15 s, so that one odd sample makes no peak.
 */
const LBFT = 0.7375621, TAU = 150, STALE_MS = 1500, MIN_RPM = 1000;
function decode(v) {
    const r = v && v.actualValueTorqueCrankshaft;
    return typeof r === 'number' && r >= 0 && r < 4095 ? Math.max(0, r * 0.5 - 1023.5) : null;
}
class Power {
    constructor() { this.reset(); this.tq = null; this.at = null; }
    /** The peaks start again (each drive). */
    reset() { this.peakTq = null; this.peakHp = null; }
    feed(nm, rpm, now) {
        if (nm === null) { this.tq = null; this.at = null; return; }
        const x = nm * LBFT, dt = this.at === null ? Infinity : now - this.at;
        this.tq = this.tq === null || !(dt >= 0 && dt < STALE_MS) ? x : this.tq + (x - this.tq) * (1 - Math.exp(-dt / TAU));
        this.at = now;
        if (!(rpm > MIN_RPM)) return;
        const hp = this.tq * rpm / 5252;
        if (!(this.peakTq >= this.tq)) this.peakTq = this.tq;
        if (!(this.peakHp >= hp)) this.peakHp = hp;
    }
    /** { tq, hp, peakTq, peakHp }: lb-ft and hp, null where the car sends none. */
    get(rpm, now) {
        const ok = this.at !== null && now - this.at >= 0 && now - this.at < STALE_MS;
        return { tq: ok ? this.tq : null, hp: ok && typeof rpm === 'number' ? this.tq * rpm / 5252 : null, peakTq: this.peakTq, peakHp: this.peakHp };
    }
}
module.exports = { Power, decode };
