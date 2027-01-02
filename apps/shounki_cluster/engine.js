'use strict';
/**
 * engine.js - the car's signals in, the decision whether the theme may cover BMW's cluster, the picture out. Node 8.
 *
 * The decision is M Track's supervisor (mt_guard.js, MIT): the theme goes at once, and BMW's cluster is back, when the
 * speed or rpm signal is lost, a Check Control message comes, a door opens, BMW wants the panel, an error happens, or the
 * theme is switched off. It comes back only after everything has been fine for a second. Every callback runs inside the
 * error guard: an uncaught exception would end the app on the car.
 */
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');
const C = require('./mt_config');
const D = require('./mt_decode');
const Gd = require('./mt_guard');
const V = require('./view');
const { Telemetry } = require('./mt_telemetry');
const { Glide } = require('./mt_smooth');
const { carGear, Guess } = require('./gear');
const { ENGINE } = require('./mt_config');
const { BcButton } = require('./mt_bc');
const { mono } = require('./mt_clock');
const { Signals } = require('./signals');
const { MSetup } = require('./setup');
const { Rolls } = require('./roll');
const { Dme } = require('./dme');
const Pw = require('./power');
const { Peak } = require('./peak');
const { PhoneMap } = require('./map');
const { BmwMap } = require('./bmw_map');
const { Demo } = require('./demo');
const { Out } = require('./out');
const { Hud } = require('./hud');
const { Startup, sweep, NAME_END } = require('./startup');
const { NavFeed } = require('./nav_feed');
const { Cover } = require('./cover');
const { Source } = require('./source');
const { Mhd } = require('./mhd');
const { Logo } = require('./logo');
const { WheelMenu, steps } = require('./menu');
const LEND_MS = 3000;      // the roller is BMW's for this long after each turn of it with our menu closed
const Media = require('./media');
const Accent = require('./accent');
const { SpeedLimit } = require('./limit');
const { Weather } = require('./weather');
const { Dsc } = require('./dsc');
const { GForce } = require('./gforce');
const { Trip } = require('./trip');
const { Lyrics } = require('./lyrics');
const { Held } = require('./held');
const { Loss } = require('./loss');
const { Ice } = require('./ice');
const { LowFuel, CUT } = require('./lowfuel');
const { RevCap } = require('./revcap');
const { Heat } = require('./heat');
const { Volume } = require('./volume');
/** What the car's own list of signals says about BMW's speaker sound (kit/tools/build.py, written as the app is built in the car). */
const SOUND = (() => { try { return require('./kit/sound-signals.json'); } catch (x) { return { lines: [], raw: '' }; } })();
const { Slope } = require('./slope');
const Air = require('./air');
const Arrows = require('./rl_arrows');
const { Canvas } = require('./kit/canvas');
const T = C.TIMING, num = (v) => typeof v === 'number' && isFinite(v);
const DME_LINGER = 20000, PICK_MS = 8000, DOOR_CC_MS = 2500;
const OIL = { 0: 'Too low', 1: 'At minimum', 2: '1/4', 3: '1/2', 4: '3/4', 5: 'Full', 6: 'Over full', 7: 'Over full', 13: 'OK', MOTOROELSTAND_UNTER_MINIMUM: 'Too low', MOTOROELSTAND_AM_MINIMUM: 'At minimum', MOTOROELSTAND_1_4: '1/4', MOTOROELSTAND_2_4: '1/2', MOTOROELSTAND_3_4: '3/4', MOTOROELSTAND_4_4: 'Full', MOTOROELSTAND_5_4: 'Over full', MOTOROELSTAND_UEBERFUELLT: 'Over full', MOTOROELSTAND_OK: 'OK' };
/** The cluster's own next service: { text, way, date }, as it words them; null without one. */
function service(v) {
    const seek = (o, k, d) => { if (!o || typeof o !== 'object' || d > 4) return undefined; if (o[k] !== undefined) return o[k]; for (const n of Object.keys(o)) { const r = seek(o[n], k, d + 1); if (r !== undefined) return r; } return undefined; };
    const s = (k) => { const x = plain(seek(v, k, 0)); return typeof x === 'string' ? x.replace(/[\u0000-\u001f]+/g, ' ').trim() : ''; }, some = (x) => (/[0-9]/.test(x) ? x : '');
    const text = s('cBSDataSBAText'), way = some(s('cBSDataSBADistance')), date = some(s('cBSDataSBADate'));
    return text || way || date ? { text: /[A-Za-z]{3}/.test(text) ? text : 'Service', way, date } : null;
}
/** A value as the binding gives it: the number, or { value, name }. */
const plain = (x) => (x && typeof x === 'object' ? (x.name === undefined ? x.value : x.name) : x);

