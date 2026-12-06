// Draft Lines: on a superspeedway, cars running nose to tail in one line go a little faster the longer the line is.
// A line of 2 cars gets the smallest boost (minPct, 1 %), a line of fullLine cars or more the largest (maxPct, 3 %), with the sizes in
// between spread evenly. Every car in the line gets the line's boost, the car at the front too (it is pushed by the line behind it).
// A car that pulls out of a line (moves out from behind the car it was tucked in behind) gets pullOutPct (2 %) for pullOutMs.
// Lane boost: bottom / middle / top lane (thirds of the surface between the track's minrace and maxrace lines), each switched on with its own %.
//
// How: the AI car's engine driver-stat byte (car stat block + 0x8B, the byte AI Enhanced's Tandem / Side Drafting scale) is set to
// round(game value x factor). The game puts its own value back about every 18 ms, so it is re-applied every 25 ms, as AI Enhanced does.
// Only while the race is green, only cars at speed (not on pit road), never the player's car. When All In One NR2003's built-in AI Enhanced
// is writing the stat bytes itself, this does not write: the built-in one multiplies these factors into its own (one writer per byte).
'use strict';
const fs = require('fs');
const SB = require('../statbytes');      // the game's own stat-byte values, shared with the built-in AI Enhanced (no boost on a boost)
const path = require('path');
const gameExe = require('../gameexe');
const { parseLapFile } = require('../aie/lines');
const { Win32Memory } = require('../ai/memory');

const NCARS = 44;                          // AI Enhanced's slots: 0..42 AI (RaceControl car k + 2), 43 = you (RaceControl car 0)
const A = {
  TrackName: 0x8c6080, BaseDir: 0xf78868, SessionByte: 0x73bab8, TrackLen: 0xbddf2c, Flag: 7795076,
  CarBlock: 0xacca30, Ocd: 0x2214, Dlong: 11330202, Dlat: 11330230, VelX: 0x19EA, VelZ: 0x19EE,
  StatBase: 0xad25bd, StatEng: 0x8b,
  // the race's laps (the same addresses as racecontrol/addr.js), for the random lane boost's final lap
  LapsComplete: 7795072, SimState: 12500272, SessionNum: 12500457, NumSessions: 12500383, RaceLength: 12500413, RaceLengthQuickRace: 12500397,
};
const GREEN = [7, 0];                 // the flag byte: 7 green, 0 no flag shown (practice, green before RaceControl's flags); 1-6 caution / pace laps
const TICK_MS = 25, SLOW_MS = 500;

