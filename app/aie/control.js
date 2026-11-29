// All In One NR2003 runs the original AI Enhanced v0_2_2b.exe for the user: every setting is made in All In One NR2003 and AI Enhanced
// itself is never touched (its window is hidden).
//
// How: AI Enhanced keeps no settings file. Each special mode is one byte, set by its "Apply Special Modes" button from the tick boxes on its
// Special tab; the option values (the Options pop-ups) are floats it reads on every 25 ms tick; the Environment tab's "Apply" reads the
// three grip boxes and the Rubber Buildup box. So this:
//   - writes the option values straight into AI Enhanced (where its Options pop-ups put them),
//   - ticks the same boxes in AI Enhanced's own (hidden) window and posts the same button press a click makes, so AI Enhanced's own Apply
//     code runs (its checks, its "Optimize INI Settings" for tandem drafting, its environment thread),
//   - checks first everything that would make AI Enhanced stop with a message box (MultiGroove with Tandem; Awareness, Single Pack and
//     Self Spins before the track's lap files are loaded), so AI Enhanced never has to ask anything,
//   - holds a module off whenever AI Ownership gives its aspect to another app or to NR2003.
//
// Every address was found in AI Enhanced v0_2_2b.exe by matching the code that uses it against v0_2_1b (where the values were verified
// against the running program) and the defaults compiled into both exes agree; each one is checked again in the running exe against an
// instruction that uses it before anything is written. Another build is left alone.
'use strict';