const TAB_MS = 2000, SAY_MS = 3000, HEAT_POLL_MS = 1500;
const BEHIND_MS = 2000, BEHIND = { x: 880, y: 336, w: 146, h: 64, src_x: 0, src_y: 0, src_w: 1088, src_h: 480 };
/** Why the renderer refused, in its words. */
const o_ = (out) => out.state().layerError;
class Engine extends EventEmitter {
    constructor(o) {
        super();
        this.log = o.log; this.settings = o.settings; this.dir = o.dataDir || process.cwd(); this.now = o.now || mono; this.src = o.signals; this.OutClass = o.Out || Out; this.socket = o.socket;
        this.get = (k) => this.settings.get(k);
        this.tele = new Telemetry(this.now); this.m = new MSetup(); this.bc = new BcButton(); this.glide = new Glide('quick'); this.sup = new Gd.Supervisor(T.showHoldMs);
        this.slope = new Slope(); this.rolls = new Rolls(this.dir, this.log, { slope: (a, b) => this.slope.over(a, b), info: () => this._air(), sample: () => ({ g: this.tele.get('gLong'), gear: this._gearNow(), hp: this.power.get(this.tele.get('rpm'), this.now()).hp, tq: this.power.get(this.tele.get('rpm'), this.now()).tq, boost: this.dme.get().actual }) });
        this.diagSignals = o.signals; this.weather = new Weather({ log: this.log, dir: this.dir, net: o.net }); this.lyrics = new Lyrics({ log: this.log, dir: this.dir, net: o.net, now: this.now }); this.dsc = new Dsc(this.dir, this.log); this.trip = new Trip(this.dir, this.log); this.sba = null; this.gf = new GForce(this.dir, this.log); this.gLog = []; this.tLog = []; this.boostPeak = null; this.tyre0 = null; this.doorAt = -1e12; this.dme = o.dme || new Dme(o.signals, this.log, this.now); this.map = new PhoneMap(this.now); this.power = new Pw.Power();
        this.heat = new Heat(); this.volume = new Volume(this.now); this.asd = { k: null, busy: false, text: '' }; this.logo = new Logo(this.dir, this.log); this.boot = new Startup(this.dir, this.log, this.now);
        this.hud = new Hud({ log: this.log, now: this.now, socket: this.socket, Out: o.Out }); this.nav = null; this.cover = null; this.painted = {}; this.viewIn = null; this.drops = []; this.dropN = 0; this.wasUp = false; this.badAt = null; this.goodAt = null; this.badWait = 2000; this.badWas = ''; this.away = new Held(); this.awayAsk = 0; this.mTrail = [];
        this.guard = Gd.createErrorGuard({ log: this.log, now: this.now });
        this.guard.onTrip(() => { this.log.error('stopped after repeated errors'); });
        this.guard.onError(() => { if (this.out) { try { this.out.setShown(false, false); } catch (e) { /* hiding anyway */ } } });
        this.wheel = null;      // { hold(on), available() }: the centre screen's connection to the renderer (center.js)
        this.limit = new SpeedLimit(); this.bmwMap = new BmwMap(); this.slotAt = -1e12;
        this.lendTo = -1e12; this.menu = new WheelMenu((side, d) => (side ? this.nextHud(d) : this.nextPage(d)));
        this.pageAt = { road: 'map', sport: 'boost', track: 'roll' };
        this.boot.load(this.pageAt, (l) => V.pagesFor(l));      // each look comes back with the widget it was left on
        this.decision = { show: false, reason: 'starting', close: false };
        this.loss = new Loss(); this.lostOff = null;        // the theme switched itself off after the cluster dropped out: { clock, at }, kept in a file until the driver switches it on
        try { const q = JSON.parse(fs.readFileSync(path.join(this.dir, C.FILES.lost), 'utf8')); if (q && q.off) this.lostOff = { clock: String(q.clock || '').slice(0, 8), at: q.at }; } catch (e) { /* none */ }
        this.media = null; this.demo = null; this.test = false; this.out = null; this.killed = false; this.gPeak = null; this.cc = null; this.ccNewAt = null; this.ccSeen = false; this.ccMsg = null; this.door = false; this.ice = new Ice(); this.low = new LowFuel(); this.cap = new RevCap(); this.ccLast = '';
        this.gearIn = {}; this.gearSel = ''; this.shownGear = null; this.gearShown = null; this.guess = new Guess(ENGINE.ratios, ENGINE.rpmPerMph); this.metaIn = {}; this.lookNow = 'road'; this.stillAt = null; this.glideAt = 0; this.armAt = 0; this.heldUntil = null; this.dmeAt = -1e12; this.ticks = 0; this.gaugesAt = -1e12; this.pickAt = -1e12;
    }
    start() {
        this.startAt = this.now();
        this.sig = new Signals({ source: this.src, log: this.log, guard: this.guard.guard, now: this.now, onSignal: (f, v) => this._signal(f, v) });
        this.sig.start().then(() => this.log.info('signals: ' + JSON.stringify(this.sig.st)), (e) => this.log.error('signals: ' + e));
        if (this.settings.onChange) this.settings.onChange(this.guard.guard('settings', (k) => { if (k === 'enabled' && this.get('enabled') !== false) { this.guard.reset(); this._backOn(); } this._tick(); }));
        this.map.start(); this.logo.start();
        this.wxTimer = setInterval(this.guard.guard('weather', () => this.weather.tick(this.get('weather') !== false, Date.now())), 5000);
        this.nav = new NavFeed(this.src, this.log, this.guard.guard); this.nav.start();
        this.cover = new Cover({ source: this.src, log: this.log, now: this.now, wrap: this.guard.guard }); this.cover.start();
        if (this.diagSignals) this.mhd = new Mhd({ signals: this.diagSignals, log: this.log, now: this.now, may: () => (this.demo ? 'Not in the demo' : this.get('engineReads') === false ? 'Talking to the engine is off in the settings' : !(this.tele.get('rpm') > 400) ? 'Start the engine first' : null) });
        this.source = new Source({ source: this.src, log: this.log, wrap: this.guard.guard }); this.source.start();
        this.killTimer = setInterval(this.guard.guard('kill file', () => { try { fs.statSync(path.join(this.dir, C.FILES.kill)); this.killed = true; } catch (e) { this.killed = !(e && e.code === 'ENOENT'); } }), T.killPollMs);
        this._loop(0);
        this.log.info('Shounki Cluster started');
    }
    /** The driver's own symbol from the stick. Reading a large picture takes a moment: only while the car stands. */
    loadLogo() { return this._parked(this.now()) ? this.logo.load() : 'Loads only while the car stands still'; }
    /** The start's animation once, to look at it. */
    playStartup() { if (this.decision.show && this._still() && !this.demo && !this.test) this.boot.play(); }
    stop() {
        this._hold(false); this.boot.keep(this.pageAt, true); if (this.gf.dirty) this.gf.save(this.now());
        this.stopped = true; clearTimeout(this.timer); clearInterval(this.killTimer); clearInterval(this.wxTimer); this.map.stop();
        if (this.sig) this.sig.stop();
        if (this.nav) this.nav.stop();
        if (this.cover) this.cover.stop(); if (this.source) this.source.stop();
        this.hud.stop();
        if (this.out) this.out.stop();
        this.out = null;
    }
    /** 30 whole ticks a second while shown, the rev pointer alone in between (60), 4 a second while hidden. It always goes on. */
    _loop(ms) {
        const tick = this.guard.guard('tick', () => this._tick()), move = this.guard.guard('motion', () => this._motion());
        let half = false;
        const run = () => {
            if (this.stopped) return;
            const live = this.decision.show || this.decision.reason === 'hold';
            if (live && half) move(); else tick();
            half = !half;
            this.timer = setTimeout(run, live ? T.frameMs : this._early() ? T.earlyMs : T.idleMs);
        };
        this.timer = setTimeout(run, ms);
    }

    /** Waking up: everything is asked for quickly, so that the theme comes as soon as it may. */
    _early() { return this.boot.early(T.earlyForMs); }