const DEFAULTS = {
  enabled: true,
  minPct: 1,          // boost of a 2-car line
  maxPct: 3,          // boost of a line of fullLine cars or more
  fullLine: 8,
  gap: 10,            // m, centre to centre: the car ahead counts as "in line" up to this far ahead (a car is about 5 m long)
  minGap: 4,          // m, centre to centre: a car closer than this is alongside (overlapping), not ahead
  lat: 1.2,           // m, side to side: how far off the car ahead's lane still counts as the same line
  minSpeed: 30,       // m/s (67 mph): slower cars (pit road, wrecked) are not part of a line
  pullOutPct: 2,      // boost of a car that pulls out of a line (it was tucked in behind a car and moves out of that lane)
  pullOutMs: 3000,    // how long the pull-out boost lasts; it ends early when the car is in a line again
  pullOutOn: true,    // the pull-out boost is switched on
  // Lane boost: the racing surface between the track's minrace and maxrace lines is split in three equal lanes; a car in a lane that is
  // switched on gets that lane's boost (multiplied with the line / pull-out boost)
  lanes: { enabled: false, bottom: { on: false, pct: 1 }, middle: { on: false, pct: 1 }, top: { on: false, pct: 1 },
    // Random lane boost: each lane that is switched on gets a random % between minPct and maxPct instead of its own pct. The amounts
    // change at a random time between minS and maxS seconds after the last change (never less than 30 s), and every 5 s on the final lap.
    random: { on: false, minPct: 0.5, maxPct: 3, minS: 30, maxS: 90 } },
  // Passing boost: a car alongside a car in the next lane, and faster than it, gets pass.pct until it is ahead (at most pass.maxMs at a time)
  pass: { on: false, pct: 2, maxMs: 6000 },
  maxTotalPct: 25,    // no car's combined boost goes above this
};
const FINAL_LAP_MS = 5000;            // random lane boost: the time between changes on the final lap
const MIN_RANDOM_S = 30;              // random lane boost: never less than this between changes before the final lap
const LANES = ['bottom', 'middle', 'top'];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function settings(c) {
  const s = Object.assign({}, DEFAULTS, c && typeof c === 'object' ? c : {});
  s.enabled = s.enabled !== false;
  s.minPct = clamp(num(s.minPct, DEFAULTS.minPct), 0, 25);
  s.maxPct = clamp(num(s.maxPct, DEFAULTS.maxPct), s.minPct, 25);
  s.fullLine = Math.round(clamp(num(s.fullLine, DEFAULTS.fullLine), 3, 20));
  s.pullOutPct = clamp(num(s.pullOutPct, DEFAULTS.pullOutPct), 0, 25);
  s.pullOutMs = Math.round(clamp(num(s.pullOutMs, DEFAULTS.pullOutMs), 500, 10000));
  s.pullOutOn = s.pullOutOn !== false;
  const L = c && c.lanes && typeof c.lanes === 'object' ? c.lanes : {};
  s.lanes = { enabled: L.enabled === true };
  for (const k of LANES) {
    const v = L[k] && typeof L[k] === 'object' ? L[k] : {};
    s.lanes[k] = { on: v.on === true, pct: clamp(num(v.pct, DEFAULTS.lanes[k].pct), 0, 25) };
  }
  const R = L.random && typeof L.random === 'object' ? L.random : {}, RD = DEFAULTS.lanes.random;
  const rMin = clamp(num(R.minPct, RD.minPct), 0, 25), rMinS = Math.round(clamp(num(R.minS, RD.minS), MIN_RANDOM_S, 600));
  s.lanes.random = { on: R.on === true, minPct: rMin, maxPct: clamp(num(R.maxPct, RD.maxPct), rMin, 25),
    minS: rMinS, maxS: Math.round(clamp(num(R.maxS, RD.maxS), rMinS, 900)) };
  const P = c && c.pass && typeof c.pass === 'object' ? c.pass : {};
  s.pass = { on: P.on === true, pct: clamp(num(P.pct, DEFAULTS.pass.pct), 0, 25), maxMs: Math.round(clamp(num(P.maxMs, DEFAULTS.pass.maxMs), 1000, 15000)) };
  s.maxTotalPct = clamp(num(s.maxTotalPct, DEFAULTS.maxTotalPct), 1, 25);
  for (const k of ['gap', 'minGap', 'lat', 'minSpeed']) s[k] = num(s[k], DEFAULTS[k]);
  return s;
}

// Daytona / Talladega (and tracks named like them), never a road course, roval or the beach course
// the track's own type from track.ini in its folder (track_type = 4 is a superspeedway); null when there is no loose track.ini to read
// (some tracks keep it packed in a .dat). The value may carry a comment: "track_type = 4   ; superspeedway".
function trackTypeOf(dir) {
  if (!dir) return null;
  let text = '';
  try { text = fs.readFileSync(path.join(dir, 'track.ini'), 'latin1'); } catch (e) { return null; }
  const m = /^[ \t]*track_type[ \t]*=[ \t]*(\d+)/im.exec(text);
  return m ? Number(m[1]) : null;
}
// a superspeedway: every track whose track.ini says track_type = 4 (Daytona, Talladega, and any other track built as one), else (no
// track.ini to read) the Daytona / Talladega names of the earlier rule
function superspeedwayOf(name, trackLen, type) {
  if (type !== null && type !== undefined) return type === 4;
  return isSuperspeedway(name, trackLen);
}
function isSuperspeedway(name, trackLen) {
  const s = String(name || '').toLowerCase();
  if (/(road|roval|beach|(^|[^a-z])rc([^a-z]|$))/.test(s)) return false;
  if (!/(talladega|daytona|dega|superspeedway)/.test(s)) return false;
  return !(trackLen > 0) || (trackLen >= 3800 && trackLen <= 4600);   // Daytona 4023 m, Talladega 4281 m (road and beach courses are longer)
}

