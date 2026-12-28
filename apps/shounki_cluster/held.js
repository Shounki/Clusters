'use strict';
/**
 * held.js - when BMW puts something of its own over the theme (a list, a dialog, the M Mode choice): stay away while it is
 * there and come back as soon as it is gone, instead of a fixed wait. Pure, Node 8.
 *
 * What is there comes from cluster-render's status text (mt_slots.js). A theme that comes back too early pushes BMW's
 * picture away or is covered again at once, so each time that happens within a few seconds the next try waits longer.
 */
const Slots = require('./mt_slots');
const LEAST = [900, 4000, 10000, 30000], BLIND_MS = 10000, LONG_MS = 20000, STAYS_MS = 600000, SOON_MS = 8000, STEADY_MS = 3000, CLEAR = 2;
class Held {
    constructor() { this.quiet = {}; this.at = null; this.back = -1e12; this.upAt = null; this.fails = 0; this.clear = 0; this.heard = 0; this.saw = ''; this.there = false; this.base = null; this.over = ''; }
    /** The panel shows (or not): since when. */
    up(on, now) { if (!on) this.upAt = null; else if (this.upAt === null) this.upAt = now; }
    /** BMW took the panel. */
    lost(now) {
        if (this.at !== null) return;
        this.fails = now - this.back < SOON_MS ? Math.min(LEAST.length - 1, this.fails + 1) : 0;
        this.at = now; this.clear = 0; this.heard = 0; this.saw = ''; this.there = false; this.upAt = null;
    }
    /** cluster-render's status text. */
    feed(text, now) {
        const t = Slots.parse(text);
        if (!t) return;
        if (this.at === null) { if (this.upAt !== null && now - this.upAt > STEADY_MS) { this.quiet = Slots.mapped(t); this.base = t; } return; }      // what is there beside the theme takes nothing from it
        const own = t.slots[t.panel ? t.panel.slot : 0x203], l = own && !own.status ? { slot: t.panel ? t.panel.slot : 0x203, id: 0 } : Slots.list(t, this.quiet);      // the slot switched off: a warning or an open door
        const d = Slots.changes(this.base, t).filter((s) => !/not shown$|: (off|free|no longer reported)$/.test(s)); const mid = t.slots[0x100]; if (d.length || mid) this.over = d.concat(Slots.lines({ slots: { 256: mid || { status: 0, rows: [] } } })).join(', ');      // for Details: what the car changed, and the middle of the cluster
        this.heard++; this.there = !!l;
        if (l) { this.clear = 0; this.saw = l.id ? Slots.key(l.slot, l.id) : 'slot off'; } else this.clear++;
    }
    /** Still to stay away? The moment it ends counts as the way back. */
    holds(now) {
        if (this.at === null) return false;
        const age = now - this.at, free = this.clear >= CLEAR;
        if (age < LEAST[this.fails] || (!this.heard && age < BLIND_MS) || (this.heard && !free && age < (this.fails > 1 ? STAYS_MS : LONG_MS * (1 + this.fails)))) return true;
        this.at = null; this.back = now;
        return false;
    }
}
module.exports = { Held };