    /* ---- signals ---- */
    _signal(f, v) {
        const t = this.tele, now = this.now();
        switch (f) {
            case 'statusCarSpeed2': { const s = D.speed(v); if (s !== null) { this.slope.speed(now, s); this.rolls.feed(s, now); } t.set('speed', s); break; }
            case 'statusEngineSpeed2': { const r = D.rpm(v); t.set('rpm', r); if (num(r) && !this.demo) this.glide.feed(r, now); break; }
            case 'statusEngineTemperature': { const x = D.engineTemps(v); t.set('coolant', x.coolant); t.set('oil', x.oil); break; }
            case 'statusActualValueTorque2': { const x = Pw.decode(v); t.set('torque', x); this.power.feed(x, t.get('rpm'), now); break; }
            case 'StabilizationManagement': this.dsc.feed(v); break;
            case 'statusDSCSwitchHMI': this.dsc.feedPlain(v); break;
            case 'currentLocation': this.weather.feed(v); break;
            case 'statusBattery2': { const b = v && plain(v.conditionBatteryChargingCondition); t.set('battery', num(b) && b >= 0 && b <= 100 ? b : null); break; }
            case 'statusOilDipstick2': { const x = v && OIL[plain(v.fluidLevelEngineOilRelative)]; t.set('oilLevel', x || null); break; }
            case 'statusTargetTyrePressure': { const x = D.tyrePressures(v, 'targetPressureTyre', this.tyreUnit); t.set('tyreGoal', D.anyCorner(x) ? x : null); break; }
            case 'cbsDataSBA': this.sba = service(v); break;
            // the gearbox's own word first; what it leaves out comes from the selection. A value taken back is over: reverse
            // stayed up on the car after it was left (Dec 25 2026), as the next value is none of the known gears
            case 'statusGearboxDrive': { const g = D.gearbox(v); this.gearIn.box = g; this.gearRaw = JSON.stringify(v); this._gear(); break; }
            case 'DataPowerTrain2': { this.gearIn.sel = D.gearSelection(v); this.gearSel = D.rawOf(v, 'statusGearSelectionDrive'); this._gear(); break; }
            case 'controlDisplayMSystems': {
                const was = this.m.m;
                const p = this.m.pressed; if (this.m.feed(v)) this.log.info('M setup: ' + (this.m.m ? 'M' + this.m.m : 'none') + ' | ' + this.m.raw);
                if (this.m.pressed !== p) { this.mTrail.push((this._clockText() + ' ' + this.m.pressed).trim()); if (this.mTrail.length > 4) this.mTrail.shift(); }
                // the last thing asked for wins: an M button takes over from a look picked by hand
                if (this.m.m !== was && ['road', 'sport', 'track'].indexOf(this.get('look')) >= 0) this.settings.set('look', 'm');
                break;
            }
            case 'VehicleCondition': { const c = v && v.statusConditionVehicle; if (this.m.condition(c && typeof c === 'object' ? (c.value === undefined ? c.name : c.value) : c)) { this.power.reset(); this.gPeak = null; this.gf.off(); this.boostPeak = null; this.tyre0 = null; } break; }
            case 'statusRangeTankStatus': { const x = D.tank(v); t.set('fuelL', x.fuelL); t.set('rangeKm', x.rangeKm); t.set('odoKm', x.odoKm); this.trip.tank(x.fuelL, x.odoKm); break; }
            case 'averageConsumption': this.trip.reset(v, D.toL100); break;
            case 'statusBordcomputerAverage': { const x = D.bcAverage(v); t.set('consumption', x.consumption); t.set('avgSpeed', x.avgSpeed); this.trip.second = D.bcAverage(Object.assign({}, v, { consumptionAverage1BC1: v && v.consumptionAverage2BC2, speedAverage1BC1: v && v.speedAverage2BC2 })); break; }
            case 'statusBordcomputerTravelData': { const x = D.bcTravel(v); t.set('tripKm', x.tripKm); t.set('tripMin', x.tripMin); break; }
            case 'statusShowTimeDate': { const x = D.clock(v); t.set('clock', x ? { h: x.h, m: x.m, s: x.s, at: now } : null); break; }
            case 'ExteriorTemperature': {
                const c = D.ambient(v); t.set('outside', c);
                // BMW warns of ice at 3 degC and under: a notice in the theme (ice.js), and no giving way to the message about it
                if (num(c) && this.ice.temp(c, now)) this.ccNewAt = null;
                break;
            }
            case 'statusTyrePressure': { const x = D.tyrePressures(v, 'actualValuePressureTyre', this.tyreUnit); if (x.unit) this.tyreUnit = x.unit; t.set('tyreP', D.anyCorner(x) ? x : null); if (D.anyCorner(x) && !this.tyre0) this.tyre0 = x; break; }
            case 'statusTyreTemperature': { const x = D.tyreTemps(v, this.tyreUnit === 'psi'); t.set('tyreT', D.anyCorner(x) ? x : null); break; }
            case 'statusDayNightChangeOver': { const x = D.dayNight(v); if (x) t.set('dayNight', x); break; }
            // metres per second squared from 0.002 x raw - 65; g as the driver feels it stays the car's own sign
            case 'statusLongitudinalAccelerationMassCenter': { const a = v && v.longitudinalAccelerationCentreOfGravity; if (num(a) && a < 65535) this.slope.accel(now, a * 0.002 - 65); } this._g('gLong', v && v.longitudinalAccelerationCentreOfGravity); break;
            case 'statusLateralAccelerationMassCenter': this._g('gLat', v && v.lateralAccelerationCentreOfGravity); break;
            case 'IndicatorSteeringColumn': if (this.bc.feedStalk(D.stalk(v), now)) this.bcClick(); break;
            case 'statusKombiSelection': if (this.bc.feedSelection(D.bcSelection(v), now)) this.bcClick(); break;
            case 'CentralLockingSystemAndPanelStatus': { const d = D.doors(v);
                if (!d) break;
                this.doorSeen = true;
                const open = D.doorMask(d) > 0;
                // a door at a standstill: the theme stays, and so it does for the message the car makes of it
                if (open !== this.door) { this.doorAt = now; if (this._still() && num(this.ccNewAt) && now - this.ccNewAt < DOOR_CC_MS) this.ccNewAt = null; }
                this.door = open; break;
            }
            case 'basicList': {
                // the first list is what was there already; an id that becomes active after it is a new message
                const e = D.ccEntries(v);
                this.ccSeen = true;
                if (!e) { const n = D.ccCount(v); if (num(n) && num(this.ccN) && n > this.ccN && !this.ice.message('list', n - this.ccN, '', now)) this._cc(now); this.ccN = n; break; }
                const was = this.cc, is = {};
                e.forEach((x) => { if (x.active) is[x.id] = true; });
                // BMW's own messages about little fuel: a notice in the theme (lowfuel.js)
                const all = was ? Object.keys(is).filter((k) => !was[k]) : [], more = all.filter((k) => !this.low.is(k, ''));
                if (all.length > more.length) this.low.message(now);
                if (more.length && !this.ice.message('list', more.length, more[0], now)) { this.ccLast = more.join(' '); this._cc(now); }
                this.cc = is;
                break;
            }
            case 'newCCMessage': {
                const key = JSON.stringify(v), first = this.ccMsg === null;
                this.ccSeen = true;
                if (key !== this.ccMsg && !D.ccEmpty(v) && !(first && now - this.startAt < T.ccBaseMs)) {
                    const id = D.ccId(v), nm = D.ccNames(v).map((q) => q.name).join(' ');
                    if (this.low.is(id, nm)) this.low.message(now); else if (!this.ice.message('new', 1, id || '', now)) { this.ccLast = ((id || '?') + ' ' + nm).trim().slice(0, 40); this._cc(now); }
                }
                this.ccMsg = key;
                break;
            }
            case 'playerMetadata': if (Media.front(v)) { this.metaIn.player = v; this._meta(); } break;
            case 'mainMenuMetadata': if (Media.front(v)) { this.metaIn.main = v; this._meta(); } break;
            case 'statusSpecialFunctionButton': case 'statusRotarySteps': case 'statusRotaryPress': this._roller(f, v, now); break;
            case 'displaySpeedLimitAndNoPassingRestriction': case 'effectiveSpeedLimit': case 'speedLimitUnit': case 'TrafficSignRecognition': this.limit.feed(f, v); break;
            case 'functionalLibraryData': { const g = v && v.currentGear; if (g !== undefined && g !== null) { this.shownGear = { raw: g, g: carGear(g), at: now }; } break; }
            case 'trackProgress': this._progress(v); break;
            case 'mainSinkSoundPropertyChanged': case 'sinkMuteStateChanged': case 'volumeChanged': if (this.volume.feed(f, v)) this.emit('volume'); break;
            case 'heatingState': case 'statusSteeringWheelHeating': { const w = this.heat.feed(f, v); if (w && this.decision.show && this.boot.time() === null) this._say(w, SAY_MS); break; }
            default: break;
        }
    }
    /** A new message from the car: its own display, unless it is only about the door that just moved while standing. */
    _cc(now) { if (!(this._still() && now - this.doorAt >= 0 && now - this.doorAt < DOOR_CC_MS)) this.ccNewAt = now; }
    _still() { const s = this.tele.get('speed'); return num(s) && s <= T.parkedKmh; }
    /** The gear as a number, told or estimated, for the roll timer's shifts. */
    /** The gear to show: the one the car's own cluster shows, else worked out. */
    _gearWord() {
        const now = this.now(), s = this.tele.get('speed'), r = this.tele.get('rpm'), c = this.shownGear, w = this.guess.at(now, num(s) ? s / 1.609344 : null, r);
        if (c && c.g && this.sig && this.sig.up('functionalLibraryData')) return c.g;
        return num(this.tele.get('gear')) && this.tele.get('gear') !== 0 || this.tele.get('stage') === 'R' || this.tele.get('stage') === 'P' ? null : w;
    }
    _gearNow() { const s = this.tele.get('speed'), g = V.gearText({ now: this.gearShown, gear: this.tele.get('gear'), stage: this.tele.get('stage') }, num(s) ? s / 1.609344 : null, this.tele.get('rpm')); return /^[1-9]$/.test(g) ? Number(g) : null; }
    /** The air now: what the car measures, completed by the forecast's while that is fresh and near. */
    _air() {
        const w = this.weather.air(Date.now()), c = this.tele.get('outside'), kPa = num(this.dme.baro()) ? this.dme.baro() : w.kPa, iat = this.dme.get().iat;
        const n = (v, k) => (num(v) ? Math.round(v * k) / k : null);
        return { out: num(c) ? Math.round(c * 1.8 + 32) : null, iat: num(iat) ? Math.round(iat * 1.8 + 32) : null, psi: n(num(kPa) ? kPa * 0.1450377 : null, 10), alt: n(num(w.elev) ? w.elev : Air.altitude(kPa), 1), da: n(Air.density(c, kPa, w.rh), 1) };
    }
    _gear() {
        const b = this.gearIn.box || {}, s = this.gearIn.sel || {}, has = (x) => x !== null && x !== undefined;
        // N from the one and a gear from the other: the gear, as the box says N for "none given" on a manual
        this.tele.set('gear', has(b.gear) && b.gear !== 0 ? b.gear : has(s.gear) ? s.gear : has(b.gear) ? b.gear : null);
        this.tele.set('stage', b.stage || s.stage || null);
    }
    _g(k, raw) {
        const g = num(raw) && raw >= 0 && raw < 65535 ? (raw * 0.002 - 65) / 9.80665 : null;
        if (g !== null && Math.abs(g) > 3) return;
        this.tele.set(k, g);
        const a = this.tele.get('gLat'), b = this.tele.get('gLong');
        if (num(a) && num(b)) {
            const n = Math.sqrt(a * a + b * b); this.gS = num(this.gS) ? this.gS + (n - this.gS) * 0.2 : n; if (!(this.gPeak > this.gS)) this.gPeak = this.gS;
            const f = this.get('gFlip') === true ? -1 : 1, q = this.gQ = this.gQ ? { a: this.gQ.a + (a * f - this.gQ.a) * 0.2, b: this.gQ.b + (b - this.gQ.b) * 0.2 } : { a: a * f, b };
            this.gf.add(q.a, q.b, this.now());
            const now = this.now(), l = this.gLog;
            if (!l.length || now - l[l.length - 1][0] >= 250) { l.push([now, q.a, q.b]); while (l.length && now - l[0][0] > 61000) l.shift(); }
        }
    }
    /** The head unit's own now playing, front screen (after bimmer-lab's hud.js, MIT). */
    _meta() {
        const { title, artist } = Media.playing(this.metaIn.player, this.metaIn.main);
        if (!this.media || this.media.title !== title) this.media = { title, artist, elapsed: 0, total: 0 };
        this.media.artist = artist;
        if (this.cover) this.cover.track(title ? title + '\n' + artist : '');
        this.lyrics.track(this.media);
    }
    _progress(v) {
        const e = Number(v && v.elapsed), n = Number(v && v.total);
        if (!this.media || !isFinite(e) || !isFinite(n)) return;
        const k = n > 10800 ? 1000 : 1;
        this.media.elapsed = e / k; this.media.total = v.hasProgress === false ? 0 : n / k;
        this.lyrics.track(this.media); this.lyrics.progress(this.media.elapsed);
    }

