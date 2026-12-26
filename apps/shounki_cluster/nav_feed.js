'use strict';
/**
 * nav_feed.js - the next turn and the lanes of the phone's (Apple Maps over CarPlay) or BMW's route, read only. Node 8.
 *
 * The same sources and the same request as Redline's navlog.js (cauliflowermossgrape/idrive7-apps, MIT), without its log
 * file; what they mean is decided by Redline's own Tracker (rl_nav.js, unchanged). Nothing about a route is written down.
 */
const Nav = require('./rl_nav');
const SOURCES = [
    ['guidance', 'de.bmw.infotainment.navigation.guiding.Guidance', 'Main_Instance', ['guidanceState', 'guidingProvider', 'conclusiveDart', 'currentLaneGuiding']],
    ['phone', 'de.bmw.infotainment.navigation.projectedmodeguiding.ProjectedModeGuiding', 'Main_Instance', ['currentLaneGuiding']],
    ['carplay', 'de.bmw.infotainment.a4a.carplay.CarPlayManager', 'CarPlayManagerInst1', ['projectedGuidanceActive']],
    ['androidauto', 'de.bmw.infotainment.sdi.aap.androidautoprojectedmanager.AndroidAutoProjectedManager', 'AndroidAutoProjectedManagerInst1', ['projectedGuidanceActive']],
];
const EVENTS = ['de.bmw.infotainment.navigation.guiding.GuidanceEventList', 'Main_Instance', 'queryContent'];
const QUERY_MS = 1000, AGAIN_MS = 30000, BACKOFF_MS = 2000;
const query = () => ({ viewConfigs: [{
    viewport: { startPoint: { anchorPoint: { standardReferencePoint: 'CCP' }, offsets: [] }, maxElementCount: 6, endPoints: [],
        includedTypes: ['INCLUDE_ACTIVE_MANEUVERS', 'INCLUDE_LANE_GUIDINGS', 'INCLUDE_ALONG_MAIN_ROAD', 'INCLUDE_DESTINATIONS'] },
    options: [], minimumUpdateIntervalMs: 1000, segmentItemRasterLength: 100 }] });

class NavFeed {
    constructor(signals, log, guard) { this.src = signals; this.log = log; this.guard = guard; this.t = Nav.Tracker(); this.subs = []; this.proxy = null; this.failAt = -1e12; this.fails = 0; this.busy = false; this.state = 'no route'; }
    start() {
        SOURCES.forEach((s) => {
            const h = {};
            s[3].forEach((f) => { h[f] = this.guard('nav ' + f, (v) => this.t.field(s[0], f, v, Nav.mono())); });
            Promise.resolve().then(() => this.src.watch(s[1], s[2], h, null)).then((r) => {
                if (this.stopped) { this._close(r); return; }
                if (r && r.error) return;
                this.subs.push(r);
                let was = r.available;
                const w = setInterval(this.guard('nav there', () => { if (r.available !== was) { was = r.available; this.t.field(s[0], 'available', was, Nav.mono()); } }), 2000);
                if (w.unref) w.unref();
                r.aliveTimer = w;
            }).catch(() => { /* this car has none: no directions from it */ });
        });
        this.timer = setInterval(this.guard('nav ask', () => this._ask()), QUERY_MS);
        if (this.timer.unref) this.timer.unref();
    }
    _close(r) { try { clearInterval(r.aliveTimer); if (r.shutdown) r.shutdown(); } catch (e) { /* closing */ } }
    /** CarPlay's turns come only when asked for: once a second while a route runs. */
    _ask() {
        const now = Nav.mono();
        if (this.busy || !this.t.routing() || !this.src.proxy || !this.src.call || now - this.failAt < (this.proxy ? this.fails > 1 ? BACKOFF_MS : 0 : AGAIN_MS)) return;
        this.busy = true;
        const at = now;
        Promise.resolve(this.proxy || this.src.proxy(EVENTS[0], EVENTS[1])).then((p) => { this.proxy = p; return this.src.call(p, EVENTS[2], query(), 900); })
            .then((r) => { this.fails = 0; this.failAt = -1e12; this.t.events(r, Nav.mono(), at); }, (e) => {
                this.failAt = Nav.mono(); this.t.failed(e && e.message);
                if (++this.fails >= 5) { this.proxy = null; this.fails = 0; }
            }).catch(() => { /* an odd answer: no turn from it */ }).then(() => { this.busy = false; });
    }
    /** { show: the turn or null, giveWay, routing, metres }: giveWay: a BMW route whose turns cannot be read, BMW's own card is better. */
    get() {
        const v = this.t.view('route', Nav.mono()), r = this.t.routing();
        this.state = !r ? 'no route' : v.giveWay ? 'BMW\'s own directions' : v.show ? v.show.kind + (v.show.dist ? ' in ' + v.show.dist + ' ' + v.show.unit : '') : 'route, no turn yet';
        return { show: v.show, giveWay: !!v.giveWay, routing: r, metres: v.show ? Nav.metres(v.show) : null };
    }
    stop() { this.stopped = true; clearInterval(this.timer); this.subs.forEach((r) => this._close(r)); this.subs = []; }
}
module.exports = { NavFeed };
