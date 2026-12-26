'use strict';
/**
 * air.js - what the outside air means for a run. Pure, Node 8.
 *
 *   altitude(kPa)                 feet in the standard atmosphere with this pressure (the weather moves it some hundred feet)
 *   density(tempC, kPa, rh)       density altitude in feet: the height in the standard atmosphere with air as thin as this
 *                                 (rh: % humidity, or null: dry air)
 * The standard atmosphere's formulas, as in cauliflowermossgrape/idrive7-apps' weather.js (MIT).
 */
const FT = 3.28084, ok = (v) => typeof v === 'number' && isFinite(v);
const good = (c, p) => ok(c) && c > -45 && c < 65 && ok(p) && p >= 50 && p <= 115;
function altitude(kPa) { return ok(kPa) && kPa >= 50 && kPa <= 115 ? 44330.8 * (1 - Math.pow(kPa / 101.325, 0.190263)) * FT : null; }
function density(c, kPa, rh) {
    if (!good(c, kPa)) return null;
    // damp air is a little thinner: the vapour's share after Tetens
    const e = ok(rh) ? Math.min(100, Math.max(0, rh)) / 100 * 0.61078 * Math.exp(17.27 * c / (c + 237.3)) : 0, T = c + 273.15;
    const rho = (kPa - e) * 1000 / (287.05 * T) + e * 1000 / (461.495 * T);
    return 44330.8 * (1 - Math.pow(rho / 1.225, 0.234969)) * FT;
}
module.exports = { altitude, density };
