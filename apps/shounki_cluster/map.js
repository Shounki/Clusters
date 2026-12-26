'use strict';
/**
 * map.js - the phone's map (robertnisipeanu's Maps on cluster) inside the theme. Node 8.
 *
 * cluster-render moves the map into the theme's window while the theme asks for it (PROTOCOL.md "Hosting from layers"),
 * drawn under the theme's own layers. Maps on cluster says in its status file whether the map is there; the window opens
 * only then. Nothing is sent to Maps on cluster. After bimmer-lab/apps' waze.js (MIT).
 */
const fs = require('fs');
const STATUS = process.env.SHOUNKI_MAP_STATUS || '/run/waze-on-cluster/status.json', STALE_MS = 10000, GRACE_MS = 3000;

class PhoneMap {
    constructor(now) { this.now = now; this.st = null; this.hostState = ''; this.timer = null; this.lastUp = null; }
    start() { this.timer = setInterval(() => this._poll(), 1000); if (this.timer.unref) this.timer.unref(); this._poll(); }
    stop() { clearInterval(this.timer); }
    _poll() {
        fs.stat(STATUS, (e, st) => {
            if (e || Date.now() - st.mtime.getTime() > STALE_MS) { this.st = null; return; }
            fs.readFile(STATUS, 'utf8', (e2, txt) => { try { const j = JSON.parse(txt); this.st = { state: String(j.state || ''), hosted: j.hosted === 1, hud: j.hud === 1 && String(j.hud_state || '') === 'showing' }; } catch (x) { this.st = null; } });
        });
    }
    /** Whether the map is in the theme's window now. */
    up() {
        const s = this.st;
        if (!s || s.state !== 'showing' || this.hostState !== 'live') { this.lastUp = null; return false; }
        if (s.hosted) { this.lastUp = this.now(); return true; }
        return this.lastUp !== null && this.now() - this.lastUp < GRACE_MS;
    }
    /** Whether the phone's map is on the head-up display too. */
    onHud() { return !!(this.st && this.st.hud); }
    text() {
        if (!this.st) return 'Maps on cluster is not running';
        if (this.st.state === 'off') return 'Turned off in the Maps on cluster app';
        return this.up() ? 'Showing in the theme' : this.st.state === 'showing' ? 'Moving the map in' : 'Waiting for the phone\'s map';
    }
}
module.exports = { PhoneMap };