// boost (as a fraction) for a line of n cars
function boostFor(n, o) {
  if (n < 2) return 0;
  const t = o.fullLine <= 2 ? 1 : Math.min(1, (n - 2) / (o.fullLine - 2));
  return (o.minPct + (o.maxPct - o.minPct) * t) / 100;
}

// cars[i] = { dlong, dlat, speed } | null (i = AI Enhanced slot) -> { f0: [44], lines: [[slots...] longest first], ahead: [44] (the car each is tucked in behind, -1) }
function lineBoost(cars, trackLen, o) {
  const wrap = (x) => { if (trackLen > 0) { if (x > trackLen / 2) x -= trackLen; if (x < -trackLen / 2) x += trackLen; } return x; };
  const ok = (c) => c && Number.isFinite(c.dlong) && Number.isFinite(c.dlat) && c.speed >= o.minSpeed;
  // the car straight ahead of each car: nearest one within gap and lat
  const ahead = new Array(NCARS).fill(-1), dist = new Array(NCARS).fill(Infinity);
  for (let i = 0; i < NCARS; i++) {
    if (!ok(cars[i])) continue;
    for (let j = 0; j < NCARS; j++) {
      if (j === i || !ok(cars[j])) continue;
      const d = wrap(cars[j].dlong - cars[i].dlong);
      if (d >= o.minGap && d <= o.gap && Math.abs(cars[j].dlat - cars[i].dlat) <= o.lat && d < dist[i]) { dist[i] = d; ahead[i] = j; }
    }
  }
  // a car has one car tucked in behind it: when two claim the same car ahead, the closer one is in line, the other is alongside
  const behind = new Array(NCARS).fill(-1);
  for (let i = 0; i < NCARS; i++) {
    const j = ahead[i]; if (j < 0) continue;
    const k = behind[j];
    if (k < 0 || dist[i] < dist[k] || (dist[i] === dist[k] && Math.abs(cars[i].dlat - cars[j].dlat) < Math.abs(cars[k].dlat - cars[j].dlat))) {
      if (k >= 0) ahead[k] = -1;
      behind[j] = i;
    } else ahead[i] = -1;
  }
  // walk each line from its front car back
  const f0 = new Array(NCARS).fill(1), lines = [], seen = new Array(NCARS).fill(false);
  for (let i = 0; i < NCARS; i++) {
    if (!ok(cars[i]) || ahead[i] >= 0 || behind[i] < 0) continue;            // i is the front of a line of 2 or more
    const line = [];
    for (let c = i; c >= 0 && !seen[c]; c = behind[c]) { seen[c] = true; line.push(c); }
    const b = boostFor(line.length, o);
    for (const c of line) f0[c] = 1 + b;
    lines.push(line);
  }
  lines.sort((a, b) => b.length - a.length);
  return { f0, lines, ahead };
}

// Pull-out boost. st: { prev: [44] last tick's car-ahead links, until: [44] ms the boost ends }. A car that was tucked in behind car j and
// now is more than lat to the side of j (still within gap x 2 of it front to back, so it pulled out rather than fell back) gets pullOutPct
// for pullOutMs. Its factor is the larger of that and its line boost; the boost ends early once it is tucked in behind a car again.
function pullOut(st, cars, r, now, o, trackLen) {
  const wrap = (x) => { if (trackLen > 0) { if (x > trackLen / 2) x -= trackLen; if (x < -trackLen / 2) x += trackLen; } return x; };
  if (!st.prev) st.prev = new Array(NCARS).fill(-1);
  if (!st.until) st.until = new Array(NCARS).fill(0);
  if (!st.li) { st.li = new Array(NCARS).fill(0); st.lj = new Array(NCARS).fill(0); }   // each car's and its car ahead's lateral, last tick tucked in
  const out = [];
  for (let i = 0; i < NCARS; i++) {
    const j = st.prev[i], c = cars[i];
    if (r.ahead[i] >= 0) { st.until[i] = 0; st.li[i] = c.dlat; st.lj[i] = cars[r.ahead[i]].dlat; }      // tucked in (again)
    else if (j >= 0 && c && cars[j] && c.speed >= o.minSpeed) {
      const d = wrap(cars[j].dlong - c.dlong);
      // it moved out of the lane itself: it went further sideways than the car ahead did (the car ahead moving over is not a pull-out)
      const moved = Math.abs(c.dlat - st.li[i]) >= Math.abs(cars[j].dlat - st.lj[i]);
      if (moved && Math.abs(c.dlat - cars[j].dlat) > o.lat && d > -o.gap && d <= o.gap * 2) { st.until[i] = now + o.pullOutMs; out.push(i); }
    }
    if (!c || c.speed < o.minSpeed) st.until[i] = 0;
    if (st.until[i] > now && o.pullOutPct > 0) r.f0[i] = Math.max(r.f0[i], 1 + o.pullOutPct / 100);
  }
  st.prev = r.ahead.slice();
  return out;
}

