// RaceLab's allies and rivals as part of a season (Season Tracker): each season that uses them keeps its own RaceLab relationship ledger,
// and RaceLab's allies / rivals only run in a race the player has activated for that season ("Count this race").
//
// The ledger: RaceLab keeps every driver pair's scores in RaceLab\RaceLabV2Relationships.ini, reads its [Store] Epoch and sets the file's
// path once when the game starts, then loads and saves pairs as it goes. So before NR2003 is launched for a season set to RaceLab,
// All In One NR2003 puts the user's own file aside and copies that season's ledger in; when the game closes it copies the file back into the
// season and puts the user's own file back (a session cut short by a crash is finished the next time All In One NR2003 starts).
//
// The switch: RaceLab only sets up its rivalry system when RivalrySystem.Enabled is on at launch, so a season session launches with it on
// and All In One NR2003 then holds it off in RaceLab's memory until the race counts. The flags are the ones RaceLab's config loader sets
// (SpinMod.dll build 32549081..., preferred base 0x10000000) and RaceLab reads them live (cmp [flag],0 at every use); every score change
// goes through FUN_1005FB50, which returns at once while RivalrySystem.Enabled is 0. PersistenceEnabled is left alone so a race's changes
// are still saved after it has been scored. Outside a season set to RaceLab, RaceLab's allies and rivals are off for the whole session.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const rel = require('./relations');

const RELATIONS = 'RaceLabV2Relationships.ini';
const SPINMOD_SHA = require('./follow-blob.json').spinmod.sha256;
const IMAGE_BASE = 0x10000000;
// flag -> [address, SpinMod.ini section, key, an instruction that reads it (cmp dword ptr [flag], 0 = 83 3D <flag> 00)]
const FLAGS = {
  enabled:     [0x100eadb8, 'RivalrySystem', 'Enabled', 0x10005e96],
  scoring:     [0x100eadc0, 'RivalrySystem', 'IncidentScoringEnabled', 0x100679c0],
  behavior:    [0x100eadc4, 'RivalrySystem', 'BehaviorEnabled', 0x1003ca61],
  retaliation: [0x100eadc8, 'RivalrySystem', 'RetaliationEnabled', 0x1003ca6e],
  allyDefense: [0x100eade8, 'RivalrySystem', 'AllyDefenseEnabled', 0x1003e452],
  allies:      [0x100eadf0, 'AllyCooperation', 'Enabled', 0x10005e84],
  markers:     [0x100eadac, 'RelationshipIndicators', 'Enabled', 0x10005e8d],
};
// RaceLab's relationship file path (char[260]), set by its worker at startup only while RivalrySystem.Enabled is on; read by
// cmp byte ptr [path], 0 (80 3D <path> 00) at 0x10004D87. Nothing is switched until it is set, so the rivalry system always starts.
const LEDGER_PATH = [0x101ebd1c, 0x10004d87];
const SYSTEMS = ['racelab', 'aimod'];
const pretty = (id) => String(id || '').split('_').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');

class SeasonRelations {
  // opts: { dir, raceLab (RaceLabService), globalStore (NativeRelationshipStore), makeStore(file), season() -> SeasonService | null,
  //         mem (Win32Memory on NR2003), gameRunning() -> bool, log(text), hash?(file) }
  constructor(opts) {
    this.opts = opts;
    this.dir = opts.dir;
    try { fs.mkdirSync(this.dir, { recursive: true }); } catch (e) { /* reported when used */ }
    this.marker = path.join(this.dir, '_session.json');
    this.outside = path.join(this.dir, '_outside.ini');
    this.session = null;          // { seasonId, name, live, hadOutside, at } while NR2003 runs with a season's ledger
    this.gate = { state: 'idle', text: '', on: null, pid: 0 };
    this._hashCache = new Map();
    this._stores = new Map();
  }
  log(t) { try { this.opts.log && this.opts.log('[season allies/rivals] ' + t); } catch (e) { /* ignore */ } }
  _svc() { try { return this.opts.season ? this.opts.season() : null; } catch (e) { return null; } }
  ledger(id) { return path.join(this.dir, id + '.ini'); }
  mirror(id) { return path.join(this.dir, id + '.json'); }
  storeFor(id) {
    if (!this._stores.has(id)) this._stores.set(id, this.opts.makeStore(this.mirror(id)));
    return this._stores.get(id);
  }
  // the season's choice: 'racelab' | 'aimod' (a season made before 1.0.80 follows AI Ownership until one is picked: SeasonService.relationsOf)
  static systemOf(season) { return season && SYSTEMS.includes(season.relations) ? season.relations : 'aimod'; }
  _systemOf(season) { const svc = this._svc(); return svc && svc.relationsOf ? svc.relationsOf(season) : SeasonRelations.systemOf(season); }
  // the active season and its allies / rivals system, or null (cached for a second: AIMOD and the windows ask often)
  choice() {
    const now = Date.now();
    if (this._choiceAt && now - this._choiceAt < 1000) return this._choice;
    const svc = this._svc(), s = svc && svc.activeSeason();
    this._choice = s ? { id: s.id, name: s.name, system: this._systemOf(s) } : null; this._choiceAt = now;
    return this._choice;
  }
  forget() { this._choiceAt = 0; }
  // which system the active season gives allies / rivals to: 'racelab' | 'aimod' | null (no active season: AI Ownership decides AIMOD's)
  seasonSystem() { const c = this.choice(); return c ? c.system : null; }
  _rlFile() { const d = this.opts.raceLab && this.opts.raceLab.dir(); return d ? path.join(d, RELATIONS) : ''; }
  _readMarker() { try { return JSON.parse(fs.readFileSync(this.marker, 'utf8')); } catch (e) { return null; } }

