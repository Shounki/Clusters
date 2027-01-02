'use strict';
/**
 * mt_config.js - timings, bounds and where the renderer is. The safety timings are M Track's (markwwd/BMW-Apps, MIT),
 * unchanged; the shared mt_*.js modules read them from here. Plain Node 8 (the car's 8.16.2).
 */
const PANEL = { target: 'panel', w: 1920, h: 720 };
const TIMING = {
    tickMs: 33,              // while shown: signals, safety and every readout this often ...
    frameMs: 1000 / 60,      // ... and the rev pointers this often (cluster-render passes each change on at once)
    idleMs: 250,             // the supervisor while hidden
    showHoldMs: 1000,        // every condition holds this long before M Track shows
    firstHoldMs: 250,        // ... and this long the first time, when the car wakes up: BMW's own start is what it follows
    earlyMs: 50, earlyForMs: 60000,     // until then this often, for a minute at most
    speedStaleMs: 1500,      // no valid speed for this long: released (bounds below). 1000 let a gap of one second in the car's own messages through to the glass (Dec 27 2026)
    speedStaleMinMs: 500, speedStaleMaxMs: 3000,
    rpmStaleMs: 1500,
    pollAfterMs: { speed: 100, rpm: 40 },    // ask the car for them when no notification came for this long
    tyrePollMs: 10000,        // and for the tyres this often; without an answer for tyreStaleMs their values are over
    tyreStaleMs: 25000,
    goneMs: 3000,             // a signal's provider gone for this long: its last values are dropped
    resubMs: 15000,           // a subscription that failed is tried again after this
    readMs: 2000,             // a read the car never answers is given up after this
    probeDelayMs: 20000,      // the car's speed-limit signals are subscribed this long after the start at the latest, ...
    probeShownMs: 1200,       // ... else once M Track has shown for this long (the theme first)
    probeSettleMs: 10000,     // and count as subscribed safely once the app still runs this long after
    pollBackoffMs: 2000,
    ccHoldMs: 15000,         // a new Check Control message: M Track gives way this long
    ccBaseMs: 10000,         // the first newCCMessage this soon after its provider came is the car's last one read back, not a new one
    ccRereadMs: 5000,        // the same one again this soon after its provider was away: read back too
    msgShowMs: 20000,        // then its name shows in the message bar this long; after that the triangle alone
    accWarnMs: 3000,         // the cruise control's or the brakes' warning about the car ahead: BMW's own display until this long after it
    doorMovingKmh: 5,        // a door open above this speed: BMW's own display
    ccWaitMs: 4000,         // at start, wait at most this long for the Check Control list
    ccReadMs: 1500,          // ... or this long after its interface subscribed (an empty list may never come)
    heldBackoffMs: 10000,    // BMW took the panel: ask again after this
    slotPollMs: 240,         // then ask cluster-render this often what the cluster shows: BMW's list keeps the display ...
    listGoneMs: 200,         // ... until it has been gone this long, and M Track is back
    listMaxMs: 60000,        // (a list reported for longer than this is not waited for)
    slotWatchMs: 1000,       // the same for Diagnostics > Car signals > Display: while that is open, and ...
    slotDoorMs: 120000,      // ... for this long after a door moved, and
    slotColdMs: 60000,       // ... after it got 3 degC or colder: BMW's own warning comes and goes then
    redMs: 80,               // the red one at the redline: about six flashes a second
    flashMs: 125,            // shift flash half-period (app-switched: the KOMBI may not play animations)
    // the fade the KOMBI plays if the app stops: long enough for a busy head unit (a hold of 450 ms, before 0.5.5, let the
    // theme blink when the app came 0.3 s late), and gone within the time a missing speed is given
    watchdogArmMs: 200, watchdogHoldMs: 1200, watchdogFadeMs: 300,
    textArmMs: 1500, textHoldMs: 3000, textsAtOnce: 6,   // text layers (their u_color) fade too, re-armed less often and so many at a time
    stallMs: 300,            // the app later than this with a frame: noted in Diagnostics > Car signals > Display ...
    lateMs: 200,             // ... and the car, not asked meanwhile, has this long to say its speed again
    gapHoldMs: 500,          // a readout the car marks invalid keeps its last value this long (never speed or rpm)
    dayNightMs: 2000,        // the car's day or night must stay this long before M Track follows (a bridge, a tunnel's end)
    killPollMs: 1000,
    errorWindowMs: 10000, errorLimit: 5, errorHoldMs: 2000,
    bcHoldMs: 1600,          // held this long: the page shown is reset (the car resets its own trip average as well)
    bcPressMaxMs: 1200,      // a longer press is BMW's trip reset: not a BC click
    bcDebounceMs: 800,       // the stalk and the BC page id report the same click: once within this
    demoMaxMs: 90000,
    parkedKmh: 3,
};
const FILES = { kill: 'DISABLE', lost: 'cluster_lost.json' };
const RENDERER = { socket: process.env.SHOUNKI_CR_SOCKET || '/dev/shm/cluster-render/render.sock', app: 'shounki_cluster' };

/**
 * The shift lights as on BMW's own cluster (read off a video of one): yellow grows from lit to full, a red tip at flash, all
 * red at redline (the cue, not the engine's limit), flashing from limit on.
 * The S58 with the 6-speed manual: the scale, the shift cue and the gearing (used only when the car sends no gear). */
const ENGINE = { max: 8000, lit: 6200, full: 6500, flash: 6650, redline: 6800, shift: 6800, limit: 7100, ratios: [4.110, 2.315, 1.542, 1.179, 1.000, 0.846], rpmPerMph: 43.5 };
/** The same while the car holds the engine back for want of fuel (lowfuel.js): the redline at 4,500 as BMW's cluster shows it. */
const LOW_FUEL = Object.assign({}, ENGINE, { lit: 3900, full: 4200, flash: 4350, redline: 4500, shift: 4500, limit: 4600, red: 4500 });
/** What fluidLevelFuelTank says with a full tank, litres: 53 to 54 seen with BMW's own gauge at full, though the tank takes 59. */
const FULL_L = 53;
/**
 * What stays open at the bottom right for BMW's own gear and programme block: covering any of it makes the cluster draw
 * black boxes over the theme. On an M3 / M4 the whole block counts, elsewhere only the gear letter.
 */
const GEAR_WINDOW = { wide: [1210, 650, 320, 70], letter: [1376, 652, 88, 68], strip: [0, 636, 1920, 84] };

module.exports = { LOW_FUEL, FULL_L, PANEL, TIMING, FILES, RENDERER, ENGINE, GEAR_WINDOW };
