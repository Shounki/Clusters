'use strict';
/**
 * menu.js - the steering wheel's list button and right roller as this theme's menu. Pure, Node 8.
 *
 * The list button opens and closes it, the roller goes through the choices of the side that is lit (they show at once),
 * a press on the roller goes to the other side: 0 the cluster's page, 1 the head-up display's. It closes by itself, and
 * while it is closed the roller does nothing.
 * It listens only while the car's own list is held shut (engine.js), so one press never does two things.
 */
const OPEN_MS = 6000;
const PRESSED = { TASTER_GEDRUECKT: 1, RAENDELRAD_GEDRUECKT: 1 };
/** An enum as the SDK gives it, by name or number: true / false, null when it says nothing. */
function pressed(v) {
    if (v && typeof v === 'object') v = v[Object.keys(v)[0]];
    if (typeof v === 'string') return v === 'SIGNAL_UNGUELTIG' ? null : !!PRESSED[v];
    return typeof v === 'number' && v !== 3 ? v === 1 : null;
}
/** The roller's steps: the car sends 127 at rest, 255 for invalid. */
function steps(v) {
    if (v && typeof v === 'object') v = v[Object.keys(v)[0]];
    const n = v === null || v === undefined ? NaN : Number(v);
    return isFinite(n) && n !== 255 ? n - 127 : 0;
}
class WheelMenu {
    constructor(move) { this.move = move; this.at = null; this.side = 0; this.was = {}; this.seen = false; }
    isOpen(now) { return this.at !== null && now >= this.at && now - this.at < OPEN_MS; }
    close() { this.at = null; }
    /** f: the signal's name. on: the wheel is ours now. */
    feed(f, v, now, on) {
        this.seen = true;
        if (f === 'statusRotarySteps') {
            const n = steps(v);
            if (!on || !n || !this.isOpen(now)) return;      // closed, the roller changes nothing: a hand brushes it easily
            this.move(this.side, n > 0 ? 1 : -1);      // one choice a message, however fast it turns
            this.at = now;
            return;
        }
        const p = pressed(v), edge = p === true && !this.was[f];
        if (p === null) return;
        this.was[f] = p;
        if (!edge || !on) return;
        if (f === 'statusSpecialFunctionButton') { if (this.isOpen(now)) this.close(); else { this.at = now; this.side = 0; } } else if (this.isOpen(now)) { this.side = 1 - this.side; this.at = now; }
    }
}
module.exports = { WheelMenu, pressed, steps, OPEN_MS };