  // ── the ledger ────────────────────────────────────────────────────────────────────────────────────────────────────────────
  // at All In One NR2003's start: a session whose game is gone is finished; one whose game still runs is picked up again
  recover() {
    const m = this._readMarker();
    if (!m || !m.seasonId) return;
    if (this.opts.gameRunning && this.opts.gameRunning()) {
      if (!this.session) { this.session = m; this._useStore(m.seasonId); this.log('picked up the running session of "' + (m.name || m.seasonId) + '"'); }
      return;
    }
    this.session = m;
    this.endSession('NR2003 is no longer running');
  }
  _useStore(id) {
    const rl = this.opts.raceLab;
    if (rl && rl.setNativeStore) rl.setNativeStore(id ? this.storeFor(id) : this.opts.globalStore);
  }
  // before NR2003 is launched through RaceLab: -> { on: true, seasonId } when this session runs the active season's RaceLab allies / rivals
  prepareLaunch() {
    this.recover();
    if (this.session) this.endSession('a new launch');
    const c = this.choice(), live = this._rlFile();
    if (!c || c.system !== 'racelab' || !live) return { on: false, reason: !c ? 'no active season' : c.system !== 'racelab' ? 'the season uses AIMOD rivals' : 'RaceLab folder not found' };
    try {
      const hadOutside = fs.existsSync(live);
      if (hadOutside) fs.copyFileSync(live, this.outside);
      if (fs.existsSync(this.ledger(c.id))) fs.copyFileSync(this.ledger(c.id), live);
      else if (hadOutside) {
        // a new season starts with no relationships, keeping RaceLab's own [Store] section (its Epoch) so RaceLab sees the store it made
        const own = fs.readFileSync(this.outside, 'latin1'), m = /^\[Store\][^\[]*/im.exec(own);
        fs.writeFileSync(live, m ? m[0].replace(/\s*$/, '\r\n') : '', 'latin1');
      }
      const m = { seasonId: c.id, name: c.name, live, hadOutside, at: new Date().toISOString() };
      fs.writeFileSync(this.marker, JSON.stringify(m, null, 2));
      this.session = m;
      this._useStore(c.id);
      this.gate = { state: 'waiting', text: '', on: null, pid: 0 };
      this.log('"' + c.name + '": its RaceLab ledger is in place for this session (' + (fs.existsSync(live) ? 'existing ledger' : 'new ledger') + ')');
      return { on: true, seasonId: c.id };
    } catch (e) {
      this.log('could not put the season\'s ledger in place, RaceLab allies / rivals stay off: ' + e.message);
      try { if (fs.existsSync(this.outside) && !fs.existsSync(live)) fs.copyFileSync(this.outside, live); } catch (_) { /* ignore */ }
      return { on: false, reason: 'could not swap the ledger: ' + e.message };
    }
  }
  // NR2003 closed: the session's ledger goes back into the season, the user's own file comes back
  endSession(why) {
    const m = this.session || this._readMarker();
    if (!m || !m.seasonId) { this.session = null; return; }
    const live = m.live || this._rlFile();
    try {
      if (live && fs.existsSync(live)) fs.copyFileSync(live, this.ledger(m.seasonId));
      if (live) {
        if (m.hadOutside && fs.existsSync(this.outside)) fs.copyFileSync(this.outside, live);
        else if (!m.hadOutside && fs.existsSync(live)) fs.unlinkSync(live);
      }
      try { fs.unlinkSync(this.marker); } catch (e) { /* gone */ }
      try { fs.unlinkSync(this.outside); } catch (e) { /* none */ }
      this.log('"' + (m.name || m.seasonId) + '": ledger saved to the season' + (why ? ' (' + why + ')' : '') + '; RaceLab\'s own file is back');
    } catch (e) {
      this.log('could not finish the session (kept for the next start): ' + e.message);
      this.session = null;
      return;
    }
    this.session = null;
    this._useStore(null);
    this.gate = { state: 'idle', text: '', on: null, pid: 0 };
  }
  // ── the live switch ───────────────────────────────────────────────────────────────────────────────────────────────────────
  // RaceLab's allies / rivals run now: a season session, its season still active and set to RaceLab, and this race counts for it
  wanted() {
    const s = this.session, svc = this._svc();
    if (!s || !svc) return false;
    const c = this.choice();
    return !!(c && c.id === s.seasonId && c.system === 'racelab' && svc.counting());
  }
  _hash(file) {
    if (this.opts.hash) return this.opts.hash(file);
    let st; try { st = fs.statSync(file); } catch (e) { return ''; }
    const key = file + '|' + st.size + '|' + st.mtimeMs;
    if (!this._hashCache.has(key)) this._hashCache.set(key, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
    return this._hashCache.get(key);
  }
  _onValues() {
    const ini = (this.opts.raceLab && this.opts.raceLab.ini()) || {};
    const out = {};
    for (const [k, [, sec, key]] of Object.entries(FLAGS)) out[k] = (ini[sec] || {})[key] === '0' ? 0 : 1;
    out.enabled = 1;                                                     // the season's choice is RaceLab: its rivalries on in a counted race
    return out;
  }
  tick() {
    if (!this.session) { this.gate.state = 'idle'; return this.status(); }
    const mem = this.opts.mem;
    if (!mem || !mem.attach()) {
      // the game this session was launched for has closed (or never started): the ledger goes back to the season
      if (this.session.seen) { this.endSession('NR2003 closed'); return this.status(); }
      if (Date.now() - Date.parse(this.session.at || 0) > 10 * 60000) { this.endSession('NR2003 did not start'); return this.status(); }
      this.gate = { state: 'waiting', text: 'Waiting for NR2003.', on: null, pid: 0 }; return this.status();
    }
    this.session.seen = true;
    if (mem.pid !== this.gate.pid) { this.gate = { state: 'waiting', text: '', on: null, pid: mem.pid, mod: null }; }
    if (!this.gate.mod) {
      const m = mem.module('SpinMod.dll');
      if (!m) { this.gate.text = 'Waiting for RaceLab in NR2003.'; return this.status(); }
      if (this._hash(m.path) !== SPINMOD_SHA) { this.gate.state = 'unsupported'; this.gate.text = 'This RaceLab build is not the one the switch was made for: its allies / rivals run all session.'; this.gate.mod = m; return this.status(); }
      const va = (a) => m.base + (a - IMAGE_BASE);
      for (const [k, [addr, , , insn]] of Object.entries(FLAGS).concat([['ledger path', [LEDGER_PATH[0], '', '', LEDGER_PATH[1]]]])) {
        if (mem.readU32(va(insn) + 2) !== (va(addr) >>> 0)) { this.gate.state = 'unsupported'; this.gate.text = 'RaceLab in memory is not as expected (' + k + '): its allies / rivals run all session.'; this.gate.mod = m; return this.status(); }
      }
      this.gate.mod = m; this.gate.since = Date.now();
    }
    if (this.gate.state === 'unsupported' || this.gate.state === 'nopath') return this.status();
    const m = this.gate.mod, va = (a) => m.base + (a - IMAGE_BASE);
    // wait until RaceLab has set up its rivalry system (its ledger path is set) before switching anything
    if (!this.gate.ready) {
      const p = mem.readU32(va(LEDGER_PATH[0]));
      if (p == null || (p & 0xff) === 0) {
        if (Date.now() - this.gate.since > 5 * 60000) { this.gate.state = 'nopath'; this.gate.text = 'RaceLab did not set up its rivalry system this session (another tool may own relationships): left as it is.'; this.log(this.gate.text); }
        else { this.gate.state = 'starting'; this.gate.text = 'RaceLab is starting its rivalry system.'; }
        return this.status();
      }
      this.gate.ready = true;
    }
    const want = this.wanted(), on = this._onValues();
    for (const [k, [addr]] of Object.entries(FLAGS)) {
      const v = want ? on[k] : 0, cur = mem.readU32(va(addr));
      if (cur == null || (cur !== 0 && cur !== 1)) { this.gate.state = 'unsupported'; this.gate.text = 'RaceLab\'s ' + k + ' switch holds an unexpected value: left alone.'; return this.status(); }
      if (cur !== v) mem.writeU32(va(addr), v);
    }
    if (this.gate.on !== want) this.log(want ? 'on: this race counts for "' + this.session.name + '"' : 'held off: ' + (this.choice() && this.choice().id === this.session.seasonId ? 'this race does not count for the season' : 'the active season changed (restart NR2003 to use its ledger)'));
    this.gate.on = want; this.gate.state = want ? 'on' : 'off'; this.gate.text = '';
    return this.status();
  }
  // ── for the two windows (main window card, Season Manager) ─────────────────────────────────────────────────────────────────
  status(seasonId) {
    const c = this.choice(), id = seasonId || (c && c.id);
    const svc = this._svc();
    let season = null; try { season = id && svc ? svc.store.get(id) : null; } catch (e) { season = null; }
    const system = this._systemOf(season);
    const s = this.session, inSession = !!(s && s.seasonId === id);
    let text;
    if (!season) text = 'No season.';
    else if (system !== 'racelab') text = this.opts.aimodReady && !this.opts.aimodReady()
      ? 'AIMOD\'s rivals need AIMOD racing intensity (switch it on below): they do not run now. RaceLab\'s allies and rivals stay off.'
      : 'AIMOD\'s rivals (RaceLab\'s allies and rivals stay off).';
    else if (!(this.opts.raceLab && this.opts.raceLab.cfg && this.opts.raceLab.cfg().enabled)) text = 'RaceLab is not switched on (RaceLab page), so its allies and rivals cannot run.';
    else if (s && !inSession) text = 'NR2003 is running with "' + (s.name || s.seasonId) + '"\'s ledger: restart NR2003 through All In One NR2003 to use this season\'s.';
    else if (!inSession) text = 'Ready: launch NR2003 through All In One NR2003 and activate the race ("Count this race").';
    else if (this.gate.state === 'unsupported' || this.gate.state === 'nopath') text = this.gate.text;
    else if (this.gate.state === 'on') text = 'On: this race counts for the season.';
    else if (this.gate.state === 'off') text = 'Off until this race is activated for the season ("Count this race").';
    else text = this.gate.text || 'Waiting for RaceLab in NR2003.';
    return { system, inSession, sessionSeason: s ? s.seasonId : null, on: inSession && this.gate.state === 'on', state: inSession ? this.gate.state : 'idle', text };
  }
  // the season's ledger: its pairs (the live file while its session runs)
  pairs(id) {
    const s = this.session;
    const file = s && s.seasonId === id && s.live && fs.existsSync(s.live) ? s.live : this.ledger(id);
    try { if (fs.existsSync(file)) return rel.parseRelationships(fs.readFileSync(file, 'latin1')); } catch (e) { /* fall through */ }
    try { return this.storeFor(id).pairs(); } catch (e) { return []; }
  }
  summary(id, limit = 12) {
    const th = Object.assign({ rival: -40, contact: -60, intense: -80 }, (this.opts.raceLab && this.opts.raceLab.relThresholds && this.opts.raceLab.relThresholds()) || {});
    const pairs = this.pairs(id), rivals = [], allies = [];
    for (const p of pairs) {
      const low = Math.min(p.ab, p.ba), row = { a: pretty(p.a), b: pretty(p.b), ab: Math.round(p.ab), ba: Math.round(p.ba), pos: p.pos || 0, neg: p.neg || 0, team: !!p.sameTeam };
      if (low <= th.rival) rivals.push(Object.assign(row, { level: low <= th.intense ? 3 : low <= th.contact ? 2 : 1, score: low }));
      else if (p.ab >= rel.ALLY && p.ba >= rel.ALLY) allies.push(Object.assign(row, { trusted: low >= rel.TRUSTED, score: low }));
    }
    rivals.sort((x, y) => x.score - y.score); allies.sort((x, y) => y.score - x.score);
    return { pairs: pairs.length, rivalsCount: rivals.length, alliesCount: allies.length, rivals: rivals.slice(0, limit), allies: allies.slice(0, limit), hasLedger: fs.existsSync(this.ledger(id)) };
  }
  // start the season from RaceLab's own relationships (the user's file), or clear it; not while its session runs
  seed(id) {
    if (this.session && this.session.seasonId === id) return { ok: false, error: 'Close NR2003 first: this season\'s ledger is in use.' };
    // RaceLab's own file: put aside while another season's session runs
    const src = this.session ? (this.session.hadOutside ? this.outside : '') : this._rlFile();
    if (!src || !fs.existsSync(src)) return { ok: false, error: 'RaceLab has no relationship file to copy.' };
    fs.copyFileSync(src, this.ledger(id));
    try { fs.unlinkSync(this.mirror(id)); } catch (e) { /* none */ }
    this._stores.delete(id);
    return { ok: true };
  }
  clear(id) {
    if (this.session && this.session.seasonId === id) return { ok: false, error: 'Close NR2003 first: this season\'s ledger is in use.' };
    for (const f of [this.ledger(id), this.mirror(id)]) { try { fs.unlinkSync(f); } catch (e) { /* none */ } }
    this._stores.delete(id);
    return { ok: true };
  }
}

module.exports = { SeasonRelations, FLAGS, SYSTEMS, RELATIONS, pretty };
