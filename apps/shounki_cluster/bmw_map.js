'use strict';
/**
 * bmw_map.js - whether BMW's own map is on the cluster, under the theme. Pure, Node 8.
 *
 * With Central display area on Map view, BMW draws its map in slot 0x100 (content 0x01000300, 1088 x 480 in the middle of the
 * panel). cluster-render's status text says what each slot shows (mt_slots.js). Road's Map page opens a window onto it only
 * while the car says that very content is there, twice in a row; any other answer, or none for a while, closes it at once.
 */
const Slots = require('./mt_slots');
const SLOT = 0x100, MAP = 0x01000300, STALE_MS = 3500, TWICE = 2;
class BmwMap {
    constructor() { this.n = 0; this.at = -1e12; this.what = 'not asked yet'; }
    /** cluster-render's status text. */
    feed(text, now) {
        const t = Slots.parse(text), s = t && t.slots[SLOT], on = s && s.status ? s.rows.filter((r) => r.id && (r.map === 1 || r.map === 2)) : [];
        this.at = now;
        this.n = on.some((r) => r.id === MAP) ? this.n + 1 : 0;
        this.what = this.n ? 'BMW\'s map is there' : !t ? 'the renderer does not say' : on.length ? 'other content there: ' + on.map((r) => Slots.hex(r.id)).join(', ') : 'BMW shows no map: set Central display area to Map view';
    }
    up(now) { return this.n >= TWICE && now - this.at >= 0 && now - this.at < STALE_MS; }
    reset() { this.n = 0; this.at = -1e12; }
}
module.exports = { BmwMap };
