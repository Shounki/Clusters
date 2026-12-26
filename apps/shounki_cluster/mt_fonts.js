'use strict';
/** mt_fonts.js - the distance-field faces. The cluster's: blk (blocky digits, size = their height), fat (the same, thicker), bar (Barlow Condensed and
 * the icons); the head-up display's: num (Michroma), big (its large digits, bolder), lbl (Inter). After markwwd/BMW-Apps (MIT). Node 8. */
const zlib = require('zlib');
const num = require('./mt_font_num'), lbl = require('./mt_font_lbl'), big = require('./mt_font_big'), blk = require('./mt_font_blk'), fat = require('./mt_font_fat'), bar = require('./mt_font_bar');
function prepare(f) {
    let px = null;
    f.pixels = () => px || (px = ['blk', 'fat', 'bar'].indexOf(f.name) >= 0 ? zlib.inflateSync(Buffer.from(f.data, 'base64')) : Buffer.from(f.data, 'base64'));
    // cluster-render takes whole atlas pixels only
    Object.keys(f.glyphs).forEach((c) => { f.glyphs[c] = f.glyphs[c].map((v) => Math.round(v)); });
    // empty glyphs of 1, 2, 4 .. 256 px, for gap(), where the face brings none of its own
    for (let k = 0; k < 9; k++) if (!f.glyphs[0xF000 + k]) f.glyphs[0xF000 + k] = [0, 0, 0, 0, 0, 0, 1 << k];
    f.kern = {};
    Object.keys(f.kerning || {}).forEach((k) => { const v = Math.round(f.kerning[k]); if (v) f.kern[k] = v; });
    return f;
}
[num, lbl, big, blk, fat, bar].forEach(prepare);
const codes = (s) => { const o = []; for (const ch of String(s)) o.push(ch.codePointAt(0)); return o; };
/** Width in px at font size fs. */
function width(face, str, fs) {
    const cs = codes(str), k = fs / face.size;
    let w = 0;
    cs.forEach((c, i) => { const g = face.glyphs[c] || face.glyphs[32]; w += g[6] + (i + 1 < cs.length ? face.kern[c + ',' + cs[i + 1]] || 0 : 0); });
    return w * k;
}
/** The text in letters the face has (accents it lacks dropped, the rest a space), cut to w px with an ellipsis. */
function fit(face, str, fs, w) {
    let s = '';
    for (const ch of String(str)) {
        let c = ch;
        if (!face.glyphs[c.codePointAt(0)]) { c = ch.normalize('NFD').charAt(0); if (!face.glyphs[c.codePointAt(0)]) c = ' '; }
        s += c;
    }
    s = s.replace(/\s+/g, ' ').trim();
    if (!w || width(face, s, fs) <= w) return s;
    while (s.length > 1 && width(face, s + '\u2026', fs) > w) s = s.slice(0, -1);
    return s.trim() + '\u2026';
}
const glyphTable = (f) => Object.keys(f.glyphs).map((c) => c + ':' + f.glyphs[c].slice(0, 7).join(',')).join(' ');
const kerningTable = (f) => Object.keys(f.kern).map((k) => k + ':' + f.kern[k]).join(' ');
/** A gap of w atlas pixels, from the faces' empty glyphs of 1, 2, 4 .. 256: several words fit in one text layer. */
function gap(w) { let s = '', n = Math.max(0, Math.round(w)); for (let k = 8; k >= 0; k--) while (n >= 1 << k) { s += String.fromCharCode(0xF000 + k); n -= 1 << k; } return s; }
/** The same letters with a dark edge's width around them (where the face has them). */
const wideOf = (s) => String(s).split('').map((c) => (c === ' ' ? c : String.fromCharCode(c.charCodeAt(0) + (c.charCodeAt(0) >= 0xE200 ? 0x100 : 0xE000)))).join('');
const ICON = {}; ['turbo', 'cool', 'engine', 'damper', 'wheel', 'brake', 'dsc', 'air', 'flag', 'oil', 'pump'].forEach((k, n) => { ICON[k] = String.fromCharCode(0xE200 + n); });
module.exports = { num, lbl, big, blk, fat, bar, width, fit, gap, wideOf, ICON, glyphTable, kerningTable };
