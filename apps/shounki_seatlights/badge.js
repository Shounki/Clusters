'use strict';
/**
 * badge.js - keeps the lit seat badges on: holds ONE lamp output of the body controller (BDC, 0x40).
 *
 * The method, the output number and the request layouts come from Seat Lights by Andrei Grab
 * (github.com/grabandrey/idrive-apps, MIT, see NOTICE), found on a G87 M2 with iDrive 8. That a G82 with iDrive 7
 * has its badges on the same output is NOT yet confirmed on a car.
 *
 *   10 03                        extended diagnostic session
 *   2F <ctl> <layout, on>        hold output 45 on; again every second, or the BDC lets go
 *   2F <ctl> <layout, back>      give it back, then 10 01 (default session)
 *
 * Rules:
 *  - only these requests and the read of the lamp outputs can leave this file (allowed()).
 *  - it holds while the car is on (engine running, or BMW's state "driving" for engine start/stop), and for at most
 *    two minutes with the engine off and somebody in the car.
 *  - the first time, it looks for the layout only with the car standing still, the output dark, and stops if any
 *    other lamp output comes on.
 *  - the BDC refusing while the car moves is respected: not asked again until the car stands still.
 *  - one request at a time, in one loop: nothing can switch it on after it was given back.
 *  - if the app dies, the requests stop and the BDC takes the output back by itself.
 */
const { Diag, replyTo } = require('./kit/diag');

const BDC = 0x40, OUTPUT = 45, EL = OUTPUT - 1;
const STATUS = [[0xE3, 0xB9], [0x45, 0x00]];            // lamp outputs, read: newer / older BDC
const CONTROL = [[0xE3, 0xB5], [0x45, 0x01]];           // ... and their control identifier
const LAYOUTS = [
    { on: [0x03, EL, 0x01], back: [0x00, EL, 0x00] },
    { on: [0x03, 0x00, EL, 0x01], back: [0x00, 0x00, EL, 0x00] },
    { on: [0x03, EL, 0x01, 0x00], back: [0x00, EL, 0x00, 0x00] },
    { on: [0x03, EL, 0x00, 0x01], back: [0x00, EL, 0x00, 0x00] },
];
const WRONG_LAYOUT = [0x12, 0x13, 0x31];
const PASSING = [0x10, 0x21, 0x22, 0x78, 0x7E, 0x7F];   // refusals that go away by themselves
const MAX_FAILS = 5, MAX_OFF = 120;                    // steps (about seconds) of work with the engine off, then it leaves the battery alone
const MAX_WAITS = 3;                                   // ... while standing still: then it stops asking

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const isIdx = (i, list) => Number.isInteger(i) && i >= 0 && i < list.length;

/** Is this one of the few requests this app may send? (to the BDC only) */
function allowed(sid, data) {
    if (sid === 0x22) return STATUS.some((d) => same(d, data));
    if (sid === 0x10) return same(data, [0x03]) || same(data, [0x01]);
    if (sid !== 0x2F) return false;
    return CONTROL.some((c) => LAYOUTS.some((l) => same(data, c.concat(l.on)) || same(data, c.concat(l.back))));
}

class Badge {
    /** o = { signals, log, saved: { layout, did }, save(obj), status(text), giveUp(), and for the tests: diag, periodMs, settleMs } */
    constructor(o) {
        this.o = o; this.log = o.log;
        this.diag = o.diag || new Diag(o.signals, o.log);
        this.diag.quiet = true; this.diag.busyMs = 100; this.diag.busyLog = false;
        this.period = o.periodMs || 1000;
        this.settle = o.settleMs === undefined ? 700 : o.settleMs;
        const s = o.saved || {};
        this.did = isIdx(s.did, STATUS) ? s.did : null;
        this.layout = this.did !== null && isIdx(s.layout, LAYOUTS) ? s.layout : null;
        this.on = false; this.held = false; this.session = false; this.stopped = false;
        this.rpm = null; this.kmh = null; this.condition = undefined;
        this.waitStop = false; this.retryAt = 0; this.fails = 0; this.waits = 0;
        this.taken = null;                       // layout the BDC took while searching
        this.ended = false; this.lit = {}; this.offSteps = 0; this.note = null;
    }

    start() {
        return this.diag.init().then(() => {
            const loop = () => {
                if (this.stopped) return;
                const t0 = Date.now();
                this.step().catch((e) => this.log.warn('step: ' + (e && e.stack || e))).then(() => {
                    this.timer = setTimeout(loop, Math.max(50, this.period - (Date.now() - t0)));
                });
            };
            loop();
        });
    }

