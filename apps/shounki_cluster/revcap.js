'use strict';
/**
 * revcap.js - the redline for now: lower with cold oil, as BMW's cluster has it, and with little fuel. Pure, Node 8.
 * The car's own limit is not sent to the head unit as far as is known, so the cold one is reckoned from the oil's temperature.
 * Owners write of some 5,000 on winter mornings, 5,500 on mild ones and 6,200 a little later; the points between are ours.
 */
const FULL = 7200, STEP = 100, HYS_C = 1.5;
const OIL = [[0, 5000], [15, 5500], [40, 6200], [60, 6700], [75, 7200]];      // degrees C, rpm
const num = (v) => typeof v === 'number' && isFinite(v);
/** -> rpm in steps of 100. */
function byOil(c) {
    if (c <= OIL[0][0]) return OIL[0][1];
    for (let k = 1; k < OIL.length; k++) { const a = OIL[k - 1], b = OIL[k]; if (c <= b[0]) return Math.floor((a[1] + (b[1] - a[1]) * (c - a[0]) / (b[0] - a[0])) / STEP) * STEP; }
    return FULL;
}
class RevCap {
    constructor() { this.red = null; }
    /** The oil, degrees C (null: not read, no lower redline then). -> the cold redline, or null when the oil is warm. */
    cold(c) {
        if (!num(c) || c < -50 || c > 200) { return this.red = null; }
        const up = byOil(c), down = byOil(c + HYS_C), was = this.red === null ? FULL : this.red;
        // up at once, down only when it has cooled that much: a reading that wavers does not move the scale
        const red = up > was ? up : down < was || this.red === undefined ? down : was;
        return this.red = red >= FULL ? null : red;
    }
}
/** The marks of the revs (mt_config.js, ENGINE) for a redline of red rpm. The shift lights keep their distance below it. */
function marks(E, red) {
    const d = FULL - red;
    return Object.assign({}, E, { lit: E.lit - d, full: E.full - d, flash: E.flash - d, redline: E.redline - d, shift: E.shift - d, limit: E.limit - d, red });
}
module.exports = { RevCap, marks, FULL };
