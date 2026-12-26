'use strict';
/**
 * net.js - one small JSON file from the internet, through the MGU Store's uplink (app.json "mguInternet"). Node 8.
 * The head unit's own resolver does not reach the internet: names are looked up at the servers the uplink's lease names
 * (<data>/uplink.json or /run/mgu-uplink/lease.json, there only while online), as mgu-store's native/mgu-uplink describes.
 */
const dns = require('dns');
const fs = require('fs');
const https = require('https');
const net = require('net');
const path = require('path');
const MAX = 512 * 1024, WAIT_MS = 15000;
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
function servers(dir) {
    const l = read(path.join(dir || '.', 'uplink.json')) || read('/run/mgu-uplink/lease.json'), o = [];
    (l && Array.isArray(l.dns) ? l.dns : []).concat(['1.1.1.1', '8.8.8.8']).forEach((s) => { if (net.isIP(s) && o.indexOf(s) < 0) o.push(s); });
    return o;
}
/** Whether the uplink says the car is online. */
const online = (dir) => !!(read(path.join(dir || '.', 'uplink.json')) || read('/run/mgu-uplink/lease.json'));
/** host, path -> a promise of the parsed JSON. */
function getJson(host, p, dir) {
    return new Promise((ok, bad) => {
        let over = false, req = null;
        const end = (f, v) => { if (over) return; over = true; clearTimeout(timer); f(v); };
        const timer = setTimeout(() => { if (req) req.abort(); end(bad, new Error('no answer')); }, WAIT_MS);
        const lookup = (name, opt, cb) => {
            const done = typeof opt === 'function' ? opt : cb, all = opt && opt.all, r = new dns.Resolver();
            try { r.setServers(servers(dir)); } catch (e) { /* the defaults then */ }
            r.resolve4(name, (e, a) => { if (e || !a || !a.length) done(e || new Error('no address')); else if (all) done(null, a.map((x) => ({ address: x, family: 4 }))); else done(null, a[0], 4); });
        };
        req = https.get({ hostname: host, path: p, lookup, headers: { 'User-Agent': 'shounki-cluster/1.0 (github.com/Shounki/Clusters)', Accept: 'application/json', 'Accept-Language': 'en' } }, (res) => {
            const b = []; let n = 0;
            res.on('data', (d) => { n += d.length; if (n > MAX) { req.abort(); end(bad, new Error('too large')); } else b.push(d); });
            res.on('error', (e) => end(bad, e));
            res.on('end', () => { if (res.statusCode !== 200) { end(bad, new Error('HTTP ' + res.statusCode)); return; } try { end(ok, JSON.parse(Buffer.concat(b).toString('utf8'))); } catch (e) { end(bad, e); } });
        });
        req.on('error', (e) => end(bad, e));
    });
}
module.exports = { getJson, online, servers };
