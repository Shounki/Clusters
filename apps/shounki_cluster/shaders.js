'use strict';
/**
 * shaders.js - the theme's fragment shaders, GLSL ES 1.00 (v_uv 0,0 at the layer's top left). Node 8.
 * Small on purpose: at most one texture read, short loops with fixed bounds, few uniforms. Everything fades with u_alive,
 * which the watchdog lets go to 0 when the app hangs. Colours are straight (not premultiplied).
 */
const HEAD = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 v_uv;\nuniform vec4 u_rect;\nuniform float u_alive;\nuniform float u_dim;\n' + require('./accent').GLSL;
// u_mvp, u_mv, u_m, u_v, u_p and u_normal are the renderer's own: never a uniform's name here
const ORANGE = 'vec3(0.957, 0.416, 0.122)';

/** The background pictures are drawn for y 64..652 of the panel. */
const PLATE = { y: 64, h: 588 };
const f1 = (v) => { const t = String(v); return /[.e]/.test(t) ? t : t + '.0'; };
/**
 * Road's frame: the left edge of a line dl px from it under the bend and du px over it, rounded by r (the right one is mirrored).
 * view.js edge() has the same sum.
 */
const EDGE = `float edge(float y, float dl, float du, float r) {
    float a = 180.5 + 0.597 * (y - 321.0) + dl, b = 180.5 + 0.597 * (321.0 - y) + du, h = (a - b) * 0.5;
    return (a + b) * 0.5 + sqrt(h * h + r * r);
}
`;
/**
 * A background, with BMW's gear block left open. u_kind: 0 Road, 1 Sport and Track, 2 their simplified view.
 * u_hl: the scale numbers lit (speed, revs; -1 none), 1 the engine is off, 1 the three-colour stripes (2: beside the simplified speedo).
 * u_map: 1 the window for the phone's map, 2 the six-sided one for BMW's own, 3 Road's middle left empty.
 */
