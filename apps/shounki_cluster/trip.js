'use strict';
/**
 * trip.js - the four periods of the Trip page, as BMW's: since the factory, since the last reset, individual, since the last
 * refuelling. Node 8, read-only.
 *
 *   factory      the odometer; the average only if the car sends one
 *   reset        the car's trip average 1 (KombiIF consumptionAverage1BC1) with the trip's distance
 *   individual   the car's trip average 2 (consumptionAverage2BC2) with its average speed
 *   refuel       worked out here: the odometer and the fuel gauge since the level last jumped up. Nothing until the first
 *                refuelling seen; an average only after some miles, as the gauge is coarse. Kept in <data>/trip.json
 * ResetLogic averageConsumption is read by what its own names say (factory, refuel, individual, reset) and comes first; what it
 * sent stands under Details, as nobody has written down its fields for this car.
 */
const fs = require('fs');
const path = require('path');
const KINDS = ['factory', 'reset', 'individual', 'refuel'];
const TITLE = { factory: 'since factory', reset: 'since reset', individual: 'individual', refuel: 'since refuel' };
const num = (v) => typeof v === 'number' && isFinite(v);
const OWN = { reset: 1, individual: 1 }, OWN_KM = 25, OWN_L = 3;      // the gauge is coarse: an average of our own only after this much
const JUMP_L = 5, SURE = 3, MIN_KM = 15, MIN_L = 1.5;
const NAMES = { factory: /factor|werk|auslief|lifetime|gesamt/i, refuel: /refuel|tank|betank/i, individual: /indiv|user|manu/i, reset: /reset|trip|reise/i };

class Trip {
    constructor(dir, log) {
        this.file = path.join(dir || '.', 'trip.json'); this.log = log; this.kind = 'factory'; this.at = null; this.level = null; this.up = 0; this.second = {}; this.sent = {}; this.raw = ''; this.own = {};
        try { const o = JSON.parse(fs.readFileSync(this.file, 'utf8')) || {}; if (KINDS.indexOf(o.kind) >= 0) this.kind = o.kind; if (o.at && num(o.at.odo) && num(o.at.fuel)) this.at = { odo: o.at.odo, fuel: o.at.fuel }; Object.keys(OWN).forEach((k) => { const w = o.own && o.own[k]; if (w && num(w.odo) && num(w.add) && (w.fuel === null || num(w.fuel))) this.own[k] = { odo: w.odo, fuel: w.fuel, add: w.add }; }); if (num(o.level)) this.level = o.level; } catch (e) { /* the first time */ }
        this.saved = this.level;
    }
    _save() { this.saved = this.level; try { fs.writeFileSync(this.file + '.new', JSON.stringify({ kind: this.kind, at: this.at, level: this.level, own: this.own })); fs.renameSync(this.file + '.new', this.file); } catch (e) { this.log.warn('trip: ' + e.message); } }     // whole or not at all: rare and tiny
    /**
     * BC held: the period shown starts here, by the odometer and the fuel gauge. Only since reset and individual; false for the
     * others. This app cannot reset the car's own two; it only counts for itself from here on, over refuellings too.
     */
    clear(fuel, odo) {
        if (!OWN[this.kind] || !num(odo)) return false;
        this.own[this.kind] = { odo, fuel: this.level === null ? (num(fuel) ? fuel : null) : this.level, add: 0 }; this._save(); return true;
    }
    /** The next period; true when it came round to the first one. */
    next() { const n = (KINDS.indexOf(this.kind) + 1) % KINDS.length; this.kind = KINDS[n]; this._save(); return n === 0; }
    /** The gauge and the odometer: a level that stays well over the last one is a refuelling. */
    tank(fuel, odo) {
        if (!num(fuel) || !num(odo)) return;
        if (this.level === null) { this.level = fuel; return; }
        if (fuel - this.level > JUMP_L) {
            if (++this.up < SURE) return;
            Object.keys(this.own).forEach((k) => { this.own[k].add += fuel - this.level; });
            this.at = { odo, fuel }; this.level = fuel; this.up = 0; this.log.info('refuelled: ' + fuel.toFixed(1) + ' l at ' + odo + ' km'); this._save(); return;
        }
        this.up = 0; this.level += (fuel - this.level) * 0.1;      // the gauge swings on bends and hills
        if (Math.abs(this.level - this.saved) > 1) this._save();
    }
    /** ResetLogic averageConsumption, whatever its fields are called; l100: turns a raw value and unit into l/100 km. */
    reset(v, l100) {
        if (!v || typeof v !== 'object') return;
        try { this.raw = JSON.stringify(v).slice(0, 400); } catch (e) { return; }
        const unit = Object.keys(v).filter((k) => /unit|einheit/i.test(k)).map((k) => v[k])[0];
        Object.keys(v).forEach((k) => { if (/unit|einheit/i.test(k) || !num(v[k]) || v[k] <= 0 || v[k] >= 4095) return; const n = Object.keys(NAMES).find((q) => NAMES[q].test(k)); if (n) this.sent[n] = l100(v[k] * 0.1, unit); });
    }
    /** What the page shows. t: the car's values. l100 (null: not known), km driven in the period, kmh, end: the odometer when the tank is empty. */
    view(t) {
        const k = this.kind, o = { kind: k, title: TITLE[k], l100: num(this.sent[k]) ? this.sent[k] : null, km: null, kmh: null, end: null };
        if (k === 'factory') { if (num(t.odoKm) && num(t.rangeKm)) o.end = t.odoKm + t.rangeKm; }
        if (k === 'reset') { if (o.l100 === null && num(t.consumption)) o.l100 = t.consumption; if (num(t.tripKm)) o.km = t.tripKm; }
        if (k === 'individual') { if (o.l100 === null && num(this.second.consumption)) o.l100 = this.second.consumption; if (num(this.second.avgSpeed)) o.kmh = this.second.avgSpeed; }
        const w = OWN[k] ? this.own[k] : null;
        if (w && num(t.odoKm) && t.odoKm >= w.odo) {
            const km = t.odoKm - w.odo, l = num(w.fuel) && this.level !== null ? w.fuel + w.add - this.level : null;
            o.km = km; o.kmh = null; o.l100 = km >= OWN_KM && l >= OWN_L ? l / km * 100 : null;
        }
        if (k === 'refuel' && this.at && num(t.odoKm)) {
            const km = t.odoKm - this.at.odo, l = this.at.fuel - this.level;
            if (km >= 0) { o.km = km; if (o.l100 === null && km >= MIN_KM && l >= MIN_L) o.l100 = l / km * 100; }
        }
        return o;
    }
    text() { return this.kind + ' | average ' + (num(this.second.consumption) ? this.second.consumption.toFixed(1) + ' l/100 km' : 'not sent') + ' | refuelling ' + (this.at ? 'at ' + Math.round(this.at.odo) + ' km' : 'none seen yet'); }
}
module.exports = { Trip, KINDS, TITLE };
