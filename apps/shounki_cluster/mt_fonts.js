'use strict';
/** mt_fonts.js - the distance-field faces: num (Michroma), big (its large digits, bolder), lbl (Inter). After markwwd/BMW-Apps (MIT). Node 8. */
const num = require('./mt_font_num'), lbl = require('./mt_font_lbl'), big = require('./mt_font_big');
function prepare(f) {
    let px = null;
    f.pixels = () => px || (px = Buffer.from(f.data, 'base64'));
    // cluster-render takes whole atlas pixels only
    Object.keys(f.glyphs).forEach((c) => { f.glyphs[c] = f.glyphs[c].map((v) => Math.round(v)); });
    f.kern = {};
    Object.keys(f.kerning || {}).forEach((k) => { const v = Math.round(f.kerning[k]); if (v) f.kern[k] = v; });
    return f;
}
prepare(num); prepare(lbl); prepare(big);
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
module.exports = { num, lbl, big, width, fit, glyphTable, kerningTable };