const TRI = `/* the three-colour stripes on black, x their lower left corner, parallel to the tach */
vec4 tri(vec2 p, float x) {
    float d = p.x - x - 0.5862 * (404.0 - p.y), n = floor(d / 40.0);
    float a = smoothstep(-0.7, 0.7, d) * smoothstep(-0.7, 0.7, 120.0 - d) * smoothstep(190.0, 191.4, p.y) * clamp((404.0 - p.y) / 150.0, 0.0, 1.0) * 0.95;
    return vec4(n < 0.5 ? TRI_L : n < 1.5 ? TRI_M : TRI_R, a);
}
`;
const plate = () => HEAD + EDGE + TRI + `uniform sampler2D u_plate;
uniform vec4 u_gear;
uniform vec4 u_hl;
uniform float u_map;
uniform float u_kind;
const vec3 BG = vec3(0.0196, 0.0275, 0.051);
float strip(vec2 p, vec2 a, float k, float w) { float d = p.x - a.x - (p.y - a.y) * k; return smoothstep(-0.7, 0.7, d) * smoothstep(-0.7, 0.7, w - d); }
float near(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
void main() {
    vec2 p = v_uv * vec2(1920.0, 720.0);
    float ty = (p.y - ${f1(PLATE.y)}) / ${f1(PLATE.h)}, on = step(0.0, ty) * step(ty, 1.0);
    vec3 raw = texture2D(u_plate, vec2(v_uv.x, clamp(ty, 0.0, 1.0))).rgb;
    // the frame's lines as thick as BMW's: 11 px at the bottom, where they are drawn with 7, grown inwards; the tachs' inner line by 2
    float m0 = min(p.x, 1920.0 - p.x), lo_ = u_kind < 0.5 ? step(352.0, m0) : step(764.0, p.x) * step(p.x, 1362.0);
    vec2 o2 = p.y > 627.0 && p.y < 640.0 ? vec2(0.0, 4.0) * lo_ : vec2(0.0);
    if (u_kind < 0.5 && p.y >= 116.0 && p.y <= 627.0 && abs(m0 - edge(p.y, 80.0, 112.0, 9.0) + 4.0) < 2.5) o2 = vec2(p.x < 960.0 ? -2.0 : 2.0, 0.0);
    if (o2 != vec2(0.0)) raw = max(raw, texture2D(u_plate, vec2(v_uv.x + o2.x / 1920.0, clamp(ty + o2.y / ${f1(PLATE.h)}, 0.0, 1.0))).rgb);
    if (u_kind < 0.5 && u_map > 1.5 && u_map < 2.5) {
        // beside BMW's map the panel's thin lines run parallel to the map's edge: the drawn ones out, new ones in their place
        float old = min(min(near(p, vec2(611.5, 138.0), vec2(534.0, 300.5)), near(p, vec2(534.0, 300.5), vec2(560.0, 300.5))), min(near(p, vec2(1298.5, 138.0), vec2(1380.0, 303.0)), near(p, vec2(576.6, 375.0), vec2(612.0, 437.0))));
        if (old < 3.4) {        // what lies beside the old line, taken along the panel's own edge there, so that the edge stays whole
            float up = p.y < 230.0 || (p.x < 700.0 && p.y > 382.0 - 6.0) ? 7.5 : p.y > 286.0 && p.x < 951.0 ? -16.0 : -7.5, lean = p.x < 951.0 && p.y < 320.0 ? 0.56 : -0.545;
            raw = texture2D(u_plate, vec2((p.x + up * lean) / 1920.0, ty + up / ${f1(PLATE.h)})).rgb;
            if (p.y < 320.0) raw *= p.x < 951.0 ? step(p.y, 299.6) : step(155.8, p.y) * step(p.y, 310.2);
        }
        float t = abs(abs(p.x - 951.0) + 0.597 * abs(p.y - 372.0) - 488.5);
        if (p.x < 700.0 && p.y > 382.0) t = abs(p.x - 584.0 - 0.597 * (p.y - 383.0)) + step(425.0, p.y) * 9.0;
        else t += step(p.y, 139.0) * 9.0 + step(p.x < 951.0 ? 299.0 : 310.0, p.y) * 9.0;
        raw = mix(raw, vec3(0.647, 0.686, 0.745), smoothstep(2.0, 1.2, t * 0.8586) * 0.38 * smoothstep(0.15, 0.3, raw.b - raw.r));
    }
    float mx = max(raw.r, max(raw.g, raw.b));
    bool road = u_kind < 0.5, simple = u_kind > 1.5;
    // the scales' numbers: the one nearest to the value white
    float e = edge(p.y, 0.0, 0.0, 6.0), xr = road ? 1920.0 - p.x : p.x, lx = 1334.0 + 0.5862 * (640.0 - p.y);
    float nl = road ? step(e - 124.0, p.x) * step(p.x, e - 6.0) : 0.0, nr = road ? step(e - 66.0, xr) * step(xr, e - 14.0) : step(lx + 14.0, p.x) * step(p.x, lx + 70.0);
    float vl = (625.0 - p.y) / 60.75;
    if (simple) {
        float f = p.y > 321.0 ? 608.6 + (p.y - 321.0) * 0.5527 : 608.6 + (321.0 - p.y) * 0.568;
        nl = step(f - 130.0, p.x) * step(p.x, f - 10.0);
    }
    float il = floor(vl + 0.5), ir = floor((625.0 - p.y) / 60.75 + 0.5), dig = step(0.22, mx) * on, k = max(nl * step(abs(il - u_hl.x), 0.1), nr * step(abs(ir - u_hl.y), 0.1));
    float flat_ = step(u_acc.w, 3.5) * nr * dig;
    raw = mix(raw, vec3(mx), flat_); raw = mix(raw, vec3(min(1.0, mx / 0.95)), k * dig);
    on *= 1.0 - nr * u_hl.z * step(ir, 0.5);
    // the stripes lie on the blue panel only
    float blue = smoothstep(0.20, 0.32, raw.b - raw.r) * step(0.5, u_hl.w) * step(u_hl.w, 1.5) * (1.0 - nl);
    vec4 s1 = road ? vec4(1010.5, 155.2, -0.5284, 81.0) : vec4(488.9, 148.0, -0.5796, 93.0), s2 = road ? vec4(1166.8, 155.2, -0.5383, 81.0) : vec4(668.0, 148.0, -0.5731, 91.0);
    float a1 = p.y < 326.0 ? mix(0.95, 0.5, clamp((p.y - 110.0) / 216.0, 0.0, 1.0)) : 0.5 * clamp((470.0 - p.y) / 144.0, 0.0, 1.0);
    float a2 = p.y < 356.0 ? mix(0.95, 0.6, clamp((p.y - 110.0) / 246.0, 0.0, 1.0)) : 0.6 * clamp((520.0 - p.y) / 164.0, 0.0, 1.0);
    float between = step(s1.x + s1.w + (p.y - s1.y) * s1.z, p.x) * step(p.x, s2.x + (p.y - s2.y) * s2.z) * step(u_acc.w, 3.5);     // the middle one: the panel itself where that is blue
    float mid = road ? 800.0 + 0.535 * (clamp(p.y, 201.0, 600.0) - 201.0) : 900.0;      // left of it blue, right of it red (Blue / Red)
    vec3 col = cool(tintAt(raw, p.x < mid ? 0.0 : 1900.0));
    col = mix(col, TRI_M, blue * a1 * between);
    col = mix(col, TRI_L, blue * a1 * strip(p, s1.xy, s1.z, s1.w)); col = mix(col, TRI_R, blue * a2 * strip(p, s2.xy, s2.z, s2.w));
    col = mix(BG, col, on * smoothstep(0.05, 0.09, mx));
    if (u_hl.w > 1.5) { vec4 c = tri(p, 245.0); col = mix(col, c.rgb, c.a); }      // Sport's simplified view: left of the speedo
    // the windows
    float hole = 0.0, m = min(p.x, 1920.0 - p.x), in_ = smoothstep(1.0, 3.0, m - edge(p.y, 90.0, 122.0, 9.0)) * smoothstep(118.0, 120.0, p.y) * smoothstep(626.0, 624.0, p.y);
    if (road) {
        if (u_map > 0.5) { hole = u_map < 1.5 ? in_ : 0.0; col = mix(col, BG, u_map > 2.5 ? in_ : 0.0); }
        if (u_map > 1.5 && u_map < 2.5) {
            // BMW's own map is a six-sided field between its dials: opened with its sides parallel to the tachs, but for the
            // place where BMW writes its speed onto the map. Road's panels stay around it.
            float d = max((abs(p.x - 951.0) + 0.597 * abs(p.y - 372.0) - 434.0) * 0.8586, max(139.0 - p.y, p.y - 596.0));
            float tab = max((p.x - 721.0 + 0.597 * abs(p.y - 392.0)) * 0.8586, max(304.0 - p.y, p.y - 436.0));
            d = max(d, -tab);
            hole = smoothstep(0.8, -0.8, d); col = mix(col, BG, max(smoothstep(12.0, 10.5, d) * step(544.0, p.x), step(607.0, p.y) * step(p.y, 626.0) * step(abs(p.x - 1258.0), 12.0))); col = mix(col, mix(accL(), accR(), smoothstep(900.0, 1002.0, p.x)), smoothstep(3.6, 2.4, d) * 0.9);
        }
    } else if (u_map > 0.5 && !simple) {
        // Sport's and Track's map fills the whole six-sided field, a blue glass over it
        float l = p.y < 414.3 ? 60.0 + (414.3 - p.y) * 0.577 : 60.0 + (p.y - 414.3) * 0.66, r = p.y < 354.0 ? 1200.0 + (p.y - 148.0) * 0.534 : 1310.0 - (p.y - 354.0) * 0.61;
        float d = min(min(p.x - l, r - p.x) * 0.86, min(p.y - 148.0, 600.0 - p.y)), in2 = smoothstep(-0.7, 0.7, d);
        vec3 blue_ = mix(cool(vec3(0.16, 0.37, 0.72)), cool(vec3(0.12, 0.29, 0.60)), clamp((p.x - 60.0) / 1250.0, 0.0, 1.0)) + 0.05 * (1.0 - (p.y - 148.0) / 452.0);
        // BMW's own map lies between its dials only, and BMW writes its speed onto it at the left: the gear and the speed on a panel of their own there
        float cut = u_map > 1.5 ? (p.x - 760.0 + 0.42 * abs(p.y - 372.0)) * 0.922 : 900.0, open_ = u_map > 1.5 ? smoothstep(4.0, 5.4, cut) * smoothstep(0.0, 2.0, 434.0 - abs(p.x - 951.0) - 0.597 * abs(p.y - 372.0)) : 1.0;
        float veil = u_map > 1.5 ? 0.40 : 0.36;
        vec3 over = blue_;
        float a = veil;                 // how much of the map is covered
        over = open_ > 0.5 ? blue_ : cut < -4.0 ? blue_ * 0.88 : BG;
        // the drawn blocks out, wherever they are
        float old = smoothstep(-6.0, -4.0, d);
        col = mix(mix(col, BG, old * step(p.x, r + 12.0)), over, in2);
        col = mix(col, mix(cool(vec3(0.30, 0.62, 1.0)), over, 0.15), max(smoothstep(3.4, 2.2, abs(d - 1.0)) * step(4.0, abs(cut)), smoothstep(2.6, 1.4, abs(abs(cut) - 5.5)) * step(0.0, d)) * 0.95);
        hole = in2 * open_ * (1.0 - a) * step(3.0, d) * step(7.0, cut);
    }
    vec2 g = max(u_gear.xy - p, p - u_gear.xy - u_gear.zw);
    gl_FragColor = vec4(col * u_dim, step(0.0, max(g.x, g.y)) * (1.0 - hole) * u_alive);
}`;
/** A picture drawn ahead whose black is left out: the frame of the G chart and the dials' numbers. */
const side = () => HEAD + TRI + `uniform sampler2D u_plate;
uniform float u_low;
uniform float u_tri;
void main() {
    vec3 c = texture2D(u_plate, v_uv).rgb;
    float m = max(c.r, max(c.g, c.b));
    gl_FragColor = vec4(cool(c / max(m, 0.001) * min(1.0, m * 1.05)) * u_dim, smoothstep(0.08, 0.45, m) * step(u_low, v_uv.y) * u_alive);
    if (u_low > 0.01 && u_tri > 0.5) {        // the G page: the stripes where the small G chart was, parallel to the tach, clear of BMW's own lamp at 1844, 222
        vec4 t = tri(u_rect.xy + v_uv * u_rect.zw, 1612.0);
        if (t.a > 0.0) gl_FragColor = vec4(t.rgb * u_dim, t.a * u_alive);
    }
}`;