// Passing boost. st: { since: [44] ms each car started passing, 0 = not passing }. A car is passing when another car is in the next lane
// over (more than lat and at most lat x 4 to the side), from minGap behind it to gap x 2 ahead of it, and the car is at least 0.3 m/s
// faster. It gets pass.pct (multiplied into f0) while passing, for at most pass.maxMs in one go. -> the number of AI cars boosted.
function passBoost(st, cars, f0, now, o, trackLen) {
  const wrap = (x) => { if (trackLen > 0) { if (x > trackLen / 2) x -= trackLen; if (x < -trackLen / 2) x += trackLen; } return x; };
  if (!st.since) st.since = new Array(NCARS).fill(0);
  let n = 0;
  for (let i = 0; i < NCARS; i++) {
    const c = cars[i];
    let passing = false;
    if (c && c.speed >= o.minSpeed) {
      for (let j = 0; j < NCARS && !passing; j++) {
        const other = cars[j];
        if (j === i || !other || !(other.speed >= o.minSpeed)) continue;
        const d = wrap(other.dlong - c.dlong), side = Math.abs(other.dlat - c.dlat);
        passing = side > o.lat && side <= o.lat * 4 && d >= -o.minGap && d <= o.gap * 2 && c.speed - other.speed >= 0.3;
      }
    }
    if (!passing) { st.since[i] = 0; continue; }
    if (!st.since[i]) st.since[i] = now;
    if (now - st.since[i] > o.pass.maxMs) continue;          // passing for too long (side by side): no boost until it stops
    if (o.pass.pct > 0) { f0[i] *= 1 + o.pass.pct / 100; if (i < NCARS - 1) n++; }
  }
  return n;
}

// Random lane boost. st: { pct: [3] the % now (bottom, middle, top), next: ms of the next change, final, changes }. -> st.pct
// The first call picks the amounts. After that they change when `next` comes: a random time minS..maxS seconds later (minS is 30 or more),
// or 5 s later on the final lap. When the final lap starts, the next change comes within 5 s.
function randomLanes(st, now, o, finalLap, rand) {
  const R = o.lanes.random, r = rand || Math.random;
  const pick = () => Math.round((R.minPct + (R.maxPct - R.minPct) * r()) * 10) / 10;
  const wait = () => (finalLap ? FINAL_LAP_MS : Math.round((R.minS + (R.maxS - R.minS) * r()) * 1000));
  if (!st.pct) { st.pct = LANES.map(pick); st.next = now + wait(); st.final = finalLap; st.changes = 0; return st.pct; }
  if (finalLap && !st.final) st.next = Math.min(st.next, now + FINAL_LAP_MS);
  st.final = finalLap;
  if (now >= st.next) { st.pct = LANES.map(pick); st.next = now + wait(); st.changes++; }
  return st.pct;
}

