// RaceLab's protected-row window: when it ends, and the lap count it ends by.
//
// 1. RaceLab clamps DynamicPassing FormationCalmFraction to 0.1..0.9 when it reads SpinMod.ini (0x10011b9d minss -> 0x100eab88), so
//    "Protected rows stay on for the whole race" (FormationCalmFraction=1 in the ini) still opened the rows at 90% of the race: lap 45
//    of 50. The protected window ends at lap int(total * fraction + 0.999) (0x1002cd08 / 0x10046872, read live at every lap change),
//    so with the option on the live value is set to 1.0: protected to the flag. RaceLab's own value comes back when it is off.
// 2. RaceLab counts the race's laps itself: each car's lap counter (0x101c5a20 + slot*4, +1 each time its distance wraps, 0x1002ca92),
//    laps done = the highest counter less one (0x100e9058, 0x1002cb0a). The counters start over only when NR2003's session number or
//    race length changes, so a restarted race (same session, same laps) kept counting from the last run: 27 laps already done at the
//    restart, and the window ended on the race's lap 18. When RaceLab's laps done is more than one lap ahead of NR2003's own lap count
//    in a race, every car's counter comes down by the difference (relative counts kept), and RaceLab's race phase starts over from
//    the right lap at its next check (it resets itself when laps done goes down, 0x1002cbea).
// Only the SpinMod.dll build the row-follow change was made for is touched, after every instruction below still reads these values.
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const { BLOB } = require('./follow');

const SM = BLOB.spinmod;
const G = { fraction: 0x100eab88, counters: 0x101c5a20, done: 0x100e9058 };
const SLOTS = 48;
// [instruction, offset of its address operand, the value it reads or writes]
const SITES = [
  [0x10011ba1, 4, G.fraction],    // movss [fraction], xmm1        (the ini value, clamped to 0.9)
  [0x10018611, 4, G.fraction],    // movss xmm4, [fraction]
  [0x1002cd08, 4, G.fraction],    // mulss xmm0, [fraction]         (calmEndLap)
  [0x10046872, 4, G.fraction],    // mulss xmm0, [fraction]
  [0x1002ca92, 3, G.counters],    // inc dword [ebx*4 + counters]   (a car's lap)
  [0x1002caa7, 3, G.counters],    // mov ecx, [ebx*4 + counters]
  [0x1002cb0a, 1, G.done],        // mov [done], eax
];
const GAME = { LapsComplete: 7795072, SimState: 12500272, SessionNum: 12500457, NumSessions: 12500383 };

class ProtectedWindow {
  // opts: mem (game process memory), wholeRace() -> bool, log(text), now()
  constructor(opts) {
    this.opts = opts; this.mem = opts.mem; this.now = opts.now || Date.now;
    this.pid = 0; this.mod = null; this.blocked = ''; this.saved = null; this._hashes = new Map(); this._lookedAt = 0; this.fixedAt = 0;
    this.state = 'idle'; this.reason = ''; this.corrections = 0;
  }
  log(t) { try { if (this.opts.log) this.opts.log('[protected rows] ' + t); } catch (e) { /* ignore */ } }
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
  _inRace() {
    const m = this.mem, sim = m.readU8(GAME.SimState), ns = m.readU8(GAME.NumSessions), sn = m.readU8(GAME.SessionNum);
    return (sim === 2 || sim === 3) && ns !== null && sn !== null && sn + 1 === ns;
  }
  _restoreFraction(why) {
    if (this.saved === null) return;
    this.mem.writeF32(this._va(G.fraction), this.saved);
    this.log('RaceLab\'s protected window back to ' + Math.round(this.saved * 100) + '% of the race (' + why + ')');
    this.saved = null;
  }
  tick() {
    if (!this.mem.attach()) { this.pid = 0; this.mod = null; this.saved = null; this.blocked = ''; return this._set('idle', 'NR2003 is not running.'); }
    if (this.mem.pid !== this.pid) { this.pid = this.mem.pid; this.mod = null; this.saved = null; this.blocked = ''; this._lookedAt = 0; }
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
    // 1. the window to the flag while "whole race" is on
    const frac = this.mem.readF32(this._va(G.fraction));
    if (this.opts.wholeRace()) {
      if (frac !== null && frac < 1) {
        if (this.saved === null) this.saved = frac;
        this.mem.writeF32(this._va(G.fraction), 1);
        this.log('protected rows to the checkered flag: RaceLab\'s window (it allows at most 90% of the race) set to 100%');
      }
    } else this._restoreFraction('whole race off');
    // 2. RaceLab's lap count carried over from an earlier run of the race
    let note = '';
    if (this._inRace()) {
      const game = this.mem.readI32(GAME.LapsComplete), rl = this.mem.readI32(this._va(G.done)), now = this.now();
      if (game !== null && rl !== null && game >= 0 && game < 2000 && rl > game + 1 && now - this.fixedAt >= 3000) {
        const off = rl - game, buf = this.mem.readBytes(this._va(G.counters), SLOTS * 4);
        if (buf) {
          for (let i = 0; i < SLOTS; i++) { const c = buf.readInt32LE(i * 4); if (c > 0) buf.writeInt32LE(Math.max(0, c - off), i * 4); }
          this.mem.writeBytes(this._va(G.counters), buf);
          this.fixedAt = now; this.corrections++;
          this.log(`RaceLab counted ${rl} laps done, NR2003 ${game} (a restarted race kept RaceLab's count going): every car's lap count brought down by ${off}`);
        }
      }
      note = rl !== null && game !== null ? ` RaceLab's laps done ${rl}, NR2003's ${game}.` : '';
    }
    return this._set('active', (this.opts.wholeRace() ? 'Protected rows to the checkered flag.' : 'RaceLab\'s own protected window.') + note);
  }
  _set(state, reason) { this.state = state; this.reason = reason; return this.status(); }
  status() { return { state: this.state, reason: this.reason, corrections: this.corrections }; }
}

module.exports = { ProtectedWindow, SITES, G, GAME };