    setOn(on) {
        this.on = !!on; this.ended = false; this.fails = 0; this.waits = 0; this.offSteps = 0; this.lit = {}; this.darkText = null; this.what = null; this.retryAt = 0; this.waitStop = false;
        this.log.info('switch ' + (on ? 'ON' : 'OFF'));
    }

    carOn() { return !(this.condition <= 3) && (this.rpm >= 400 || this.condition === 10); }
    /** Engine off or being started, somebody in the car: for a short while it may try then too. */
    offOk() { return [5, 7, 8].indexOf(this.condition) >= 0 && this.offSteps < MAX_OFF; }
    still() { return this.kmh !== null && this.kmh < 1; }

    say(text) {
        if (text === this.note) return;
        this.note = text; this.log.info(text); this.o.status(text);
    }

    /** The engine, and BMW's number for the car's state (5 awake, 7 ignition on, 10 driving). */
    stateText() { return this.engineText() + (this.condition === undefined ? '' : ', state ' + this.condition); }
    engineText() { return this.rpm >= 400 ? 'engine on' : 'engine off'; }

    /** The Details line: what was refused and with which code, and which lamp outputs the engine start switched off. */
    tell(what) {
        if (what !== undefined) this.what = what;
        const text = [this.what, this.darkText].filter(Boolean).join(' | ') || '-';
        if (text === this.told) return;
        this.told = text; this.log.info('details: ' + text);
        if (this.o.detail) this.o.detail(text);
    }

    /** One request to the BDC: its reply, or null (no answer, or the link busy). */
    async ask(sid, data, timeoutMs) {
        if (!allowed(sid, data)) throw new Error('request not allowed: ' + [sid].concat(data).map((x) => x.toString(16)).join(' '));
        try { return await this.diag.physical(BDC, sid, data, timeoutMs || 1500, replyTo(sid, data)); } catch (e) { this.log.info('link: ' + (e && e.message || e)); return null; }
    }
    ctl(which) { return this.ask(0x2F, CONTROL[this.did].concat(which)); }

    /** The state of every lamp output, or null. */
    async lamps() {
        const order = this.did !== null ? [this.did] : STATUS.map((_, i) => i);
        for (const i of order) {
            const r = await this.ask(0x22, STATUS[i], 4000);
            if (r && r[0] === 0x62 && r.length > 3) { this.did = i; return r.slice(3); }
        }
        return null;
    }

    async step() {
        if (this.carOn()) this.offSteps = 0; else this.offSteps++;
        if (!this.on || !(this.carOn() || this.offOk())) {
            if (this.held || this.session) await this.release();
            if (this.stopped) return;
            if (!this.on) return this.ended ? undefined : this.say('Off');       // why it stopped stays on screen
            return this.say('On - waiting for the engine');
        }
        if (this.held) return this.renew();
        if (this.waitStop) {
            if (!this.still()) return this.say('On - the car keeps them off while moving, back when you stop');
            this.waitStop = false; this.retryAt = 0;
        }
        if (Date.now() < this.retryAt) return undefined;
        return this.layout === null ? this.search() : this.hold();
    }

    async open() {
        const r = await this.ask(0x10, [0x03]);
        if (!r || r[0] !== 0x50) { await this.refused(r, 'session'); return false; }
        this.session = true;
        return true;
    }

    async hold() {
        if (!await this.open()) return;
        if (!this.on || this.stopped) return;
        const r = await this.ctl(LAYOUTS[this.layout].on);
        if (!r || r[0] !== 0x6F) { await this.refused(r, 'light ' + (this.layout + 1)); return; }
        this.held = true; this.fails = 0; this.waits = 0;
        this.tell('held, ' + this.engineText());
        this.say('On');
    }

    async renew() {
        const r = await this.ctl(LAYOUTS[this.layout].on);
        if (r && r[0] === 0x6F) return this.tell('held, ' + this.engineText());
        this.held = false;
        this.log.info('let go: ' + (r ? 'refused 0x' + r[2].toString(16) : 'no answer') + ' at ' + (this.kmh === null ? '?' : Math.round(this.kmh)) + ' km/h');
        if (r && r[2] === 0x22 && !this.still()) { this.waitStop = true; return; }
        if (this.on && !this.stopped) await this.hold();      // the session ran out: at once
    }

