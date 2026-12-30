'use strict';
/**
 * mhd.js - the engine map and the exhaust valves of an engine unit flashed with MHD. Node 8.
 *
 * The requests, addresses and the tune's name are Engine Config's (cauliflowermossgrape/idrive7-apps, MIT; captured from
 * MHD's own app on an S58):
 *   set    2F 01 <map - 1>     2F 02 <0 as the car wants, 1 open, 2 closed>     taken when the unit echoes it: 6F 01 nn
 *   read   23 24 B0 00 60 FD 00 01 (map)  .. 60 E5 (valves)   only with the unit's software 5C64 or 5D55 (22 F1 01)
 *   name   31 01 02 05 <calibration>      the tune's name, which lists the fuel and power of a multimap's four maps
 * Nothing but these can leave this file, and the two that set something only after a tap. Never sent to an engine with
 * two units (V8, V12), nor with the engine off.
 */
const { Diag } = require('./kit/diag');
const ECU = 0x12, SECOND = 0x13, WAIT_MS = 1500, ASK_MS = 6000, SOON_MS = 350, PAGE_MS = 2000, TILE_MS = 10000, LATER_MS = 30000, WANT_MS = 1500, TEXT_MS = 9000;
const AT = { map: 0xB00060FD, flap: 0xB00060E5 }, MOST = { map: 3, flap: 2 }, SET = { map: 0x01, flap: 0x02 };
const SOFTWARE = ['0800005C64', '0800005D55'], NOT_NOW = [0x21, 0x22], TWINS = ['0F1380', '0F1A10', '0F1A20', '0F242C', '0F242E', '0F2460', '0F26B8', '0F26BC', '0F2E00'];
/** Engine units BMW never fits in pairs: no need to look for a second one. */
const SINGLE = '0F1090 0F10A0 0F1370 0F13E0 0F13F0 0F1740 0F1780 0F17B0 0F17B4 0F17B8 0F17BC 0F17F0 0F1810 0F18A0 0F1910 0F1920 0F19E0 0F1D20 0F1D22 0F1D24 0F1D26 0F1EA0 0F1EF0 0F1F70 0F1F80 0F1F90 0F1FA0 0F1FE8 0F1FF0 0F1FF4 0F1FF8 0F2220 0F2422 0F2424 0F2426 0F2427 0F2428 0F2429 0F242A 0F25A0 0F25A2 0F2670 0F2674 0F2678 0F267C 0F26B4 0F26E0 0F26E4 0F26E8 0F28E0 0F2930 0F2C80'.split(' ');
const FLAP = ['as the car wants', 'open', 'closed'];
const hex = (b) => Buffer.from(b).toString('hex').toUpperCase();
const fuel = (s) => { const f = s.split('_')[0]; return /^\d\d$/.test(f) ? f + ' oct' : f === 'a91' ? 'ACN 91' : s; };