    /* ---- pages ---- */
    /**
     * The BC button. On the Trip page it goes through its four periods, as on BMW's own, the car staying where it is. The list
     * button leads to another page then; where that one is not ours, the button itself goes on to the next page after the fourth.
     */
    bcClick() {
        if (!this.decision.show && !this.demo) return;
        if (this.pageAt[this.lookNow] === 'trip') { const round = this.trip.next(); this.pickAt = this.now(); if (!round || this.held) return; }
        if (this.pageAt[this.lookNow] === 'g') { const round = this.gf.next(this.now()); this.pickAt = this.now(); if (!round || this.held) return; }
        this.nextPage();
    }
    /** BC held: the G meter's readings shown start anew, or the trip shown (trip.js), and a word says so for a moment. */
    _bcHeld(now) {
        const at = this.bc.down;
        if (at === null || at === undefined) { this.heldDone = false; return; }
        if (this.heldDone || now - at < T.bcHoldMs || !this.decision.show) return;
        this.heldDone = true;
        const p = this.pageAt[this.lookNow], w = p === 'g' ? (this.gf.clear(now), this.gf.kind === 'best' ? 'Best G reset' : 'Trip G reset') : p === 'trip' && this.trip.clear(this.tele.get('fuelL'), this.tele.get('odoKm')) ? 'Trip reset' : '';
        if (w) { this._say(w, TAB_MS); this.pickAt = now; this.log.info(w); }
    }
    /** What stays open for BMW's gear block; without its topmost 3 px, where BMW draws a thin line that ends at the opening. */
    _gearWin() { const w = C.GEAR_WINDOW[this.get('gearWindow')] || C.GEAR_WINDOW.wide; return w[1] === 650 && this.get('gearLine') !== false ? [w[0], w[1] + 3, w[2], w[3] - 3] : w; }
    /** A few words where the widget's name comes, for ms. */
    _say(w, ms) { this.tabAt = this.tabWord = this.now(); this.tabText = w; this.tabMs = ms; }
    nextPage(d) {
        // only while the theme is up: a press on BMW's own cluster is BMW's
        if (!this.decision.show && !this.demo) return;
        const l = V.pagesFor(this.lookNow), i = l.indexOf(this.pageAt[this.lookNow]);
        this.pageAt[this.lookNow] = l[(i + (d || 1) + l.length) % l.length];
        this.pickAt = this.now();
    }
    /** The head-up display's own page: 'same' follows the cluster's. It is a setting, so it stays. */
    nextHud(d) {
        const l = V.HUD_PAGES, i = Math.max(0, l.indexOf(this.get('hudPage')));
        this.settings.set('hudPage', l[(i + d + l.length) % l.length]);
        this.pickAt = this.now();
    }
    hudPage() { const p = this.get('hudPage'); return !p || p === 'same' || V.HUD_PAGES.indexOf(p) < 0 ? this.pageAt[this.lookNow] : p; }
    /** Our menu while it is open. Closed, a turn of the roller lends the wheel to BMW: its own list opens and the theme steps aside. */
    _roller(f, v, now) {
        const shut = !this.menu.isOpen(now);
        this.menu.feed(f, v, now, this.held);
        if (f !== 'statusRotarySteps' || !steps(v) || !shut || this.get('rollerList') === false || !(this.held || now < this.lendTo)) return;
        this.lendTo = now + LEND_MS; if (this.held) this._hold(false);
    }
    /** The cluster dropped out under the theme (loss.js): off, cluster and head-up display, and it stays off until the driver switches it on. */
    _lost(o) {
        this.lostOff = { clock: this._clockText(), at: Date.now() };
        this.log.error('the cluster dropped out while the theme was on it (' + (o.quarantine || o.target) + '): the theme is off until it is switched on');
        if (this.out) { this.out.stop(); this.out = null; }
        this.hud.stop();
        try { fs.writeFileSync(path.join(this.dir, C.FILES.lost), JSON.stringify(Object.assign({ off: 1 }, this.lostOff))); } catch (e) { this.log.error('that it is off could not be kept: ' + (e && e.message)); }
        this.settings.set('enabled', false);
    }
    /** The driver has switched it on again. */
    _backOn() {
        if (!this.lostOff) return;
        this.lostOff = null; this.loss.clear();
        try { fs.unlinkSync(path.join(this.dir, C.FILES.lost)); } catch (e) { /* gone already */ }
    }
    /** What the third tile shows in the look that is up. */
    _tile() { return this.get({ road: 'tileRoad', sport: 'tileSport', track: 'tileTrack' }[this.lookNow]) || 'valves'; }
    /** The same for the second. */
    _tile2() { return this.get({ road: 'boxRoad', sport: 'boxSport', track: 'boxTrack' }[this.lookNow]) || 'oil'; }
    /** The wheel is ours only while the theme shows, the setting is on and the car's own list can really be held shut. */
    _hold(on) {
        const w = this.wheel; let ok = false;
        try { ok = !!(on && w && w.available() === true); if (w && ok !== !!this.held) w.hold(ok); } catch (e) { ok = false; this.log.warn('wheel: ' + (e && e.message)); }
        if (ok !== !!this.held) this.log.info('steering wheel menu: ' + (ok ? 'on' : 'off'));
        this.held = ok;
        if (!ok) this.menu.close();
    }
    _wheelText() {
        if (this.get('wheelMenu') === false) return 'off in the settings';
        const a = this.wheel ? this.wheel.available() : null;
        return a === true ? (this.held ? 'ready' : 'waits for the theme') + (this.menu.seen ? ', wheel seen' : ', wheel not seen yet') : a === false ? 'needs Controller gate 1.3.0 or newer: BC only' : 'no answer from the renderer yet: BC only';
    }

