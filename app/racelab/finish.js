// Finish aggression for RaceLab: every AI driver's pass-attempt chance at 100% for exactly the final N laps of the race.
//
// RaceLab's own setting (SpinMod.ini DynamicPassing LateRaceFraction) is a share of the race and is clamped to at least 0.05 when it is read,
// so it can only mean "the final 5% or more": 10 laps at a 200-lap Daytona. RaceLab works its late-race window out again on every update
// (SpinMod.dll 0x1004679c-0x100467e3: max(1, ceil(total laps x fraction)), a driver is in it once his laps to go are at or below it), so the
// window can be moved while the race runs.
//
// This watches NR2003's own lap counter (the same final-lap test as the lane speed boosts). Until the leader has N laps to go RaceLab keeps
// its own values. From then to the flag it writes fraction 1 (the whole race is "late") and both late-race chances at 100 into SpinMod.dll's
// memory. Switched off, after the race, or when RaceLab no longer owns passing, RaceLab's own values are written back.
//
// Only the SpinMod.dll build the row-follow change was made for is touched (file SHA-256), and only after every instruction that reads these
// values is checked to still read them.
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const { BLOB } = require('./follow');

const SM = BLOB.spinmod;
const G = { enabled: 0x100eaa90, fraction: 0x100eaa94, low: 0x100eaa98, high: 0x100eaa9c };
// [instruction, offset of its address operand, the value it reads]
const SITES = [
  [0x1004679c, 2, G.enabled],    // cmp [LateRaceEnabled], 0
  [0x100467bb, 4, G.fraction],   // mulss xmm0, [LateRaceFraction]
  [0x1004d8bd, 4, G.low],        // movss xmm1, [LateRaceLowAggressionChancePercent]
  [0x1004d8c5, 4, G.high],       // movss xmm0, [LateRaceHighAggressionChancePercent]
];
// NR2003 (as draftline/index.js reads them)
const GAME = { LapsComplete: 7795072, SimState: 12500272, SessionNum: 12500457, NumSessions: 12500383, RaceLength: 12500413, RaceLengthQuickRace: 12500397 };
const MAX_LAPS = 10;
const lapsSetting = (v) => Math.max(1, Math.min(MAX_LAPS, Math.round(Number(v)) || 1));

// the race's laps to go, counting the lap the leader is on (1 = the final lap), or -1 when no race is running
function lapsToGo(m) {
  const lc = m.readI32(GAME.LapsComplete), sim = m.readU8(GAME.SimState), ns = m.readU8(GAME.NumSessions), sn = m.readU8(GAME.SessionNum);
  if (lc === null || lc < 0 || (sim !== 2 && sim !== 3) || ns === null || sn === null || sn + 1 !== ns) return -1;
  const len = m.readU16(ns !== 2 ? GAME.RaceLength : GAME.RaceLengthQuickRace);
  if (!(len > 0) || lc >= len) return -1;
  return len - lc;
}

class FinishAggression {
  // opts: mem (game process memory), want() -> bool, laps() -> 1..10, log(text)
  constructor(opts) {
    this.opts = opts; this.mem = opts.mem;
    this.pid = 0; this.mod = null; this.blocked = ''; this.saved = null; this.on = false;
    this.state = 'idle'; this.reason = ''; this.toGo = -1;
    this._hashes = new Map();
  }
  log(t) { try { if (this.opts.log) this.opts.log('[finish aggression] ' + t); } catch (e) { /* ignore */ } }
  _va(a) { return this.mod.base + (a - SM.imageBase); }
  _hash(file) {
    try {
      const st = fs.statSync(file), key = file + '|' + st.size + '|' + st.mtimeMs;
      if (!this._hashes.has(key)) this._hashes.set(key, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
      return this._hashes.get(key);
    } catch (e) { return ''; }
  }
  _verify() {
    for (const [insn, off, addr] of SITES) if (this.mem.readU32(this._va(insn) + off) !== this._va(addr)) return 'the instruction at ' + insn.toString(16) + ' differs';
    return '';
  }
  _read() {
    return { enabled: this.mem.readI32(this._va(G.enabled)), fraction: this.mem.readF32(this._va(G.fraction)), low: this.mem.readF32(this._va(G.low)), high: this.mem.readF32(this._va(G.high)) };
  }
  _start(toGo) {
    if (!this.saved) this.saved = this._read();
    const ok = this.mem.writeI32(this._va(G.enabled), 1) && this.mem.writeF32(this._va(G.fraction), 1) &&
      this.mem.writeF32(this._va(G.low), 100) && this.mem.writeF32(this._va(G.high), 100);
    if (!this.on) this.log(ok ? toGo + ' to go: every AI driver\'s pass-attempt chance is 100% to the flag' : 'could not write RaceLab\'s late-race values');
    this.on = ok;
    return ok;
  }
  _stop(why) {
    if (this.saved) {
      const s = this.saved;
      this.mem.writeI32(this._va(G.enabled), s.enabled); this.mem.writeF32(this._va(G.fraction), s.fraction);
      this.mem.writeF32(this._va(G.low), s.low); this.mem.writeF32(this._va(G.high), s.high);
      if (this.on) this.log('RaceLab\'s own late-race values are back (' + why + ')');
    }
    this.saved = null; this.on = false;
  }
  tick() {
    if (!this.mem.attach()) { this.pid = 0; this.mod = null; this.saved = null; this.on = false; this.blocked = ''; this.toGo = -1; return this._set('idle', 'NR2003 is not running.'); }
    if (this.mem.pid !== this.pid) { this.pid = this.mem.pid; this.mod = null; this.saved = null; this.on = false; this.blocked = ''; this._lookedAt = 0; }
    if (!this.mod) {
      // a module snapshot of NR2003: at most every 5 s while RaceLab is not loaded
      const t = Date.now();
      if (t - (this._lookedAt || 0) < 5000) return this._set('idle', 'RaceLab is not running in NR2003.');
      this._lookedAt = t;
      const m = this.mem.module('SpinMod.dll');
      if (!m) return this._set('idle', 'RaceLab is not running in NR2003.');
      this.mod = m;
      const h = this._hash(m.path);
      if (h !== SM.sha256) this.blocked = 'This RaceLab build is not the one this was made for, so it is left as it is.';
      else if (this._verify()) this.blocked = 'RaceLab in memory is not as expected, so it is left as it is.';
      if (this.blocked) this.log(this.blocked);
    }
    if (this.blocked) return this._set('unsupported', this.blocked);
    const laps = lapsSetting(this.opts.laps());
    this.toGo = lapsToGo(this.mem);
    if (!this.opts.want()) { this._stop('switched off'); return this._set('off', 'Off.'); }
    if (this.toGo < 0) { this._stop('no race running'); return this._set('waiting', 'Waiting for a race. Starts with ' + laps + ' to go.'); }
    if (this.toGo > laps) { this._stop('not yet the final laps'); return this._set('armed', 'Starts with ' + laps + ' to go (' + this.toGo + ' to go now).'); }
    return this._start(this.toGo) ? this._set('active', 'Every AI driver is at 100% (' + this.toGo + ' to go).') : this._set('error', 'Could not write RaceLab\'s values.');
  }
  _set(state, reason) { this.state = state; this.reason = reason; return this.status(); }
  status() { return { state: this.state, reason: this.reason, toGo: this.toGo }; }
}

module.exports = { FinishAggression, SITES, G, GAME, lapsToGo, lapsSetting, MAX_LAPS };