const IMAGE_BASE = 0x400000;
// special modes: the byte its tick reads, the tick instruction that reads it, the Special tab tick box (window handle global), aspect
const MODULES = {
  tandem:      { flag: 0x4e1b60, site: 0x4307e0, box: 0x4e1b3c, boxSite: 0x41a01a, aspect: 'bumpDraft',    name: 'Tandem drafting' },
  singlePack:  { flag: 0x4e1b61, site: 0x431a17, box: 0x4e1b40, boxSite: 0x41a02b, aspect: 'packStrategy', name: 'Single pack', lapFiles: true },
  sideDraft:   { flag: 0x4e1b62, site: 0x431a59, box: 0x4e1b44, boxSite: 0x41a048, aspect: 'sideDraft',    name: 'Side drafting' },
  pitAdjust:   { flag: 0x4e1b63, site: 0x431a7f, box: 0x4e1b48, boxSite: 0x41a060, aspect: 'pitVariation', name: 'Pit adjustments' },
  longRun:     { flag: 0x4e1b64, site: 0x431aac, box: 0x4e1b4c, boxSite: 0x41a07b, aspect: 'longRun',      name: 'Long run spread' },
  multiGroove: { flag: 0x4e1b66, site: 0x430b6f, box: 0x4e1af4, boxSite: 0x41a1e0, aspect: 'grooves',      name: 'MultiGroove', lapFiles: true },
  awareness:   { flag: 0x4e1b67, site: 0x430b78, box: 0x4e1b50, boxSite: 0x41a096, aspect: 'awareness',    name: 'Awareness', lapFiles: true },
  selfSpins:   { flag: 0x4e1b68, site: 0x430b81, box: 0x4e1b54, boxSite: 0x41a0b3, aspect: 'selfSpins',    name: 'Self spins', lapFiles: true },
};
const SPECIAL_APPLY_ID = 0xfaf;     // "Apply Special Modes" (its parent is the Special tab, the tick boxes' parent)
// Environment tab
const ENV = {
  flag: 0x4e1b65, flagSite: 0x431bf2, rubberFlag: 0x4e1b69, rubberSite: 0x431067,
  base: 0x4df0f0, maxrace: 0x4df0f4, minrace: 0x4df0f8, valueSite: [0x41902a, 4, 0x4df0f0],
  boxes: { base: [0x4e1b6c, 0x418fca], maxrace: [0x4e1b70, 0x418ff0], minrace: [0x4e1b74, 0x419016], rubber: [0x4e1b58, 0x424528] },
  applyId: 0xfc3, cleanId: 0xfc9,
};
// the track's lap files are loaded when these three std::vectors are not empty (AI Enhanced's own test before Awareness / Single Pack /
// Self Spins, 0x41a0d9-0x41a0ff): [begin, end] pairs
// AI Enhanced's own track folder load: its monitor thread (0x41a840) starts it only when NR2003's byte 0x97b114 goes from 0 to non-zero
// (0x41a8da / 0x41a98e call 0x42f9d0: a thread that waits 4 s, then reads the game's folder 0xf78868 + track 0x8c6080 and loads
// race / minrace / maxrace.lp). When that edge is missed the lap files never load. 0x42f9d0 takes no arguments and only starts that
// thread, so it is called the same way here. 0x4e1b78 counts loads waiting to start, 0x4e19c7 is set while one runs.
const TRACK_LOAD = { fn: 0x42f9d0, pending: 0x4e1b78, pendingSite: 0x42f9f5, loading: 0x4e19c7, loadingSite: 0x4334bf };
const LAP_VECTORS = [[0x4e335c, 0x4e3360], [0x4e3068, 0x4e306c], [0x4e2fa4, 0x4e2fa8]];
const LAP_SITES = [[0x41a0d9, 2, 0x4e335c], [0x41a0df, 2, 0x4e3360], [0x41a0e7, 1, 0x4e3068], [0x41a0ec, 2, 0x4e306c], [0x41a0f4, 1, 0x4e2fa4], [0x41a0f9, 2, 0x4e2fa8]];
// option values: [setting key, address, 'f' float | 'i' int | 'b' byte]; each block is checked against one instruction that uses it
const OPTIONS = {
  tandem: [['optimizeIni', 0x4df000, 'b'], ['ablonThr', 0x4df004, 'f'], ['bclonThr', 0x4df008, 'f'], ['latThr', 0x4df00c, 'f'], ['boostMult', 0x4df010, 'f'],
    ['slowMult', 0x4df014, 'f'], ['adBehindMin', 0x4df018, 'f'], ['adBehindMax', 0x4df01c, 'f'], ['congestionLon', 0x4df020, 'f'], ['congestionN', 0x4df024, 'i']],
  singlePack: [['gap', 0x4df028, 'f'], ['coverage', 0x4df02c, 'f']],
  sideDraft: [['lonWinBak', 0x4df030, 'f'], ['latWin', 0x4df034, 'f'], ['latWinBak', 0x4df038, 'f'], ['rearLonWin', 0x4df03c, 'f'], ['engRight', 0x4df040, 'f'],
    ['engLeft', 0x4df044, 'f'], ['chsRight', 0x4df048, 'f'], ['chsLeft', 0x4df04c, 'f'], ['chsBehind', 0x4df050, 'f'], ['playerEngScale', 0x4df054, 'f'], ['slideAmount', 0x4df058, 'f']],
  pitAdjust: [['engVariance', 0x4df05c, 'f'], ['chsVariance', 0x4df060, 'f']],
  longRun: [['maxChsChange', 0x4df064, 'f']],
  rubber: [['rate', 0x4df0a8, 'f'], ['gripMult', 0x4df0ac, 'f']],
};
// MultiGroove's groove bounds (its Options pop-up): which lap line each side of the grooves follows. 0 = minrace.lp, 1 = maxrace.lp,
// 2 = race.lp (the loader 0x458c1e-0x458efa puts minrace.lp in 0x4e3014, maxrace.lp in 0x4e33d0, race.lp in 0x4e3480, and the bound
// picks one of those). AI Enhanced's own defaults: left race.lp, right minrace.lp.
// They are NOT read live: AI Enhanced's worker thread (0x430200) copies the three lap lines and reads both bounds ONCE when it starts
// (0x430f01-0x430f67, 0x4312e5 / 0x4313de), and "Apply Special Modes" (0xfaf) is what stops (0x434100) and restarts it. So the bounds
// are written first and Apply is pressed again whenever the bounds or the loaded lap files change.
// How MultiGroove then works (0x4321af-0x432501): each of the 44 car slots gets a random fraction 0..1 at thread start (squared toward
// both ends); a car that is in clean air (7 m clear ahead and behind) and inside the maxrace.lp..minrace.lp corridor rewrites the shared
// groove line at its spot to left + fraction * (right - left), record for record. With the default left bound (race.lp) the span
// collapses where race.lp runs out by the wall (turn entry and exit), so the cars bunch near the outside there.
// RaceLab's protected rows use the corridor maxrace.lp (inside) to minrace.lp (outside), the same two files record for record
// (its log: "orientation=minrace-outside,maxrace-inside", records = the lp record count). Bounds left 1, right 0 are that corridor.
const MG_BOUNDS = { left: 0x4df0e8, right: 0x4e1ae8 };
const MG_SITES = [[0x4312e5, 1, MG_BOUNDS.left], [0x4313de, 1, MG_BOUNDS.right]];
const MG_LINES = [0x4e3014, 0x4e33d0, 0x4e3480];          // minrace / maxrace / race line objects the thread copies
const MG_LINE_SITES = [[0x430f28, 1, 0x4e3014], [0x430f5b, 1, 0x4e33d0], [0x430ecc, 1, 0x4e3480]];
const LINE_NAME = ['minrace.lp', 'maxrace.lp', 'race.lp'];
const OPTION_SITES = [[0x41a6fd, 2, 0x4df000], [0x423fbb, 2, 0x4df004], [0x44f0da, 4, 0x4df028], [0x423fd9, 2, 0x4df030], [0x42b253, 4, 0x4df05c],
  [0x42f05f, 4, 0x4df064], [0x42f6dd, 1, 0x4df0a8], [0x46ac8d, 4, 0x4df0ac]];

