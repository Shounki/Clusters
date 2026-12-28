'use strict';
/**
 * Amber Lights - the front amber LEDs on while the car is PARKED, for photos and shows. The work is in amber.js.
 * It never starts by itself and is always off when the app starts. An exit counts as a crash on the car, so a failed
 * start logs and stays idle.
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const { Amber } = require('./amber');
const word = (x) => String(x && typeof x === 'object' ? (x.name === undefined ? x.value : x.name) : x);

/** A turn signal or the hazards in use, by the car's own name or number for it; the lock and alarm flashes are neither. */
const ON = [1, 6, 7, 8, 9, 10, 12, 13, 16, 18, 19, 20, 21, 22, 23, 24, 25];
const inUse = (w) => (/^\d+$/.test(w) ? ON.indexOf(Number(w)) >= 0 : !/AUS$|^BLINKEN$|KEINE|ANKUEND|QUITT|DWA|REVERS|UEBERFALL/.test(w) && /WARN|CRASH|DAUER|TIPP|LINKS|RECHTS|BEIDSEIT/.test(w));

function start(bg) {
    const { settings, signals, log } = bg, file = path.join(bg.dataDir, 'found.json');
    let saved = {}; try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first time */ }
    const put = (k, v) => { if (settings.get(k) !== v) settings.set(k, v); };
    const a = new Amber({ signals, log, saved, status: (t) => put('status', t), detail: (t) => put('detail', t),
        save: (o) => { try { fs.writeFileSync(file, JSON.stringify(o)); } catch (e) { log.warn('not saved: ' + e); } }, over: (w) => { if (a.want !== w) put(w, false); } });
    a.white = settings.get('white') !== false;
    put('on', false); put('learn', false); put('status', 'Off');
    settings.onChange((k, v) => {
        if (k === 'white') a.white = v === true;
        if (k !== 'on' && k !== 'learn') return;
        if (v) { put(k === 'on' ? 'learn' : 'on', false); a.go(k); } else if (a.want === k) a.go(null);
    });
    signals.watch('de.bmw.infotainment.vehicle.Vehicle2', '1', { statusCarSpeed2: (v) => { const k = v && v.speedVehicleCentreOfGravity; if (typeof k === 'number' && k !== 65535) { a.kmh = k * 0.015625; a.kmhAt = Date.now(); } } }, log, { pollMs: 1000 });
    signals.watch('de.bmw.infotainment.vehicle.CDS', '1', { statusHandBrake: (v) => { const w = word(v && v.statusContactHandBrake); a.brake = w === '2' || /ANGEZOGEN/.test(w) ? true : w === '1' || /GELOEST/.test(w) ? false : null; } }, log, { pollMs: 2000 });
    signals.watch('de.bmw.body.Light', '1', { StatusFunctionsIndicators: (v) => { const w = word(v && v.activeFunctionIndicateDirection); a.blink = inUse(w); log.info('indicators: ' + w + ' -> ' + a.blink); } }, log);
    bg.app.on('shutdown', () => a.stop());
    a.init().catch((e) => log.error('link: ' + e));
    return a;
}
module.exports = { inUse };
mgu.run({
    background(bg) { try { return start(bg); } catch (e) { bg.log.error('Amber Lights failed to start: ' + (e && e.stack || e)); return null; } },
    start() { /* the switches and the status lines are the kit's settings list */ },
});
