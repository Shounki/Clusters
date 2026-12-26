'use strict';
/**
 * shaders.js - the theme's fragment shaders, GLSL ES 1.00 (v_uv 0,0 at the layer's top left). Node 8.
 * Small on purpose: at most one texture read, short loops with fixed bounds, few uniforms. Everything fades with u_alive,
 * which the watchdog lets go to 0 when the app hangs. Colours are straight (not premultiplied).
 */
const HEAD = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 v_uv;\nuniform vec4 u_rect;\nuniform float u_alive;\nuniform float u_dim;\n' + require('./accent').GLSL;
// u_mvp, u_mv, u_m, u_v, u_p and u_normal are the renderer's own: never a uniform's name here
const ORANGE = 'vec3(0.957, 0.416, 0.122)', RED = 'vec3(1.0, 0.169, 0.227)', WHITE = 'vec3(0.965, 0.945, 0.918)';

/** A background, with BMW's gear block left open and the window for the phone's map (u_map 1). */
const plate = (kind) => HEAD + `uniform sampler2D u_plate;
uniform vec4 u_gear;
uniform float u_map;
void main() {
    vec2 p = v_uv * vec2(1920.0, 720.0);
    vec3 raw = texture2D(u_plate, v_uv).rgb, col = cool(tintAt(raw, ${kind === 'm' ? '1900.0' : 'p.x'})) * u_dim;
    vec2 g = max(u_gear.xy - p, p - u_gear.xy - u_gear.zw);
    float a = step(0.0, max(g.x, g.y)), hole = 0.0, keep = 0.0;
${kind === 'road' ? `    // the map fills all there is between the two bands
    float m = min(p.x, 1920.0 - p.x), inner = p.y > 350.0 ? mix(236.0, 402.0, (p.y - 350.0) / 283.0) : mix(392.0, 236.0, (p.y - 67.0) / 283.0);
    hole = smoothstep(1.0, 4.0, m - inner) * smoothstep(66.0, 71.0, p.y) * smoothstep(634.0, 629.0, p.y);
    // what is printed on the picture stays, and it is darker behind the speed, the gear and the two dials
    float s1 = length((vec2(m, p.y) - vec2(450.0, 358.0)) / vec2(190.0, 105.0)), s2 = length((vec2(m, p.y) - vec2(470.0, 556.0)) / vec2(140.0, 85.0));
    keep = max(smoothstep(0.10, 0.22, max(raw.r, max(raw.g, raw.b))), 0.72 * max(1.0 - smoothstep(0.55, 1.05, s1), 1.0 - smoothstep(0.55, 1.05, s2)));
    // u_map 2: BMW's own map, which is drawn under the theme in the middle only (x 416..1504, y 120..600): a window inside that
    float c = abs(p.x - 960.0), e = (p.y < 350.0 ? mix(260.0, 370.0, (p.y - 92.0) / 258.0) : mix(370.0, 230.0, (p.y - 350.0) / 262.0)) - c;
    float win = smoothstep(1.0, 4.0, min(e * 0.9, min(p.y - 124.0, 596.0 - p.y))), own = step(1.5, u_map);
    hole = mix(hole, win, own); keep *= 1.0 - own;` : kind === 'm' ? `    // the left panel is the map
    float e = min(0.873 * (p.x - 60.0) - 0.488 * abs(p.y - 350.0), 0.866 * (874.0 - p.x) - 0.5 * (p.y - 78.0));
    hole = smoothstep(1.0, 3.0, min(e, min(p.y - 78.0, 622.0 - p.y)));` : ''}
    gl_FragColor = vec4(col, a * (1.0 - hole * (1.0 - keep) * min(u_map, 1.0)) * u_alive);
}`;
/** A picture drawn ahead, in the theme's colours: Sport's G circle and its three dials. */
const side = () => HEAD + `uniform sampler2D u_plate;
void main() {
    vec3 c = texture2D(u_plate, v_uv).rgb;
    gl_FragColor = vec4(cool(tint(c)) * u_dim, smoothstep(0.07, 0.16, max(c.r, max(c.g, c.b))) * u_alive);      // the black between is not drawn
}`;

/**
 * A speed or rev band, straight or bent once: filled from the bottom up to the value, a white pointer across it.
 * u_x / u_w: its outer edge and width at u_y (bottom, bend, top). u_rev: the pointer's y, the shift light (1 amber, 2 red),
 * how far the pointer reaches past the band. u_side 1: mirrored about the panel's middle.
 */
