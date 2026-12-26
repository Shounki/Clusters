'use strict';
/** demo.js - sample drives for the parked demo and the Mac bench: 12 s of Road, Sport and Track each. Pure, Node 8. */
const { ENGINE: E } = require('./mt_config');
const LOOKS = ['road', 'sport', 'track'], EACH = 12000;
const gearAt = (mph, shift) => { for (let g = 0; g < 6; g++) if (mph * E.rpmPerMph * E.ratios[g] < shift) return g + 1; return 6; };
class Demo {
    constructor(at) { this.at = at; this.look = 'road'; }
    values(now) {
        const e = now - this.at, k = Math.floor(e / EACH) % 3, s = (e % EACH) / 1000;
        this.look = LOOKS[k];
        const pull = k > 0, mph = k === 0 ? 38 + 9 * Math.sin(s / 2) : k === 1 ? 20 + 75 * Math.min(1, s / 9) : Math.min(134, 52 + 8.6 * s);
        const g = gearAt(mph, pull ? 7150 : 2700), rpm = Math.max(800, mph * E.rpmPerMph * E.ratios[g - 1]), b = pull ? Math.min(22.1, (rpm - 1500) / 150) : 2.4;
        const t60 = (60 - 52) / 8.6, t130 = (130 - 52) / 8.6, run = k === 2 && s >= t60;
        return {
            look: this.look, m: k, levels: { engine: k ? 3 : 1, chassis: k === 2 ? 3 : 1, steering: k === 2 ? 3 : 1, brakes: k === 2 ? 3 : 1 }, rpm,
            t: { speed: mph * 1.609344, rpm, gear: g, stage: 'D', oil: 100, coolant: 90, fuel: 0.62, rangeKm: 344, odoKm: 33860 + s / 90, outside: 5, gLat: 0.35 * Math.sin(s), gLong: pull ? 0.45 : 0.05, tyreP: { FL: 2.62, FR: 2.62, RL: 2.83, RR: 2.83 }, tyreT: { FL: 28, FR: 28, RL: 30, RR: 30 }, tripKm: 206.6, avgSpeed: 66, consumption: 10.9 },
            power: { tq: pull ? 18 * b + 10 : 95, hp: (pull ? 18 * b + 10 : 95) * rpm / 5252, peakTq: 408, peakHp: 478 },
            boost: { actual: b, target: pull ? b + 0.4 + 1.4 / (1 + s) : 2.6, iat: 36.5 + s / 4 }, media: { title: 'Night Drive', artist: 'Sample Artist', elapsed: 134 + s, total: 228 },
            roll: { a: { state: run && s < t130 ? 'run' : run ? 'done' : 'armed', s: run ? Math.min(s, t130) - t60 : null, best: 8.31 }, b: { state: 'armed', s: null, best: null } }, gPeak: 0.84, gMax: { up: 0.62, down: 0.84, left: 0.71, right: 0.55 },
        };
    }
}
module.exports = { Demo };