// the settings page: label, default, min, max, step ('i' = whole number), help; `ui: false` = not shown in AI Enhanced's own Options either
const FIELDS = {
  tandem: {
    ablonThr: ['Tandem gap threshold (m)', 7, 1, 30, 0.5, 'How far ahead car B can be from car A (front bumper to front bumper) for the two to pair up.'],
    latThr: ['Lateral threshold (m)', 1, 0.1, 5, 0.1, 'How close sideways two cars must be to count as one tandem.'],
    boostMult: ['Engine boost multiplier', 1.7, 1, 3, 0.05, 'Engine multiplier for the pushing car when nothing is right ahead of its partner.'],
    congestionLon: ['Congestion ahead window (m)', 40, 5, 200, 1, 'How far ahead each car looks for traffic; enough cars in it and it slows to keep the pack from bunching.'],
    congestionN: ['Congestion car count', 6, 1, 40, 1, 'Cars that must be in the window to slow down.', 'i'],
    slowMult: ['Slow multiplier', 0, 0, 1, 0.05, 'Speed multiplier for a car that should slow down (a chain of three, or congestion). Lower slows more.'],
    optimizeIni: ['Optimize INI settings', true, 0, 1, 1, 'AI Enhanced sets drafting distance 0, crashing yaw 1.0/1.0, dlat pad 1.1 and drag 1.15 when tandem drafting is applied (highly recommended).', 'b'],
    bclonThr: ['Partner window (m)', 10, 1, 40, 0.5, '', 'f', false],
    adBehindMin: ['Behind min (m)', 9, 0, 40, 0.5, '', 'f', false],
    adBehindMax: ['Behind max (m)', 10, 0, 40, 0.5, '', 'f', false],
  },
  singlePack: {
    gap: ['Pack gap threshold (m)', 30, 5, 300, 1, 'A gap bigger than this between two cars is a break in the pack: the cars ahead of it slow down and wait.'],
    coverage: ['Field coverage fraction', 0.8, 0.1, 1, 0.05, 'Share of the field (from the front) that is checked for breaks, so one slow car does not hold everyone up.'],
  },
  sideDraft: {
    lonWinBak: ['Side window length (m)', 4.7, 1, 10, 0.1, 'How far back from a car\'s front bumper a car alongside slows it down (shorter cars: lower).'],
    latWin: ['Side window height (m)', 4, 1, 10, 0.1, 'How far sideways a car can be and still count as side by side.'],
    engRight: ['Speed multiplier, car to the right', 0.5, 0, 1.5, 0.05, 'Lower slows the car in the left lane more.'],
    engLeft: ['Speed multiplier, car to the left', 0.75, 0, 1.5, 0.05, 'Lower slows the car in the right lane more.'],
    chsRight: ['Grip multiplier, car to the right', 0.75, 0, 1.5, 0.05, 'Less grip makes the car unsettled and wash up the corner.'],
    chsLeft: ['Grip multiplier, car to the left', 0.9, 0, 1.5, 0.05, ''],
    rearLonWin: ['Rear window length (m)', 6, 1, 20, 0.1, 'How far behind a car still counts as close behind.'],
    latWinBak: ['Rear window width (m)', 2, 0.1, 10, 0.1, 'How far sideways a car behind can be and still count.'],
    chsBehind: ['Grip multiplier, car close behind', 0.75, 0, 1.5, 0.05, 'Lower: more grip lost when a car tailgates.'],
    slideAmount: ['AI slide amount', 1, 0, 2, 0.05, 'How much the AI slides up the track when side drafted (only their reaction, not the physics). Above 0.5 with MultiGroove can cause many wrecks.'],
    playerEngScale: ['Player effect scale', 0.4, 0, 1, 0.05, '', 'f', false],
  },
  pitAdjust: {
    engVariance: ['Engine variance', 0.125, 0, 0.5, 0.005, 'Largest random engine change on pit exit, either way.'],
    chsVariance: ['Chassis variance', 0.0625, 0, 0.5, 0.005, 'Largest random grip change on pit exit, either way.'],
  },
  longRun: {
    maxChsChange: ['Max grip change', 0.04, 0, 0.3, 0.005, 'Largest grip change by the end of a run (0.04 = up to 4% more or less). Resets at each stop.'],
  },
  rubber: {
    rate: ['Rubber rate', 1, 0, 10, 0.1, 'How fast rubber builds up.'],
    gripMult: ['Grip with full rubber', 1.05, 1, 1.5, 0.01, 'Grip multiplier where the rubber is thickest.'],
  },
  // random rubber: picked when a track loads (and each session when chosen, or with Roll now), in place of the rate and grip above
  rubberRandom: {
    rateMin: ['Rate from', 0.5, 0, 10, 0.1, ''],
    rateMax: ['Rate up to', 2, 0, 10, 0.1, ''],
    gripMin: ['Full-rubber grip from', 1.02, 1, 1.5, 0.01, ''],
    gripMax: ['Full-rubber grip up to', 1.1, 1, 1.5, 0.01, ''],
  },
  grip: {
    base: ['Base grip multiplier', 1, 0.5, 1.5, 0.01, '1.0 = no change. Above 1 more grip everywhere, below 1 less.'],
    maxrace: ['Maxrace (inside) grip', 1, 0.5, 1.5, 0.01, 'Grip at the inside bound of the track.'],
    minrace: ['Minrace (outside) grip', 1, 0.5, 1.5, 0.01, 'Grip at the outside bound of the track.'],
  },
};
const MODULE_KEYS = Object.keys(MODULES);
const DEFAULTS = (() => {
  const d = { enabled: false, hideWindow: true, startWithGame: true };
  for (const k of MODULE_KEYS) d[k] = { on: false };
  for (const [k, f] of Object.entries(FIELDS)) { d[k] = d[k] || {}; for (const [o, def] of Object.entries(f)) d[k][o] = def[1]; }
  d.rubber.on = false;
  d.rubberRandom.on = false; d.rubberRandom.eachSession = false;
  d.multiGroove.bounds = 'aie';            // 'racelab': the grooves span RaceLab's track corridor for the loaded track
  return d;
})();
const clampField = (spec, v) => {
  if (spec[6] === 'b') return v === true || v === 1 || v === '1' || v === 'true';
  const n = Number(v);
  if (!Number.isFinite(n)) return spec[1];
  const c = Math.max(spec[2], Math.min(spec[3], n));
  return spec[6] === 'i' ? Math.round(c) : Math.round(c * 10000) / 10000;
};
// the stored settings, completed and clamped
function settings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, out = JSON.parse(JSON.stringify(DEFAULTS));
  for (const k of ['enabled', 'hideWindow', 'startWithGame']) if (typeof r[k] === 'boolean') out[k] = r[k];
  for (const k of [...MODULE_KEYS, 'rubber', 'rubberRandom']) if (r[k] && typeof r[k].on === 'boolean') out[k].on = r[k].on;
  if (r.rubberRandom && typeof r.rubberRandom.eachSession === 'boolean') out.rubberRandom.eachSession = r.rubberRandom.eachSession;
  if (r.multiGroove && (r.multiGroove.bounds === 'racelab' || r.multiGroove.bounds === 'aie')) out.multiGroove.bounds = r.multiGroove.bounds;
  for (const [k, f] of Object.entries(FIELDS)) for (const [o, spec] of Object.entries(f)) if (r[k] && o in r[k]) out[k][o] = clampField(spec, r[k][o]);
  return out;
}
const near = (a, b) => a !== null && Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(b));
const fmt = (v) => String(Math.round(Number(v) * 10000) / 10000);

