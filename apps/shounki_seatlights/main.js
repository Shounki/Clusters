'use strict';
/**
 * Seat Lights (iDrive 7) - one switch that keeps the lit seat badges on while the car is on.
 * The platform starts it with the car (app.json "autostart"); the work is in badge.js. An exit counts as a crash
 * on the car, so a failed start logs and stays idle.
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const { conditionOf } = require('./kit/car');
const { Badge } = require('./badge');

function start(bg) {
    const { settings, signals, log } = bg;
    const file = path.join(bg.dataDir, 'found.json');
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first time */ }
    const badge = new Badge({
        signals, log, saved,
        save: (o) => { try { fs.writeFileSync(file, JSON.stringify(o)); } catch (e) { log.warn('not saved: ' + e); } },
        status: (t) => { if (settings.get('status') !== t) settings.set('status', t); },
        detail: (t) => { if (settings.get('detail') !== t) settings.set('detail', t); },
        giveUp: () => settings.set('on', false),
    });
    settings.onChange((k, v) => { if (k === 'on' && v !== badge.on) badge.setOn(v); });
    if (settings.get('on')) badge.setOn(true);
    bg.app.on('shutdown', () => badge.stop());
    signals.watch('de.bmw.infotainment.vehicle.CDS', '1', { statusEngineSpeed2: (v) => {
        const r = v && v.actualValueRPMEngineCrankshaft;
        if (typeof r === 'number' && r !== 65535) badge.rpm = r * 0.25;
    } }, log, { pollMs: 2000 });
    signals.watch('de.bmw.infotainment.vehicle.Vehicle2', '1', { statusCarSpeed2: (v) => {
        const k = v && v.speedVehicleCentreOfGravity;
        if (typeof k === 'number' && k !== 65535) badge.kmh = k * 0.015625;
    } }, log, { pollMs: 2000 });
    signals.watch('de.bmw.infrastructure.VehicleCondition', '1', { VehicleCondition: (v) => {
        badge.condition = conditionOf(v && v.statusConditionVehicle);
    } }, log);
    badge.start().catch((e) => log.error('link: ' + e));
    return badge;
}

mgu.run({
    background(bg) {
        try { return start(bg); } catch (e) { bg.log.error('Seat Lights failed to start: ' + (e && e.stack || e)); return null; }
    },
    start() { /* the switch and the status line are the kit's settings list */ },
});
