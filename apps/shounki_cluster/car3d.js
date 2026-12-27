'use strict';
/**
 * car3d.js - the M4 in 3D on the cluster's Trip page: one mesh layer of cluster-render, drawn by the cluster itself. Node 8.
 *
 *   want(view)     every tick: { rect, dim, turn } while the page shows it, null otherwise
 *   up()           false once it failed: view.js then lays the page out without a car
 *
 * It is an extra. It is made only when the page is first opened, a part a tick so that no frame waits for it, and an error
 * here takes away the car alone, never the theme (out.js _judge). After a lost connection it is made again the same way.
 * On opening the page it turns once from its side to its tail, only while the car stands still; driving, it just stands there.
 */
const zlib = require('zlib');
const S = require('./shaders');
const AGAIN = 4, AGAIN_MS = 20000, PART_MS = 120, TURN_MS = 2600, AWAY_MS = 20000, KEYS = 26, PIVOT = 1, FIRST = 2;
/** The camera: behind the car and a little above it. */
const DIST = 9.4, TILT = 8, FOV = 10.9;

/** One part's numbers as cluster-render takes them. */
function unpack(p, k) {
    const b = zlib.inflateSync(Buffer.from(p.z, 'base64')), v = p.v, g = { positions: new Float32Array(v * 3), normals: new Float32Array(v * 3), colors: new Float32Array(v * 4), indices: new Uint16Array(p.i) };
    let o = 0;
    for (let a = 0; a < 3; a++) for (let i = 0; i < v; i++, o += 2) g.positions[i * 3 + a] = b.readInt16LE(o) * k;
    for (let a = 0; a < 3; a++) for (let i = 0; i < v; i++, o++) g.normals[i * 3 + a] = b.readInt8(o) / 127;
    for (let a = 0; a < 4; a++) for (let i = 0; i < v; i++, o++) g.colors[i * 4 + a] = b[o] / 255;
    if (p.uv) { g.texcoords = new Float32Array(v * 2); for (let a = 0; a < 2; a++) for (let i = 0; i < v; i++, o += 2) g.texcoords[i * 2 + a] = b.readInt16LE(o) / 8191; }
    for (let i = 0; i < p.i; i++, o += 2) g.indices[i] = b.readUInt16LE(o);
    return g;
}
/** The turn: degrees and size over time. Seen from the side it is much longer, so it is smaller then. */
function turnKeys() {
    const r = [], s = [];
    for (let n = 0; n <= KEYS; n++) {
        const f = n / KEYS, e = 1 - Math.pow(1 - f, 3), a = -115 * (1 - e), q = a * Math.PI / 180, z = 1.9 / (1.9 * Math.abs(Math.cos(q)) + 3.6 * Math.abs(Math.sin(q))), t = Math.round(f * TURN_MS), k = Math.min(1, z * 1.02).toFixed(3);
        r.push(t + ':0,' + a.toFixed(2) + ',0'); s.push(t + ':' + [k, k, k].join(','));
    }
    return { rotate: r.join(' '), scale: s.join(' ') };
}
class Car3d {
    constructor(o) { this.log = o.log; this.now = o.now; this.failed = ''; this.tries = 0; this.failAt = 0; this.reset(); }
    reset() { this.ref = 0; this.tex = 0; this.next = 0; this.at = -1e12; this.vis = false; this.key = ''; this.dim = null; this.was = false; this.turned = false; this.away = null; }
    /** A refusal can pass (another app had the last free layer): asked again after a while, a few times. */
    up() { return !this.failed || (this.tries < AGAIN && this.now() - this.failAt > AGAIN_MS); }
    ready() { return !!this.ref && this.next >= this.count; }
    fail(why) { if (!this.failed) { this.failed = why || 'refused'; this.tries++; this.failAt = this.now(); this.log.warn('3D car: ' + this.failed + ': the Trip page goes on without it'); } }
    /** cr: the connection. name: tells out.js which refs are the car's. */
    want(cr, w, alive, name) {
        if (this.failed && w && this.up()) { try { if (this.ref) cr.drop(this.ref); if (this.tex) cr.drop(this.tex); } catch (e) { /* gone already */ } this.reset(); this.failed = ''; }
        if (this.failed || !w) {
            if (this.vis && this.ref) cr.set(this.ref, { visible: false });
            this.vis = false; this.was = false;
            // its 3 MB go back a while after its page is left: every app shares the same 16
            if (this.ref && !this.failed) { if (this.away === null) this.away = this.now(); else if (this.now() - this.away > AWAY_MS) { cr.drop(this.ref); if (this.tex) cr.drop(this.tex); this.reset(); } }
            return;
        }
        this.away = null;
        try { this._want(cr, w, alive, name); } catch (e) { this.fail(String(e && e.message || e)); if (this.ref) cr.set(this.ref, { visible: false }); this.vis = false; }
    }
    _want(cr, w, alive, name) {
        const now = this.now(), r = w.rect.map((v) => Math.round(v)), key = r.join();
        if (!this.ref) {
            if (!this.art) this.art = require('./art_m4');
            const T = TILT * Math.PI / 180;
            this.count = this.art.parts.length;
            this.ref = cr.mesh({ target: 'panel', klass: 'content', z: 12, x: r[0], y: r[1], w: r[2], h: r[3], visible: false, fov: FOV, near: 2, far: 20, cy: DIST * Math.sin(T), cz: DIST * Math.cos(T), crx: -TILT });
            name('car', this.ref); this.key = key;
            cr.part(this.ref, PIVOT, { node: true });
            return;
        }
        if (this.next < this.count) {
            if (now - this.at < PART_MS || cr.blocked) return;
            this.at = now;
            const p = this.art.parts[this.next], n = FIRST + this.next++, glass = p.name === 'glass', badge = p.name === 'badge';
            cr.part(this.ref, n, { vs: S.carVs(badge), fs: S.car(p.name), parent: PIVOT, depth: 1, cull: 'back', blend: 'alpha', depth_write: glass || badge ? 0 : 1 });
            cr.uniform(this.ref, 'u_alive', [1], { part: n }); cr.uniform(this.ref, 'u_dim', [w.dim], { part: n });
            if (alive) cr.link(this.ref, 'u_alive', alive, n);
            if (badge) {
                const t = this.art.tex;
                this.tex = cr.asset({ target: 'panel', format: 'rgba8', w: t.w, h: t.h, sampling: 'bilinear' }); name('car badge', this.tex);
                cr.pixels(this.tex, null, zlib.inflateSync(Buffer.from(t.z, 'base64')));
                cr.bind(this.ref, 'u_badge', this.tex, n);
            }
            if (!cr.geometry(this.ref, n, unpack(p, this.art.k))) throw new Error('part ' + n + ' was not taken');
            this.dim = w.dim;
            return;
        }
        if (key !== this.key) { this.key = key; cr.set(this.ref, { x: r[0], y: r[1], w: r[2], h: r[3] }); }
        if (w.dim !== this.dim) { this.dim = w.dim; for (let n = 0; n < this.count; n++) cr.uniform(this.ref, 'u_dim', [w.dim], { part: FIRST + n }); }
        if (!this.was) {
            this.was = true;
            if (w.turn) {
                const k = this.keys || (this.keys = turnKeys());
                this.a1 = cr.animate(this.ref, { part: PIVOT, property: 'rotate', anim: this.a1 || undefined, keys: k.rotate });
                this.a2 = cr.animate(this.ref, { part: PIVOT, property: 'scale', anim: this.a2 || undefined, keys: k.scale });
                this.turnAt = now;
            }
        }
        // the turn over, or the car driving off: it stands
        if (this.a1 && (!w.turn || now - this.turnAt > TURN_MS + 300)) { cr.stop(this.ref, this.a1); cr.stop(this.ref, this.a2); this.a1 = this.a2 = 0; }
        if (!this.vis) { this.vis = true; cr.set(this.ref, { visible: true }); }
    }
}
module.exports = { Car3d, unpack, turnKeys, CAMERA: { DIST, TILT, FOV }, PIVOT, FIRST };
