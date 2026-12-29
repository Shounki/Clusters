'use strict';
/**
 * lyrics.js - the words of the song that plays, line by line in time. Node 8.
 *
 * The song and where it is come from the head unit itself (HmiMediaState), so Apple Music and anything else over CarPlay
 * works without an account. The words come from LRCLIB (lrclib.net), a free database people write: its title, artist and
 * length are all that is sent, once for each song, and only while the Media tile or page or the Lyrics page is on screen. They are kept in memory, never stored.
 * Where a song is found both in its own script and in Latin letters, the Latin one is taken, as the lettering has no other.
 */
const Net = require('./net');
const { plain, readable } = require('./latin');
const HOST = 'lrclib.net', KEEP = 20, NEAR_S = 4, RUN_MS = 1600, SETTLE_MS = 700, RETRY_MS = 20000;
const num = (v) => typeof v === 'number' && isFinite(v);
/** A line with its first letter large, behind a quote or bracket too. */
const upper = (s) => s.replace(/^([^A-Za-z\u00c0-\u024f0-9]*)([a-z\u00e0-\u00fe])/, (m, a, b) => a + b.toUpperCase());

/** "[mm:ss.xx] words" lines -> [{ t (s), s }], in order; an empty s is a rest. */
function parse(text) {
    const o = []; let off = 0;
    String(text || '').split(/\r?\n/).forEach((l) => {
        const m = /^\[offset:\s*([+-]?\d+)\]/i.exec(l); if (m) { off = Number(m[1]) / 1000; return; }
        const at = []; let r = l, q;
        while ((q = /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/.exec(r))) { at.push(Number(q[1]) * 60 + Number(q[2]) + (q[3] ? Number('0.' + q[3]) : 0)); r = r.slice(q[0].length); }
        if (at.length) { const s = upper(plain(r.replace(/<\d+:\d+(?:\.\d+)?>/g, ''))); at.forEach((t) => o.push({ t: Math.max(0, t - off), s })); }
    });
    return o.sort((a, b) => a.t - b.t);
}
/** The title without what a shop adds to it: (feat. ...), [Remastered], - Single. */
const bare = (s) => String(s || '').replace(/\s*[([](?:feat|ft|with|from|prod|remaster|deluxe|explicit|official|bonus)[^)\]]*[)\]]/gi, '').replace(/\s+-\s+(?:single|ep|remaster(?:ed)?.*|from .*)$/i, '').trim();
const first = (s) => String(s || '').split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\sx\s)\s*/i)[0].trim();
const same = (s) => plain(bare(s)).toLowerCase().replace(/[^a-z0-9]+/g, '');

/** The best of LRCLIB's answers for this song, or null. */
function choose(list, song) {
    const want = same(song.title), by = same(first(song.artist)), rows = (Array.isArray(list) ? list : []).filter((r) => r && (r.syncedLyrics || r.plainLyrics || r.instrumental)).map((r) => {
        const d = song.total > 0 && num(r.duration) ? Math.abs(r.duration - song.total) : NEAR_S, t = same(r.trackName || r.name), a = same(r.artistName);
        const named = t === want || (want.length > 3 && (t.indexOf(want) === 0 || want.indexOf(t) === 0) && t.length > 3), sung = !by || !a || a.indexOf(by) >= 0 || by.indexOf(a) >= 0;
        return { r, d, ok: named && sung, near: d <= NEAR_S, score: (r.syncedLyrics ? 10 : 0) + 4 * readable(r.syncedLyrics || r.plainLyrics || '') + (t === want ? 2 : 0) - Math.min(4, d) };
    }).filter((x) => x.ok && x.near);
    rows.sort((a, b) => b.score - a.score);
    return rows.length ? rows[0].r : null;
}

