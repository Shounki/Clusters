'use strict';
/**
 * dme.js - actual and commanded boost and the intake air temperature, asked from the engine unit. Node 8.
 *
 * Through the kit's readonly-diag.js: it lets nothing but read requests leave the head unit. The identifiers and scalings
 * are cauliflowermossgrape's car_vitals' (MIT). Pressures come absolute, in kPa; the outside air pressure is taken off.
 * Only while they are on the cluster and the engine runs: boost some 4 times a second, the intake air every 2 s.
 */
const PA = { bytes: 2, factor: 0.00390625, min: 1, max: 400 }, OBD = { bytes: 2, factor: 0.03125, min: 1, max: 600 };      // off the gas the intake is all but empty: far under 20 kPa, and as true as any other value
const c = (a, b) => Object.assign({}, a, b);
const LIST = {
    target: [c(PA, { did: '4AB0' }), c(OBD, { did: 'F470', at: 1 }), c(OBD, { obd: '70', at: 1 })],
    actual: [c(PA, { did: '580B' }), c(OBD, { did: 'F470', at: 3 }), c(OBD, { obd: '70', at: 3 })],
    iat: [{ did: '580F', bytes: 1, factor: 0.75, offset: -48, min: -40, max: 140 }, { did: 'F40F', bytes: 1, factor: 1, offset: -40, min: -40, max: 150 }, { obd: '0F', bytes: 1, factor: 1, offset: -40, min: -40, max: 150 }],
    // the fuel's ethanol, as a flex fuel sensor feeds it to the engine unit. 0 means that nothing does: pump fuel has some
    eth: [{ did: '550D', bytes: 1, factor: 100 / 255, min: 0.5, max: 100 }, { obd: '52', bytes: 1, factor: 100 / 255, min: 0.5, max: 100 }],
    baro: [{ did: 'F433', bytes: 1, factor: 1, min: 50, max: 115 }, { obd: '33', bytes: 1, factor: 1, min: 50, max: 115 }],
};
const PSI = 0.1450377, STALE_MS = 1500, IAT_STALE_MS = 10000, GAP_MS = 60, WAIT_MS = 700, STUCK_MS = 25000, ECU = 0x12, TARGET_MS = 300, IAT_MS = 2000, BARO_MS = 60000, ETH_MS = 10000, ETH_NONE_MS = 60000, ETH_STALE_MS = 45000;

class Dme {
    constructor(signals, log, now) {
        this.signals = signals; this.log = log; this.now = now;
        this.v = {}; this.at = {}; this.fails = 0; this.on = false; this.busy = false; this.began = 0; this.round = 0; this.next = 0; this.reader = null; this.link = null; this.state = 'off';
    }
    /** Called every tick: want = whether the values are on screen and the engine runs. */
    tick(want) {
        this.on = want;
        const t = this.now();
        if (this.busy && t - this.began > STUCK_MS) { this.busy = false; this.round++; this.reader = null; this.log.warn('engine unit: a request never ended, starting over'); }
        if (!want || this.busy || t < this.next) return;
        this.busy = true; this.began = t;
        const id = ++this.round, mine = (f) => (e) => { if (id === this.round) { this.busy = false; f(e); } };
        this._round(t).then(mine(() => { this.fails = 0; this.state = 'reading'; this.next = this.now() + GAP_MS; }), mine((e) => {
            this.fails++;
            this.state = String(e && e.message || e).slice(0, 80);
            if (this.fails === 1 || this.fails === 10) this.log.warn('engine unit: ' + this.state);
            // the kit stops asking a unit that was silent five times, for good, unless it is told to go on: other apps use the
            // same link (the ambient light's write to it), so a silence does not mean that the engine unit is gone
            if (this.link) this.link.wake(ECU);
            const ever = this.at.actual > 0;
            this.next = this.now() + (this.fails <= 5 && ever ? 80 : Math.min(ever ? 3000 : 15000, 1000 * Math.pow(2, Math.min(this.fails, 4))));      // one answer lost is asked for again at once
        }));
    }
    async _round(t) {
        if (!this.reader) {
            const { ReadOnlyDiag } = require('./kit/readonly-diag'), { DidReader } = require('./kit/dids');
            const link = new ReadOnlyDiag(this.signals, this.log);
            await link.init();
            if (!link.ready) throw new Error('no diagnostic link: ' + (link.error || 'not ready'));       // asked for anew the next time
            this.link = link; this.reader = new DidReader(link, { ecu: ECU });
        }
        const rd = this.reader, wait = { timeoutMs: this.fails > 2 ? 1500 : WAIT_MS };
        // an identifier that has answered is the only one asked from then on, and not waited for long: looking through the
        // others after one lost answer took up to 12 s
        const read = async (k) => { const known = this.at[k] > 0 && this.fails < 12, v = known ? await rd.read(c(LIST[k][rd.pick[k] || 0], wait)) : await rd.value(k, LIST[k].map((q) => c(q, { timeoutMs: 1500 }))); if (v !== null && rd === this.reader) { this.v[k] = v; this.at[k] = this.now(); } return v; };
        if (!(t - this.at.baro < BARO_MS)) await read('baro');
        const a = await read('actual'), ask = this.on && !(t - this.at.target < TARGET_MS), b = ask ? await read('target') : null;
        if (this.on && !(t - this.at.iat < IAT_MS) && !(t - this.triedIat < (this.at.iat > 0 ? IAT_MS : 15000))) { this.triedIat = t; await read('iat'); }      // one that never answered must not hold up the boost
        if (this.on && this.ethanol !== false && !(t - this.triedEth < (this.now() - this.at.eth < ETH_STALE_MS ? ETH_MS : ETH_NONE_MS))) { this.triedEth = t; await read('eth'); }      // most cars have no sensor: asked once a minute then
        if (a === null && (b === null || this.at.actual > 0)) throw new Error('no answer to the boost request');
    }
    _psi(k) { return this.now() - this.at[k] < STALE_MS ? Math.max(-15, (this.v[k] - (this.v.baro || 101.3)) * PSI) : null; }
    /** The outside air pressure, kPa, as last read within the hour (it changes slowly); null without one. */
    baro() { return this.v.baro > 50 && this.now() - this.at.baro < 3600000 ? this.v.baro : null; }
    /** { actual, target (psi over outside pressure), iat (deg C), eth (%) }, null where there is none now. */
    get() { return { actual: this._psi('actual'), target: this._psi('target'), iat: this.now() - this.at.iat < IAT_STALE_MS ? this.v.iat : null, eth: this.now() - this.at.eth < ETH_STALE_MS ? this.v.eth : null }; }
}
module.exports = { Dme };