    /** A request refused: ask again later, or give up when it will never pass. */
    async refused(r, stage) {
        this.held = false;
        this.tell(stage + ': ' + (r ? 'code ' + r[2].toString(16).toUpperCase() : 'no answer') + ', ' + this.engineText() + (this.kmh ? ', ' + Math.round(this.kmh) + ' km/h' : ''));
        if (!r || PASSING.indexOf(r[2]) >= 0) {
            if (this.kmh !== null && !this.still()) this.waitStop = true;
            // never keeps asking a car that says no: seen on a G82, whose ambient light changed colour meanwhile
            if (!this.waitStop && ++this.waits >= MAX_WAITS) return this.quit('Stopped: ' + (r ? 'the car says not now (code ' + r[2].toString(16).toUpperCase() + ')' : 'no answer from the car'));
            this.retryAt = Date.now() + 5 * this.period;
            this.say(r ? 'On - the car says not now, trying again' : 'On - no answer from the car, trying again');
            return;
        }
        this.retryAt = Date.now() + 2 * this.period;
        if (++this.fails >= MAX_FAILS) await this.quit('Stopped: the car refused (code ' + r[2].toString(16).toUpperCase() + ')');
    }

    async quit(text) {
        await this.release();
        this.on = false; this.ended = true;
        this.o.giveUp();
        this.say(text);
    }

    /** The first time: which request layout this BDC takes, checked by reading the outputs back. */
    async search() {
        if (!this.still()) return this.say('First time: stand still');
        const before = await this.lamps();
        if (!before) return this.say('No answer from the car, trying again');
        if (before.length < OUTPUT) return this.quit('Stopped: this car has no lamp output ' + OUTPUT);
        before.forEach((x, i) => { if (x > 0 && before[EL] > 0) this.lit[i + 1] = true; });
        const dark = Object.keys(this.lit).filter((n) => !(before[n - 1] > 0));
        this.log.info('outputs lit before the engine and dark now: ' + (dark.join(', ') || 'none seen'));
        if (before[EL] > 0) this.darkText = OUTPUT + ' is lit';
        else if (dark.length) this.darkText = 'went dark: ' + dark.join(', ');
        this.tell();
        if (before[EL] > 0) return this.say('First time: close the doors and wait for the badges to go dark');
        if (!await this.open()) return undefined;
        const said = [];                         // what the car said to each layout, for the Details line
        let notNow = false;
        for (let i = 0; i < LAYOUTS.length; i++) {
            if (!this.on || this.stopped || !this.still()) return this.release();
            const r = await this.ctl(LAYOUTS[i].on);
            said.push((i + 1) + ':' + (!r ? '?' : r[0] === 0x6F ? 'ok' : r[2].toString(16).toUpperCase()));
            this.tell(said.join(' ') + ', ' + this.stateText());
            if (r && r[0] === 0x7F && WRONG_LAYOUT.indexOf(r[2]) >= 0) continue;
            // "conditions not correct" may also come from a record of the right length read the wrong way: the other
            // layouts are asked once each, all for the same output
            if (r && r[0] === 0x7F && r[2] === 0x22) { notNow = true; continue; }
            this.taken = i;                      // no answer: it may have been taken, so it is given back too
            if (!r || r[0] !== 0x6F) { await this.release(); return this.refused(r, 'light ' + (i + 1)); }
            // an output counts as "came on" only when it is on in two reads (an indicator blinks)
            await this.pause(); const a = await this.lamps();
            await this.ctl(LAYOUTS[i].on);
            await this.pause(); const b = await this.lamps();
            if (!a || !b) { await this.release(); return this.refused(null, 'read back'); }
            const others = b.map((x, n) => (n !== EL && x > 0 && a[n] > 0 && !(before[n] > 0) ? n + 1 : 0)).filter(Boolean);
            if (others.length) return this.quit('Stopped: another light came on too (' + others.join(', ') + ')');
            if (b[EL] > 0) {
                this.layout = i; this.taken = null; this.held = true; this.fails = 0; this.waits = 0;
                this.o.save({ layout: i, did: this.did });
                this.tell('held with format ' + (i + 1) + ', ' + this.stateText());
                return this.say('On');
            }
            await this.ctl(LAYOUTS[i].back); this.taken = null;
        }
        return this.quit(notNow ? 'Stopped: the car says not now to every format' : 'Stopped: the car does not accept the request');
    }
    pause() { return new Promise((r) => setTimeout(r, this.settle)); }

    /** Gives the output back to the car and ends the session. */
    async release() {
        const l = this.taken !== null ? this.taken : this.layout, session = this.session;
        this.held = false; this.taken = null; this.session = false;
        if (!session) return;
        if (l !== null) await this.ctl(LAYOUTS[l].back);
        await this.ask(0x10, [0x01]);
        this.log.info('given back to the car');
    }

    stop() {
        this.stopped = true; clearTimeout(this.timer);
        return this.release().catch(() => {});
    }
}

module.exports = { Badge, allowed, OUTPUT, LAYOUTS };
