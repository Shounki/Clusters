'use strict';
/**
 * dsc.js - DSC on, M Dynamic Mode or off, from the car's own status. Node 8, read-only.
 *
 * VehicleStabilizationManagement sends a bare number (qualifierFunctionFDR) and nobody has written down which means what on
 * a G82. So the driver says it once: with the car in one of the three, a tap on it on the Setup page keeps the number that
 * came just then. Until then nothing is shown as on. Kept in <data>/dsc.json.
 */
const fs = require('fs');
const path = require('path');
const NAMES = ['on', 'mdm', 'off'];
/** The car's own names or numbers (statusDSCSwitchHMI; values as Paget96 Garage found them, no code of it used). */
const SAYS = { DSC_EIN: 'on', DSC_AUS: 'off', TRAKTIONSMODUS_EIN: 'mdm', 0: 'on', 1: 'off', 4: 'mdm' };
class Dsc {
    constructor(dir, log) { this.file = path.join(dir || '.', 'dsc.json'); this.log = log; this.raw = null; this.said = null; this.map = {}; try { this.map = JSON.parse(fs.readFileSync(this.file, 'utf8')) || {}; } catch (e) { /* not told yet */ } }
    feed(v) { const q = v && v.qualifierFunctionFDR, n = q && typeof q === 'object' ? (q.value === undefined ? q.name : q.value) : q; if (n === undefined || n === null) return; const s = String(n); if (s !== this.raw) this.log.info('DSC status: ' + s); this.raw = s; }
    /** The plain one: this car may have it, and then nobody has to teach anything. */
    feedPlain(v) { let q = v && typeof v === 'object' && v.displayStatusDSC2 !== undefined ? v.displayStatusDSC2 : v; if (q && typeof q === 'object') q = q.name === undefined ? q.value : q.name; this.said = Object.prototype.hasOwnProperty.call(SAYS, q) ? SAYS[q] : null; this.plain = q; }
    get() { return this.said || (this.raw !== null && NAMES.indexOf(this.map[this.raw]) >= 0 ? this.map[this.raw] : null); }
    /** The driver: the car is in this one now. */
    learn(name) {
        if (this.raw === null) return 'The car sends no DSC status';
        Object.keys(this.map).forEach((k) => { if (this.map[k] === name) delete this.map[k]; });
        this.map[this.raw] = name;
        fs.writeFile(this.file, JSON.stringify(this.map), (e) => { if (e) this.log.warn('dsc: ' + e.message); });
        return 'Kept: this is DSC ' + (name === 'mdm' ? 'MDM' : name);
    }
    text() { return (this.plain !== undefined ? 'car: ' + this.plain + ' = ' + (this.said || 'not known') + ' | ' : '') + (this.raw === null ? 'the car sends no status' : 'status ' + this.raw + (this.get() ? ' = ' + this.get() : ', not matched yet') + ' | matched ' + (NAMES.filter((n) => Object.keys(this.map).some((k) => this.map[k] === n)).join(', ') || 'none')); }
}
module.exports = { Dsc, NAMES };