// The lanes of a track from its lap files (tracks/<name>/minrace.lp, maxrace.lp, race.lp; the lateral column is in the same units as a
// car's dlat). Per point: lo / hi = the two edges of the racing surface. bottomLow: the bottom (inside) is the lo side.
// maxrace is the inside edge and minrace the outside edge, so the bottom is the side maxrace is on (at every Daytona / Talladega in the
// tracks folder maxrace is the hi side, the side pit road runs on).
function laneLines(dir) {
  const rd = (n) => { try { return parseLapFile(fs.readFileSync(path.join(dir, n + '.lp'))); } catch (e) { return null; } };
  const mn = rd('minrace'), mx = rd('maxrace');
  if (!mn || !mx) return null;
  const count = Math.min(mn.count, mx.count), lo = new Float32Array(count), hi = new Float32Array(count);
  let maxLo = 0;
  for (let p = 0; p < count; p++) {
    lo[p] = Math.min(mn.lat[p], mx.lat[p]); hi[p] = Math.max(mn.lat[p], mx.lat[p]);
    if (mx.lat[p] < mn.lat[p]) maxLo++;
  }
  return { count, lo, hi, bottomLow: maxLo * 2 > count };
}
// 0 bottom, 1 middle, 2 top (or -1 without lines)
function laneOf(L, dlong, dlat, trackLen) {
  if (!L || !(trackLen > 0) || !Number.isFinite(dlong) || !Number.isFinite(dlat)) return -1;
  let p = Math.floor(((dlong % trackLen) + trackLen) % trackLen / trackLen * L.count);
  p = clamp(p, 0, L.count - 1);
  const w = L.hi[p] - L.lo[p];
  if (!(w > 0.5)) return -1;
  let t = (dlat - L.lo[p]) / w;
  if (!L.bottomLow) t = 1 - t;
  return clamp(Math.floor(t * 3), 0, 2);
}

class DraftLineService {
  // opts: { getConfig, saveConfig, log, memory? (tests), statsWrittenElsewhere?: () => bool }
  constructor(opts) {
    this.opts = opts;
    this.mem = opts.memory || new Win32Memory(() => gameExe.names(opts.getConfig()), () => opts.getConfig().nr2003_exe || '');
    this.timer = null;
    this.reset();
  }
  reset() {
    this.attached = false; this.track = ''; this.trackLen = 0; this.session = 0; this.ss = false; this.green = false;
    this.f0 = new Array(NCARS).fill(1); this.lines = []; this.po = {}; this.pulled = 0; this.lanes = null; this.laneNote = ''; this.laneCount = [0, 0, 0]; this.orig = []; this.last = []; this._slowAt = 0; this.writing = false;
    this.ps = {}; this.passing = 0; this.rl = {}; this.final = false;
  }
  log(t) { try { if (this.opts.log) this.opts.log('[draft-lines] ' + t); } catch (e) { /* ignore */ } }
  cfg() {
    const c = this.opts.getConfig();
    const s = settings(c.draftLine);
    return s;
  }
  state() {
    const s = this.cfg();
    return {
      settings: s, attached: this.attached, track: this.track, superspeedway: this.ss, green: this.green, writing: this.writing,
      active: !!(running(s) && this.attached && this.ss && this.green),
      lanesFound: !!this.lanes, laneNote: this.laneNote, laneCount: this.laneCount.slice(),
      lines: this.lines.map(l => l.length), boosted: this.f0.slice(0, NCARS - 1).filter(x => x > 1).length,
      pullingOut: (this.po.until || []).slice(0, NCARS - 1).filter(t => t > Date.now()).length, pullOuts: this.pulled,
      passing: this.passing, finalLap: this.final,
      // the lane boost % in use now (the random amounts while random is on), and seconds to the next random change (-1: none)
      lanePct: LANES.map((k, i) => (s.lanes.random.on && this.rl.pct ? this.rl.pct[i] : s.lanes[k].pct)),
      nextChangeS: s.lanes.random.on && this.rl.next ? Math.max(0, Math.round((this.rl.next - Date.now()) / 1000)) : -1,
      randomChanges: this.rl.changes || 0,
    };
  }
  set(p) {
    const c = this.opts.getConfig();
    const q = p && typeof p === 'object' ? p : {}, cur = settings(c.draftLine);
    const next = Object.assign({}, cur, q);
    if (q.lanes && typeof q.lanes === 'object') {          // lanes merge one level deeper: { lanes: { top: { pct: 2 } } }
      next.lanes = Object.assign({}, cur.lanes);
      for (const [k, v] of Object.entries(q.lanes)) next.lanes[k] = v && typeof v === 'object' ? Object.assign({}, cur.lanes[k], v) : v;
    }
    if (q.pass && typeof q.pass === 'object') next.pass = Object.assign({}, cur.pass, q.pass);   // { pass: { pct: 3 } } keeps pass.on
    c.draftLine = settings(next);
    this.opts.saveConfig();
    this._restore();                                     // the game's values back now; the next tick (25 ms) applies the new settings
    return this.state();
  }
  // the factor for AI Enhanced slot i, for the built-in AI Enhanced to multiply into its engine factor
  factor(i) { const s = this.cfg(); return running(s) && this.ss && this.green ? (this.f0[i] || 1) : 1; }

