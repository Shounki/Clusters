'use strict';
/**
 * amber.js - the front amber LEDs held on while the car is parked, for photos and shows. Node 8.
 *
 * NOT for the road: these LEDs are the turn signals. It lets go of them the moment the car moves, the parking brake is
 * released or a turn signal or the hazards are used, and after MAX_MS in any case. Every request carries a time of
 * SECS seconds after which the headlight or the body controller ends it by itself, so nothing stays on if the app dies.
 *
 * Way 1, the headlight units (left 0x43, right 0x44; FLM02, FLM02X, FLM2_1 only), front LEDs alone:
 *   22 F1 50                                   which unit it is; any other kind is left alone
 *   22 D6 DB                                   its LED channels: 5 bytes each, PWM % first, then the current in mA
 *   31 01 A5 4B <channel> <PWM %> <seconds>    FLM_KANAL: one channel on for that long;  31 02 A5 4B ends it
 *   Which channels are amber is never guessed: they are the ones dark without the hazards that go on and off with them
 *   (learn(), reads only). They get no more than the car itself gives them, and at most MAX_PWM %.
 *   White off (setting): the channels still lit beside the amber ones get the same request with PWM 0 for WHITE_SECS, at most
 *   MAX_WHITE of them, one side renewed per round. The G82's laser lights take it (0.1.1: 11, 5, 6, 13 dark; 14 was left lit by
 *   the limit of four then). Where it is refused, or the amber goes dark with it, the app goes on without.
 * Way 2, only where way 1 is not there: the body controller's own light functions, indicator left and right (rear too)
 *   2E D5 42 00 <06 | 07> <time in 10 ms, 2 bytes>
 *
 * The requests are the community's: apps by cauliflowermossgrape and NamelsMissing (see NOTICE). Amber tried on a G82 with laser lights: accepted, channel 7 on each side.
 */
const { Diag, replyTo } = require('./kit/diag');

const SIDES = [0x43, 0x44], BDC = 0x40;
const UNITS = { '0F26C0': 'FLM02', '0F26D0': 'FLM02', '0F26C8': 'FLM02X', '0F26D8': 'FLM02X', '0F26CC': 'FLM2_1', '0F26DC': 'FLM2_1' };
const SECS = 3, MAX_PWM = 60, MAX_CH = 17, MAX_EACH = 4, MAX_WHITE = 8, WHITE_SECS = 6, MAX_MS = 180000, REST_MS = 180000, LEARN_MS = 12000;
const ID = [0xF1, 0x50], LEDS = [0xD6, 0xDB], RID = [0xA5, 0x4B], FN = [0xD5, 0x42], FNS = [0x06, 0x07];
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const hx = (l) => l.map((x) => ('0' + x.toString(16)).slice(-2)).join('').toUpperCase();
const whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

/** Is this one of the few requests this app may send? */
function allowed(to, sid, d) {
    if (sid === 0x10) return (to === BDC || SIDES.indexOf(to) >= 0) && (same(d, [0x03]) || same(d, [0x01]));
    if (to === BDC) return sid === 0x2E && d.length === 6 && same(d.slice(0, 3), FN.concat(0)) && FNS.indexOf(d[3]) >= 0 && (d[4] << 8 | d[5]) <= SECS * 100;
    if (SIDES.indexOf(to) < 0) return false;
    if (sid === 0x22) return same(d, ID) || same(d, LEDS);
    if (sid !== 0x31) return false;
    return same(d, [0x02].concat(RID)) || (d.length === 6 && same(d.slice(0, 3), [0x01].concat(RID)) && whole(d[3], 1, MAX_CH) && whole(d[4], 0, MAX_PWM) && whole(d[5], 1, d[4] ? SECS : WHITE_SECS));
}
/** 62 D6 DB ... -> the PWM of every channel, or null where the reply is not laid out as known. */
function channels(r) {
    if (!r || r[0] !== 0x62 || r[1] !== LEDS[0] || r[2] !== LEDS[1]) return null;
    const n = (r.length - 3) / 5; if (!whole(n, 15, MAX_CH)) return null;
    const o = []; for (let k = 0; k < n; k++) o.push(r[3 + 5 * k]);
    return o.every((v) => v <= 100) ? o : null;
}
/** Dark before, then on and off again at least twice: the channels of a blinking light, the brightest first. */
function blinking(before, seen) {
    const o = [];
    before.forEach((b, k) => {
        if (b > 0) return;
        let turns = 0, was = 0, top = 0;
        seen.forEach((s) => { const on = s[k] > 0 ? 1 : 0; if (on !== was) turns++; was = on; top = Math.max(top, s[k]); });
        if (turns >= 4) o.push({ ch: k + 1, pwm: Math.min(MAX_PWM, top) });
    });
    return o.sort((a, b) => b.pwm - a.pwm);
}

