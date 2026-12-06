// Quick rows for RaceLab: protected rows are assigned a few seconds into lap 1 instead of after a whole settle lap.
//
// RaceLab assigns its protected rows from one snapshot of where the cars are, taken once its "laps completed" reaches
// DynamicPassing FormationSettleLaps (SpinMod.dll global 0x100eab6c, read live at every check, e.g. 0x10046898 / 0x10046b25). All In One
// NR2003 keeps that at 1 or more (racelab/index.js) because at 0 the snapshot is taken on the grid and cars are sent across the pack.
//
// This keeps RaceLab's own value through the grid and the pace laps. Once NR2003 shows the green flag for the race start, it waits the
// seconds you choose (the field is single and double file by then) and writes 0, so RaceLab takes its snapshot right then. It writes
// RaceLab's value back once RaceLab's own laps completed reach it (so the snapshot is never reset), and whenever the race ends, the game
// closes or the option is switched off. Restarts use RaceLab's separate RestartSettleLaps (0x100eab74) and are not touched.
//
// Only the SpinMod.dll build the row-follow change was made for is touched (file SHA-256), after every instruction checked below still
// reads these values.
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const { BLOB } = require('./follow');

const SM = BLOB.spinmod;
const G = { settle: 0x100eab6c, done: 0x100e9034, left: 0x100e9038, restartSettle: 0x100eab74 };
// [instruction, offset of its address operand, the value it reads]
const SITES = [
  [0x1002cd32, 2, G.settle],   // cmp edi, [FormationSettleLaps]   (lap change: formation calm starts)
  [0x1002cf61, 2, G.settle],   // cmp ebx, [FormationSettleLaps]
  [0x1002dd7a, 1, G.settle],   // mov eax, [FormationSettleLaps]
  [0x10046898, 2, G.settle],   // cmp eax, [FormationSettleLaps]   (row snapshot gate)
  [0x10046b25, 2, G.settle],   // cmp eax, [FormationSettleLaps]
  [0x10046736, 1, G.done],     // mov eax, [laps completed]
  [0x10046750, 2, G.left],     // mov edx, [laps to go]
];
// NR2003 (as draftline/index.js and racecontrol/addr.js read them)
const GAME = { LapsComplete: 7795072, Flag: 7795076, SimState: 12500272, SessionNum: 12500457, NumSessions: 12500383 };
const GREEN = 7;
// 0 = at the green flag (1.0.85)
const secondsSetting = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(60, n)) : 0; };
const when = (s) => s ? s + ' s after the green flag' : 'at the green flag';

class QuickRows {
  // opts: mem (game process memory), want() -> bool, seconds() -> 3..60, log(text), now()
  constructor(opts) {
    this.opts = opts; this.mem = opts.mem; this.now = opts.now || Date.now;
    this.pid = 0; this.mod = null; this.blocked = ''; this.saved = null; this.greenAt = null; this.done = false;
    this.state = 'idle'; this.reason = ''; this._hashes = new Map(); this._lookedAt = 0;
  }
  log(t) { try { if (this.opts.log) this.opts.log('[quick rows] ' + t); } catch (e) { /* ignore */ } }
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
  // the race session is running (not practice / qualifying)
  _inRace() {
    const m = this.mem, sim = m.readU8(GAME.SimState), ns = m.readU8(GAME.NumSessions), sn = m.readU8(GAME.SessionNum);
    return (sim === 2 || sim === 3) && ns !== null && sn !== null && sn + 1 === ns;
  }
  _restore(why) {
    if (this.saved !== null) {
      this.mem.writeI32(this._va(G.settle), this.saved);
      this.log('RaceLab\'s settle laps back to ' + this.saved + ' (' + why + ')');
    }
    this.saved = null;
  }
  _reset(why) { this._restore(why); this.greenAt = null; this.done = false; }
  tick() {
    if (!this.mem.attach()) { this.pid = 0; this.mod = null; this.saved = null; this.greenAt = null; this.done = false; this.blocked = ''; return this._set('idle', 'NR2003 is not running.'); }
    if (this.mem.pid !== this.pid) { this.pid = this.mem.pid; this.mod = null; this.saved = null; this.greenAt = null; this.done = false; this.blocked = ''; this._lookedAt = 0; }
    if (!this.mod) {
      const t = this.now();
      if (t - this._lookedAt < 5000) return this._set('idle', 'RaceLab is not running in NR2003.');
      this._lookedAt = t;
      const m = this.mem.module('SpinMod.dll');
      if (!m) return this._set('idle', 'RaceLab is not running in NR2003.');
      this.mod = m;
      if (this._hash(m.path) !== SM.sha256) this.blocked = 'This RaceLab build is not the one this was made for, so it is left as it is.';
      else if (this._verify()) this.blocked = 'RaceLab in memory is not as expected, so it is left as it is.';
      if (this.blocked) this.log(this.blocked);
    }
    if (this.blocked) return this._set('unsupported', this.blocked);
    if (!this.opts.want()) { this._reset('switched off'); return this._set('off', 'Off: rows after RaceLab\'s settle lap.'); }
    const secs = secondsSetting(this.opts.seconds());
    if (!this._inRace()) { this._laps = null; this._reset('no race running'); return this._set('waiting', 'Waiting for a race. Rows ' + when(secs) + '.'); }
    // NR2003's own lap count (1.0.85): RaceLab's counters keep counting across a restarted race (racelab/protectwindow.js), so a restart
    // is seen when NR2003's count goes down, and lap 1 is judged by NR2003's count
    const done = this.mem.readI32(GAME.LapsComplete);
    if (done !== null && this._laps != null && done < this._laps) { this._reset('race restarted'); this.log('race restarted: rows ' + when(secs) + ' again'); }
    if (done !== null) this._laps = done;
    // the snapshot has been taken and lap 1 is done: give RaceLab its value back, nothing more to do this race
    if (this.saved !== null && done !== null && done >= this.saved) { this._restore('lap ' + done + ' completed'); this.done = true; }
    if (this.done) return this._set('done', 'Rows were assigned ' + when(secs) + ' this race.');
    if (done === null || done > 0) { this.done = true; return this._set('done', 'This race was already past lap 1.'); }
    const green = this.mem.readU8(GAME.Flag) === GREEN;
    if (this.greenAt === null) {
      if (!green) return this._set('armed', 'Rows ' + when(secs) + '.');
      this.greenAt = this.now(); this.log('green flag: rows ' + (secs ? 'in ' + secs + ' s' : 'now'));
    }
    const left = secs - (this.now() - this.greenAt) / 1000;
    if (left > 0) return this._set('armed', 'Green flag: rows in ' + Math.ceil(left) + ' s.');
    if (this.saved === null) {
      const v = this.mem.readI32(this._va(G.settle));
      if (v === null) return this._set('error', 'Could not read RaceLab\'s settle laps.');
      if (v <= 0) { this.done = true; return this._set('done', 'RaceLab already takes rows at the start.'); }
      if (!this.mem.writeI32(this._va(G.settle), 0)) return this._set('error', 'Could not write RaceLab\'s settle laps.');
      this.saved = v;
      this.log('rows taken now (' + when(secs) + '); RaceLab\'s ' + v + ' settle lap(s) come back at lap ' + v);
    } else this.mem.writeI32(this._va(G.settle), 0);       // RaceLab never writes it during a race; kept at 0 until given back
    return this._set('active', 'Rows taken ' + when(secs) + '.');
  }
  _set(state, reason) { this.state = state; this.reason = reason; return this.status(); }
  status() { return { state: this.state, reason: this.reason }; }
}

module.exports = { QuickRows, SITES, G, GAME, secondsSetting };