  start() { this.timer = setInterval(() => this.tick(), TICK_MS); if (this.timer.unref) this.timer.unref(); }
  stop() { clearInterval(this.timer); this.timer = null; this._restore(); try { this.mem.detach(); } catch (e) { /* ignore */ } }

  tick(now = Date.now()) {
    try { this._tick(now); }
    catch (e) { if (now - (this._errAt || 0) > 60000) { this._errAt = now; this.log('error: ' + (e && e.message || e)); } }
  }
  _tick(now) {
    const s = this.cfg();
    if (!running(s)) { this._restore(); this.f0.fill(1); this.lines = []; this.laneCount = [0, 0, 0]; return; }
    const was = this.attached;
    this.attached = !!this.mem.attach();
    if (!this.attached) { if (was) this.reset(); return; }
    const m = this.mem;
    if (now - this._slowAt >= SLOW_MS) {
      this._slowAt = now;
      const name = m.readCString(A.TrackName, 64) || '';
      this.trackLen = m.readF32(A.TrackLen) || 0;
      this.session = m.readU8(A.SessionByte) || 0;
      if (name !== this.track) {
        this._restore(); this.track = name;
        let dir = '';
        if (name) { try { dir = this.opts.tracksDir ? this.opts.tracksDir(name) : path.join(m.readCString(A.BaseDir, 260) || '', 'tracks', name); } catch (e) { dir = ''; } }
        this.trackType = trackTypeOf(dir);                 // read once per track change
        this.ss = superspeedwayOf(name, this.trackLen, this.trackType);
        this.lanes = null; this.laneNote = ''; this.rl = {};
        if (name && this.ss) {
          this.lanes = dir ? laneLines(dir) : null;
          this.laneNote = this.lanes ? '' : 'This track has no minrace.lp / maxrace.lp in its folder, so its lanes are not known.';
        }
        const why = this.trackType !== null ? 'track_type = ' + this.trackType + ' in its track.ini' : 'no track.ini to read: by its name';
        if (name) this.log(`track ${name}: ${this.ss ? 'superspeedway' + (this.lanes ? ', lanes from its lap files' : ', no lap files: lane boost off') : 'not a superspeedway'} (${why})`);
      }
    }
    this.green = GREEN.includes(m.readU8(A.Flag));
    if (!this.ss || !this.green || !this.track) { this._restore(); this.f0.fill(1); this.lines = []; this.po = {}; this.ps = {}; this.passing = 0; this.laneCount = [0, 0, 0]; return; }
    const cars = [];
    for (let i = 0; i < NCARS; i++) {
      const rc = i < NCARS - 1 ? i + 2 : 0, b = A.CarBlock + rc * A.Ocd;
      const dlong = m.readF32(A.Dlong + rc * A.Ocd), dlat = m.readF32(A.Dlat + rc * A.Ocd);
      const vx = m.readF32(b + A.VelX), vz = m.readF32(b + A.VelZ);
      cars.push(dlong === null || dlat === null ? null : { dlong, dlat, speed: Math.hypot(vx || 0, vz || 0) });
    }
    const r = lineBoost(cars, this.trackLen, s);
    if (!s.enabled) r.f0.fill(1);                                   // line boost off (the links are still used for pull-outs)
    if (s.pullOutOn) { for (const i of pullOut(this.po, cars, r, now, s, this.trackLen)) if (i < NCARS - 1) this.pulled++; }
    else this.po = {};
    if (s.pass.on) this.passing = passBoost(this.ps, cars, r.f0, now, s, this.trackLen);
    else { this.ps = {}; this.passing = 0; }
    this.final = this._finalLap();
    const pcts = s.lanes.enabled && s.lanes.random.on ? randomLanes(this.rl, now, s, this.final, this.opts.random) : null;
    if (!pcts) this.rl = {};
    this.laneCount = laneBoost(r.f0, cars, this.lanes, this.trackLen, s, pcts);
    const cap = 1 + s.maxTotalPct / 100;
    for (let i = 0; i < NCARS; i++) if (r.f0[i] > cap) r.f0[i] = cap;
    this.f0 = r.f0; this.lines = r.lines;
    let elsewhere = false;
    try { elsewhere = !!(this.opts.statsWrittenElsewhere && this.opts.statsWrittenElsewhere()); } catch (e) { elsewhere = false; }
    if (elsewhere) { this._restore(); return; }       // the built-in AI Enhanced multiplies factor(i) into its own write
    this._write();
  }
  // the leader is on the last lap of the race (laps complete + 1 = the race length). opts.finalLap (tests) is used instead when given.
  _finalLap() {
    if (this.opts.finalLap) { try { return !!this.opts.finalLap(); } catch (e) { return false; } }
    const m = this.mem;
    const lc = m.readI32(A.LapsComplete), sim = m.readU8(A.SimState), ns = m.readU8(A.NumSessions), sn = m.readU8(A.SessionNum);
    if (lc === null || lc < 0 || (sim !== 2 && sim !== 3) || sn + 1 !== ns) return false;
    const len = m.readU16(ns !== 2 ? A.RaceLength : A.RaceLengthQuickRace);
    return len > 0 && lc + 1 === len;
  }
  _write() {
    const m = this.mem;
    this.writing = true;
    for (let i = 0; i < NCARS - 1; i++) {
      const a = A.StatBase + i * A.Ocd + A.StatEng;
      const cur = m.readU8(a);
      if (cur === null) continue;
      if (cur === 0) { this.last[i] = null; this.orig[i] = 0; SB.forget(a); continue; }        // no such car
      this.orig[i] = SB.base(a, cur);                                          // the game's value (never another AIO writer's boosted one)
      const target = Math.min(255, Math.round(this.orig[i] * (this.f0[i] || 1)));
      if (target !== cur) m.writeU8(a, target);
      this.last[i] = target === this.orig[i] ? null : target;
      SB.wrote(a, target, this.orig[i]);
    }
  }
  // put back the game's values this wrote
  _restore() {
    if (!this.writing) return;
    this.writing = false;
    try {
      if (this.attached) for (let i = 0; i < this.last.length; i++) {
        const l = this.last[i], o = this.orig[i];
        if (l == null || !o) continue;
        const a = A.StatBase + i * A.Ocd + A.StatEng;
        SB.restore(a, (x) => this.mem.readU8(x), (x, v) => this.mem.writeU8(x, v));
      }
    } catch (e) { /* game gone */ }
    this.last = []; this.orig = [];
  }
  registerIpc({ ipcMain }) {
    ipcMain.handle('draft-lines:state', () => this.state());
    ipcMain.handle('draft-lines:set', (_e, p) => this.set(p));
  }
}

