'use strict';
/**
 * limit.js - the speed limit in mph for the cluster's sign, from what the car says. Pure, Node 8.
 *
 * Two sources: what BMW's own display is told to show (TrafficSignDisplayControl), and where a car sends none, the limit in
 * BMW's map data (CCP). Names and values: M Track's research (markwwd/BMW-Apps, MIT), found on another car.
 * When in doubt there is no sign: a wrong one is worse than none. Nothing is drawn for a limit in km/h, one with an extra
 * sign (time, weather, trailer), a value marked invalid, or while the sender is away.
 * The sign's number may count in mph or in steps of 5 (9 is 45). 45 can only be mph and 9 only steps; 5, 10 and 15 could be
 * either, so they wait until another value, or the map data, has settled it.
 */
const num = (v) => typeof v === 'number' && isFinite(v), is = (v, name, n) => v === name || v === n || v === String(n);
const ok = (v) => (num(v) && v >= 5 && v <= 85 && v % 5 === 0 ? v : 0);
class SpeedLimit {
    constructor() { this.sign = null; this.road = null; this.unit = null; this.steps = null; this.raw = ''; this.seen = null; this.rawSeen = ''; }
    feed(f, v) {
        if (f === 'displaySpeedLimitAndNoPassingRestriction') {
            this.sign = null; this.raw = JSON.stringify(v === undefined ? null : v).slice(0, 160);
            if (!v || typeof v !== 'object' || v.invalidFlag !== 0 || !is(v.displaySpeedLimitUnit, 'MPH', 1) || !is(v.displaySpeedLimitSupplemental, 'KEIN_ZUSATZZEICHEN', 0)) return;
            const n = v.displaySpeedLimit;
            if (!num(n) || n <= 0 || n > 85) return;
            if (n > 17) this.steps = n % 5 ? this.steps : false; else if (n % 5) this.steps = true;
            this.sign = n;
        } else if (f === 'effectiveSpeedLimit') this.road = num(v) ? v : v && num(v.speedLimit) ? v.speedLimit : null;
        else if (f === 'TrafficSignRecognition') {       // the camera's own: a class, five to a step
            this.seen = null; this.rawSeen = JSON.stringify(v === undefined ? null : v).slice(0, 160);
            const c = v && v.presentClassLimitSpeed;
            if (num(c) && c >= 1 && c <= 17 && is(v.presentWithdrawalLimitSpeed, 'BESCHRAENKUNG', 1) && is(v.displaySupplementalSign, 'KEIN_ZUSATZZEICHEN', 0) && !is(v.unitOfMeasurementSpeedLimit, 'KM_S_H', 0)) this.seen = c * 5;
        } else if (f === 'speedLimitUnit') { const u = v && typeof v === 'object' ? v[Object.keys(v)[0]] : v; this.unit = is(u, 'MPH', 1) ? 'mph' : 'other'; }
    }
    /** up(f): whether the sender of f is there. The limit in mph, or null. */
    get(up) {
        const road = up('effectiveSpeedLimit') && this.unit === 'mph' ? ok(this.road) : 0;
        if (up('displaySpeedLimitAndNoPassingRestriction') && this.sign !== null) {
            const n = this.sign, steps = this.steps !== null ? this.steps : road && n * 5 === road ? true : road && n === road ? false : null;
            return steps === null ? null : ok(steps ? n * 5 : n) || null;
        }
        return road || (up('TrafficSignRecognition') && this.seen) || null;
    }
}
module.exports = { SpeedLimit };