class Amber {
    /** o = { signals, log, saved, save(obj), status(text), detail(text), over(what) }; for the tests: diag, now, sleep */
    constructor(o) {
        this.o = o; this.log = o.log; this.now = o.now || Date.now; this.sleep = o.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
        this.diag = o.diag || new Diag(o.signals, o.log); this.diag.quiet = true; this.diag.busyMs = 60; this.diag.busyLog = false;
        this.found = o.saved && o.saved.sides ? o.saved : null;
        this.kmh = null; this.kmhAt = -1e12; this.brake = null; this.blink = false; this.want = null; this.busy = false; this.restTill = 0; this.gone = false; this.white = false;
    }
    init() { return this.diag.init(); }
    say(t) { if (t !== this.said) { this.said = t; this.log.info(t); this.o.status(t); } }
    tell(t) { this.log.info('details: ' + t); this.o.detail(t); }

    /** Why it may not be on now, or null. learning: the hazards are meant to be on then. */
    why(learning) {
        if (this.kmh === null || this.now() - this.kmhAt > 6000) return 'No speed from the car: switch the ignition on';
        if (this.kmh >= 0.5) return 'Only while parked';
        if (this.brake === false) return 'Set the parking brake first';
        if (!learning && this.blink) return 'Turn signal or hazards in use';
        return null;
    }
    async ask(to, sid, d, ms) {
        if (!allowed(to, sid, d)) throw new Error('request not allowed: ' + hx([to, sid].concat(d)));
        try { return await this.diag.physical(to, sid, d, ms || 1200, replyTo(sid, d)); } catch (e) { this.log.info('link: ' + (e && e.message || e)); return null; }
    }
    async unit(a) { const r = await this.ask(a, 0x22, ID, 3000); return r && r[0] === 0x62 && r.length >= 6 ? hx(r.slice(3, 6)) : null; }
    async leds(a) { return channels(await this.ask(a, 0x22, LEDS)); }

    /** One thing at a time: 'on', 'learn' or null (off). The one running ends first. */
    async go(what) {
        this.want = what;
        if (this.busy) return;
        this.busy = true;
        try {
            while (this.want && !this.gone) {
                const w = this.want;
                try { if (w === 'learn') await this.learn(); else await this.run(); } catch (e) { this.log.error(w + ': ' + (e && e.stack || e)); this.say('Stopped: something went wrong'); }
                if (this.want === w) this.want = null;
                this.o.over(w);
            }
        } finally { this.busy = false; }
    }

