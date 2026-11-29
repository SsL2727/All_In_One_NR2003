// AI Enhanced's INI Files and Race tabs, edited in All In One NR2003 and run by it, whether AI Enhanced is running or not.
//
// INI tweaks: any of AI Enhanced's 143 papy_ai.ini values (aie/params.json, the game's own floats) held in NR2003 while it runs, written
// again if the game reloads its file; the game's own value back when a tweak is cleared, NR2003 closes or All In One NR2003 closes.
// Race: AI Enhanced's lap triggers (aie/triggers.js: a lap, a lap range, a % of the race or a range of it, laps to go or a range, a
// yellow, the restart after one). When one fires in a race, its INI values (an AI Enhanced preset's INI values and/or ones typed in)
// go on top of the tweaks for the rest of the race; at the race's end (or out of the race session) it is the tweaks alone again.
// It stands aside while the built-in AI Enhanced engine is on (not in test mode): that one writes the same values from its own INI tab.
'use strict';
const { IniFiles } = require('./inifiles');
const LapTriggers = require('./triggers');

const GAME = { LapsComplete: 7795072, Flag: 7795076, SimState: 12500272, SessionNum: 12500457, NumSessions: 12500383, RaceLength: 12500413, RaceLengthQuickRace: 12500397 };
const GREEN = 7;

// "name = value" lines (or an object) -> { name: number } of known parameters; bad lines are reported
function parseIni(text) {
  const out = {}, bad = [];
  if (text && typeof text === 'object') { for (const [k, v] of Object.entries(text)) if (IniFiles.known(k) && Number.isFinite(Number(v))) out[k] = Number(v); else bad.push(k); return { values: out, bad }; }
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/[;#].*$/, '').trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z_][\w]*)\s*[=:\s]\s*(-?[\d.]+(?:e-?\d+)?)$/i);
    if (m && IniFiles.known(m[1]) && Number.isFinite(Number(m[2]))) out[m[1]] = Number(m[2]); else bad.push(line);
  }
  return { values: out, bad };
}

function settings(c) {
  const r = c && typeof c === 'object' ? c : {};
  const ini = {};
  for (const [k, v] of Object.entries(r.ini && typeof r.ini === 'object' ? r.ini : {})) if (IniFiles.known(k) && Number.isFinite(Number(v))) ini[k] = Number(v);
  const t = r.triggers && typeof r.triggers === 'object' ? r.triggers : {};
  const items = (Array.isArray(t.items) ? t.items : []).slice(0, 100).map((it) => Object.assign(LapTriggers.normalize(it), { ini: parseIni(it && it.ini).values, on: !(it && it.on === false) }));
  return { ini, triggers: { enabled: t.enabled === true, items } };
}