class AieControl {
  // opts: mem (Win32Memory on the AI Enhanced exe), win (aie/win32ui.js win), getConfig, saveConfig, owner(aspect) -> 'aie'|..., log,
  //       gameRunning() -> bool, launch() -> starts AI Enhanced, now()
  constructor(opts) {
    this.opts = opts; this.mem = opts.mem; this.win = opts.win;
    this.now = opts.now || Date.now;
    this.pid = 0; this.ok = false; this.note = ''; this.state_ = 'idle';
    this.hidden = 0; this.applyAt = 0; this.applyTries = 0; this.envAt = 0; this.envTries = 0; this.launchAt = 0;
    this.blocked = []; this.wanted = {}; this.running = {}; this.lapFiles = false; this.dismissed = 0;
    this.rnd = opts.rnd || Math.random; this.rolled = null; this.track = ''; this.session = -1;
  }
  log(t) { try { if (this.opts.log) this.opts.log('[aie control] ' + t); } catch (e) { /* ignore */ } }
  cfg() { const c = this.opts.getConfig(); c.aieControl = settings(c.aieControl); return c.aieControl; }
  set(p) {
    const c = this.opts.getConfig(), cur = this.cfg(), next = JSON.parse(JSON.stringify(cur));
    const q = p && typeof p === 'object' ? p : {};
    for (const k of ['enabled', 'hideWindow', 'startWithGame']) if (typeof q[k] === 'boolean') next[k] = q[k];
    for (const k of [...MODULE_KEYS, ...Object.keys(FIELDS)]) if (q[k] && typeof q[k] === 'object') Object.assign(next[k] = next[k] || {}, q[k]);
    c.aieControl = settings(next);
    // AI Enhanced cannot run MultiGroove and Tandem together (it keeps MultiGroove): the one just switched on wins here
    const s = c.aieControl;
    if (s.multiGroove.on && s.tandem.on) { if (q.tandem && q.tandem.on) s.multiGroove.on = false; else s.tandem.on = false; }
    this.opts.saveConfig();
    this.applyTries = 0; this.envTries = 0; this.applyAt = 0; this.envAt = 0;
    if (q.enabled === false) this._release();
    if (s.rubberRandom.on && (!this.rolled || (q.rubberRandom && ['rateMin', 'rateMax', 'gripMin', 'gripMax'].some(k => k in q.rubberRandom)))) this.roll(this.rolled ? 'new limits' : 'random rubber switched on');
    return this.state();
  }
  // random rubber: a rate and a full-rubber grip inside the limits (the order of the two limits does not matter)
  roll(why) {
    const r = this.cfg().rubberRandom, round = (v) => Math.round(v * 100) / 100;
    const pick = (a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b); return round(lo + this.rnd() * (hi - lo)); };
    this.rolled = { rate: Math.max(0, pick(r.rateMin, r.rateMax)), gripMult: Math.max(1, pick(r.gripMin, r.gripMax)), why: why || 'rolled', at: this.now() };
    this.log('random rubber (' + this.rolled.why + '): rate ' + this.rolled.rate + ', grip at full rubber ' + this.rolled.gripMult);
    return this.rolled;
  }
  // the rubber rate and grip in use: the random pick while random rubber is on
  rubberValues(s) {
    s = s || this.cfg();
    return s.rubberRandom.on && this.rolled ? { rate: this.rolled.rate, gripMult: this.rolled.gripMult } : { rate: s.rubber.rate, gripMult: s.rubber.gripMult };
  }
  cleanTrack() {
    if (!this.ok || !this.cfg().enabled) return { ok: false, message: 'All In One NR2003 is not running AI Enhanced right now.' };
    const page = this._envPage();
    if (!page || !this.win.pressButton(page, ENV.cleanId)) return { ok: false, message: 'Could not reach AI Enhanced.' };
    this.cleanAt = this.now(); this.log('Clean Track pressed');
    return { ok: true, message: 'Rubber cleared from the track.' };
  }
  _va(a) { return (this.mem.base || IMAGE_BASE) + (a - IMAGE_BASE); }
  _verify() {
    const u32 = (site, off) => this.mem.readU32(this._va(site) + off);
    for (const m of Object.values(MODULES)) {
      const b = this.mem.readBytes(this._va(m.site), 6);
      if (!b || b[0] !== 0x80 || b[1] !== 0x3d || b.readUInt32LE(2) !== this._va(m.flag)) return 'special mode ' + m.name;
      if (u32(m.boxSite, 2) !== this._va(m.box)) return m.name + ' tick box';
    }
    for (const [site, flag] of [[ENV.flagSite, ENV.flag], [ENV.rubberSite, ENV.rubberFlag]]) {
      const b = this.mem.readBytes(this._va(site), 6);
      if (!b || b[0] !== 0x80 || b[1] !== 0x3d || b.readUInt32LE(2) !== this._va(flag)) return 'environment';
    }
    for (const [box, site] of Object.values(ENV.boxes)) if (u32(site, 2) !== this._va(box)) return 'environment boxes';
    for (const [site, off, addr] of [ENV.valueSite, ...LAP_SITES, ...OPTION_SITES, ...MG_SITES, ...MG_LINE_SITES]) if (u32(site, off) !== this._va(addr)) return 'value at ' + addr.toString(16);
    { const b = this.mem.readBytes(this._va(TRACK_LOAD.pendingSite), 7), c = this.mem.readBytes(this._va(TRACK_LOAD.loadingSite), 5);
      if (!b || b[0] !== 0xf0 || b[1] !== 0xff || b[2] !== 0x05 || b.readUInt32LE(3) !== this._va(TRACK_LOAD.pending)) return 'track folder load';
      if (!c || c[0] !== 0xb9 || c.readUInt32LE(1) !== this._va(TRACK_LOAD.loading)) return 'track folder load flag'; }
    return '';
  }
  // the lap files are not loaded although NR2003 has a track and a session: AI Enhanced's own track folder load is started (it missed
  // the session start). Only after 10 s like that (AI Enhanced waits 4 s itself), at most 3 times per track, 15 s apart.
  _trackLoad(g, now) {
    const track = g && g.track ? String(g.track).toLowerCase() : '';
    const busy = this.mem.readU8(this._va(TRACK_LOAD.loading)) !== 0 || this.mem.readU32(this._va(TRACK_LOAD.pending)) !== 0;
    if (this.lapFiles || !track || !(g.inSession !== undefined ? g.inSession : g.session) || busy) { if (this.lapFiles || !track) this.loadSince = 0; return; }
    if (this.loadTrack !== track) { this.loadTrack = track; this.loadTries = 0; this.loadSince = 0; }
    if (!this.loadSince) { this.loadSince = now; return; }
    if (now - this.loadSince < 10000 || now - (this.loadAt || 0) < 15000 || this.loadTries >= 3) return;
    this.loadTries++; this.loadAt = now;
    let ok = false;
    try { ok = !!this.mem.callGame(this._va(TRACK_LOAD.fn)); } catch (e) { ok = false; }
    this.log('AI Enhanced had not loaded the lap files for ' + g.track + ': ' + (ok ? 'started its own track folder load' : 'could not start its track folder load') + ' (try ' + this.loadTries + ' of 3)');
  }
  _hwnd(global) { const h = this.mem.readU32(this._va(global)); return h && this.win.isWindow(h) ? h : 0; }
  _specialPage() { const h = this._hwnd(MODULES.tandem.box); return h ? this.win.parent(h) : 0; }
  _envPage() { const h = this._hwnd(ENV.boxes.base[0]); return h ? this.win.parent(h) : 0; }
  _lapFilesLoaded() {
    for (const [b, e] of LAP_VECTORS) { const x = this.mem.readU32(this._va(b)), y = this.mem.readU32(this._va(e)); if (!x || x === y) return false; }
    return true;
  }
  // MultiGroove's bounds. 'racelab' = protected rows' corridor: maxrace.lp (inside) to minrace.lp (outside), written as soon as AI Enhanced
  // is attached (RaceLab only loads and logs its corridor while protected rows run, so nothing waits for it; when its log has the
  // corridor of the loaded track it is shown as a check). AI Enhanced's own choice is kept and written back when this is off.
  _mgBounds(s) {
    const left = this._va(MG_BOUNDS.left), right = this._va(MG_BOUNDS.right);
    const want = s.multiGroove.bounds === 'racelab';
    if (want) {
      if (!this.mgOwn) this.mgOwn = { left: this.mem.readI32(left), right: this.mem.readI32(right) };
      let n = 0;
      if (this.mem.readI32(left) !== 1) { this.mem.writeI32(left, 1); n++; }
      if (this.mem.readI32(right) !== 0) { this.mem.writeI32(right, 0); n++; }
      let corridor = null;
      try { corridor = this.opts.raceLabCorridor ? this.opts.raceLabCorridor() : null; } catch (e) { corridor = null; }
      const check = corridor ? ` (RaceLab's corridor for ${corridor.track}: ${corridor.records} records, ${corridor.orientation})` : '';
      if (n) this.log("MultiGroove bounds: protected rows' corridor, left maxrace.lp (inside) to right minrace.lp (outside)" + check);
      this.mgNote = "Protected rows' corridor: maxrace.lp (inside) to minrace.lp (outside)" + check;
      return;
    }
    if (this.mgOwn) {
      this.mem.writeI32(left, this.mgOwn.left); this.mem.writeI32(right, this.mgOwn.right);
      this.log("MultiGroove bounds: AI Enhanced's own are back");
      this.mgOwn = null;
    }
    const l = this.mem.readI32(left), r = this.mem.readI32(right);
    this.mgNote = `AI Enhanced's own bounds, left ${LINE_NAME[l] || '?'} to right ${LINE_NAME[r] || '?'}`;
  }
  // what MultiGroove's running thread was started with: both bounds, the lap files' buffers (new ones only when AI Enhanced loads lap
  // files) and NR2003's track folder. Nothing in it changes while a session runs, so MultiGroove is never restarted under green.
  _mgKey() {
    const parts = [this.mem.readI32(this._va(MG_BOUNDS.left)), this.mem.readI32(this._va(MG_BOUNDS.right)), this.track || ''];
    for (const [b, e] of LAP_VECTORS) parts.push(this.mem.readU32(this._va(b)), this.mem.readU32(this._va(e)));
    return parts.join(',');
  }
  _writeOptions(s) {
    let n = 0;
    try { this._mgBounds(s); } catch (e) { this.log('MultiGroove bounds: ' + e.message); }
    for (const [k, list] of Object.entries(OPTIONS)) {
      const src = k === 'rubber' ? this.rubberValues(s) : s[k];
      for (const [o, addr, t] of list) {
        const a = this._va(addr), v = src[o];
        if (t === 'f') { if (!near(this.mem.readF32(a), v)) { this.mem.writeF32(a, v); n++; } }
        else if (t === 'i') { if (this.mem.readI32(a) !== v) { this.mem.writeI32(a, v); n++; } }
        else { const b = v ? 1 : 0; if (this.mem.readU8(a) !== b) { this.mem.writeU8(a, b); n++; } }
      }
    }
    return n;
  }
  // the modules All In One NR2003 wants running now, and why the others are not
  _wanted(s) {
    const own = (a) => { try { return this.opts.owner(a); } catch (e) { return ''; } };
    const want = {}, why = {};
    for (const [k, m] of Object.entries(MODULES)) {
      if (!s[k].on) { want[k] = false; continue; }
      if (own(m.aspect) !== 'aie') { want[k] = false; why[k] = 'AI Ownership gives this to ' + (own(m.aspect) || 'NR2003'); continue; }
      if (m.lapFiles && !this.lapFiles) { want[k] = false; why[k] = 'waiting for AI Enhanced to load the track\'s lap files'; continue; }
      want[k] = true;
    }
    if (want.multiGroove && want.tandem) { want.tandem = false; why.tandem = 'MultiGroove is on (AI Enhanced cannot run both)'; }
    return { want, why };
  }
  _specialApply(want, now) {
    const flags = {}; let differ = false;
    for (const [k, m] of Object.entries(MODULES)) { flags[k] = this.mem.readU8(this._va(m.flag)) === 1; if (flags[k] !== want[k]) differ = true; }
    this.running = flags;
    const run = MODULE_KEYS.filter(k => flags[k]).map(k => MODULES[k].name).join(', ') || 'none';
    if (run !== this.runLogged) { this.log('running in AI Enhanced: ' + run); this.runLogged = run; }
    // MultiGroove running on what its thread copied at start: started again (Apply) once the bounds or the lap files differ, after they
    // have held for 2 s (AI Enhanced loads the three files one after the other)
    let regroove = false;
    if (!differ && want.multiGroove) {
      const key = this._mgKey();
      if (key !== this.mgSeen) { this.mgSeen = key; this.mgSeenAt = now; }
      regroove = key !== this.mgApplied && now - this.mgSeenAt >= 2000 && now - this.applyAt >= 5000;
    }
    if (!differ && !regroove) { this.applyTries = 0; return; }
    if (now - this.applyAt < 1500) return;                       // the last press is still being handled
    if (this.applyTries >= 3) {
      // AI Enhanced did not take it: never leave a module running that should be off
      for (const [k, m] of Object.entries(MODULES)) if (flags[k] && !want[k]) this.mem.writeU8(this._va(m.flag), 0);
      if (this.applyTries === 3) { this.log('AI Enhanced did not apply the special modes after 3 presses; modules that should be off were switched off directly'); this.applyTries++; }
      return;
    }
    const page = this._specialPage();
    if (!page) return;
    for (const [k, m] of Object.entries(MODULES)) { const h = this._hwnd(m.box); if (h) this.win.setCheck(h, want[k]); }
    if (this.win.pressButton(page, SPECIAL_APPLY_ID)) {
      this.applyAt = now; if (differ) this.applyTries++;
      if (want.multiGroove) { this.mgApplied = this._mgKey(); this.mgSeen = this.mgApplied; this.mgSeenAt = now; }
      this.log('Apply Special Modes' + (regroove ? ' again, so MultiGroove reads its bounds and the lap files again' : '') + ': ' + (MODULE_KEYS.filter(k => want[k]).map(k => MODULES[k].name).join(', ') || 'all off'));
    }
  }
  _envApply(s, now) {
    const own = (a) => { try { return this.opts.owner(a); } catch (e) { return ''; } };
    const gripOwned = own('trackGrip') === 'aie', rubberOn = s.rubber.on && own('rubber') === 'aie';
    const g = gripOwned ? s.grip : { base: 1, maxrace: 1, minrace: 1 };
    const cur = { base: this.mem.readF32(this._va(ENV.base)), maxrace: this.mem.readF32(this._va(ENV.maxrace)), minrace: this.mem.readF32(this._va(ENV.minrace)) };
    const rub = this.mem.readU8(this._va(ENV.rubberFlag)) === 1;
    // AI Enhanced's minrace grip is stored as entered; base and maxrace too (0x419000-0x41904f)
    const same = near(cur.base, g.base) && near(cur.maxrace, g.maxrace) && near(cur.minrace, g.minrace) && rub === rubberOn;
    this.env = { grip: cur, rubber: rub };
    if (same) { this.envTries = 0; return; }
    if (!this.lapFiles) { this.envTries = 0; return; }           // AI Enhanced refuses it until the lap files are loaded (0x46db83)
    if (now - this.envAt < 1500 || this.envTries >= 3) return;
    const page = this._envPage();
    if (!page) return;
    for (const k of ['base', 'maxrace', 'minrace']) { const h = this._hwnd(ENV.boxes[k][0]); if (h) this.win.setText(h, fmt(g[k])); }
    const rb = this._hwnd(ENV.boxes.rubber[0]); if (rb) this.win.setCheck(rb, rubberOn);
    if (this.win.pressButton(page, ENV.applyId)) {
      this.envAt = now; this.envTries++;
      this.log('Apply Environment Settings: grip ' + fmt(g.base) + ' / inside ' + fmt(g.maxrace) + ' / outside ' + fmt(g.minrace) + ', rubber ' + (rubberOn ? 'on' : 'off'));
    }
  }
  // switched off: AI Enhanced's own window back, nothing else changed
  _release() {
    if (this.hidden && this.win.isWindow(this.hidden)) this.win.show(this.hidden, true);
    this.hidden = 0;
  }
  tick() {
    const s = this.cfg(), now = this.now();
    // random rubber: a new pick for each track NR2003 loads, and each session when chosen
    let g = null;
    try { g = this.opts.gameInfo ? this.opts.gameInfo() : null; } catch (e) { g = null; }
    if (g) {
      const track = String(g.track || '').toLowerCase();
      if (track && track !== this.track && s.rubberRandom.on) this.roll('new track ' + g.track);
      if (track) this.track = track;
      const sess = Number(g.session) || 0;
      if (this.session === 0 && sess !== 0 && s.rubberRandom.on && s.rubberRandom.eachSession && track) this.roll('new session');
      this.session = sess;
    }
    if (s.rubberRandom.on && !this.rolled) this.roll('random rubber on');
    // AI Enhanced starts with the game
    // at most 3 tries per game session: the launcher lists processes with tasklist /V, which can take seconds, and an AI Enhanced that
    // cannot start (or runs where this app cannot attach) would otherwise be retried all race
    if (s.enabled && s.startWithGame && now - this.launchAt > 20000 && !this.mem.attach()) {
      const up = !!(this.opts.gameRunning && this.opts.gameRunning());
      if (!up) this.launchTries = 0;                     // a new game session gets 3 new tries
      else if ((this.launchTries || 0) < 3) {
      this.launchAt = now; this.launchTries = (this.launchTries || 0) + 1;
      try { if (this.opts.launch) { const r = this.opts.launch(); this.log('NR2003 is running: starting AI Enhanced' + (r && r.error ? ' failed: ' + r.error : '')); } } catch (e) { this.log('could not start AI Enhanced: ' + e.message); }
      }
    }
    if (!this.mem.attach()) { if (this.pid) { this.pid = 0; this.hidden = 0; } this.ok = false; this.mgOwn = null; return this._set(s.enabled ? 'waiting' : 'off', s.enabled ? 'AI Enhanced is not running.' : 'Off.'); }
    if (this.mem.pid !== this.pid) {
      this.pid = this.mem.pid; this.hidden = 0; this.applyTries = 0; this.envTries = 0; this.mgApplied = null; this.mgSeen = null;
      const bad = this._verify();
      this.ok = !bad;
      this.note = bad ? 'This AI Enhanced build is not the one All In One NR2003 knows (' + bad + ' differs), so it is left alone.' : '';
      this.log(bad ? 'unknown AI Enhanced build (pid ' + this.pid + '): ' + bad + ' differs, not touched' : 'attached to AI Enhanced (pid ' + this.pid + ')');
    }
    if (!this.ok) return this._set('unsupported', this.note);
    if (!s.enabled) { this._release(); return this._set('off', 'Off: AI Enhanced runs as set in its own window.'); }
    // its window: hidden (or shown again)
    const box = this._hwnd(MODULES.tandem.box), main = box ? this.win.root(box) : 0;
    if (main) {
      if (s.hideWindow && this.win.visible(main)) { this.win.show(main, false); this.hidden = main; this.log('AI Enhanced\'s window hidden'); }
      else if (!s.hideWindow && this.hidden) { this.win.show(main, true); this.hidden = 0; }
    }
    // a message box AI Enhanced shows anyway (it should never need to): answered so it does not wait for the user
    // a message box AI Enhanced shows in answer to one of this app's own Apply presses (it should never need to): answered so it does not
    // wait for the user. Only while its window is hidden and only for a few seconds after a press, so a file dialog the user opened in
    // AI Enhanced's own window (Load Preset, Save As, Load Race...) is never closed.
    if (s.hideWindow && now - Math.max(this.applyAt, this.envAt, this.cleanAt || 0, this.loadAt || 0) < 5000) {
      for (const d of this.win.dialogsOf(this.pid)) { if (this.win.dismiss(d)) { this.dismissed++; this.log('closed a message box AI Enhanced showed'); } }
    }
    this.lapFiles = this._lapFilesLoaded();
    try { this._trackLoad(g, now); } catch (e) { this.log('track folder load: ' + e.message); }
    const w = this._wrote = this._writeOptions(s);
    if (w) this.log(w + ' option value' + (w > 1 ? 's' : '') + ' written');
    const { want, why } = this._wanted(s);
    this.wanted = want; this.blocked = why;
    const whyNow = Object.entries(why).map(([k, t]) => MODULES[k].name + ': ' + t).join('; ');
    if (whyNow !== (this.whyLogged || '')) { if (whyNow) this.log('held off: ' + whyNow); this.whyLogged = whyNow; }
    if (main) { this._specialApply(want, now); this._envApply(s, now); }
    return this._set('on', main ? '' : 'Waiting for AI Enhanced\'s window.');
  }
  _set(state, reason) { this.state_ = state; this.reason = reason; return this.state(); }
  state() {
    const s = this.cfg();
    const modules = MODULE_KEYS.map(k => ({ key: k, name: MODULES[k].name, aspect: MODULES[k].aspect, on: s[k].on, wanted: !!this.wanted[k], running: !!this.running[k], why: this.blocked[k] || '' }));
    return { state: this.state_, reason: this.reason || '', settings: s, modules, mgBounds: this.mgNote || '', rolled: s.rubberRandom.on ? this.rolled : null, lapFiles: this.lapFiles, env: this.env || null, fields: FIELDS, attached: !!this.pid, known: this.ok };
  }
}

module.exports = { AieControl, TRACK_LOAD, MG_BOUNDS, MG_SITES, MG_LINES, MG_LINE_SITES, MODULES, ENV, OPTIONS, OPTION_SITES, LAP_SITES, LAP_VECTORS, FIELDS, DEFAULTS, settings, SPECIAL_APPLY_ID };