/** The tune's name -> { maps: [{ fuel, power }] } for MHD's multimap, { name } for any other, or null. */
function parseTune(text) {
    const name = String(text).replace(/\0[^]*$/, '').trim();
    if (name.length < 3 || /[^\x20-\x7e]|^#|___/.test(name)) return null;
    const p = name.split(' - '), rest = p.slice(1).map((x) => /^(\S+) (\d{1,3})(-\d+)?$/.exec(x));
    if (p.length === 4 && rest.every(Boolean)) return { maps: [{ fuel: fuel(p[0].split(' ').pop()), power: 100 }].concat(rest.map((m) => ({ fuel: fuel(m[1]), power: Number(m[2]) }))) };
    return { name: name.replace(/\.bin$/i, '') };
}

class Mhd {
    /** o: { signals, log, now, may: () => null or why not now } */
    constructor(o) {
        this.signals = o.signals; this.log = o.log; this.now = o.now; this.may = o.may; this.make = o.make || (() => new Diag(this.signals, this.log));
        this.link = null; this.q = Promise.resolve(); this.v = { map: null, flap: null }; this.no = {}; this.tune = undefined; this.unit = ''; this.known = null; this.cal = null; this.one = null;
        this.ask = null; this.askAt = 0; this.busy = false; this.reading = false; this.next = 0; this.wantAt = -1e12; this.page = false; this.text = ''; this.textAt = -1e12;
    }
    /** The page or the tile is on screen. */
    want(page) {
        const t = this.now();
        if (!page && this.page && t - this.wantAt < 1000) return;      // the page is up: a tile asking as well does not slow it
        this.wantAt = t; this.page = !!page;
    }
    say(s) { this.text = s; this.textAt = this.now(); }
    /** Every tick: reads what is set, only while someone looks and the engine runs. */
    tick() {
        const t = this.now();
        if (this.ask !== null && t - this.askAt > ASK_MS) this.ask = null;
        if (t - this.wantAt > WANT_MS || this.reading || this.busy || t < this.next || this.may()) return;
        this.reading = true;
        this._one(() => this._look()).then(() => { this.next = this.now() + (this.known ? (this.page ? PAGE_MS : TILE_MS) : LATER_MS); }, (e) => { this.next = this.now() + LATER_MS; this.log.info('mhd: ' + (e && e.message || e)); }).then(() => { this.reading = false; });
    }
    /** One request after another: an answer does not always say which question it is for. */
    _one(f) { const p = this.q.then(f, f); this.q = p.catch(() => {}); return p; }
    async _send(unit, sid, data, ok, tap) {
        if (!this.link) { const l = this.make(); l.quiet = true; l.busyMs = 100; l.busyLog = false; await l.init(); if (!l.p) throw new Error('no diagnostic link'); this.link = l; }
        // the car takes one question at a time, from every app: for a tap it is asked for up to 10 s, for a reading only a second
        return this.link.physical(unit, sid, data, WAIT_MS, (u) => (u[0] === 0x7F && u[1] === sid) || (u[0] === sid + 0x40 && ok(u)), tap ? { maxRetries: 8, retryBaseMs: 270 } : undefined);
    }
    async _look() {
        if (this.known === null) {
            const r = await this._send(ECU, 0x22, [0xF1, 0x01], (u) => u[1] === 0xF1 && u[2] === 0x01);
            if (!r || r[0] !== 0x62) return;
            const s = hex(r); this.known = SOFTWARE.some((x) => s.indexOf(x) >= 0);
            for (let i = 20; i + 8 <= r.length; i += 8) if (r[i] === 0x0D) this.cal = r.slice(i, i + 8);
            this.log.info('mhd: the engine unit\'s software is ' + (this.known ? 'one' : 'not one') + ' that tells its map and valves');
        }
        if (!this.known) return;
        if (this.tune === undefined && this.cal) {
            const r = await this._send(ECU, 0x31, [0x01, 0x02, 0x05].concat(this.cal), (u) => u[1] === 0x01 && u[2] === 0x02 && u[3] === 0x05);
            if (r && !(r[0] === 0x7F && NOT_NOW.indexOf(r[2]) >= 0)) this.tune = r[0] === 0x71 && r.length > 64 ? parseTune(Buffer.from(r.slice(-64)).toString('latin1')) : null;
        }
        for (const k of ['map', 'flap']) {
            if (this.busy) return;                                  // a tap goes first
            const a = AT[k], r = await this._send(ECU, 0x23, [0x24, a >>> 24, (a >>> 16) & 255, (a >>> 8) & 255, a & 255, 0, 1], (u) => u.length === 2);
            if (r && r[0] === 0x63 && r[1] <= MOST[k] && !this.busy) this.v[k] = r[1];
        }
    }
    /** Certain that the engine has one unit, else it throws. */
    async _single() {
        if (this.one) return;
        const id = async () => { const r = await this._send(ECU, 0x22, [0xF1, 0x50], (u) => u[1] === 0xF1 && u[2] === 0x50, true); if (!r || r[0] !== 0x62 || r.length < 6) throw new Error('No answer from the engine. Try again'); return hex(r.slice(3, 6)); };
        const a = this.unit = await id(); if (SINGLE.indexOf(a) >= 0) { this.one = true; return; }
        let two = TWINS.indexOf(a) >= 0;
        for (let k = 0; k < 2 && !two; k++) two = !!(await this._send(SECOND, 0x22, [0xF1, 0x50], (u) => u[1] === 0xF1 && u[2] === 0x50, true));
        if (two) throw new Error('Not for engines with two engine computers (V8, V12)');
        if (await id() !== a) throw new Error('No answer from the engine. Try again');
        this.one = true;
    }
    _set(k, n, words) {
        const no = this.may();
        if (no) { this.say(no); return Promise.resolve(false); }
        if (this.busy) return Promise.resolve(false);
        this.busy = true; this.say('Asking the engine ...');
        return this._one(async () => {
            const why = this.may(); if (why) throw new Error(why);
            await this._single();
            this.log.info('mhd: asking for ' + words);
            const r = await this._send(ECU, 0x2F, [SET[k], n], (u) => u[1] === SET[k] && u[2] === n, true);
            if (!r) throw new Error('No answer from the engine: it may or may not have changed');
            if (r[0] === 0x7F) { if (NOT_NOW.indexOf(r[2]) >= 0) throw new Error('The engine can\'t do that right now'); this.no[k] = true; this.v[k] = null; throw new Error(k === 'map' ? 'This tune has no map switching' : 'This tune has no valve control'); }
            this.no[k] = false; this.v[k] = n; this.say('The engine took it: ' + words);
        }).then(() => true, (e) => { let w = String(e && e.message || e); this.log.info('mhd: ' + w + ' (engine unit ' + (this.unit || 'not known') + ')'); if (/transport refused|no diagnostic link/i.test(w)) w = 'The car was busy, so nothing was changed. Try again'; this.say(w); return false; }).then((v) => { this.busy = false; this.next = this.now() + 700; return v; });
    }
    /** A tap on map n (0..3): the first asks, a second within some seconds switches. */
    askMap(n) {
        const t = this.now(), again = this.ask === n && t - this.askAt < ASK_MS;
        if (!Number.isInteger(n) || n < 0 || n > 3 || this.busy) return;
        if (again && t - this.askAt < SOON_MS) return;              // one shaky tap is not two
        const no = this.may(); if (no) { this.ask = null; this.say(no); return; }
        if (this.v.map === n) { this.ask = null; this.say('Map ' + (n + 1) + ' is on already'); return; }
        if (!again) { this.ask = n; this.askAt = t; return; }
        this.ask = null; this._set('map', n, 'map ' + (n + 1));
    }
    setFlap(n) { if (Number.isInteger(n) && n >= 0 && n <= 2) this._set('flap', n, 'valves ' + FLAP[n]); }
    view() {
        const u = this.tune || {};
        return { map: this.v.map, flap: this.v.flap, maps: u.maps || null, name: u.name || '', single: !!this.no.map, noFlap: !!this.no.flap, ask: this.ask, text: this.now() - this.textAt < TEXT_MS || this.busy ? this.text : '' };
    }
}
module.exports = { SINGLE, Mhd, parseTune };