class AieTweaks {
  // opts: mem (NR2003 memory), getConfig, saveConfig, presetIni(id) -> { name, ini } | null, engineOwnsIni() -> '' | why, log(text), random()
  constructor(opts) {
    this.opts = opts; this.mem = opts.mem; this.rnd = opts.random || Math.random;
    this.pid = 0; this.inif = null; this.race = null; this.state = 'idle'; this.reason = ''; this.held = 0;
  }
  log(t) { try { if (this.opts.log) this.opts.log('[aie ini/race] ' + t); } catch (e) { /* ignore */ } }
  cfg() { const c = this.opts.getConfig(); c.aieTweaks = settings(c.aieTweaks); return c.aieTweaks; }
  set(p) {
    const c = this.opts.getConfig(), s = this.cfg();
    if (p && p.ini && typeof p.ini === 'object') {
      for (const [k, v] of Object.entries(p.ini)) {
        if (!IniFiles.known(k)) continue;
        if (v === null || v === '' || !Number.isFinite(Number(v))) { delete s.ini[k]; if (this.inif) this.inif.release(k); } else s.ini[k] = Number(v);
      }
    }
    if (p && p.clearIni) { s.ini = {}; this._restore('INI tweaks cleared'); }
    if (p && p.triggers && typeof p.triggers === 'object') {
      if (typeof p.triggers.enabled === 'boolean') s.triggers.enabled = p.triggers.enabled;
      if (Array.isArray(p.triggers.items)) s.triggers.items = p.triggers.items;
    }
    c.aieTweaks = settings(s); this.opts.saveConfig();
    if (this.race && p && p.triggers) this.race.schedule = null;    // armed again from the new list
    return this.status();
  }
  _restore(why) {
    if (!this.inif) return;
    try { const n = this.inif.restore(); if (n) this.log(`the game's own INI values back at ${n} parameters (${why})`); } catch (e) { /* game gone */ }
    this.inif = new IniFiles(this.mem);
  }
  // the race the game is in: { laps, lap, green } or null
  _race() {
    const m = this.mem, lc = m.readI32(GAME.LapsComplete), sim = m.readU8(GAME.SimState), ns = m.readU8(GAME.NumSessions), sn = m.readU8(GAME.SessionNum);
    if (lc === null || lc < 0 || (sim !== 2 && sim !== 3) || ns === null || sn === null || sn + 1 !== ns) return null;
    const laps = m.readU16(ns !== 2 ? GAME.RaceLength : GAME.RaceLengthQuickRace);
    if (!(laps > 0)) return null;
    return { laps, lap: Math.min(laps, lc + 1), green: m.readU8(GAME.Flag) === GREEN, session: sn };
  }
  _triggerIni(t) {
    const out = {};
    if (t.presetId && this.opts.presetIni) { try { const p = this.opts.presetIni(t.presetId); if (p && p.ini) Object.assign(out, p.ini); } catch (e) { /* no preset */ } }
    return Object.assign(out, t.ini || {});
  }
  tick() {
    if (!this.mem.attach()) { this.pid = 0; this.inif = null; this.race = null; return this._set('idle', 'NR2003 is not running.'); }
    if (this.mem.pid !== this.pid) { this.pid = this.mem.pid; this.inif = new IniFiles(this.mem); this.race = null; }
    const s = this.cfg();
    const engine = this.opts.engineOwnsIni ? this.opts.engineOwnsIni() : '';
    if (engine) { this._restore(engine); return this._set('waiting', engine); }
    // the race tab: triggers armed at the start of each race, fired by lap or by flag
    const r = s.triggers.enabled && s.triggers.items.some(t => t.on) ? this._race() : null;
    if (!r) { if (this.race && this.race.fired.length) this.log('race over or left: INI tweaks alone again'); this.race = null; }
    else {
      if (!this.race || this.race.session !== r.session || this.race.laps !== r.laps || r.lap < this.race.lastLap) this.race = { session: r.session, laps: r.laps, fired: [], schedule: null, sawGreen: false, inYellow: false, lastLap: r.lap };
      const R = this.race;
      if (!R.schedule) {
        R.schedule = LapTriggers.schedule(s.triggers.items.filter(t => t.on), r.laps, this.rnd).map((t, i) => Object.assign(t, { ini: s.triggers.items.filter(x => x.on)[i].ini }));
        const lapOnes = R.schedule.filter(t => t.fireLap);
        this.log(`race of ${r.laps} laps: ${R.schedule.length} lap triggers armed` + (lapOnes.length ? ' (' + lapOnes.map(t => LapTriggers.label(t, t.fireLap)).join(', ') + ')' : ''));
      }
      const fire = (t, why) => { R.fired.push({ id: t.id, ini: this._triggerIni(t), at: r.lap, why }); t.done = true; this.log(`lap ${r.lap}: ${why} fired (${LapTriggers.label(t, t.fireLap)}${t.presetName ? ', preset ' + t.presetName : ''}): ${Object.keys(this._triggerIni(t)).length} INI values`); };
      for (const t of R.schedule) if (!t.done && t.fireLap && r.lap >= t.fireLap && r.green) fire(t, 'lap trigger');
      if (r.green) R.sawGreen = true;
      if (R.sawGreen && !r.green && !R.inYellow) { R.inYellow = true; for (const t of R.schedule) if (t.type === 'yellow') fire(Object.assign({}, t, { done: false }), 'yellow trigger'); }
      if (R.inYellow && r.green) { R.inYellow = false; for (const t of R.schedule) if (t.type === 'restart') fire(Object.assign({}, t, { done: false }), 'restart trigger'); }
      R.lastLap = r.lap;
    }
    // what the game holds: the tweaks, then every trigger fired this race in order
    const want = Object.assign({}, s.ini);
    for (const f of (this.race ? this.race.fired : [])) Object.assign(want, f.ini);
    for (const k of this.inif.base.keys()) if (!(k in want)) this.inif.release(k);
    if (Object.keys(want).length) this.inif.apply(want);
    this.held = Object.keys(want).length;
    if (!this.held) return this._set('off', 'No INI tweaks set.');
    return this._set('active', `${this.held} INI values held in NR2003` + (this.race && this.race.fired.length ? `, ${this.race.fired.length} lap triggers fired this race` : '') + '.');
  }
  // the parameters with the game's values now (when NR2003 runs) and yours
  list() {
    const s = this.cfg(), live = this.inif && this.mem.attach() ? new Map(this.inif.list().map(r => [r.name, r])) : null;
    return IniFiles.names().map(name => { const r = live && live.get(name); return { name, value: r ? r.value : null, base: r ? r.base : undefined, yours: name in s.ini ? s.ini[name] : null }; });
  }
  stop() { this._restore('All In One NR2003 closing'); }
  _set(state, reason) { this.state = state; this.reason = reason; return this.status(); }
  status() {
    const s = this.cfg();
    return { state: this.state, reason: this.reason, held: this.held, ini: s.ini, triggers: s.triggers,
      race: this.race ? { laps: this.race.laps, fired: this.race.fired.map(f => ({ id: f.id, at: f.at, why: f.why })), armed: (this.race.schedule || []).map(t => ({ id: t.id, label: LapTriggers.label(t, t.fireLap), fireLap: t.fireLap || null, done: !!t.done })) } : null };
  }
}

module.exports = { AieTweaks, parseIni, settings, GAME };