/**
 * A speed or rev band, filled from the bottom up to the value, a white pointer across it. u_mode 0: Road's, inside its
 * frame (u_side 1: mirrored); 1: the straight one of Sport and Track. u_rev: the pointer's y, the shift light (1 amber, 2 red).
 */
const band = () => HEAD + EDGE + `uniform vec4 u_rev;
uniform vec2 u_side;
uniform float u_mode;
void main() {
    vec2 p = u_rect.xy + v_uv * u_rect.zw;
    float d, w, r0, r1;
    if (u_mode < 0.5) {
        float x = u_side.x > 0.5 ? 1920.0 - p.x : p.x;
        d = x - edge(p.y, 35.0, 43.5, 7.0); w = edge(p.y, 74.0, 106.0, 9.0) - 1.0 - edge(p.y, 35.0, 43.5, 7.0);
        r0 = x - edge(p.y, -4.0, -4.0, 6.0); r1 = edge(p.y, 80.0, 112.0, 9.0) - x;
    } else { d = p.x - 1176.5 - 0.5862 * (640.0 - p.y); w = 102.0; r0 = d + 4.5; r1 = 163.0 - d; }
    float lit = step(u_rev.x, p.y), a = mix(0.25, 0.93, lit) * smoothstep(-0.6, 0.6, d) * smoothstep(-0.6, 0.6, w - d) * step(108.0, p.y) * step(p.y, 628.0);
    vec3 own = u_side.y > 0.5 ? accR() : accL(), col = lit < 0.5 ? own : u_rev.y > 1.5 ? vec3(1.0, 0.23, 0.19) : u_rev.y > 0.5 ? vec3(1.0, 0.77, 0.0) : own;
    float ptr = (1.0 - smoothstep(2.6, 3.8, abs(p.y - u_rev.x))) * smoothstep(-0.6, 0.6, r0) * smoothstep(-0.6, 0.6, r1);
    float dark = step(2.5, u_acc.w) * step(u_acc.w, 3.5) * step(3.6, p.y - u_rev.x) * step(p.y - u_rev.x, 8.0);      // a light colour: a dark edge keeps the pointer in sight
    col = mix(mix(col, vec3(0.04), dark), vec3(1.0), ptr);
    gl_FragColor = vec4(col * u_dim, max(a, ptr) * u_alive);
}`;

/**
 * Up to three leaning dials of four pieces with a thin line outside. u_a: the line's outer edge at the top, top, bottom,
 * the way it leans (1: right going down, -1: left). u_b: the value 0..1, 1 a temperature (its line red at the top, blue at
 * the bottom), the line's width, where the pieces end. u_edge 1: a dark edge around, for the map.
 */
const dials = () => HEAD + `uniform vec4 u_a[3];
uniform vec4 u_b[3];
uniform float u_edge;
void main() {
    vec2 p = u_rect.xy + v_uv * u_rect.zw;
    vec3 col = vec3(0.04, 0.07, 0.125);
    float al = 0.0;
    for (int i = 0; i < 3; i++) {
        vec4 a = u_a[i], b = u_b[i];
        float d = (p.x - a.x - a.w * 0.597 * (p.y - a.y)) * a.w * 0.86, h = a.z - a.y, v = (a.z - p.y) / h, e = b.w * 0.86, l = b.z * 0.86;
        float y = min(p.y - a.y, a.z - p.y), in_ = clamp(y + 0.5, 0.0, 1.0);
        float line = clamp(min(d, l - d) + 0.5, 0.0, 1.0) * in_;
        float q = fract(v * 4.0) * h * 0.25, gap = smoothstep(0.9, 1.9, min(q, h * 0.25 - q) + 2.0 * step(min(v, 1.0 - v), 0.02));
        float body = clamp(min(d - l - 2.6, e - d) + 0.5, 0.0, 1.0) * in_ * gap;
        vec3 lc = b.y < 0.5 ? vec3(0.91, 0.93, 0.95) : v > 0.875 ? vec3(1.0, 0.23, 0.29) : v < 0.125 ? vec3(0.30, 0.61, 1.0) : vec3(0.91, 0.93, 0.95);
        if (line + body > 0.0) { col = line > body ? lc : v < b.x ? vec3(1.0) : vec3(0.463, 0.498, 0.545); }
        al = max(al, max(max(line, body), u_edge * clamp(min(min(d + 5.0, e + 5.0 - d), y + 5.0) * 0.7, 0.0, 1.0)));
    }
    gl_FragColor = vec4(col * u_dim, al * u_alive);
}`;

/**
 * Up to N leaning bars: u_a (x, y, w, h), u_b (lean, colour, alpha, pieces). x is the bottom left corner. Pieces n + f:
 * the bar in n pieces with gaps, f of it in the colour, the rest in its empty one. Colours: 0 the theme's
 * left one, 1 white, 2 an empty track, 3 a dim one, 4 the shift light's red, 5 the theme's right one, 6 the menu's patch,
 * 7 amber, 8 a light grey, 9 the menu's ground, 10 a gauge's empty grey, 11 a power bar's dark ground, 12 its fill, 13 a thin
 * pale line, 14 BMW's yellow green, 15 near white, 17 a tile of the bottom row.
 */