// multiplies each car's factor by its lane's boost; -> AI cars at speed in each lane [bottom, middle, top]
// pcts (optional): [3] the % for each lane, used instead of each lane's own pct (the random lane boost)
function laneBoost(f0, cars, L, trackLen, o, pcts) {
  const count = [0, 0, 0];
  if (!L) return count;
  for (let i = 0; i < NCARS; i++) {
    const c = cars[i];
    if (!c || !(c.speed >= o.minSpeed)) continue;
    const k = laneOf(L, c.dlong, c.dlat, trackLen);
    if (k < 0) continue;
    if (i < NCARS - 1) count[k]++;
    const ln = o.lanes[LANES[k]];
    const p = pcts ? pcts[k] : ln.pct;
    if (o.lanes.enabled && ln.on && p > 0) f0[i] *= 1 + p / 100;
  }
  return count;
}
// anything switched on
function running(s) {
  const lanes = s.lanes && s.lanes.enabled && LANES.some(k => s.lanes[k].on && (s.lanes[k].pct > 0 || (s.lanes.random && s.lanes.random.on)));
  return !!(s.enabled || s.pullOutOn || (s.pass && s.pass.on) || lanes);
}

module.exports = { DraftLineService, trackTypeOf, superspeedwayOf, lineBoost, pullOut, passBoost, randomLanes, laneLines, laneOf, laneBoost, running, LANES, boostFor, isSuperspeedway, settings, DEFAULTS, A, FINAL_LAP_MS, MIN_RANDOM_S };