    /** Reads only: the hazards on, and which channels follow them. */
    async learn() {
        const no = this.why(true); if (no) { this.say(no); return; }
        this.say('Looking at the headlights...');
        const units = []; for (const a of SIDES) units.push(await this.unit(a));
        this.tell('units ' + units.map((u) => (u ? u + ' ' + (UNITS[u] || 'other kind') : 'no answer')).join(', '));
        if (!units.every((u) => u && UNITS[u])) { this.found = null; this.o.save({}); this.say(units.some((u) => u) ? 'These headlights cannot be driven alone: Amber lights will use the front and rear signals' : 'The headlights do not answer: switch the ignition on'); return; }
        if (this.blink) { this.say('Hazards off first, then try again'); return; }
        const before = []; for (const a of SIDES) before.push(await this.leds(a));
        if (!before[0] || !before[1]) { this.say('The headlights answer in a form not known yet'); this.tell(units.join(' ') + ' LED list not known'); return; }
        this.say('Now switch the hazards ON');
        const until = this.now() + 30000;
        while (this.want === 'learn' && !this.why(true) && !this.blink && this.now() < until) await this.sleep(200);
        if (this.want !== 'learn') { this.say('Off'); return; }
        const w = this.why(true); if (w || !this.blink) { this.say(w || 'No hazards seen'); return; }
        this.say('Watching the hazards, about 25 s...');
        const sides = {};
        for (let s = 0; s < 2; s++) {      // one headlight after the other: read as often as the link allows
            const seen = [], end = this.now() + LEARN_MS;
            while (this.want === 'learn' && this.now() < end) { const v = await this.leds(SIDES[s]); if (v && v.length === before[s].length) seen.push(v); await this.sleep(20); }
            sides[SIDES[s]] = blinking(before[s], seen).slice(0, MAX_EACH);
        }
        if (this.want !== 'learn') { this.say('Off'); return; }
        this.tell(SIDES.map((a, s) => 'LR'[s] + ' ' + UNITS[units[s]] + ': ' + (sides[a].map((c) => c.ch + ' at ' + c.pwm + '%').join(', ') || 'none')).join(' | '));
        if (!sides[SIDES[0]].length || !sides[SIDES[1]].length) { this.say('The amber LEDs were not found: try once more'); return; }
        this.found = { sides, units }; this.o.save(this.found);
        this.say('Found. Hazards off, then switch Amber lights on');
    }

    /** The white channels beside the amber ones: off where the headlight takes that, and the amber stays lit. */
    async whiteOff(list, ok) {
        const out = [];
        for (let s = 0; s < 2; s++) {
            const a = SIDES[s], amber = list[s].map((q) => q.ch), all = this.found.sides[a].map((c) => c.ch), v = await this.leds(a);
            if (!v) { out.push('not read'); continue; }
            const lit = v.map((p, k) => ({ ch: k + 1, pwm: p })).filter((c) => c.pwm > 0 && all.indexOf(c.ch) < 0).sort((x, y) => y.pwm - x.pwm);
            if (!lit.length) { out.push('none lit'); continue; }
            for (const q of [].concat(list[1 - s], list[s])) if (!q.white) { if (!ok()) return null; await this.ask(q.to, q.sid, q.d); }      // the amber renewed first, this side's last
            const qs = []; let no = null;
            for (const c of lit.slice(0, MAX_WHITE)) {
                if (!ok()) return null;
                if (qs.length && qs.length % 3 === 0) for (const m of [].concat(list[1 - s], list[s])) if (!m.white) await this.ask(m.to, m.sid, m.d);
                const q = { to: a, sid: 0x31, d: [0x01].concat(RID, [c.ch, 0, WHITE_SECS]), ch: c.ch, white: true }, r = await this.ask(a, q.sid, q.d);
                if (!r || r[0] !== 0x71) { no = r ? 'code ' + hx([r[2]]) : 'no answer'; break; }
                qs.push(q);
            }
            const w = qs.length ? await this.leds(a) : null;
            const keep = !w || amber.every((n) => w[n - 1] > 0) ? qs.filter((q) => !w || !(w[q.ch - 1] > 0)) : [];
            list[s] = list[s].concat(keep);
            const left = lit.filter((c) => !keep.some((q) => q.ch === c.ch));
            out.push('off ' + (keep.map((q) => q.ch).join('+') || 'none') + (left.length ? ' on ' + left.map((c) => c.ch).join('+') : '') + (no ? ' (' + no + ')' : qs.length && !keep.length ? (w && !amber.every((n) => w[n - 1] > 0) ? ' (amber went dark)' : ' (stayed lit)') : ''));
        }
        return out;
    }

