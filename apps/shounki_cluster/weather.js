'use strict';
/**
 * weather.js - where the car is and the weather there: now, the next hours, the next seven days. Node 8.
 *
 * The place is the car's own (navigation Positioning currentLocation). It leaves the car rounded to about a kilometre,
 * and only to the two services: open-meteo.com (the forecast, CC BY 4.0) and nominatim.openstreetmap.org (the town's
 * name, ODbL). Asked every 20 minutes, or when the car has moved some 10 km; without internet the last answer stays, with
 * its age. Off in the settings: nothing is asked.
 */
const fs = require('fs');
const path = require('path');
const Net = require('./net');
const EVERY_MS = 20 * 60000, MOVED_KM = 10, NAME_KM = 3, STALE_MS = 3 * 3600000;
const num = (v) => typeof v === 'number' && isFinite(v);
const km = (a, b) => { const k = Math.PI / 180, x = (b.lon - a.lon) * k * Math.cos((a.lat + b.lat) / 2 * k), y = (b.lat - a.lat) * k; return Math.sqrt(x * x + y * y) * 6371; };
/** WMO weather codes in words, and the picture for each. */
const CODES = [[[0], 'Clear', 'sun'], [[1], 'Mostly clear', 'part'], [[2], 'Slightly cloudy', 'part'], [[3], 'Cloudy', 'cloud'], [[45, 48], 'Fog', 'cloud'], [[51, 53, 55, 56, 57], 'Drizzle', 'rain'], [[61, 63, 80, 81], 'Rain', 'rain'], [[65, 82], 'Heavy rain', 'rain'], [[66, 67], 'Freezing rain', 'rain'], [[71, 73, 77, 85], 'Snow', 'snow'], [[75, 86], 'Heavy snow', 'snow'], [[95, 96, 99], 'Thunderstorm', 'rain']];
const word = (c) => (CODES.find((q) => q[0].indexOf(c) >= 0) || [0, 'Weather', 'cloud']);
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const round = (v) => (num(v) ? Math.round(v) : null);

/** latitude and longitude wherever the value has them. */
function place(v, depth) {
    if (!v || typeof v !== 'object' || (depth || 0) > 5) return null;
    if (v.coordinatesValid === false) return null;
    if (num(v.latitude) && num(v.longitude)) return Math.abs(v.latitude) <= 90 && Math.abs(v.longitude) <= 180 && (v.latitude !== 0 || v.longitude !== 0) ? { lat: v.latitude, lon: v.longitude } : null;
    for (const k of Object.keys(v)) { const p = place(v[k], (depth || 0) + 1); if (p) return p; }
    return null;
}
const query = (p) => '/v1/forecast?latitude=' + p.lat.toFixed(2) + '&longitude=' + p.lon.toFixed(2)
    + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,surface_pressure,is_day&hourly=temperature_2m,precipitation_probability,weather_code,is_day&forecast_hours=9'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=8&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&timeformat=unixtime';
/** Open-Meteo's answer -> what the pages show. */
function parse(j, at) {
    const c = j.current || {}, h = j.hourly || {}, d = j.daily || {}, z = num(j.utc_offset_seconds) ? j.utc_offset_seconds : 0, local = (s) => new Date((s + z) * 1000);
    if (!num(c.temperature_2m)) throw new Error('no temperature in the answer');
    const pic = (code, day) => { const p = word(code)[2]; return day === 0 && p === 'sun' ? 'moon' : p; };
    return {
        at, elev: num(j.elevation) ? j.elevation * 3.28084 : null, hpa: num(c.surface_pressure) ? c.surface_pressure : null, rh: num(c.relative_humidity_2m) ? c.relative_humidity_2m : null,
        now: { t: round(c.temperature_2m), feels: round(c.apparent_temperature), wind: round(c.wind_speed_10m), rh: round(c.relative_humidity_2m), text: word(c.weather_code)[1], pic: pic(c.weather_code, c.is_day) },
        hours: (h.time || []).slice(0, 8).map((s, k) => { const x = local(s).getUTCHours(); return { h: k ? (x % 12 || 12) + (x < 12 ? ' am' : ' pm') : 'Now', t: k ? round(h.temperature_2m[k]) : round(c.temperature_2m), rain: round((h.precipitation_probability || [])[k]), pic: pic(h.weather_code[k], (h.is_day || [])[k]) }; }),
        today: { hi: round((d.temperature_2m_max || [])[0]), lo: round((d.temperature_2m_min || [])[0]) },
        days: (d.time || []).slice(1, 8).map((s, k) => ({ d: DAYS[local(s).getUTCDay()], hi: round(d.temperature_2m_max[k + 1]), lo: round(d.temperature_2m_min[k + 1]), rain: round((d.precipitation_probability_max || [])[k + 1]), pic: word(d.weather_code[k + 1])[2] })),
    };
}
/** "Town, ST" from Nominatim's answer. */
function town(j) {
    const a = j && j.address || {}, n = a.city || a.town || a.village || a.hamlet || a.municipality || a.suburb || a.county || '', s = /^US-([A-Z]{2})$/.exec(a['ISO3166-2-lvl4'] || '');
    return n ? n + (s ? ', ' + s[1] : a.country ? ', ' + a.country : '') : '';
}

