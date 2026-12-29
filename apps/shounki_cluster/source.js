'use strict';
/**
 * source.js - whether the music comes over CarPlay or plain Bluetooth. Node 8. Only listens.
 * The sound comes later over one than over the other, so the lyrics keep a timing for each. The car's MediaPlayer has an
 * instance for each way in, and each says whether it plays (names and values: Paget96 Garage's apps, no code of them used).
 */
const IFACE = 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer';
const WAYS = { CarPlayMedia: 'carplay', ExternalDeviceBtA: 'bluetooth', ExternalDeviceBtB: 'bluetooth' };
const PLAYS = [1, 4, 5];
/** A play state, a number or its name: does it play? */
function plays(v) {
    const x = v && typeof v === 'object' ? (v.value !== undefined ? v.value : v.name !== undefined ? v.name : v.playerState !== undefined ? v.playerState : Object.keys(v).length === 1 ? v[Object.keys(v)[0]] : null) : v;
    return typeof x === 'number' ? PLAYS.indexOf(x) >= 0 : /(^|_)(PLAY|PLAYING|FAST_?FORWARD|FAST_?BACKWARD)$/i.test(String(x));
}
class Source {
    /** o: { source (bg.signals), log, wrap (the error guard) } */
    constructor(o) { this.src = o.source; this.log = o.log; this.wrap = o.wrap; this.on = {}; this.last = null; this.subs = []; this.stopped = false; }
    start() {
        // one after another: the native binding wants that
        return Object.keys(WAYS).reduce((p, id) => p.then(() => (this.stopped ? null : this.src.watch(IFACE, id, { playerState: this.wrap('play state', (v) => this.feed(id, v)) }, null))).then((s) => { if (s) this.subs.push(s); if (this.stopped) this.stop(); }, (e) => this.log.info('media source ' + id + ': ' + (e && e.message || e))), Promise.resolve());
    }
    stop() { this.stopped = true; this.subs.forEach((s) => { try { if (s.shutdown) s.shutdown(); } catch (e) { /* closing */ } }); this.subs = []; }
    /** The one that plays; when it stops, still the last one, so a pause changes nothing. */
    feed(id, v) {
        const p = plays(v), was = this.on[id]; this.on[id] = p;
        if (p && !was) this.last = id; else if (!p && this.last === id) { const other = Object.keys(this.on).find((k) => this.on[k]); if (other) this.last = other; }
    }
    /** 'carplay' | 'bluetooth' | null: not known. */
    get() { return this.last ? WAYS[this.last] : null; }
    text() { return (this.get() || 'not known') + ' | ' + (Object.keys(this.on).map((k) => k + ' ' + (this.on[k] ? 'plays' : 'rests')).join(', ') || 'nothing heard yet'); }
}
module.exports = { Source, plays };