const BARS = 12;
const bars = () => HEAD + `uniform vec4 u_a[${BARS}];
uniform vec4 u_b[${BARS}];
vec3 pick(float n) {
    if (n < 0.5) return accL();
    if (n < 1.5) return vec3(1.0);
    if (n < 2.5) return cool(vec3(0.165, 0.22, 0.314));
    if (n < 3.5) return cool(vec3(0.29, 0.333, 0.4));
    if (n < 4.5) return vec3(1.0, 0.23, 0.19);
    if (n < 5.5) return accR();
    if (n < 6.5) return cool(vec3(0.086, 0.212, 0.373));
    if (n < 7.5) return vec3(1.0, 0.77, 0.0);
    if (n < 8.5) return cool(vec3(0.56, 0.627, 0.71));
    if (n < 9.5) return cool(vec3(0.059, 0.129, 0.22));
    if (n < 10.5) return vec3(0.553, 0.592, 0.651);
    if (n < 11.5) return accR() * 0.5 + vec3(0.03, 0.02, 0.03);
    if (n < 12.5) return accR() * 0.94;
    if (n < 13.5) return cool(vec3(0.72, 0.78, 0.86));
    if (n < 14.5) return vec3(0.89, 0.937, 0.227);
    if (n < 15.5) return vec3(0.875, 0.902, 0.937);
    return vec3(0.02, 0.024, 0.043);
}
void main() {
    vec2 p = u_rect.xy + v_uv * u_rect.zw;
    vec4 o = vec4(0.0);
    for (int i = 0; i < ${BARS}; i++) {
        vec4 a = u_a[i], b = u_b[i];
        float x = p.x - a.x - (a.y + a.w - p.y) * b.x;
        float c = clamp(min(x, a.z - x) + 0.5, 0.0, 1.0) * clamp(min(p.y - a.y, a.y + a.w - p.y) + 0.5, 0.0, 1.0) * b.z;
        if (c > 0.0) {
            vec3 k = pick(b.y);
            if (b.y > 16.5) k = accL() * mix(0.42, 0.66, (p.y - a.y) / a.w);      // 17: a tile of the bottom row, brighter below
            if (b.w >= 1.0) {
                float n = floor(b.w), s = a.z / n, q = mod(x, s);
                c *= clamp(s - 4.0 - q + 0.5, 0.0, 1.0) + step(a.z - 4.5, x) * step(x, a.z);
                if (x > a.z * fract(b.w) * 1.0101) k = b.y > 4.5 && b.y < 5.5 ? vec3(0.875, 0.902, 0.937) : vec3(0.553, 0.592, 0.651);
            }
            c = min(c, 1.0);
            o = vec4(mix(o.rgb, k, o.a > 0.0 ? c : 1.0), max(o.a, c));
        }
    }
    gl_FragColor = vec4(o.rgb * u_dim, o.a * u_alive);
}`;

/** The sign for M1 / M2: an M in a ring with its number. u_n: 1 or 2. */
const mset = () => HEAD + `uniform float u_n;
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }
void main() {
    vec2 p = v_uv * u_rect.zw, c = p - vec2(26.0, 30.0), n = p - vec2(54.0, 12.0);
    float r = abs(length(c) - 20.0) - 1.7;
    float m = min(min(seg(c, vec2(-9.0, 8.5), vec2(-9.0, -8.5)), seg(c, vec2(9.0, 8.5), vec2(9.0, -8.5))), min(seg(c, vec2(-9.0, -8.5), vec2(0.0, 3.5)), seg(c, vec2(9.0, -8.5), vec2(0.0, 3.5)))) - 1.9;
    float k = u_n < 1.5 ? min(seg(n, vec2(0.0, -8.0), vec2(0.0, 8.0)), seg(n, vec2(0.0, -8.0), vec2(-4.0, -5.0)))
        : min(min(seg(n, vec2(-5.0, -7.0), vec2(4.0, -7.0)), seg(n, vec2(5.0, -6.0), vec2(5.0, -1.5))), min(min(seg(n, vec2(4.0, -0.5), vec2(-4.0, 0.0)), seg(n, vec2(-5.0, 1.0), vec2(-5.0, 7.0))), seg(n, vec2(-5.0, 8.0), vec2(5.0, 8.0))));
    // the ring opens where the number stands
    r = max(r, 13.0 - length(n));
    gl_FragColor = vec4(vec3(0.95) * u_dim, clamp(0.6 - min(min(r, m), k - 1.6), 0.0, 1.0) * u_alive);
}`;