class Lyrics {
    constructor(o) { this.log = o.log; this.dir = o.dir || '.'; this.net = o.net || Net; this.now = o.now; this.kept = new Map(); this.song = null; this.key = ''; this.since = 0; this.at = 0; this.e = 0; this.busy = ''; this.askedAt = -1e12; this.state = 'idle'; }
    /** The song now; m = { title, artist, total } or null. */
    track(m) {
        const key = m && m.title ? m.title + '\n' + (m.artist || '') : '';
        if (key !== this.key) { this.key = key; this.since = this.now(); this.e = 0; this.at = this.now(); this.moved = false; }
        this.song = key ? { title: m.title, artist: m.artist || '', total: m.total || 0 } : null;
    }
    /** The car's own reading of where the song is, seconds. Only a change of it says when it was true. */
    progress(e) { if (!num(e)) return; if (e !== this.e || !this.moved) { this.moved = this.moved || e !== this.e; this.e = e; this.at = this.now(); } }
    /** Where the song is now. It runs on between two readings, and stands when none comes: paused. */
    position() { return this.e + Math.min(RUN_MS, Math.max(0, this.now() - this.at)) / 1000; }
    /** A line to listen for, to set the timing by ear: the first one that comes late enough to be ready for it. */
    cue() { const k = this.song && this.kept.get(this.key), p = this.position(); return k && k.kind === 'synced' ? Object.assign({ key: this.key }, k.lines.find((l) => l.s && l.t >= p + 4)) : null; }
    /** The offset that puts line q at this moment, in half seconds; a finger is a quarter second late. Null: not this song. */
    heard(q) { return q && q.s && q.key === this.key ? Math.round((q.t - this.position() + 0.25) * 2) / 2 : null; }
    /** Called while the page is open. Asks for the words once the title has settled. */
    want() {
        const s = this.song, key = this.key, now = this.now(), k = this.kept.get(key);
        if (!s || this.busy || now - this.since < SETTLE_MS || (k && (k.kind !== 'error' || now - k.at < RETRY_MS))) return;
        // the length comes with the first reading of the position: without it, a live version could be taken for the song
        if (!(s.total > 0) && now - this.since < 4000) return;
        this.busy = key;
        const keep = (v) => { this.kept.delete(key); this.kept.set(key, Object.assign({ at: this.now() }, v)); while (this.kept.size > KEEP) this.kept.delete(this.kept.keys().next().value); };
        this._ask(s).then((r) => {
            const l = r ? parse(r.syncedLyrics) : [];
            if (!r) keep({ kind: 'none' }); else if (l.some((q) => q.s)) keep({ kind: 'synced', lines: l }); else if (r.instrumental) keep({ kind: 'instrumental' });
            else { const p = String(r.plainLyrics || '').split(/\r?\n/).map((q) => upper(plain(q))).filter(Boolean); keep(p.length ? { kind: 'plain', lines: p.map((s2) => ({ t: 0, s: s2 })) } : { kind: 'none' }); }
        }, (e) => { keep({ kind: 'error', why: this.net.online(this.dir) ? 'LRCLIB did not answer' : 'No internet: MGU Store > Settings > Wi-Fi' }); this.log.info('lyrics: ' + (e && e.message)); }).then(() => { this.busy = ''; });
    }
    async _ask(s) {
        const q = (o) => Object.keys(o).filter((k) => o[k]).map((k) => k + '=' + encodeURIComponent(o[k])).join('&'), t = bare(s.title) || s.title, a = first(s.artist);
        let hit = choose(await this.net.getJson(HOST, '/api/search?' + q({ track_name: t, artist_name: a }), this.dir), s);
        if (!hit) hit = choose(await this.net.getJson(HOST, '/api/search?' + q({ q: t + ' ' + a }), this.dir), s);
        return hit;
    }
    /** { kind: 'idle' | 'wait' | 'synced' | 'plain' | 'instrumental' | 'none' | 'error', lines, n (the line sung, -1 before the first), why }. */
    get(offset) {
        if (!this.song) return { kind: 'idle' };
        const k = this.kept.get(this.key);
        if (!k) return { kind: 'wait' };
        if (k.kind !== 'synced') return k;
        const p = this.position() + (offset || 0); let n = -1;
        while (n + 1 < k.lines.length && k.lines[n + 1].t <= p) n++;
        return { kind: 'synced', lines: k.lines, n };
    }
}
module.exports = { Lyrics, upper, parse, choose, bare, first };
