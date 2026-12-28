'use strict';
/**
 * heat.js - the steering wheel's heating, on or off, as two of the car's services tell it. Node 8. Only read.
 * BMW's cluster says it in words when its button is pressed; the theme covers that, so it says it itself.
 */
/** The first object in v that has the key k. */
function find(v, k, deep) {
    if (!v || typeof v !== 'object' || deep > 5) return null;
    if (v[k] !== undefined && v[k] !== null) return v;
    const l = Object.keys(v);
    for (let j = 0; j < l.length; j++) { const r = find(v[l[j]], k, (deep || 0) + 1); if (r) return r; }
    return null;
}
/** true, false, or null when the value does not say. */
function read(f, v) {
    if (f === 'heatingState') { const s = find(v, 'heating'); return s && typeof s.heating === 'boolean' ? s.heating : null; }
    const s = find(v, 'configuredIntensityLevel') || find(v, 'actualIntensityLevel'), l = s && (typeof s.configuredIntensityLevel === 'number' ? s.configuredIntensityLevel : s.actualIntensityLevel);
    return typeof l === 'number' && l >= 0 && l < 15 ? l > 0 : null;
}
class Heat {
    constructor() { this.by = {}; this.on = null; }
    /** The words to show, '' for none: a service's first value is what was there already, and the two saying the same is one change. */
    feed(f, v) {
        const x = read(f, v), was = this.by[f];
        if (x === null) return '';
        this.by[f] = x;
        if (was === undefined) { if (this.on === null) this.on = x; return ''; }
        if (was === x || this.on === x) return '';
        this.on = x;
        return 'Wheel heating ' + (x ? 'on' : 'off');
    }
    text() { return this.on === null ? 'heater not seen yet' : 'heater ' + (this.on ? 'on' : 'off') + ' (' + Object.keys(this.by).map((k) => (k === 'heatingState' ? 'wheel' : 'climate')).join(', ') + ')'; }
}
module.exports = { Heat, read };