const BADGE = `/* the tricolour badge's own colours by place, q in its picture's px: three leaning bars, then the white letter */
vec3 badge(vec2 q) { float x = q.x - 0.58 * (44.0 - q.y); return x < 17.5 ? TRI_L : x < 37.5 ? vec3(0.13, 0.35, 0.74) : x < 58.0 ? TRI_R : vec3(1.0); }
`;
/** The two corner symbols in one layer: u_a the lower one's place, u_b the upper one's, u_wh their sizes in the picture (lower at x 0, upper at x 150). */
const marks = () => HEAD + BADGE + `uniform sampler2D u_pic;
uniform vec2 u_tri;
uniform vec4 u_a;
uniform vec4 u_b;
uniform vec4 u_wh;
vec4 one(vec2 p, vec4 r, vec2 wh, float ox) {
    vec2 q = (p - r.xy) / max(r.zw, vec2(1.0));
    float in_ = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
    return texture2D(u_pic, (vec2(ox, 0.0) + clamp(q * wh, vec2(0.5), wh - 0.5)) / vec2(280.0, 208.0)) * vec4(1.0, 1.0, 1.0, in_);
}
void main() {
    vec2 p = u_rect.xy + v_uv * u_rect.zw;
    vec4 l = one(p, u_a, u_wh.xy, 0.0), h = one(p, u_b, u_wh.zw, 150.0);
    vec3 c = l.a > h.a ? (u_tri.x > 0.5 ? badge((p - u_a.xy) / u_a.zw * u_wh.xy) : l.rgb) : u_tri.y > 0.5 ? badge((p - u_b.xy) / u_b.zw * u_wh.zw) : h.rgb;
    gl_FragColor = vec4(c * u_dim, max(l.a, h.a) * u_alive);
}`;
/** BMW's G chart: four brackets and the cross (u_mode 1), and the dot at u_dot px from the middle. u_z: its size, 1 = 330 px wide. */
const gmeter = () => HEAD + `uniform vec2 u_dot;
uniform vec4 u_env[8];
uniform float u_one;
uniform float u_z;
uniform float u_mode;
void main() {
    vec2 p = (v_uv - 0.5) * u_rect.zw, q = abs(p) / u_z, c;
    float s = u_z, d = 0.0, a = 0.0;
    vec3 grey = vec3(0.663, 0.753, 0.855), col = grey;
    if (u_mode > 0.5) {
        float ex = 165.0 - (q.y - 104.0) * 0.5;
        d = min(min(ex - q.x, q.x - ex + 11.0) * 0.9, min(q.y - 104.0, 150.0 - q.y));
        d = max(d, min(min(150.0 - q.y, q.y - 146.0), min(q.x - 66.0, ex - q.x)));
        a = clamp(d * s + 0.5, 0.0, 1.0);
        col = p.x * p.y > 0.0 ? grey : p.y < 0.0 ? accR() : accL();
        float x = (1.0 - smoothstep(0.8, 1.7, min(abs(p.x), abs(p.y)))) * step(max(q.x, q.y), 84.0);
        if (x > a) { a = x * 0.75; col = grey; }
    }
    // what was reached: an outline through 32 directions, clockwise from the top; u_env in g, u_one: px for one g
    float l2 = length(p), ln = 0.0, fl = 0.0;
    if (l2 < u_one * 2.1) {
        float t = mod(atan(p.x, -p.y) * 5.0929582 + 32.0, 32.0), b0 = mod(floor(t), 32.0), b1 = mod(b0 + 1.0, 32.0), r0 = 0.0, r1 = 0.0;
        for (int i = 0; i < 8; i++) { vec4 k = vec4(0.0, 1.0, 2.0, 3.0) + float(i) * 4.0; r0 += dot(u_env[i], step(abs(k - b0), vec4(0.5))); r1 += dot(u_env[i], step(abs(k - b1), vec4(0.5))); }
        vec2 q0 = max(r0 * u_one, 0.5) * vec2(sin(b0 * 0.19634954), -cos(b0 * 0.19634954)), q1 = max(r1 * u_one, 0.5) * vec2(sin(b1 * 0.19634954), -cos(b1 * 0.19634954)), e = q1 - q0;
        float in_ = (e.x * (p.y - q0.y) - e.y * (p.x - q0.x)) / max(length(e), 0.01), on = step(0.04, max(r0, r1)) * step(l2, max(r0, r1) * u_one + 1.5);      // over 0 inside
        ln = clamp(in_ + 0.8, 0.0, 1.0) * clamp(7.0 * max(s, 0.62) - in_, 0.0, 1.0) * on; fl = clamp(in_, 0.0, 1.0) * 0.42 * on;
    }
    float z = max(s, 0.62);
    c = p - u_dot;
    float dot_ = 9.0 - length(c) / z;
    dot_ = clamp(dot_ * z + 0.5, 0.0, 1.0);
    vec3 k3 = mix(vec3(0.03, 0.05, 0.10), accR(), ln);
    float k4 = max(ln, fl), top_ = max(a, dot_), al = top_ + k4 * (1.0 - top_);
    gl_FragColor = vec4((mix(col, vec3(1.0), dot_) * top_ + k3 * k4 * (1.0 - top_)) / max(al, 0.001) * u_dim, al * u_alive);
}`;

/** Letters or a badge kept as coverage (R8), u_uv: how much of the picture they fill. */
const mask = () => HEAD + `uniform sampler2D u_pic;
uniform vec2 u_uv;
void main() { gl_FragColor = vec4(vec3(1.0) * u_dim, texture2D(u_pic, v_uv * u_uv).r * u_alive); }`;

/** The start's animation over everything: startup.js has its times. u_kind 1 the three stripes, 2 a beam of light, 0 no name; u_to: where the name goes (middle, height, whether it has a place). */
const boot = () => HEAD + `uniform sampler2D u_pic;
uniform vec2 u_uv;
uniform vec4 u_to;
uniform vec4 u_gear;
uniform float u_t;
uniform float u_kind;
const vec3 BG = vec3(0.0196, 0.0235, 0.043);
float s3(float x) { return smoothstep(0.0, 1.0, x); }
float band(float s, float x, float w) { return smoothstep(-0.8, 0.8, s - x) * smoothstep(-0.8, 0.8, x + w - s); }
void main() {
    vec2 p = v_uv * vec2(1920.0, 720.0);
    float s = p.x + 0.58 * (p.y - 360.0), first = step(u_t, 1.95), u = s3((u_t - 1.95) / 0.6), edge = -300.0 + 2700.0 * u;
    float x = -900.0 + (u_kind > 1.5 ? 3400.0 : 3300.0) * s3((u_t - 0.12) / 1.15);
    vec3 c = BG;
    float a = max(first, smoothstep(-0.8, 0.8, s - edge));
    if (first > 0.5) {
        if (u_kind > 1.5) {
            float k = clamp((s - x) / 478.0, 0.0, 1.0);
            c = mix(c, vec3(0.19, 0.53, 0.90), k * k * band(s, x, 478.0)); c = mix(c, vec3(1.0), band(s, x + 566.0, 5.0));
        } else {
            c = mix(c, TRI_L, band(s, x, 190.0)); c = mix(c, TRI_M, band(s, x + 206.0, 190.0)); c = mix(c, TRI_R, band(s, x + 412.0, 190.0)); c = mix(c, vec3(1.0), band(s, x + 738.0, 5.0));
            c = mix(c, TRI_L, 0.31 * band(s, x - 400.0, 8.0)); c = mix(c, TRI_M, 0.43 * band(s, x - 330.0, 12.0)); c = mix(c, TRI_R, 0.55 * band(s, x - 260.0, 16.0));
        }
    } else {
        float l1 = band(s, edge, 10.0), l2 = band(s, edge + 18.0, 3.0);
        c = mix(mix(c, vec3(0.59, 0.82, 1.0), l1), vec3(1.0), l2); a = max(a, max(l1, l2));
    }
    if (u_kind > 0.5) {
        float asp = u_uv.x * 560.0 / (u_uv.y * 150.0), h0 = min(300.0, 1091.0 / asp), h = mix(h0, u_to.w > 0.5 ? u_to.z : h0, u);
        vec2 m = mix(vec2(960.0, 360.0), u_to.w > 0.5 ? u_to.xy : vec2(960.0, 360.0), u), q = (p - m) / vec2(h * asp, h) + 0.5;
        float soft = clamp(0.5 * u_uv.y * 150.0 / h, 0.12, 0.5), n = smoothstep(0.5 - soft, 0.5 + soft, texture2D(u_pic, clamp(q, 0.0, 1.0) * u_uv).r) * step(0.0, min(q.x, q.y)) * step(max(q.x, q.y), 1.0);
        n *= mix(1.0 - (1.0 - step(0.5, u_to.w)) * u, smoothstep(0.8, -0.8, s - x + (u_kind > 1.5 ? 10.0 : 20.0)), first);
        float sh = -300.0 + 2600.0 * s3((u_t - (u_kind > 1.5 ? 1.1 : 1.15)) / 0.72);
        c = mix(c, mix(vec3(0.776, 0.808, 0.839), vec3(1.0), max(1.0 - first, band(s, sh, 120.0))), n); a = max(a, n);
        if (u_kind < 1.5 && first > 0.5) {
            float g = s3((u_t - 1.2) / 0.45), w = 220.0 * g, y0 = 360.0 + h0 * 0.5 + 33.0, r = s - 960.0 + 330.0 * g - 0.58 * (p.y - 360.0) + 0.58 * (p.y - y0), k = floor(r / max(w, 1.0));
            float o = step(0.0, r) * step(r, 3.0 * w) * step(r - k * w, w - 10.0) * smoothstep(-0.7, 0.7, p.y - y0) * smoothstep(-0.7, 0.7, y0 + 12.0 - p.y) * step(0.01, g);
            c = mix(c, k < 0.5 ? TRI_L : k < 1.5 ? TRI_M : TRI_R, o);
        }
    }
    // BMW's own gear block stays open here as well: covered for a moment, an M car's cluster draws black boxes over the theme
    vec2 g = max(u_gear.xy - p, p - u_gear.xy - u_gear.zw);
    gl_FragColor = vec4(c * u_dim, a * step(0.0, max(g.x, g.y)) * u_alive);
}`;

