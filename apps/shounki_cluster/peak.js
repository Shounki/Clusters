'use strict';
/**
 * peak.js - the best of a pull, kept in sight for some seconds: after the driver lifts, the number of the pull stays while the
 * bar goes on with the car. The seconds count from the lift, not from the best: boost has its best early in a pull. Node 8.
 */
const HOLD_MS = 5000, DROP = 0.9;
class Peak {
    /** least: a value under it is no pull and is never held. */
    constructor(least) { this.least = least; this.v = null; this.at = 0; this.last = null; }
    feed(v, now) {
        if (typeof v === 'number') { if (this.v === null || v >= this.v || now - this.at > HOLD_MS) { this.v = v; this.at = now; } else if (v >= this.v * DROP) this.at = now; this.last = v; } else if (now - this.at > HOLD_MS) { this.v = null; this.last = null; }
        return this;
    }
    /** The held number while it is well over the one of now, else null. */
    held() { return this.v !== null && this.v >= this.least && this.last < this.v * DROP ? this.v : null; }
}
module.exports = { Peak, HOLD_MS };
