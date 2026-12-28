'use strict';
/**
 * latin.js - Gurmukhi and Devanagari in Latin letters, for a lettering that has neither. Pure, Node 8.
 *
 * Unicode lays the two scripts out alike, letter for letter, 0x100 apart, so one table does for both. It is how people type
 * Punjabi and Hindi on a phone, near enough to sing along to; not a scholarly transliteration. A consonant carries a short a
 * unless a vowel sign or a virama follows, and drops it at the end of a word.
 */
const IND = { 0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ee', 0x09: 'u', 0x0a: 'oo', 0x0b: 'ri', 0x0d: 'e', 0x0f: 'e', 0x10: 'ai', 0x11: 'o', 0x13: 'o', 0x14: 'au', 0x72: '', 0x73: '', 0x74: 'ik onkar' };
const CON = { 0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'ng', 0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'n', 0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n', 0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n', 0x29: 'n', 0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm', 0x2f: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l', 0x33: 'l', 0x34: 'l', 0x35: 'v', 0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h', 0x58: 'k', 0x59: 'kh', 0x5a: 'g', 0x5b: 'z', 0x5c: 'r', 0x5d: 'rh', 0x5e: 'f', 0x5f: 'y' };
const SIGN = { 0x3e: 'aa', 0x3f: 'i', 0x40: 'ee', 0x41: 'u', 0x42: 'oo', 0x43: 'ri', 0x45: 'e', 0x47: 'e', 0x48: 'ai', 0x49: 'o', 0x4b: 'o', 0x4c: 'au' };
const NUKTA = { kh: 'kh', g: 'g', j: 'z', ph: 'f', s: 'sh', l: 'l', k: 'q', d: 'r', dh: 'rh' };
const INDIC = /[\u0900-\u097f\u0a00-\u0a7f]/;

function word(w) {
    const c = Array.from(w).map((x) => x.charCodeAt(0) & 0x7f), o = [];
    let twice = false;
    for (let k = 0; k < c.length; k++) {
        const x = c[k];
        if (CON[x] !== undefined) {
            let s = CON[x];
            if (c[k + 1] === 0x3c) { s = NUKTA[s] || s; k++; }
            if (twice) { s = s[0] + s; twice = false; }
            const n = c[k + 1];
            if (n === 0x4d) { o.push(s); k++; } else if (SIGN[n] !== undefined || k === c.length - 1) o.push(s); else o.push(s + 'a');
        } else if (IND[x] !== undefined) o.push(IND[x]);
        else if (SIGN[x] !== undefined) o.push(k === c.length - 1 && SIGN[x] === 'aa' ? 'a' : k === c.length - 1 && SIGN[x] === 'ee' ? 'i' : SIGN[x]);
        else if (x === 0x71) twice = true;                                          // addak: the next one doubled
        else if (x === 0x70 || x === 0x02 || x === 0x01) o.push('n');              // tippi, bindi
        else if (x >= 0x66 && x <= 0x6f) o.push(String(x - 0x66));
        else if (x === 0x64 || x === 0x65) o.push('.');
    }
    return o.join('');
}
/** s with every Gurmukhi and Devanagari word in Latin letters; anything else as it is. */
const latin = (s) => String(s).replace(/[\u0900-\u097f\u0a00-\u0a7f]+/g, word);
/** The part of the letters of s that this app's lettering can show as they are, 0..1. */
function readable(s) { const l = String(s).replace(/[\s0-9!-/:-@[-`{-~\u2010-\u2027]/g, ''); return l ? l.replace(/[^A-Za-z\u00c0-\u024f]/g, '').length / l.length : 1; }
/** Quotes, dashes and accents the lettering may lack, made plain. */
const plain = (s) => latin(s).replace(/[\u2018\u2019\u02bc]/g, '\'').replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/[\u200b-\u200f\ufeff]/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
module.exports = { latin, plain, readable, INDIC };