class Weather {
    constructor(o) {
        this.log = o.log; this.dir = o.dir || '.'; this.net = o.net || Net; this.file = path.join(this.dir, 'weather.json');
        this.pos = null; this.data = null; this.name = ''; this.nameAt = null; this.dataAt = null; this.busy = false; this.next = 0; this.fails = 0; this.state = 'waiting for the car\'s position'; this.n = 0;
        try { const j = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (j && j.data && j.data.now) { this.data = j.data; this.name = j.name || ''; this.pos = j.pos || null; this.dataAt = j.pos || null; this.nameAt = this.name ? j.pos : null; } } catch (e) { /* none yet */ }
    }
    /** The car's position, as the navigation sends it. */
    feed(v) { const p = place(v); if (p) { this.pos = p; this.live = true; } }
    /** Once in a while: asks when it is time to. */
    tick(on, wall) {
        if (!on) { this.state = 'off in the settings'; return; }
        const moved = this.pos && this.dataAt ? km(this.pos, this.dataAt) : 1e9;
        if (!this.pos || this.busy || wall < this.next || (this.data && moved < MOVED_KM && wall - this.data.at < EVERY_MS && wall >= this.data.at)) return;
        const p = { lat: Math.round(this.pos.lat * 100) / 100, lon: Math.round(this.pos.lon * 100) / 100 };
        this.busy = true;
        this.net.getJson('api.open-meteo.com', query(p), this.dir).then((j) => {
            this.data = parse(j, wall); this.dataAt = p; this.fails = 0; this.state = 'up to date'; this.n++;
            if (this.name && this.nameAt && km(p, this.nameAt) < NAME_KM) return null;
            return this.net.getJson('nominatim.openstreetmap.org', '/reverse?format=jsonv2&zoom=10&lat=' + p.lat.toFixed(2) + '&lon=' + p.lon.toFixed(2), this.dir).then((q) => { this.name = town(q); this.nameAt = p; }, (e) => { this.name = ''; this.log.info('weather: no place name: ' + (e && e.message)); });
        }).then(() => { fs.writeFile(this.file, JSON.stringify({ data: this.data, name: this.name, pos: this.dataAt }), () => {}); }, (e) => {
            this.fails++; this.state = this.net.online(this.dir) ? 'no answer: ' + (e && e.message) : 'no internet (MGU Store > Settings > Wi-Fi)'; this.next = wall + Math.min(15, Math.pow(2, this.fails - 1)) * 60000;
            if (this.fails === 1) this.log.info('weather: ' + this.state);
        }).then(() => { this.busy = false; });
    }
    /** { name, age (minutes), old, now, hours, days, today, elev, hpa, rh } or null. */
    get(wall) { return this.data ? Object.assign({ name: this.name || 'Current location', age: Math.max(0, Math.round((wall - this.data.at) / 60000)), old: wall - this.data.at > STALE_MS || wall < this.data.at }, this.data) : null; }
    /** What it says about the air here, only while it is fresh and near. */
    air(wall) { const d = this.data; return d && this.pos && this.dataAt && wall - d.at < 3600000 && wall >= d.at && km(this.pos, this.dataAt) < 5 ? { elev: d.elev, kPa: num(d.hpa) ? d.hpa / 10 : null, rh: d.rh } : {}; }
}
module.exports = { Weather, parse, town, place, km, query };