/** The speed limit's white plate with its thin black line. */
const sign = () => HEAD + `void main() {
    vec2 h = u_rect.zw * 0.5, q = abs(v_uv * u_rect.zw - h) - h + 5.0;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 5.0;
    vec3 col = mix(vec3(0.96), vec3(0.08), clamp(1.6 - abs(d + 3.4), 0.0, 1.0));
    gl_FragColor = vec4(col * u_dim, clamp(0.5 - d, 0.0, 1.0) * u_alive);
}`;

/** The pages' small pictures, drawn for u_size px: u_page 1 no cover, 3 the car from above. */
const pic = () => HEAD + `uniform float u_page;
uniform vec2 u_size;
float box(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
    vec2 p = (v_uv - 0.5) * u_size;
    vec3 col = vec3(1.0);
    float a = 1.0;
    if (u_page < 2.0) {
        vec2 u = v_uv;
        col = cool(vec3(0.086, 0.204, 0.369));
        col = mix(col, accL(), step(0.533 * (1.0 - u.y), u.x) * step(u.y, 1.0 - 0.697 * u.x));
        col = mix(col, accR(), step(1.0 - (u.x - 0.352) * 0.873, u.y) * step(0.352, u.x));
        vec2 e = min(v_uv, 1.0 - v_uv) * u_rect.zw;
        col = mix(cool(vec3(0.553, 0.706, 0.886)), col, smoothstep(1.6, 2.6, min(e.x, e.y)));
    } else {
        float w = 52.0 - 6.0 * smoothstep(-58.0, -108.0, p.y) - 2.0 * smoothstep(90.0, 122.0, p.y);
        a = 1.0 - smoothstep(-0.7, 0.7, box(p + vec2(0.0, 4.0), vec2(w, 126.0), 28.0));
        float t = smoothstep(-0.7, 0.7, min(41.0 - (p.y + 60.0) * 0.17 - abs(p.x), min(p.y + 64.0 - p.x * p.x * 0.006, -18.0 - p.y)));
        t = max(t, smoothstep(-0.7, 0.7, min(36.0 + (p.y - 74.0) * 0.27 - abs(p.x), min(p.y - 74.0, 101.0 - p.x * p.x * 0.003 - p.y))));
        t = max(t, smoothstep(-0.7, 0.7, min(min(46.0 - abs(p.x), abs(p.x) - 39.0), min(p.y + 36.0 - (46.0 - abs(p.x)) * 3.0, 74.0 - (46.0 - abs(p.x)) * 2.0 - p.y))));
        col = mix(cool(vec3(0.624, 0.765, 0.918)), cool(vec3(0.09, 0.2, 0.36)), t);
        float seam = abs(abs(p.x) - 24.0 - (p.y + 118.0) * 0.074);
        col = mix(col, cool(vec3(0.435, 0.592, 0.769)), (1.0 - smoothstep(0.6, 1.6, seam)) * step(p.y, -64.0) * step(-118.0, p.y));
    }
    gl_FragColor = vec4(col * u_dim, a * u_alive);
}`;

/** The song's cover with a thin pale frame. */
const cover = () => HEAD + `uniform sampler2D u_pic;
void main() {
    vec2 e = min(v_uv, 1.0 - v_uv) * u_rect.zw;
    vec3 c = mix(cool(vec3(0.553, 0.706, 0.886)), texture2D(u_pic, v_uv).rgb, smoothstep(1.6, 2.6, min(e.x, e.y)));
    gl_FragColor = vec4(c * u_dim, u_alive);
}`;
/** The car's still picture, for a cluster that does not take the 3D one. */
const still = () => HEAD + `uniform sampler2D u_pic;
void main() { vec4 c = texture2D(u_pic, v_uv); gl_FragColor = vec4(c.rgb * u_dim, c.a * u_alive); }`;

/** Parked only: a grid every 100 px and the hood line as measured on an X3, to photograph. */
const test = () => HEAD + `void main() {
    vec2 p = v_uv * vec2(1920.0, 720.0);
    vec2 g = min(mod(p, 100.0), 100.0 - mod(p, 100.0));
    float l = 1.0 - step(1.0, min(g.x, g.y));
    float h = 1.0 - step(2.0, min(abs(p.x - 960.0), abs(p.y - 360.0)));
    gl_FragColor = vec4(tint(mix(vec3(0.02), mix(vec3(0.5), ${ORANGE}, h), max(l, h))), u_alive * step(0.0, max(max(1210.0 - p.x, p.x - 1530.0), max(650.0 - p.y, p.y - 720.0))));
}`;
/* ---- the head-up display: black is see-through there ---- */
/**
 * The rev band as in the M head-up display of iDrive 7: a white line that climbs at 40 degrees, bends softly and runs on
 * dead level, the band hanging under it, notches down from the line, the leaning shift boxes over it. 69.8 px per
 * thousand all along the line (RAIL in hud_view.js has the same figures).
 * u_rev: revs in thousands (-1 none), boxes lit of six, 1 the last three red / 2 all red, 1 with boxes.
 */
