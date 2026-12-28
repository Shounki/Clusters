'use strict';
/**
 * setup.js - which M setup is on, from what the car itself says. Pure, Node 8, read-only.
 *
 * MDrive controlDisplayMSystems (seen on a G82 by IterioDev, Nov 2026; the names are BMW's own):
 *   controlDisplayCID           the M panel the car shows: M1_AKTIV (5), M1_NICHT_AKTIV (6), M2_AKTIV (7), M2_NICHT_AKTIV (8);
 *                               anything else (no panel, MODE1_INFO ...) says nothing about M1 / M2: the last one holds
 *   controlDisplayDrivingMode   the M Mode button: 1-2 ROAD, 3-4 SPORT, 5-6 TRACK (FAHRMODUS_1..3)
 *   controlDisplayEngineMode    KOMFORT (1), SPORT (2), SPORT_PLUS (3)
 * "M1 not active" only ends M1: with M2 on it changes nothing.
 */
const value = (x) => (x && typeof x === 'object' ? (x.name === undefined ? x.value : x.name) : x);
const CID = { 5: 'M1_AKTIV', 6: 'M1_NICHT_AKTIV', 7: 'M2_AKTIV', 8: 'M2_NICHT_AKTIV' };
const LEVEL = { 1: 1, 2: 2, 3: 3, KOMFORT: 1, COMFORT: 1, EFFICIENT: 1, SPORT: 2, SPORT_PLUS: 3 };

class MSetup {
    constructor() { this.m = 0; this.seen = false; this.mode = null; this.levels = {}; this.raw = ''; this.pressed = ''; }
    /** One controlDisplayMSystems value. Returns true when something the theme shows has changed. */
    feed(v) {
        if (!v || typeof v !== 'object') return false;
        const was = JSON.stringify([this.m, this.mode, this.levels]);
        const flat = {};
        Object.keys(v).forEach((k) => { flat[k] = value(v[k]); });
        this.raw = Object.keys(flat).map((k) => k.replace(/^controlDisplay/, '') + ' ' + flat[k]).join(', ');
        const c = flat.controlDisplayCID, cid = CID[c] || String(c === undefined ? '' : c);
        const x = /^M([12])_(NICHT_)?AKTIV$/.exec(cid);
        if (x) {
            this.seen = true;
            const n = Number(x[1]);
            if (!x[2]) this.m = n; else if (this.m === n) this.m = 0;
        }
        this.pressed = String(flat.controlDisplayDrivingMode === undefined ? 'not sent' : flat.controlDisplayDrivingMode);      // what the M Mode button did, for Details
        const d = flat.controlDisplayDrivingMode, dn = Number(d), dm = /FAHRMODUS_([123])/.exec(String(d));
        const i = dm ? Number(dm[1]) : dn >= 1 && dn <= 6 ? Math.ceil(dn / 2) : 0;
        if (i) this.mode = ['road', 'sport', 'track'][i - 1];
        // the parts of the setup, by what their names say: only what the car sends, never what is assumed
        const part = { engine: /engine|motor/i, chassis: /chassis|damp|suspension|fahrwerk/i, steering: /steer|lenk|epas/i, brakes: /brak|brems/i };
        // the Gear Shift Assistant has two: 1 on, 2 off
        Object.keys(flat).forEach((k) => { if (/gear_?shift|shift_?assist|schalt|rev_?match/i.test(k) && !/indicat|punkt|light/i.test(k)) { const w = String(flat[k]); const n = /^(AN|EIN|ON|AKTIV|ACTIVE)$/i.test(w) || flat[k] === true ? 1 : /^(AUS|OFF|NICHT_AKTIV|INACTIVE)$/i.test(w) || flat[k] === false ? 2 : 0; if (n) this.levels.gsa = n; } });
        Object.keys(flat).forEach((k) => {
            Object.keys(part).forEach((p) => { if (part[p].test(k) && LEVEL[flat[k]]) this.levels[p] = LEVEL[flat[k]]; });
        });
        return was !== JSON.stringify([this.m, this.mode, this.levels]);
    }
    /**
     * The four rows of the Setup page. What the car sends comes first; a part it does not name is filled from the driver's
     * own saved M1 / M2 setup (get: the settings), and saved says so. With no M setup on, nothing is filled in.
     */
    rows(get) {
        const levels = Object.assign({}, this.levels);
        let saved = false;
        if (this.m) ['chassis', 'steering', 'brakes'].forEach((k) => {
            const n = LEVEL[get('m' + this.m + k)];
            if (!levels[k] && n) { levels[k] = n; saved = true; }
        });
        if (!this.m && !levels.brakes) levels.brakes = LEVEL[get('m0brakes') || 'KOMFORT'] || 0;      // the car says nothing of the brakes in its everyday setup
        if (!levels.gsa) levels.gsa = { ON: 1, OFF: 2 }[get('m' + this.m + 'gsa') || 'ON'] || 0;      // the driver's own word
        return { levels, saved };
    }
    /**
     * VehicleCondition: true when the car has just been switched off, which ends an M setup. Standing with the engine off
     * the car repeats 3 or 5 (STANDFUNKTIONEN, WOHNEN) all the time, and M1 / M2 work there: only the change counts.
     */
    condition(v) {
        const n = Number(v), k = n >= 1 && n <= 15 ? n : { PARKEN: 1, STANDFUNKTIONEN: 3, WOHNEN: 5 }[/^[A-Z]+/.exec(String(v)) || ''] || (/FAHR/.test(String(v)) ? 10 : 0);
        if (!k || k === 15) return false;
        const lv = k <= 2 ? 0 : k <= 5 ? 1 : 2, was = this.power;
        this.power = lv;
        if (was === undefined || lv >= was) return false;
        this.m = 0;
        return true;
    }
    /** 'road' | 'sport' | 'track' by the setting: 'm' (M1 / M2), 'mmode' (the M Mode button), or a fixed look. */
    look(how) {
        if (how === 'road' || how === 'sport' || how === 'track') return how;
        if (how === 'mmode') return this.mode || 'road';
        return this.m === 2 ? 'track' : this.m === 1 ? 'sport' : 'road';
    }
}
module.exports = { MSetup };