const band = () => HEAD + `uniform vec3 u_x;
uniform vec3 u_w;
uniform vec3 u_y;
uniform vec4 u_rev;
uniform vec2 u_side;
void main() {
    vec2 p = u_rect.xy + v_uv * u_rect.zw;
    float x = u_side.x > 0.5 ? 1920.0 - p.x : p.x;
    bool low = p.y > u_y.y;
    float t = low ? (p.y - u_y.y) / (u_y.x - u_y.y) : (p.y - u_y.z) / (u_y.y - u_y.z);
    float xo = low ? mix(u_x.y, u_x.x, t) : mix(u_x.z, u_x.y, t), w = low ? mix(u_w.y, u_w.x, t) : mix(u_w.z, u_w.y, t), d = x - xo;
    float lit = step(u_rev.x, p.y), a = mix(0.21, 0.92, lit) * smoothstep(-0.6, 0.6, d) * smoothstep(-0.6, 0.6, w - d) * step(u_y.z, p.y) * step(p.y, u_y.x);
    vec3 col = lit < 0.5 ? (u_side.y > 0.5 ? accR() : accL()) : u_rev.y > 1.5 ? vec3(1.0, 0.23, 0.19) : u_rev.y > 0.5 ? vec3(1.0, 0.77, 0.0) : u_side.y > 0.5 ? accR() : accL();
    float ptr = (1.0 - smoothstep(2.6, 3.8, abs(p.y - u_rev.x))) * smoothstep(-u_rev.z - 1.0, -u_rev.z, d) * smoothstep(-u_rev.z - 1.0, -u_rev.z, w - d);
    float edge = step(2.5, u_acc.w) * step(u_acc.w, 3.5) * step(3.6, p.y - u_rev.x) * step(p.y - u_rev.x, 8.0);      // a light colour: a dark edge keeps the pointer in sight
    col = mix(mix(col, vec3(0.04), edge), vec3(1.0), ptr);
    gl_FragColor = vec4(col * u_dim, max(a, ptr) * u_alive);
}`;

/**
 * Up to N leaning bars: u_a (x, y, w, h), u_b (lean, colour, alpha, 0). x is the bottom left corner. Colours: 0 the theme's
 * left one, 1 white, 2 an empty track, 3 a dim one, 4 the shift light's red, 5 the theme's right one, 6 the menu's patch,
 * 7 amber, 8 a light grey, 9 the menu's ground.
 */