const tach = () => HEAD + `uniform vec4 u_rev;
void main() {
    vec2 p = u_rect.xy + v_uv * u_rect.zw;
    vec2 q = p - vec2(287.9, 264.0), g = p - vec2(138.0, 228.0);
    float phi = atan(-q.x, -q.y);
    float n, s;
    if (q.x > 0.0) { n = p.y - 140.0; s = 178.4 + q.x; }
    else if (phi < 0.698 && q.y < 0.0) { n = 124.0 - length(q); s = 91.9 + (0.698 - phi) * 124.0; }
    else { n = dot(g, vec2(0.6428, 0.766)); s = dot(g, vec2(0.766, -0.6428)); }
    float val = s / 69.8;
    float along = smoothstep(-0.7, 0.7, s + 0.5) * smoothstep(-0.7, 0.7, 558.9 - s);
    float band = smoothstep(1.6, 2.6, n) * smoothstep(17.0, 16.0, n) * along;
    float zone = step(7.24, val), warm = step(6.2, val) * step(val, 7.24);
    float inset = smoothstep(4.6, 5.6, n) * smoothstep(13.4, 12.4, n);
    vec3 col = mix(mix(cool(vec3(0.30, 0.34, 0.39)), vec3(1.0, 0.82, 0.23), warm * inset), vec3(1.0, 0.23, 0.27), zone * inset);
    vec3 on = u_rev.z > 1.5 ? vec3(1.0, 0.23, 0.19) : mix(accL(), accR(), smoothstep(1.7, 4.3, val));
    col = mix(col, on, step(val, u_rev.x) * (1.0 - max(warm, zone) * inset));
    float a = band;
    float line = smoothstep(-2.0, -1.0, n) * smoothstep(2.2, 1.2, n) * along;
    float k = floor(val + 0.5);
    float px = abs(s - k * 69.8);
    float major = step(abs(fract(k * 0.5)), 0.1);
    float depth = mix(8.0, 11.5, major);
    float tick = smoothstep(0.7, -0.5, px - mix(3.6, 1.0, clamp(n / depth, 0.0, 1.0)) * mix(0.7, 1.0, major)) * step(0.0, n) * step(n, depth) * step(-0.05, val) * step(val, 8.05);
    float ptr = smoothstep(3.2, 2.2, abs(s - u_rev.x * 69.8)) * step(-5.0, n) * step(n, 21.0) * step(0.0, u_rev.x);
    float w = max(max(line, tick), ptr);
    col = mix(col, vec3(1.0), w);
    a = max(a, w);
    float bx = p.x - 262.0 - (134.0 - p.y) * 0.95;
    float cell = min(floor(bx / 42.6), 7.0), cx = bx - cell * 42.6, wd = cell > 6.5 ? 78.6 : 36.0;      // six amber boxes, a red one and a long red one
    float e = min(min(cx, wd - cx) * 0.725, min(p.y - 111.0, 134.0 - p.y));
    float in_ = clamp(e + 0.5, 0.0, 1.0) * step(0.0, cell);
    float last = step(5.5, cell);
    float lit = max(step(cell + 0.5, u_rev.y) * (1.0 - last), max(step(1.5, u_rev.z), step(0.5, u_rev.z) * (1.0 - last)));
    // the boxes fade like the band under them; flashing they go red to yellow, at the redline all of them are red
    float along2 = clamp(bx / 262.0, 0.0, 1.0);
    vec3 bc = mix(accL(), vec3(1.0, 0.137, 0.22), smoothstep(0.05, 0.85, along2));
    bc = mix(bc, mix(vec3(1.0, 0.16, 0.20), vec3(1.0, 0.84, 0.20), smoothstep(0.05, 0.75, along2)), step(0.5, u_rev.z) * (1.0 - step(1.5, u_rev.z)));
    bc = mix(bc, vec3(1.0, 0.23, 0.27), max(last, step(1.5, u_rev.z)));
    float rim = 1.0 - smoothstep(1.4, 2.4, e);
    col = mix(col, bc, step(0.001, in_));
    a = max(a, in_ * max(lit, rim));
    float gap = u_rev.x * 69.8 - s;
    float edge = step(2.5, u_acc.w) * step(u_acc.w, 3.5) * band * (1.0 - ptr) * step(3.0, gap) * step(gap, 6.5);
    gl_FragColor = vec4(mix(col, vec3(0.0), edge), a * u_alive);
}`;
/** Sport's and Track's revs on the head-up display: 32 leaning stripes, 250 rpm each. u_rev: thousands, the shift light (1 amber, 2 red). */
const stripes = () => HEAD + `uniform vec2 u_rev;
void main() {
    vec2 p = u_rect.xy + v_uv * u_rect.zw - vec2(153.6, 128.6);
    float x = p.x - (22.4 - p.y) * 0.55, n = floor(x / 15.4), q = x - n * 15.4;
    float a = clamp(min(q, 11.9 - q) * 0.88 + 0.5, 0.0, 1.0) * clamp(min(p.y, 22.4 - p.y) + 0.5, 0.0, 1.0) * step(0.0, n) * step(n, 31.0);
    vec3 off = n > 28.5 ? vec3(0.353, 0.11, 0.10) : n > 26.5 ? vec3(0.361, 0.29, 0.063) : cool(vec3(0.15, 0.19, 0.25));
    vec3 on = u_rev.y > 1.5 ? vec3(1.0, 0.23, 0.19) : u_rev.y > 0.5 ? vec3(1.0, 0.77, 0.0) : accR();
    gl_FragColor = vec4(n * 0.25 < u_rev.x ? on : off, a * u_alive);
}`;
/** Black over all of the head-up display: it hides the phone's map there (another app's layer) while other things show. The driver's symbol is drawn in it: no layer of its own. */
const black = () => HEAD + BADGE + `uniform sampler2D u_pic;
uniform float u_tri;
uniform vec4 u_a;
uniform vec2 u_wh;
uniform vec4 u_win;
void main() {
    vec2 q = (v_uv * vec2(800.0, 480.0) - u_a.xy) / max(u_a.zw, vec2(1.0));
    float in_ = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
    vec4 t = texture2D(u_pic, clamp(q * u_wh, vec2(0.5), max(u_wh - 0.5, vec2(0.5))) / vec2(140.0, 72.0));
    float a = t.a * in_;
    // the window for the phone's map: right of the gear, under the revs, its left side leaning
    vec2 p = v_uv * vec2(800.0, 480.0);
    float hole = smoothstep(0.0, 14.0, min(min(p.x - u_win.x - (u_win.w - p.y) * 0.3, u_win.z - p.x), min(p.y - u_win.y, u_win.w - p.y))) * step(1.0, u_win.z);
    gl_FragColor = vec4((u_tri > 0.5 ? badge(q * u_wh) : t.rgb) * a, (1.0 - hole) * u_alive);
}`;
/** The box with a widget's name, hanging from the widget's top edge: narrower below, lighter on its left, a soft shadow under it. u_t: its height and how far its sides come in. */
const tab = () => HEAD + `uniform vec2 u_t;
uniform float u_fade;
float inside(vec2 p, float grow) {
    float in_ = u_t.y * p.y / u_t.x * 0.90, d = min(p.x - in_, u_rect.z - p.x - in_) * 0.90;
    return min(d, u_t.x - p.y) + grow;
}
void main() {
    vec2 p = v_uv * u_rect.zw;
    float a = clamp(inside(p, 0.5), 0.0, 1.0), s = 0.5 * smoothstep(-11.0, 5.0, inside(p - vec2(3.0, 7.0), 0.0));
    float x = p.x / u_rect.z, e = smoothstep(2.5, 1.0, inside(p, 0.0)) * a;
    vec3 c = mix(cool(vec3(0.33, 0.61, 0.98)), cool(vec3(0.21, 0.43, 0.90)), x) + 0.05 * (1.0 - p.y / u_t.x) + 0.10 * e;
    float o = a + s * (1.0 - a);
    gl_FragColor = vec4(c * a / max(o, 0.001) * u_dim, o * u_fade * u_alive);
}`;
/** A picture the app drew (the turn's arrow, the lanes). */
const picture = () => HEAD + `uniform sampler2D u_pic;
void main() { vec4 c = texture2D(u_pic, v_uv); gl_FragColor = vec4(c.rgb, c.a * u_alive); }`;
/** The G-meter's ring and dot; u_dot from the middle, px. */
const dot = () => HEAD + `uniform vec2 u_dot;
void main() {
    vec2 p = (v_uv - 0.5) * u_rect.zw;
    float ring = 1.0 - smoothstep(0.9, 1.9, abs(length(p) - 29.0));
    float d = 1.0 - smoothstep(5.5, 6.6, length(p - u_dot));
    gl_FragColor = vec4(mix(vec3(1.0), accR(), d), max(ring, d) * u_alive);
}`;
/* ---- the car in 3D (car3d.js) ---- */
const PREC = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
const carVs = (uv) => `attribute vec3 a_position;
attribute vec3 a_normal;
attribute vec4 a_color;
${uv ? 'attribute vec2 a_texcoord;\n' : ''}uniform mat4 u_mvp;
uniform mat4 u_mv;
uniform mat4 u_normal;
varying vec3 v_n;
varying vec3 v_p;
varying vec4 v_c;
varying vec2 v_t;
void main() {
    gl_Position = u_mvp * vec4(a_position, 1.0);
    v_n = (u_normal * vec4(a_normal, 0.0)).xyz;
    v_p = (u_mv * vec4(a_position, 1.0)).xyz;
    v_c = a_color;
    v_t = ${uv ? 'a_texcoord' : 'vec2(0.0)'};
}`;
/** Paint in a dark studio: a soft light above, one low on each side. v_c.a: how glossy; near 1 it is a lamp. No texture but the badge's. */
const car = (kind) => PREC + `uniform float u_alive;
uniform float u_dim;
varying vec3 v_n;
varying vec3 v_p;
varying vec4 v_c;
varying vec2 v_t;
${kind === 'badge' ? 'uniform sampler2D u_badge;\n' : ''}void main() {
    vec3 n = normalize(v_n), v = normalize(-v_p);
    float nv = clamp(dot(n, v), 0.0, 1.0);
    vec3 r = reflect(-v, n);
    float gloss = min(v_c.a / 0.784, 1.0), lamp = step(0.9, v_c.a);
    float top = smoothstep(0.55, 0.80, r.y) * smoothstep(-0.9, 0.2, r.z + 0.6);
    float side = smoothstep(0.50, 0.72, abs(r.x)) * smoothstep(-0.10, 0.02, r.y) * (1.0 - smoothstep(0.24, 0.42, r.y));
    float sky = 0.10 + 0.16 * smoothstep(-0.05, 0.6, r.y);
    float fres = 0.05 + 0.95 * pow(1.0 - nv, 4.0);
    float lit = 0.46 + 0.56 * clamp(dot(n, normalize(vec3(0.25, 0.85, 0.55))), 0.0, 1.0) + 0.16 * nv;
    vec3 base = v_c.rgb;
    float a = 1.0;
${kind === 'badge' ? '    vec4 t = texture2D(u_badge, vec2(v_t.x, 1.0 - v_t.y)); base = t.rgb; a = t.a; lit += 0.35; gloss = 0.1;\n' : ''}    vec3 col = base * lit + vec3(0.86, 0.93, 1.0) * gloss * (0.36 * top + 0.44 * side + sky * fres + 0.12 * sky) * smoothstep(0.02, 0.16, nv);
    col = mix(col, base * (0.75 + 0.35 * nv), lamp);
${kind === 'glass' ? '    a = clamp(0.10 + 0.5 * fres + 0.25 * top, 0.0, 0.8); col = v_c.rgb * 0.4 + vec3(0.75, 0.85, 1.0) * (0.10 * top + 0.12 * fres);\n' : ''}    gl_FragColor = vec4(col * u_dim, a * u_alive);
}`;
/** Every shader's last step: u_cold, what Night Amber takes away from red, green and blue (nothing: 0). */
const warm = (f) => () => f().replace('void main()', 'uniform vec3 u_cold;\nvoid draw_()') + '\nvoid main() { draw_(); gl_FragColor.rgb *= 1.0 - u_cold; }';
module.exports = { carVs, car, plate: warm(plate), side: warm(side), mset: warm(mset), sign: warm(sign), band: warm(band), dials: warm(dials), bars: warm(bars), gmeter: warm(gmeter), mask: warm(mask), marks: warm(marks), pic: warm(pic), cover: warm(cover), still: warm(still), test: warm(test), tach: warm(tach), stripes: warm(stripes), black: warm(black), tab: warm(tab), boot: warm(boot), picture: warm(picture), dot: warm(dot), BARS, PLATE };
