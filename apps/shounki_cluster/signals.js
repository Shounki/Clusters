'use strict';
/**
 * signals.js - the car's signals this app listens to; only the speaker sound is ever set, by a tap. Node 8. Every entry must match app.json "signals".
 * The interfaces, scalings and which need asking are the community's (kit, M Track, bimmer-lab, Cockpit+; see NOTICE).
 */
const { mono } = require('./mt_clock');
const I = {
    V2: 'de.bmw.infotainment.vehicle.Vehicle2', CDS: 'de.bmw.infotainment.vehicle.CDS', CDS2: 'de.bmw.infotainment.vehicle.CDS2', VI: 'de.bmw.infrastructure.VehicleInformation',
    MD: 'de.bmw.infotainment.misc.MDrive', CC: 'de.bmw.infotainment.checkcontrol.CheckControlMaster', KI2: 'de.bmw.infotainment.KombiInterface_2', KIF: 'de.bmw.infotainment.KombiIF',
    ENV: 'de.bmw.infrastructure.EnvironmentalInformation', LIGHT: 'de.bmw.body.Light', VEH: 'de.bmw.infotainment.vehicle.Vehicle', TPMS: 'de.bmw.infotainment.vehicle.TPMS',
    FES: 'de.bmw.infotainment.drivingexcitement.FES', DOORS: 'de.bmw.body.DoorsWindowsRoofMirrors', COND: 'de.bmw.infrastructure.VehicleCondition', MEDIA: 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState',
    SIGN: 'de.bmw.dass.driverassistanceapplications.TrafficSignDisplayControl', ROAD: 'de.bmw.infotainment.navigation.externalize.adasng.CCP',
    STAB: 'de.bmw.chassis.VehicleStabilizationManagement', POS: 'de.bmw.infotainment.navigation.positioning.Positioning',
    HEAT: 'de.bmw.body.steeringwheelcomfort.SteeringWheelClimate', CLIMA: 'de.bmw.infotainment.climate.climatemaster.ClimateMaster',
    VSG: 'de.bmw.infotainment.vehicle.VSGSwitch',
    AUDIO: 'org.genivi.am.commandinterface.CommandControl',
    RESET: 'de.bmw.infotainment.resetlogic.ResetLogic',
    WHEEL: 'de.bmw.infotainment.controlelements.SteeringWheelPushButton',
    SHOWN: 'de.bmw.infotainment.displaydataserver.DisplayDataServer', SEEN: 'de.bmw.dass.TrafficSignRecognition',
};
const SUBS = [
    [I.V2, '1', ['statusCarSpeed2', 'statusOilDipstick2']], [I.CDS, '1', ['statusEngineSpeed2', 'statusEngineTemperature', 'statusBattery2']], [I.VI, '1', ['statusGearboxDrive', 'DataPowerTrain2']],
    [I.MD, '1', ['controlDisplayMSystems']], [I.CC, '1', ['basicList']], [I.KI2, '1', ['newCCMessage', 'cbsDataSBA']],
    [I.KIF, '1', ['statusRangeTankStatus', 'statusBordcomputerAverage', 'statusBordcomputerTravelData', 'statusShowTimeDate', 'statusKombiSelection']],
    [I.ENV, '1', ['ExteriorTemperature']], [I.LIGHT, '1', ['IndicatorSteeringColumn']], [I.VEH, '1', ['statusDayNightChangeOver']],
    [I.CDS2, '1', ['statusLongitudinalAccelerationMassCenter', 'statusLateralAccelerationMassCenter']],
    [I.TPMS, '1', ['statusTyrePressure', 'statusTyreTemperature', 'statusTargetTyrePressure']], [I.DOORS, '1', ['CentralLockingSystemAndPanelStatus']], [I.COND, '1', ['VehicleCondition']],
    [I.FES, '1', ['statusActualValueTorque2', 'statusDSCSwitchHMI']], [I.STAB, '1', ['StabilizationManagement']], [I.POS, 'Main_Instance', ['currentLocation']],
    [I.SIGN, '1', ['displaySpeedLimitAndNoPassingRestriction']], [I.ROAD, 'Main_Instance', ['effectiveSpeedLimit', 'speedLimitUnit']],
    [I.RESET, '1', ['averageConsumption']], [I.HEAT, '1', ['heatingState']], [I.CLIMA, '1', ['statusSteeringWheelHeating']], [I.VSG, '1', []],
    [I.AUDIO, '1', ['mainSinkSoundPropertyChanged', 'sinkMuteStateChanged', 'volumeChanged']],
    [I.WHEEL, '1', ['statusSpecialFunctionButton', 'statusRotarySteps', 'statusRotaryPress']],
    [I.SHOWN, '1', ['functionalLibraryData']], [I.SEEN, '1', ['TrafficSignRecognition']],
    [I.MEDIA, 'HMI_CID', ['playerMetadata', 'mainMenuMetadata', 'trackProgress']],
];
const POLL = { speed: [I.V2, 'statusCarSpeed2'], rpm: [I.CDS, 'statusEngineSpeed2'], torque: [I.FES, 'statusActualValueTorque2'], tyreP: [I.TPMS, 'statusTyrePressure'], tyreT: [I.TPMS, 'statusTyreTemperature'], tyreGoal: [I.TPMS, 'statusTargetTyrePressure'], heat: [I.HEAT, 'heatingState'], clima: [I.CLIMA, 'statusSteeringWheelHeating'] };
/** The values of the car's own list (PersonalisationASD, read in an M4 of 2021). */
const SOUNDS = { off: 'ASD_DEAKTIVIERT', 1: 'GRUNDSOUND_1', 2: 'GRUNDSOUND_2', 3: 'GRUNDSOUND_3', 4: 'GRUNDSOUND_4' };
const RETRY_MS = 15000, READ_MS = 2000, BACKOFF_MS = 2000;

