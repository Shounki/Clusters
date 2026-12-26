'use strict';
/**
 * media.js - which song plays, from the head unit's own two readings of it. Pure, Node 8.
 *
 * playerMetadata has two lines, each named TITLE, ARTIST or ALBUM; with CarPlay the first can be the album's name.
 * mainMenuMetadata has the song in its first line ("Song" or "Artist - Song") and, often, the album in its third.
 */
const TYPES = { 1: 'ARTIST', 2: 'ALBUM', 3: 'TITLE' };
const text = (x) => String(x && typeof x === 'object' ? x.text || x.value || '' : x || '').trim();
const type = (x) => { const v = x && typeof x === 'object' ? (x.name === undefined ? x.value : x.name) : x; return TYPES[v] || String(v === undefined || v === null ? '' : v).toUpperCase(); };
/** The front screen's, not one of the back seats'. */
const front = (v) => !!v && typeof v === 'object' && (v.sink === undefined || v.sink === 0 || v.sink === 'FRONT' || (typeof v.sink === 'object' && !!v.sink && (v.sink.value === 0 || v.sink.name === 'FRONT')));

function playing(player, main) {
    const p = player || {}, m = main || {}, l = [[text(p.firstLineText), type(p.firstLineType)], [text(p.secondLineText), type(p.secondLineType)]].filter((x) => x[0]);
    if (!l.length) return { title: '', artist: '' };
    const of = (k) => (l.find((x) => x[1] === k) || [''])[0];
    let title = of('TITLE'), artist = of('ARTIST');
    if (!artist && title) artist = (l.find((x) => x[0] !== title && x[1] !== 'ALBUM') || [''])[0];
    const third = text(m.thirdLineText);
    let song = text(m.firstLineText);
    if (artist && song.indexOf(artist + ' - ') === 0) song = song.slice(artist.length + 3).trim();
    if (song === artist) song = '';
    // no line is the title, or the one said to be is the album: the menu's first line
    if (song && (!title || (third && title === third && song !== title))) title = song;
    if (!title) title = (l.find((x) => x[1] !== 'ARTIST') || l[0])[0];
    if (!artist) artist = (l.find((x) => x[0] !== title && x[1] !== 'ALBUM') || [''])[0];
    return { title, artist: artist === title ? '' : artist };
}
/** Both readings in a line, for the page. */
function raw(i) {
    const p = i.player || {}, m = i.main || {};
    return [text(p.firstLineText) + ' (' + type(p.firstLineType) + ')', text(p.secondLineText) + ' (' + type(p.secondLineType) + ')'].join(', ') + ' / ' + ['firstLineText', 'secondLineText', 'thirdLineText'].map((k) => text(m[k]) || '-').join(', ');
}
module.exports = { playing, front, raw };