const BARS = 10;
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
    return cool(vec3(0.059, 0.129, 0.22));
}
void main() {
    vec2 p = u_rect.xy + v_uv * u_rect.zw;
    vec4 o = vec4(0.0);
    for (int i = 0; i < ${BARS}; i++) {
        vec4 a = u_a[i], b = u_b[i];
        float x = p.x - a.x - (a.y + a.w - p.y) * b.x;
        float c = clamp(min(x, a.z - x) + 0.5, 0.0, 1.0) * clamp(min(p.y - a.y, a.y + a.w - p.y) + 0.5, 0.0, 1.0) * b.z;
        if (c > 0.0) o = vec4(mix(o.rgb, pick(b.y), o.a > 0.0 ? c : 1.0), max(o.a, c));
    }
    gl_FragColor = vec4(o.rgb * u_dim, o.a * u_alive);
}`;

/** The speed limit's white plate with its thin black line. */
const sign = () => HEAD + `void main() {
    vec2 h = u_rect.zw * 0.5, q = abs(v_uv * u_rect.zw - h) - h + 5.0;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 5.0;
    vec3 col = mix(vec3(0.96), vec3(0.08), clamp(1.6 - abs(d + 3.4), 0.0, 1.0));
    gl_FragColor = vec4(col * u_dim, clamp(0.5 - d, 0.0, 1.0) * u_alive);
}`;

/** The page's dark panel in Road (u_poly 1; cut off at u_poly.y for the wheel menu) and its coloured tab: u_tab middle, top, half width, height. */
const hex = () => HEAD + `uniform vec2 u_poly;
uniform vec4 u_tab;
void main() {
    vec2 p = u_rect.xy + v_uv * u_rect.zw;
    float m = abs(p.x - 960.0), e = p.y < 350.0 ? mix(260.0, 370.0, (p.y - 92.0) / 258.0) - m : mix(370.0, 230.0, (p.y - 350.0) / 262.0) - m;
    float a = u_poly.x * clamp(min(e * 0.9, min(p.y - 92.0, u_poly.y - p.y)) + 0.5, 0.0, 1.0);
    vec2 q = vec2(abs(p.x - u_tab.x), p.y - u_tab.y);
    float t = clamp(min((u_tab.z - q.y * 0.4 - q.x) * 0.93, min(q.y, u_tab.w - q.y)) + 0.5, 0.0, 1.0);
    gl_FragColor = vec4(mix(cool(vec3(0.051, 0.11, 0.188)), accL(), t) * u_dim, max(a, t) * u_alive);
}`;

/** The pages' small pictures, drawn for u_size px: u_page 1 no cover, 3 the car from above, 4 the G circle and its dot, 5 the dot alone (u_dot). */
const pic = () => HEAD + `uniform float u_page;
uniform vec2 u_dot;
uniform vec2 u_size;
float box(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
    vec2 p = (v_uv - 0.5) * u_size;
    vec3 col = vec3(1.0);
    float a = 0.0;
    if (u_page < 2.0) {
        a = 1.0;
        vec2 u = v_uv;
        col = cool(vec3(0.086, 0.212, 0.373));
        col = mix(col, accL(), step(1.0 - u.x * 1.83, u.y) * step(u.y, 1.0 - u.x * 0.7));
        col = mix(col, accR(), step(1.0 - (u.x - 0.347) * 0.888, u.y) * step(0.347, u.x));
    } else if (u_page < 3.5) {
        float body = box(p, vec2(46.0, 113.0), 26.0) + 0.05 * abs(p.x) * step(60.0, abs(p.y));
        float glass = min(box(p - vec2(0.0, -34.0), vec2(33.0 - 0.12 * (p.y + 34.0), 17.0), 7.0), box(p - vec2(0.0, 64.0), vec2(31.0 + 0.1 * (p.y - 64.0), 15.0), 7.0));
        glass = min(glass, box(vec2(abs(p.x) - 39.0, p.y - 13.0), vec2(3.0, 36.0), 2.5));
        a = 1.0 - smoothstep(-0.7, 0.7, body);
        col = mix(cool(vec3(0.56, 0.706, 0.84)), cool(vec3(0.086, 0.149, 0.227)), 1.0 - smoothstep(-0.7, 0.7, glass));
        float seam = abs(abs(p.x) - 20.0 - (p.y + 104.0) * -0.13);
        col = mix(col, cool(vec3(0.365, 0.498, 0.624)), (1.0 - smoothstep(0.6, 1.6, seam)) * step(p.y, -58.0));
    } else {
        float r = length(p), R = u_size.x * 0.489;
        if (u_page < 4.5) {
            float ring = min(abs(r - R), abs(r - R * 0.5)), ax = min(abs(p.x), abs(p.y));
            a = max(1.0 - smoothstep(1.0, 2.0, ring), (1.0 - smoothstep(0.6, 1.5, ax)) * step(r, R));
            col = cool(vec3(0.227, 0.294, 0.4));
        }
        float d = length(p - u_dot), w = 1.0 - smoothstep(12.5, 14.0, d), k = 1.0 - smoothstep(9.5, 11.0, d);
        col = mix(col, u_page < 4.5 ? vec3(1.0) : accR(), w); col = mix(col, accR(), k);
        a = max(a, w);
    }
    gl_FragColor = vec4(col * u_dim, a * u_alive);
}`;

/** The song's cover, its corners rounded. */
const cover = () => HEAD + `uniform sampler2D u_pic;
void main() {
    vec2 h = u_rect.zw * 0.5, q = abs(v_uv * u_rect.zw - h) - h + 12.0;
    float d = length(max(q, 0.0)) - 12.0;
    gl_FragColor = vec4(texture2D(u_pic, v_uv).rgb * u_dim, clamp(0.5 - d, 0.0, 1.0) * u_alive);
}`;

/** Parked only: a grid every 100 px and the hood line as measured on an X3, to photograph. */
const test = () => HEAD + `void main() {
    vec2 p = v_uv * vec2(1920.0, 720.0);
    vec2 g = min(mod(p, 100.0), 100.0 - mod(p, 100.0));
    float l = 1.0 - step(1.0, min(g.x, g.y));
    float h = 1.0 - step(2.0, min(abs(p.x - 960.0), abs(p.y - 360.0)));
    gl_FragColor = vec4(tint(mix(vec3(0.02), mix(vec3(0.5), ${ORANGE}, h), max(l, h))), u_alive);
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
    float zone = step(7.24, val), warm = step(6.2, val) * step(val, 7.16);
    float inset = smoothstep(4.6, 5.6, n) * smoothstep(13.4, 12.4, n);
    vec3 col = mix(mix(cool(vec3(0.30, 0.34, 0.39)), vec3(1.0, 0.82, 0.23), warm * inset), vec3(1.0, 0.23, 0.27), zone * inset);
    vec3 on = u_rev.z > 1.5 ? vec3(1.0, 0.23, 0.19) : accL();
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
    vec3 bc = mix(vec3(1.0, 0.82, 0.23), vec3(1.0, 0.23, 0.27), max(last, step(1.5, u_rev.z)));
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
/** Black over all of the head-up display: it hides the phone's map there (another app's layer) while other things show. */
const black = () => HEAD + `void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, u_alive); }`;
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
module.exports = { carVs, car, plate, side, sign, hex, band, bars, pic, cover, test, tach, stripes, black, picture, dot, BARS };