class Signals {
    constructor(o) { this.src = o.source; this.log = o.log; this.guard = o.guard; this.on = o.onSignal; this.now = o.now || mono; this.subs = {}; this.st = {}; this.at = {}; this.fly = {}; this.fail = {}; this.stopped = false; }
    start() { return this._go(SUBS); }
    /** One after another: the native binding wants that. What fails is tried again later. */
    async _go(list) {
        const failed = [];
        for (let i = 0; i < list.length && !this.stopped; i++) {
            const s = list[i], h = {}, name = s[0].split('.').pop();
            s[2].forEach((f) => { h[f] = this.guard('signal ' + f, (v) => { Object.keys(POLL).forEach((k) => { if (POLL[k][1] === f) this.fail[k] = null; }); this.on(f, v); }); });
            let sub = null, err = '';
            try { sub = await this.src.watch(s[0], s[1], h, this.st[name] ? null : this.log); err = sub && sub.error ? String(sub.error) : ''; } catch (e) { err = String(e && e.message || e); }
            if (this.stopped) { this._close(sub); return; }
            this.at[name] = this.now();
            if (err) { this._close(sub); failed.push(s); this.st[name] = 'error: ' + err; } else { this.subs[s[0]] = sub; this.st[name] = 'ok'; }
        }
        if (failed.length && !this.stopped) { this.again = setTimeout(this.guard('signals again', () => this._go(failed)), RETRY_MS); if (this.again.unref) this.again.unref(); }
    }
    _close(s) { try { if (s && s.shutdown) s.shutdown(); } catch (e) { /* closing */ } }
    /** Asks for a value now, one request at a time, backing off when the car does not answer. */
    poll(key) {
        const p = POLL[key], sub = this.subs[p[0]], now = this.now(), f = this.fail[key];
        if (!sub || !sub.proxy || typeof sub.proxy.getValue !== 'function') return;
        if ((this.fly[key] && now - this.fly[key].at < READ_MS) || (f && f.n >= 3 && now - f.at < BACKOFF_MS)) return;
        const me = this.fly[key] = { at: now }, mine = () => { const y = this.fly[key] === me; if (y) this.fly[key] = null; return y; };
        const bad = () => { if (mine()) this.fail[key] = { n: ((this.fail[key] || {}).n || 0) + 1, at: this.now() }; };
        let r;
        try { r = sub.proxy.getValue(p[1], 500); } catch (e) { bad(); return; }
        Promise.resolve(r).then(this.guard('poll ' + key, (v) => { if (mine()) { this.fail[key] = null; this.on(p[1], v); } }), bad);
    }
    /** BMW's engine sound through the speakers: asks the car for one of SOUNDS. A promise of the words to show. */
    sound(k) {
        const v = SOUNDS[k], s = this.subs[I.VSG];
        if (!v || !this.src.set) return Promise.resolve('Not possible here');
        if (!s || !s.proxy) return Promise.resolve('The car does not offer its sound switch');
        this.log.info('speaker sound: asking for ' + v);
        return Promise.resolve().then(() => this.src.set(s.proxy, 'personalizationASD', { personalisationRequestASD: v }, 4000)).then(() => 'Sent, and the car took it', (e) => { const w = String(e && e.message || e); this.log.warn('speaker sound: ' + w); return 'The car did not take it: ' + w.slice(0, 60); });
    }
    /** Whether the one who sends f is there now. */
    up(f) { const s = SUBS.find((x) => x[2].indexOf(f) >= 0), b = s && this.subs[s[0]]; return !!(b && b.available); }
    stop() { this.stopped = true; clearTimeout(this.again); Object.keys(this.subs).forEach((k) => this._close(this.subs[k])); this.subs = {}; }
}
module.exports = { Signals, SUBS };