    async run() {
        const no = this.why() || (this.now() < this.restTill ? 'Cooling down: ' + Math.ceil((this.restTill - this.now()) / 1000) + ' s' : null);
        if (no) { this.say(no); return; }
        const f = this.found, opened = [], t0 = this.now(); let lit = 0, end = 'Off', miss = 0;
        const list = f ? SIDES.map((a) => f.sides[a].map((c) => ({ to: a, sid: 0x31, d: [0x01].concat(RID, [c.ch, c.pwm, SECS]), ch: c.ch }))) : [FNS.map((n) => ({ to: BDC, sid: 0x2E, d: FN.concat([0, n, SECS * 100 >> 8, SECS * 100 & 255]) }))];
        const ok = () => { const w = this.want === 'on' ? this.why() : 'Off'; if (w) end = w; return !w; };
        try {
            if (f) for (let s = 0; s < 2; s++) if (await this.unit(SIDES[s]) !== f.units[s]) { end = 'Other headlights than before: find the LEDs again'; return; }
            for (const a of f ? SIDES : [BDC]) {
                if (!ok()) return;
                const r = await this.ask(a, 0x10, [0x03]); opened.push(a);
                if (!r || r[0] !== 0x50) { end = 'The car said no (' + (r ? 'code ' + hx([r[2]]) : 'no answer') + ')'; this.tell(hx([a]) + ' session: ' + (r ? hx([r[2]]) : 'no answer')); return; }
            }
            this.say('Switching on...');
            for (let round = 0; ; round++) {
                const r0 = this.now();
                for (const q of [].concat.apply([], list)) {
                    if (q.white && q.to !== SIDES[round % 2]) continue;      // the white ones last longer: one side per round
                    if (!ok()) return;
                    if (this.now() - t0 > MAX_MS) { end = 'Off after 3 minutes, to spare the LEDs'; return; }
                    const r = await this.ask(q.to, q.sid, q.d);
                    if (r && r[0] === q.sid + 0x40) { lit++; miss = 0; continue; }
                    if (q.white) { list.forEach((l, s) => { list[s] = l.filter((x) => x !== q); }); continue; }
                    const code = r ? hx([r[2]]) : 'no answer'; this.tell((f ? 'headlight ' : 'body ') + hx([q.to]) + ': ' + code);
                    if (++miss >= 3 || (r && r[2] !== 0x21)) { end = 'The car said no (' + (r ? 'code ' + code : code) + ')'; return; }
                }
                if (round === 0) {
                    // a unit that runs one channel at a time would flicker between them: only the brightest then
                    if (f) for (let s = 0; s < 2; s++) if (list[s].length > 1) { const v = await this.leds(SIDES[s]); if (v && list[s].some((q) => !(v[q.ch - 1] > 0))) list[s] = list[s].slice(0, 1); }
                    const t = (f ? 'amber ' + list.map((l) => l.map((q) => q.ch).join('+')).join('/') : 'body controller, front and rear') + ' ok';
                    this.tell(t);
                    if (f && this.white) { this.say('ON'); const w = await this.whiteOff(list, ok); if (!ok()) return; this.tell(t + ' | L ' + w[0] + ' | R ' + w[1]); continue; }
                }
                this.say('ON');
                if (this.now() - r0 > 2700) list.forEach((l, s) => { if (l.length && l[l.length - 1].white) list[s] = l.slice(0, -1); });      // too slow to renew in time: fewer
                for (let k = 0; k < 8 && ok() && this.now() - r0 < 2000; k++) await this.sleep(100);
                if (!ok()) return;
            }
        } finally {
            if (f) for (const a of opened) await this.ask(a, 0x31, [0x02].concat(RID)); else if (opened.length) for (const n of FNS) await this.ask(BDC, 0x2E, FN.concat([0, n, 0, 0]));
            for (const a of opened) await this.ask(a, 0x10, [0x01]);
            if (lit) this.restTill = this.now() + Math.min(REST_MS, this.now() - t0);
            this.say(end);
        }
    }
    stop() { this.gone = true; this.want = null; }
}
module.exports = { Amber, allowed, channels, blinking, SECS, MAX_PWM };