    /* ---- the decision ---- */
    _parked(now) {
        const s = this.tele.get('speed');
        if (this.tele.status('speed', 1500) !== 'present' || !(s <= T.parkedKmh)) { this.stillAt = null; return false; }
        if (this.stillAt === null) this.stillAt = now;
        return now - this.stillAt >= 1500;
    }
    _state(now) {
        const t = this.tele, o = this.out ? this.out.state() : { link: 'connecting', target: 'idle' }, parked = this._parked(now);
        if (this.demo && (!parked || now - this.demo.at > T.demoMaxMs)) this.stopDemo();
        if (this.test && !parked) this.test = false;
        // BMW put something over the theme: away while it is there, back when it is gone (held.js)
        this.away.up(o.target === 'shown' && this.decision.show, now);
        if ((o.target === 'waiting' || o.target === 'parked') && this.out && this.out.shown) this.away.lost(now);
        const was = this.away.at !== null, stay = this.away.holds(now);
        this.heldUntil = stay ? now + 1000 : null;
        if (was && !stay) this.sup.ready(now);
        if (this.out && o.link === 'ready' && !this.demo && now - this.awayAsk >= (stay ? 300 : 5000)) { this.awayAsk = now; this._slots(); }
        return {
            enabled: this.get('enabled') !== false && !this.lostOff, killed: this.killed, tripped: this.guard.tripped(), link: o.link, quarantined: !!o.quarantine, layerError: !!o.layerError, restore: false,
            ccActive: num(this.ccNewAt) && now - this.ccNewAt >= 0 && now - this.ccNewAt < T.ccHoldMs, ccWaiting: !this.ccSeen && now - this.startAt < T.ccWaitMs,
            warnAhead: false, doorMoving: this.door && t.get('speed') > T.doorMovingKmh, target: o.target, heldUntil: this.heldUntil,
            speedAt: t.get('speed') === null ? null : t.validAt('speed'), rpmAt: t.get('rpm') === null ? null : t.validAt('rpm'), speedStaleMs: T.speedStaleMs, lateUntil: null,
            lastErrorAt: this.guard.lastErrorAt(), demo: !!(this.demo || this.test), moving: !parked, bcPeek: false,
            theme: this.get({ road: 'showRoad', sport: 'showSport', track: 'showTrack' }[this.lookNow]) === false ? 'factory' : 'mtrack', themeWhy: 'mode',
        };
    }
    _tick() {
        if (this.stopped) return;
        const now = this.now(), t = this.tele;
        this.ticks++;
        ['speed', 'rpm'].forEach((k) => { const a = t.validAt(k); if (a === null || now - a >= T.pollAfterMs[k]) this.sig.poll(k); });
        if (!(now - this.tyreAt < T.tyrePollMs)) { this.tyreAt = now; this.sig.poll('tyreP'); this.sig.poll('tyreT'); if (t.get('tyreGoal') === null) this.sig.poll('tyreGoal'); }
        { const w = this.demo ? this.demo.look : this.m.look(this.get('look') || 'm'); if (!this.out || this.out.holds(w)) this.lookNow = w; this.lookWant = w; }
        this.boot.watch(); this._bcHeld(now);
        this.sup.holdMs = this.boot.cold ? T.firstHoldMs : T.showHoldMs;
        if (this.out && !this.lostOff) { const o = this.out.state(); if (this.loss.feed({ target: o.target, lost: o.lost, quarantined: !!o.quarantine, rpm: t.get('rpm'), rpmAt: t.validAt('rpm') }, now)) this._lost(o); }
        const st = this._state(now), d = this.decision = this.sup.decide(st, now), b0 = this.boot;
        if (b0.dark && (b0.fresh(st.speedAt, now) || b0.fresh(st.rpmAt, now))) b0.wake();
        if (st.link === 'ready') b0.mark('renderer'); if (b0.since(st.speedAt)) b0.mark('speed'); if (b0.since(st.rpmAt)) b0.mark('rpm'); if (!st.ccWaiting) b0.mark('cc'); if (d.show) b0.mark('show'); if (d.show && st.target === 'shown') b0.mark('glass');
        b0.feed(d, this._still() && t.get('speed') !== null, this.get('startup') !== false && !this.demo && !this.test, st.target === 'shown');
        if (!this.demo) b0.keep(this.pageAt);
        // a layer refused (the apps' shared memory full): the theme lets go of everything and asks again, first after 2 s, then later and later
        if (this.out && st.layerError) {
            if (this.badAt === null) { this.badAt = now; this.hud.yield(); this.badWas = o_(this.out); this.log.warn('cluster: ' + this.badWas + ': asked for again in ' + this.badWait / 1000 + ' s'); }
            else if (now - this.badAt >= this.badWait) { this.badAt = null; this.badWait = Math.min(8000, this.badWait * 2); this.out.stop(); this.out = null; }
        } else { this.badAt = null; if (st.target === 'shown' && d.show) { if (this.goodAt === null) this.goodAt = now; else if (now - this.goodAt > 30000) this.badWait = 2000; } else this.goodAt = null; }
        this._drops(st, d, now);
        if (d.close) { if (this.out) { this.out.stop(); this.out = null; } } else if (!this.out) { this.out = new this.OutClass({ log: this.log, now: this.now, socket: this.socket }); this.out.look = this.lookWant; this.out.start(); }
        this._hold(d.show && this.get('wheelMenu') !== false && !this.test && !(this.now() < this.lendTo));
        this.map.hostState = this.out ? this.out.hostState : '';
        // Road's Map page without the phone's map: is BMW's own there? Asked once a second, only then
        if (this.out && d.show && !this.demo && this.pageAt[this.lookNow] === 'map' && !this.map.up() && this.get('bmwMap') !== false) {
            if (now - this.slotAt >= 1000) { this.slotAt = now; this._slots(); }
        } else this.bmwMap.reset();
        // the HUD has the boost in every Sport and Track page, the centre screen's gauges when they are open
        const page = this.pageAt[this.lookNow], hp = this.hudPage(), boost = page === 'boost' || page === 'roll' || page === 'temps' || ((hp === 'boost' || hp === 'temps') && !!this.hud.out) || (this.lookNow !== 'road' && !!this.hud.out) || this._tile() === 'ethanol' || /^(ethanol|intake)$/.test(this._tile2()) || now - this.gaugesAt < 1000;
        if (boost && (d.show || now - this.gaugesAt < 1000)) this.dmeAt = now;
        if (!(now - this.heatAt < HEAT_POLL_MS) && d.show) { this.heatAt = now; if (this.sig.up('heatingState')) this.sig.poll('heat'); if (this.sig.up('statusSteeringWheelHeating')) this.sig.poll('clima'); }
        if (((page === 'boost' || hp === 'boost') && d.show || now - this.gaugesAt < 1000) && !(t.validAt('torque') !== null && now - t.validAt('torque') < 250)) this.sig.poll('torque');
        { const b = this.dme.get().actual; if (num(b) && !(this.boostPeak > b)) this.boostPeak = b; }
        if (!this.demo) this._temps(now);
        if (this.mhd) { if (d.show && (/^(valves|map)$/.test(this._tile()) || this._tile2() === 'map')) this.mhd.want(false); this.mhd.tick(); }
        this.dme.tick(!(this.mhd && this.mhd.busy) && this.get('engineReads') !== false && !this.demo && now - this.dmeAt < DME_LINGER && t.get('rpm') > 400);
        // stepping aside is never put off to a later tick
        if (this.out && !d.show && this.out.shown) this.out.setShown(false, false);
        if (this.out && (d.show || d.reason === 'hold' || this.ticks % (this._early() ? 2 : 8) === 0)) this.out.batch(() => {
            this.view = this._view(now);
            this._behind(this.view, now);
            const c = this.cover;
            if (c && c.img && (this.painted.out !== this.out || this.painted.id !== c.id)) { this.painted = { out: this.out, id: c.id }; this.out.paint('cover', c.img); }
            const m = this.view.turn, key = m ? JSON.stringify([m.kind, m.dir, m.geom, m.exit, m.exitAngle, m.side, m.flag]) : '';
            if (m && (this.turnOut !== this.out || this.turnKey !== key)) {      // the turn's arrow over the map
                const a = new Canvas(60, 60);
                Arrows.drawArrow(a, m, 30, 30, 0.72, [255, 255, 255, 255], [120, 140, 165, 255]);
                this.turnOut = this.out; this.turnKey = key; this.out.paint('turn', Buffer.from(a.d.buffer, a.d.byteOffset, a.d.length));
            }
            this.out.setPreload(true);
            this.out.setShown(d.show, this.test);
            this.out.apply(this.view);
            if (d.show && now - this.armAt >= T.watchdogArmMs) { this.armAt = now; this.out.watchdog(true); }
        });
        this.hud.tick(this.get('hud') !== false && !this.lostOff, d.show && !this.test && this.out && this.out.state().target === 'shown', this.viewIn && Object.assign({}, this.viewIn, { page: this.viewIn.hudPage, coverPic: this.cover && this.cover.img ? { id: this.cover.id, img: this.cover.img } : null }));
        const key = d.reason + this.lookNow;
        if (key !== this.key || this.ticks % 30 === 0) { if (key !== this.key) this.log.info('status: ' + (d.show ? 'showing ' + this.lookNow : d.reason)); this.key = key; this.emit('status'); }
    }
    _motion() {
        if (!this.out || !this.decision.show || this.test || this.out.busy() || !this.view) return;
        const r = this._rpm(this.now()), L = this.view.layers, n = L.bandM ? 'bandM' : 'bandR', b = this.boot.time();
        if (r === null || !L[n]) return;
        const v = L[n].u.u_rev.slice(); v[0] = Math.round(V.mY(b === null ? r : 1000 * sweep(b, Math.min(r, ENGINE.max) / 1000)) * 4) / 4;
        this.out.batch(() => { this.out.move(n, v); if (b !== null && b < NAME_END) this.out.step('boot', 'u_t', [b]); });
    }
    _rpm(now) {
        if (this.demo) return this.demo.values(now).t.rpm;
        const dt = (now - this.glideAt) / 1000; this.glideAt = now;
        return num(this.tele.get('rpm')) ? this.glide.at(now, dt) : null;
    }
    _view(now) {
        const T_ = {}, h = (k) => this.tele.held(k, T.gapHoldMs);
        ['speed', 'coolant', 'oil', 'stage', 'gear', 'rangeKm', 'outside', 'consumption', 'avgSpeed', 'tripKm', 'tripMin', 'odoKm', 'tyreP', 'tyreT', 'tyreGoal', 'battery', 'oilLevel', 'gLat', 'gLong'].forEach((k) => { T_[k] = k === 'speed' ? this.tele.get(k) : h(k) === undefined ? null : h(k); });
        T_.now = this.gearShown = this._gearWord();
        const fl = h('fuelL'); T_.fuel = num(fl) ? fl / C.FULL_L : null;
        if (this.get('gFlip') === true && num(T_.gLat)) T_.gLat = -T_.gLat;
        const pages = V.pagesFor(this.lookNow), page = this.pageAt[this.lookNow];
        const up = this.decision.show && this.out && this.out.state().target === 'shown' && this.boot.time() === null, ice = !!this.ice.show(up, this.now());
        if (!this.demo) this.low.feed(T_.rangeKm, this.now());
        const coldRed = this.cap.cold(T_.oil), lowSay = this.low.show(up && !ice, this.now());
        const rows = this.m.rows(this.get);
        const night = this.get('nightDim') !== false && this.tele.get('dayNight') === 'night';
        let i = {
            look: this.lookNow, page, index: pages.indexOf(page), count: pages.length, t: T_, rpm: this._rpm(now), roll: { a: this.rolls.get('a', now), b: this.rolls.get('b', now) },
            boost: this.dme.get(), power: this.power.get(this.tele.get('rpm'), now), media: this.media, cover: !!(this.cover && this.cover.img), mapUp: this.map.up(), bmwMap: this.bmwMap.up(now), hudMap: this.map.onHud(), mapText: this.map.text(), levels: rows.levels, saved: rows.saved, m: this.m.m, clock: this._clock(now), gPeak: this.gPeak, gMax: this.gf.view(), gTrip: this.gf.shown(this.gf.drive), gLog: this.gLog, tyre0: this.tyre0, boostPeak: this.boostPeak, dsc: this.dsc.get(), sba: this.sba, door: this.doorSeen ? this.door : null, messages: this.cc ? Object.keys(this.cc).length : null,
        };
        { const p = i.power || {}, h = this.peaks || (this.peaks = { tq: new Peak(120), hp: new Peak(100), boost: new Peak(5) }); i.held = { tq: h.tq.feed(p.tq, now).held(), hp: h.hp.feed(p.hp, now).held(), boost: h.boost.feed(i.boost.actual, now).held() }; }
        if (this.demo) { const d = this.demo.values(now); i = Object.assign(i, { saved: false }, d, { t: Object.assign({}, T_, d.t), demo: true }); }
        i.trip = this.trip.view(i.t); i.flex = this.get('ethanol') !== false; i.mhd = this.mhd ? this.mhd.view() : null;
        i.nav = this.demo ? { show: null, metres: null, giveWay: false } : this.nav ? this.nav.get() : { show: null, metres: null, giveWay: false };
        i.picked = now - this.pickAt < PICK_MS;      // a page just asked for: a near turn waits
        i.hudPage = this.demo && !this.get('hudPage') ? i.page : this.get('hudPage') && this.get('hudPage') !== 'same' ? this.hudPage() : i.page;
        i.menu = this.menu.isOpen(now) ? { side: this.menu.side, page: V.PAGES[i.page], hud: V.HUD_NAMES[this.get('hudPage')] || V.HUD_NAMES.same } : null;
        i.limit = this.demo ? 45 : this.sig ? this.limit.get((f) => this.sig.up(f)) : null;
        i.car = this.get('car3d') !== false && !(this.out && this.out.car && !this.out.car.up());
        i.still = !!this.demo || this._parked(now);
        i.acc = Accent.get(this.color());
        i.ui = { name: this.get('name') || 'shounki', font: this.get('nameFont') || 'brush', badge: this.get('badge') || 'ashtbhuj', mark: this.get('mark') || 'ik', hud: this.get('hudMark') || 'none', side: this.get('sideGauges') !== false };
        i.opt = { tach: this.get('hudTach'), boostBar: this.get('hudBoost') !== 'num', speed: this.get('hudSpeed') === true, x: Number(this.get('hudX')) || 0, y: Number(this.get('hudY')) || 0 };
        // the widget's name, when it changed in this look (not at the start, nor with the look)
        { const k = i.look + ' ' + i.page, l = this.tabKey; this.tabKey = k; if (l && l !== k && l.split(' ')[0] === i.look) this.tabAt = now; const d = now - (this.tabAt === undefined ? -1e9 : this.tabAt); i.tabText = this.tabText && this.tabWord === this.tabAt ? this.tabText : ''; const ms = i.tabText ? this.tabMs : TAB_MS; i.tab = (this.get('widgetName') === false && !i.tabText) || d > ms ? 0 : Math.max(0, Math.min(1, d / 120 + 0.2, (ms - d) / 250)); }
        this.viewIn = i; i.boot = this.boot.time(); i.bootArt = this.get('startup') !== false;
        return V.build(Object.assign(i, { mset: this.demo ? 0 : this.m.m, stripe: this.get('stripe') !== false, dsc: this.dsc.get(), tile: this._tile(), tile2: this._tile2(), cold: this.ice.cold, ice, cut: this.demo ? null : this.low.on ? CUT : coldRed, low: !this.demo && this.low.on, fuelLow: !this.demo && this.low.near, lowSay: this.demo ? null : lowSay, lights: this.get('shiftLights') || 'top', lightStyle: this.get('shiftStyle') || 'bar', dim: night ? 0.72 : 1, blink: Math.floor(now / T.flashMs) % 2 === 0, red: Math.floor(now / T.redMs) % 2 === 0, gearWin: this._gearWin() }));
    }
    /**
     * The centre screen shows the phone's map and the cluster does not: the map then runs on, small, behind the cluster's closed panel.
     * Maps on cluster makes about one picture a second of a map nobody sees, and the centre screen lives on those pictures.
     */
    /** Each time the theme left the glass once it had been there: when, why and for how long, for Theme > Details. */
    /** Asks what BMW shows, slot by slot; the answer goes to whoever wants it. */
    _slots() {
        this.out.onSlots = this.guard.guard('slots', (text) => { const now = this.now(); this.away.feed(text, now); if (now - this.slotAt < 1000) this.bmwMap.feed(text, now); });
        this.out.askSlots();
    }
    _drops(st, d, now) {
        const L = this.drops, up = d.show && st.target === 'shown', c = L[L.length - 1];
        if (c && c.ms === null && this.away.at !== null && this.away.saw && c.why.indexOf(this.away.saw) < 0 && c.why.length < 60) c.why += ' ' + this.away.saw;
        if (up) { this.wasUp = true; if (c && c.ms === null) c.ms = now - c.at; return; }
        if (!this.wasUp || this.test) return;
        const o = this.out ? this.out.state() : null, why = !d.show && d.reason !== 'hold' ? d.reason + (d.reason === 'layerError' && o ? ' ' + String(o.layerError).slice(0, 40) : '') : 'panel ' + st.target;
        if (c && c.ms === null) { if (d.reason !== 'hold' && c.why !== why && c.why.length < 60 && c.why.indexOf(why) < 0) c.why += ' > ' + why; return; }
        L.push({ at: now, clock: this._clockText(), why, ms: null }); this.dropN++;
        if (L.length > 4) L.shift();
    }
    _clockText() { const k = this.tele.get('clock'); return k && num(k.h) ? (k.h + 11) % 12 + 1 + ':' + ('0' + k.m).slice(-2) : ''; }
    _dropText() { return this.drops.length ? this.dropN + ': ' + this.drops.slice().reverse().map((q) => (q.clock + ' ' + q.why + (q.ms === null ? ' now' : ' ' + (q.ms / 1000).toFixed(1) + ' s')).trim()).join(' | ') : 'none since the app started'; }
    _behind(v, now) {
        const on = !v.map && !this.demo && !this.test && this.mapAskedAt !== undefined && now - this.mapAskedAt < BEHIND_MS && !!this.map.st && this.map.st.state === 'showing';
        if (on) v.map = BEHIND;
    }
    /** The colour now: the one picked, or Night Amber while the car is in its night mode and the driver wants that. */
    color() { return this.get('autoAmber') === true && this.tele.get('dayNight') === 'night' ? 'amber' : this.get('color'); }
    /** Coolant, oil and intake (degF) every five seconds, the last ten minutes. */
    _temps(now) {
        const l = this.tLog, f = (c) => (num(c) ? c * 1.8 + 32 : null), v = [f(this.tele.get('coolant')), f(this.tele.get('oil')), f(this.dme.get().iat)];
        if ((l.length && now - l[l.length - 1][0] < 5000) || !(num(v[0]) || num(v[1]))) return;
        l.push([now].concat(v)); while (l.length && now - l[0][0] > 600000) l.shift();
    }
    _clock(now) {
        const c = this.tele.get('clock');
        if (!c) return '';
        const m = Math.floor(((c.h * 60 + c.m) * 60 + (c.s || 0) + (now - c.at) / 1000) / 60) % 1440, h = Math.floor(m / 60);
        return (h % 12 || 12) + ':' + ('0' + m % 60).slice(-2) + (h < 12 ? ' AM' : ' PM');
    }
    /** BMW's engine sound through the speakers, asked for by a tap: 'off' or 1 to 4. */
    askSound(k) {
        if (!this._parked(this.now())) return 'Only while the car stands still';
        if (!this.sig || this.asd.busy) return 'One moment';
        const a = this.asd = { k, busy: true, text: 'Asking the car...' };
        this.sig.sound(k).then(this.guard.guard('sound', (t) => { a.busy = false; a.text = t; }));
        return '';
    }
    /** How the saved choices came back at this start, and when they were last written. */
    _savedText() {
        const s = this.settings, d = s.savedAt ? new Date(s.savedAt) : null, two = (v) => ('0' + v).slice(-2);
        return (s.from || '--') + (d ? ', saved ' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()) : ', nothing saved since') + ' | name: ' + (this.get('name') || '--');
    }
    /* ---- the centre screen's buttons ---- */
    /** The centre screen's data: the same values as the cluster's; gauges: boost and torque are wanted now. */
    glance(gauges) { const now = this.now(); if (gauges) this.gaugesAt = now; if (!this.viewIn || !this.decision.show) this._view(now); return this.viewIn; }
    startDemo() { if (!this._parked(this.now())) return 'The demo plays only while the car stands still'; this.test = false; this.demo = new Demo(this.now()); return ''; }
    stopDemo() { this.demo = null; }
    testPattern(on) { if (on && !this._parked(this.now())) return 'The test pattern shows only while the car stands still'; this.demo = null; this.test = !!on; return ''; }
    status() {
        const o = this.out ? this.out.state() : null, d = this.decision, now = this.now(), b = this.dme.get();
        return {
            sound: SOUND.raw, asd: this.asd, showing: d.show, lost: this.lostOff ? this.lostOff.clock : null, reason: this.lostOff ? Gd.REASONS.lost : Gd.REASONS[d.reason] || d.reason, detail: d.reason === 'layerError' && o ? o.layerError : '', look: this.lookNow, page: V.PAGES[this.pageAt[this.lookNow]], demo: !!this.demo, test: this.test, parked: this._parked(now),
            lines: [
                ['M buttons', (this.m.seen ? (this.m.m ? 'M' + this.m.m + ' on' : 'off') : 'not seen yet') + ' | M Mode button: ' + (this.mTrail.slice().reverse().join(', ') || 'nothing sent yet')], ['M signal', this.m.raw.slice(0, 150) || 'nothing yet'], ['', this.m.raw.slice(150)], ['Startup', this.boot.text()], ['Dropouts', (this.lostOff ? 'switched itself off' + (this.lostOff.clock ? ' at ' + this.lostOff.clock : '') + ' | ' : '') + this._dropText()], ['BMW on top', (this.ice.at === null ? '' : 'ice: ' + (this.ice.id ? 'message ' + this.ice.id : Object.keys(this.ice.used).length ? 'a message without a number' : 'no message') + ' | ') + (this.ccLast ? 'message ' + this.ccLast + ' | ' : '') + (this.away.over || 'nothing seen yet')], ['Saved choices', this._savedText()],
                ['Trip', this.trip.text()],                 ['Renderer', o ? o.link + ', panel ' + o.target + (o.errors.length ? ' | ' + o.errors[o.errors.length - 1] : '') : 'off'], ['BC button', this.bc.available() ? 'seen, ' + this.bc.clicks + ' presses' : 'not seen yet'], ['Wheel menu', this._wheelText() + ' | ' + this.heat.text()],
                ['Boost, torque', (this.mhd && this.mhd.unit ? this.mhd.unit + ' | ' : '') + (num(b.iat) ? 'intake ' + Math.round(b.iat * 1.8 + 32) + ' \u00b0F' : 'no intake air') + ' | ' + (this.tele.get('torque') === null ? 'no torque from the car' : Math.round(this.tele.get('torque')) + ' Nm') + ' | ' + this.dme.state + (b.actual !== null ? ', ' + b.actual.toFixed(1) + ' / ' + (b.target === null ? '--' : b.target.toFixed(1)) + ' psi' : '')], ['Phone map', this.map.text() + (this.liveMap && this.liveMap.rate ? ' | centre ' + this.liveMap.rate + ' a second' + (this.liveMap.vid ? ' (video)' : this.liveMap.wasVid ? ' (video)' : ' (pictures)') : '')], ['HUD, route', this.hud.why + ' | ' + (this.nav ? this.nav.state : '')],
                ['DSC', this.dsc.text()], ['Weather', this.weather.state + (this.weather.pos ? '' : ' | no position from the car yet')], ['BMW map', this.get('bmwMap') === false ? 'off in the settings' : this.bmwMap.what], ['Speed limit', (this.sig && this.limit.get((f) => this.sig.up(f)) || 'none') + ' | ' + (this.limit.raw || (this.limit.rawSeen ? 'camera ' + this.limit.rawSeen : 'no sign sent yet')) + (this.limit.road !== null ? ' | map data ' + this.limit.road + ' ' + (this.limit.unit || '') : '')], ['Song cover', (this.source ? this.source.text() + ' | ' : '') + (this.cover ? this.cover.text : '') + ' | ' + Media.raw(this.metaIn).slice(0, 110)], ['Gear', (this.shownGear ? 'the car\'s cluster: ' + this.shownGear.raw + ' = ' + (this.shownGear.g || 'not known') : this.gearRaw || 'the car sends none: estimated') + (this.gearSel ? ' | ' + this.gearSel : '')], ['Volume', this.volume.text()], ['No answer', this.sig ? Object.keys(this.sig.st).filter((k) => this.sig.st[k] !== 'ok').join(', ') || 'none, all signals work' : ''],
            ],
        };
    }
}
module.exports = { Engine };
