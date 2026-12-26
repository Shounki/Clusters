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
const { BcButton } = require('./mt_bc');
const { mono } = require('./mt_clock');
const { Signals } = require('./signals');
const { MSetup } = require('./setup');
const { Rolls } = require('./roll');
const { Dme } = require('./dme');
const Pw = require('./power');
const { PhoneMap } = require('./map');
const { BmwMap } = require('./bmw_map');
const { Demo } = require('./demo');
const { Out } = require('./out');
const { Hud } = require('./hud');
const { NavFeed } = require('./nav_feed');
const { Cover } = require('./cover');
const { WheelMenu } = require('./menu');
const Media = require('./media');
const Accent = require('./accent');
const { SpeedLimit } = require('./limit');
const Arrows = require('./rl_arrows');
const { Canvas } = require('./kit/canvas');
const T = C.TIMING, num = (v) => typeof v === 'number' && isFinite(v);
const COLD_C = 3, DME_LINGER = 20000, PICK_MS = 8000;

class Engine extends EventEmitter {
    constructor(o) {
        super();
        this.log = o.log; this.settings = o.settings; this.dir = o.dataDir || process.cwd(); this.now = o.now || mono; this.src = o.signals; this.OutClass = o.Out || Out; this.socket = o.socket;
        this.get = (k) => this.settings.get(k);
        this.tele = new Telemetry(this.now); this.m = new MSetup(); this.bc = new BcButton(); this.glide = new Glide('quick'); this.sup = new Gd.Supervisor(T.showHoldMs);
        this.rolls = new Rolls(this.dir, this.log); this.dme = o.dme || new Dme(o.signals, this.log, this.now); this.map = new PhoneMap(this.now); this.power = new Pw.Power();
        this.hud = new Hud({ log: this.log, now: this.now, socket: this.socket, Out: o.Out }); this.nav = null; this.cover = null; this.painted = {}; this.viewIn = null;
        this.guard = Gd.createErrorGuard({ log: this.log, now: this.now });
        this.guard.onTrip(() => { this.log.error('stopped after repeated errors'); });
        this.guard.onError(() => { if (this.out) { try { this.out.setShown(false, false); } catch (e) { /* hiding anyway */ } } });
        this.wheel = null;      // { hold(on), available() }: the centre screen's connection to the renderer (center.js)
        this.limit = new SpeedLimit(); this.bmwMap = new BmwMap(); this.slotAt = -1e12;
        this.menu = new WheelMenu((side, d) => (side ? this.nextHud(d) : this.nextPage(d)));
        this.pageAt = { road: 'map', sport: 'boost', track: 'roll' };
        this.decision = { show: false, reason: 'starting', close: false };
        this.media = null; this.demo = null; this.test = false; this.out = null; this.killed = false; this.gPeak = null; this.cc = null; this.ccNewAt = null; this.ccSeen = false; this.ccMsg = null; this.door = false; this.wasCold = false;
        this.gearIn = {}; this.gearSel = ''; this.metaIn = {}; this.lookNow = 'road'; this.stillAt = null; this.glideAt = 0; this.armAt = 0; this.heldUntil = null; this.dmeAt = -1e12; this.ticks = 0; this.gaugesAt = -1e12; this.pickAt = -1e12;
    }
    start() {
        this.startAt = this.now();
        this.sig = new Signals({ source: this.src, log: this.log, guard: this.guard.guard, now: this.now, onSignal: (f, v) => this._signal(f, v) });
        this.sig.start().then(() => this.log.info('signals: ' + JSON.stringify(this.sig.st)), (e) => this.log.error('signals: ' + e));
        if (this.settings.onChange) this.settings.onChange(this.guard.guard('settings', (k) => { if (k === 'enabled' && this.get('enabled') !== false) this.guard.reset(); this._tick(); }));
        this.map.start();
        this.nav = new NavFeed(this.src, this.log, this.guard.guard); this.nav.start();
        this.cover = new Cover({ source: this.src, log: this.log, now: this.now, wrap: this.guard.guard }); this.cover.start();
        this.killTimer = setInterval(this.guard.guard('kill file', () => { try { fs.statSync(path.join(this.dir, C.FILES.kill)); this.killed = true; } catch (e) { this.killed = !(e && e.code === 'ENOENT'); } }), T.killPollMs);
        this._loop(0);
        this.log.info('Shounki Cluster started');
    }
    stop() {
        this._hold(false);
        this.stopped = true; clearTimeout(this.timer); clearInterval(this.killTimer); this.map.stop();
        if (this.sig) this.sig.stop();
        if (this.nav) this.nav.stop();
        if (this.cover) this.cover.stop();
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
            this.timer = setTimeout(run, live ? T.frameMs : T.idleMs);
        };
        this.timer = setTimeout(run, ms);
    }

    /* ---- signals ---- */
    _signal(f, v) {
        const t = this.tele, now = this.now();
        switch (f) {
            case 'statusCarSpeed2': { const s = D.speed(v); if (s !== null) this.rolls.feed(s, now); t.set('speed', s); break; }
            case 'statusEngineSpeed2': { const r = D.rpm(v); t.set('rpm', r); if (num(r) && !this.demo) this.glide.feed(r, now); break; }
            case 'statusEngineTemperature': { const x = D.engineTemps(v); t.set('coolant', x.coolant); t.set('oil', x.oil); break; }
            case 'statusActualValueTorque2': { const x = Pw.decode(v); t.set('torque', x); this.power.feed(x, t.get('rpm'), now); break; }
            // the gearbox's own word first; what it leaves out comes from the selection. A value taken back is over: reverse
            // stayed up on the car after it was left (Dec 25 2026), as the next value is none of the known gears
            case 'statusGearboxDrive': { const g = D.gearbox(v); this.gearIn.box = g; this.gearRaw = JSON.stringify(v); this._gear(); break; }
            case 'DataPowerTrain2': { this.gearIn.sel = D.gearSelection(v); this.gearSel = D.rawOf(v, 'statusGearSelectionDrive'); this._gear(); break; }
            case 'controlDisplayMSystems': {
                const was = this.m.m;
                if (this.m.feed(v)) this.log.info('M setup: ' + (this.m.m ? 'M' + this.m.m : 'none') + ' | ' + this.m.raw);
                // the last thing asked for wins: an M button takes over from a look picked by hand
                if (this.m.m !== was && ['road', 'sport', 'track'].indexOf(this.get('look')) >= 0) this.settings.set('look', 'm');
                break;
            }
            case 'VehicleCondition': { const c = v && v.statusConditionVehicle; if (this.m.condition(c && typeof c === 'object' ? (c.value === undefined ? c.name : c.value) : c)) this.power.reset(); break; }
            case 'statusRangeTankStatus': { const x = D.tank(v); t.set('fuelL', x.fuelL); t.set('rangeKm', x.rangeKm); t.set('odoKm', x.odoKm); break; }
            case 'statusBordcomputerAverage': { const x = D.bcAverage(v); t.set('consumption', x.consumption); t.set('avgSpeed', x.avgSpeed); break; }
            case 'statusBordcomputerTravelData': { const x = D.bcTravel(v); t.set('tripKm', x.tripKm); break; }
            case 'statusShowTimeDate': { const x = D.clock(v); t.set('clock', x ? { h: x.h, m: x.m, s: x.s, at: now } : null); break; }
            case 'ExteriorTemperature': {
                const c = D.ambient(v); t.set('outside', c);
                // BMW warns of ice at 3 degC and under: its own cluster then, for a while
                if (num(c)) { const cold = c <= COLD_C; if (cold && !this.wasCold) this.ccNewAt = now; if (cold || c > COLD_C + 1) this.wasCold = cold; }
                break;
            }
            case 'statusTyrePressure': { const x = D.tyrePressures(v, 'actualValuePressureTyre', this.tyreUnit); if (x.unit) this.tyreUnit = x.unit; t.set('tyreP', D.anyCorner(x) ? x : null); break; }
            case 'statusTyreTemperature': { const x = D.tyreTemps(v, this.tyreUnit === 'psi'); t.set('tyreT', D.anyCorner(x) ? x : null); break; }
            case 'statusDayNightChangeOver': { const x = D.dayNight(v); if (x) t.set('dayNight', x); break; }
            // metres per second squared from 0.002 x raw - 65; g as the driver feels it stays the car's own sign
            case 'statusLongitudinalAccelerationMassCenter': this._g('gLong', v && v.longitudinalAccelerationCentreOfGravity); break;
            case 'statusLateralAccelerationMassCenter': this._g('gLat', v && v.lateralAccelerationCentreOfGravity); break;
            case 'IndicatorSteeringColumn': if (this.bc.feedStalk(D.stalk(v), now)) this.nextPage(); break;
            case 'statusKombiSelection': if (this.bc.feedSelection(D.bcSelection(v), now)) this.nextPage(); break;
            case 'CentralLockingSystemAndPanelStatus': { const d = D.doors(v); if (d) this.door = D.doorMask(d) > 0; break; }
            case 'basicList': {
                // the first list is what was there already; an id that becomes active after it is a new message
                const e = D.ccEntries(v);
                this.ccSeen = true;
                if (!e) { const n = D.ccCount(v); if (num(n) && num(this.ccN) && n > this.ccN) this.ccNewAt = now; this.ccN = n; break; }
                const was = this.cc, is = {};
                e.forEach((x) => { if (x.active) is[x.id] = true; });
                if (was && Object.keys(is).some((k) => !was[k])) this.ccNewAt = now;
                this.cc = is;
                break;
            }
            case 'newCCMessage': {
                const key = JSON.stringify(v), first = this.ccMsg === null;
                this.ccSeen = true;
                if (key !== this.ccMsg && !D.ccEmpty(v) && !(first && now - this.startAt < T.ccBaseMs)) this.ccNewAt = now;
                this.ccMsg = key;
                break;
            }
            case 'playerMetadata': if (Media.front(v)) { this.metaIn.player = v; this._meta(); } break;
            case 'mainMenuMetadata': if (Media.front(v)) { this.metaIn.main = v; this._meta(); } break;
            case 'statusSpecialFunctionButton': case 'statusRotarySteps': case 'statusRotaryPress': this.menu.feed(f, v, now, this.held); break;
            case 'displaySpeedLimitAndNoPassingRestriction': case 'effectiveSpeedLimit': case 'speedLimitUnit': this.limit.feed(f, v); break;
            case 'trackProgress': this._progress(v); break;
            default: break;
        }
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
        if (num(a) && num(b)) { const n = Math.sqrt(a * a + b * b); this.gS = num(this.gS) ? this.gS + (n - this.gS) * 0.2 : n; if (!(this.gPeak > this.gS)) this.gPeak = this.gS; }
    }
    /** The head unit's own now playing, front screen (after bimmer-lab's hud.js, MIT). */
    _meta() {
        const { title, artist } = Media.playing(this.metaIn.player, this.metaIn.main);
        if (!this.media || this.media.title !== title) this.media = { title, artist, elapsed: 0, total: 0 };
        this.media.artist = artist;
        if (this.cover) this.cover.track(title ? title + '\n' + artist : '');
    }
    _progress(v) {
        const e = Number(v && v.elapsed), n = Number(v && v.total);
        if (!this.media || !isFinite(e) || !isFinite(n)) return;
        const k = n > 10800 ? 1000 : 1;
        this.media.elapsed = e / k; this.media.total = v.hasProgress === false ? 0 : n / k;
    }

    /* ---- pages ---- */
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
        if ((o.target === 'waiting' || o.target === 'parked') && this.out && this.out.shown) this.heldUntil = now + T.heldBackoffMs;
        return {
            enabled: this.get('enabled') !== false, killed: this.killed, tripped: this.guard.tripped(), link: o.link, quarantined: !!o.quarantine, layerError: !!o.layerError, restore: false,
            ccActive: num(this.ccNewAt) && now - this.ccNewAt >= 0 && now - this.ccNewAt < T.ccHoldMs, ccWaiting: !this.ccSeen && now - this.startAt < T.ccWaitMs,
            warnAhead: false, doorMoving: this.door, target: o.target, heldUntil: this.heldUntil,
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
        if (!(now - this.tyreAt < T.tyrePollMs)) { this.tyreAt = now; this.sig.poll('tyreP'); this.sig.poll('tyreT'); }
        this.lookNow = this.demo ? this.demo.look : this.m.look(this.get('look') || 'm');
        const d = this.decision = this.sup.decide(this._state(now), now);
        if (d.close) { if (this.out) { this.out.stop(); this.out = null; } } else if (!this.out) { this.out = new this.OutClass({ log: this.log, now: this.now, socket: this.socket }); this.out.start(); }
        this._hold(d.show && this.get('wheelMenu') !== false && !this.test);
        this.map.hostState = this.out ? this.out.hostState : '';
        // Road's Map page without the phone's map: is BMW's own there? Asked once a second, only then
        if (this.out && d.show && !this.demo && this.lookNow === 'road' && this.pageAt.road === 'map' && !this.map.up() && this.get('bmwMap') !== false) {
            if (now - this.slotAt >= 1000) { this.slotAt = now; this.out.onSlots = this.guard.guard('slots', (text) => this.bmwMap.feed(text, this.now())); this.out.askSlots(); }
        } else this.bmwMap.reset();
        // the HUD has the boost in every Sport and Track page, the centre screen's gauges when they are open
        const page = this.pageAt[this.lookNow], hp = this.hudPage(), boost = page === 'boost' || page === 'roll' || (hp === 'boost' && !!this.hud.out) || (this.lookNow !== 'road' && !!this.hud.out) || now - this.gaugesAt < 1000;
        if (boost && (d.show || now - this.gaugesAt < 1000)) this.dmeAt = now;
        if (((page === 'boost' || hp === 'boost') && d.show || now - this.gaugesAt < 1000) && !(t.validAt('torque') !== null && now - t.validAt('torque') < 250)) this.sig.poll('torque');
        this.dme.tick(this.get('engineReads') !== false && !this.demo && now - this.dmeAt < DME_LINGER && t.get('rpm') > 400);
        // stepping aside is never put off to a later tick
        if (this.out && !d.show && this.out.shown) this.out.setShown(false, false);
        if (this.out && (d.show || d.reason === 'hold' || this.ticks % 8 === 0)) this.out.batch(() => {
            this.view = this._view(now);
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
        this.hud.tick(this.get('hud') !== false, d.show && !this.test && this.out && this.out.state().target === 'shown', this.viewIn && Object.assign({}, this.viewIn, { page: this.viewIn.hudPage }));
        const key = d.reason + this.lookNow;
        if (key !== this.key || this.ticks % 30 === 0) { if (key !== this.key) this.log.info('status: ' + (d.show ? 'showing ' + this.lookNow : d.reason)); this.key = key; this.emit('status'); }
    }
    _motion() {
        if (!this.out || !this.decision.show || this.test || this.out.busy() || !this.view) return;
        const r = this._rpm(this.now()), L = this.view.layers, n = L.bandM ? 'bandM' : 'bandR';
        if (r === null) return;
        const v = L[n].u.u_rev.slice(); v[0] = Math.round((n === 'bandM' ? V.mY(r) : V.roadY(r / C.ENGINE.max)) * 4) / 4;
        this.out.batch(() => this.out.move(n, v));
    }
    _rpm(now) {
        if (this.demo) return this.demo.values(now).t.rpm;
        const dt = (now - this.glideAt) / 1000; this.glideAt = now;
        return num(this.tele.get('rpm')) ? this.glide.at(now, dt) : null;
    }
    _view(now) {
        const T_ = {}, h = (k) => this.tele.held(k, T.gapHoldMs);
        ['speed', 'coolant', 'oil', 'stage', 'gear', 'rangeKm', 'outside', 'consumption', 'avgSpeed', 'tripKm', 'odoKm', 'tyreP', 'tyreT', 'gLat', 'gLong'].forEach((k) => { T_[k] = k === 'speed' ? this.tele.get(k) : h(k) === undefined ? null : h(k); });
        const fl = h('fuelL'); T_.fuel = num(fl) ? fl / 59 : null;
        if (this.get('gFlip') === true && num(T_.gLat)) T_.gLat = -T_.gLat;
        const pages = V.pagesFor(this.lookNow), page = this.pageAt[this.lookNow];
        const rows = this.m.rows(this.get);
        const night = this.get('nightDim') !== false && this.tele.get('dayNight') === 'night';
        let i = {
            look: this.lookNow, page, index: pages.indexOf(page), count: pages.length, t: T_, rpm: this._rpm(now), roll: { a: this.rolls.get('a', now), b: this.rolls.get('b', now) },
            boost: this.dme.get(), power: this.power.get(this.tele.get('rpm'), now), media: this.media, cover: !!(this.cover && this.cover.img), mapUp: this.map.up(), bmwMap: this.bmwMap.up(now), hudMap: this.map.onHud(), mapText: this.map.text(), levels: rows.levels, saved: rows.saved, m: this.m.m, clock: this._clock(now), gPeak: this.gPeak,
        };
        if (this.demo) { const d = this.demo.values(now); i = Object.assign(i, { saved: false }, d, { t: Object.assign({}, T_, d.t), demo: true }); }
        i.nav = this.demo ? { show: null, metres: null, giveWay: false } : this.nav ? this.nav.get() : { show: null, metres: null, giveWay: false };
        i.picked = now - this.pickAt < PICK_MS;      // a page just asked for: a near turn waits
        i.hudPage = this.demo && !this.get('hudPage') ? i.page : this.get('hudPage') && this.get('hudPage') !== 'same' ? this.hudPage() : i.page;
        i.menu = this.menu.isOpen(now) ? { side: this.menu.side, page: V.PAGES[i.page], hud: V.HUD_NAMES[this.get('hudPage')] || V.HUD_NAMES.same } : null;
        i.limit = this.demo ? 45 : this.sig ? this.limit.get((f) => this.sig.up(f)) : null;
        i.car = this.get('car3d') !== false && !(this.out && this.out.car && !this.out.car.up());
        i.still = !!this.demo || this._parked(now);
        i.acc = Accent.get(this.get('color'));
        i.opt = { speed: this.get('hudSpeed') === true, x: Number(this.get('hudX')) || 0, y: Number(this.get('hudY')) || 0 };
        this.viewIn = i;
        return V.build(Object.assign(i, { dim: night ? 0.72 : 1, blink: Math.floor(now / T.flashMs) % 2 === 0, gearWin: C.GEAR_WINDOW[this.get('gearWindow')] || C.GEAR_WINDOW.wide }));
    }
    _clock(now) {
        const c = this.tele.get('clock');
        if (!c) return '';
        const m = Math.floor(((c.h * 60 + c.m) * 60 + (c.s || 0) + (now - c.at) / 1000) / 60) % 1440, h = Math.floor(m / 60);
        return (h % 12 || 12) + ':' + ('0' + m % 60).slice(-2) + (h < 12 ? ' AM' : ' PM');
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
            showing: d.show, reason: Gd.REASONS[d.reason] || d.reason, detail: d.reason === 'layerError' && o ? o.layerError : '', look: this.lookNow, page: V.PAGES[this.pageAt[this.lookNow]], demo: !!this.demo, test: this.test, parked: this._parked(now),
            lines: [
                ['M buttons', this.m.seen ? (this.m.m ? 'M' + this.m.m + ' on' : 'off') : 'not seen yet: press M1 or M2 once'], ['M signal', this.m.raw.slice(0, 150) || 'nothing yet'], ['', this.m.raw.slice(150)],
                ['Renderer', o ? o.link + ', panel ' + o.target + (o.errors.length ? ' | ' + o.errors[o.errors.length - 1] : '') : 'off'], ['BC button', this.bc.available() ? 'seen, ' + this.bc.clicks + ' presses' : 'not seen yet'], ['Wheel menu', this._wheelText()],
                ['Boost, torque', (this.tele.get('torque') === null ? 'no torque from the car' : Math.round(this.tele.get('torque')) + ' Nm') + ' | ' + this.dme.state + (b.actual !== null ? ', ' + b.actual.toFixed(1) + ' / ' + (b.target === null ? '--' : b.target.toFixed(1)) + ' psi' : '')], ['Phone map', this.map.text()], ['HUD, route', this.hud.why + ' | ' + (this.nav ? this.nav.state : '')],
                ['BMW map', this.get('bmwMap') === false ? 'off in the settings' : this.bmwMap.what], ['Speed limit', (this.sig && this.limit.get((f) => this.sig.up(f)) || 'none') + ' | ' + (this.limit.raw || 'no sign sent yet') + (this.limit.road !== null ? ' | map data ' + this.limit.road + ' ' + (this.limit.unit || '') : '')], ['Song cover', (this.cover ? this.cover.text : '') + ' | ' + Media.raw(this.metaIn).slice(0, 110)], ['Gear', (this.gearRaw || 'the car sends none: estimated') + (this.gearSel ? ' | ' + this.gearSel : '')], ['Signals', this.sig ? Object.keys(this.sig.st).filter((k) => this.sig.st[k] !== 'ok').join(', ') || 'all subscribed' : ''],
            ],
        };
    }
}
module.exports = { Engine };
