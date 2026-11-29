// Random row targets: RaceLab's protected-row targets (how many cars the outside, middle and inside rows hold) changed now and then
// through a race, so the rows fill and empty and cars move between them.
//
// RaceLab reads DynamicPassing FormationOutside/Middle/InsideTargetCars from SpinMod.ini (0x100eab7c / 0x100eab80 / 0x100eab84). At
// the formation it makes its plan from them (manual population mode: 0x101a9bf0..f8) and shares the cars on track out by it into
// its effective targets (0x101a9bfc outside, 0x101a9c00 middle, 0x101a9c04 inside; the plan is live while 0x101a9be8 is 1). Every
// tick its row balancing compares each row's cars with its effective target (0x10046fb1, 0x10047983, 0x10047f2c) and moves cars when
// a row is off by more than two. So a new split of the effective targets makes RaceLab move cars between rows by its own rules.
// Every MIN..MAX seconds under green a new split is drawn: each row within SPREAD cars of RaceLab's own planned split, the total kept.
// RaceLab's split comes back under caution, in the last two laps, and when the option is off. A new plan from RaceLab (a restart) is
// taken as the new base. Only the SpinMod.dll build the row-follow change was made for, after the instructions below still read these.
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const { BLOB } = require('./follow');

const SM = BLOB.spinmod;
const G = { planned: 0x101a9be8, targets: 0x101a9bfc };
// [instruction, offset of its address operand, the address it uses]
const SITES = [
  [0x10046df0, 2, 0x101a9be8],    // cmp byte [planned], 1
  [0x100476e0, 2, 0x101a9be8],    // mov byte [planned], 1
  [0x10046fb1, 3, 0x101a9bfc],    // mov ecx, [eax*4 + targets]
  [0x10047983, 2, 0x101a9bfc],    // mov edi, [outside]
  [0x10047989, 2, 0x101a9c00],    // mov ecx, [middle]
  [0x10047f2c, 2, 0x101a9c04],    // mov edx, [inside]
  [0x10047b79, 2, 0x101a9c04],    // push [inside]
];
const GAME = { LapsComplete: 7795072, Flag: 7795076, SimState: 12500272, SessionNum: 12500457, NumSessions: 12500383, RaceLength: 12500413, RaceLengthQuickRace: 12500397 };
const ROWS = ['outside', 'middle', 'inside'];

// a new split of `base` (3 counts): each row within `spread` of its base, at least 1 where the base had any, the same total
function newSplit(base, spread, rnd = Math.random) {
  const total = base[0] + base[1] + base[2];
  const lo = base.map(b => (b > 0 ? Math.max(1, b - spread) : 0)), hi = base.map(b => (b > 0 ? b + spread : 0));
  if (lo[0] + lo[1] + lo[2] > total || hi[0] + hi[1] + hi[2] < total) return base.slice();
  for (let tries = 0; tries < 50; tries++) {
    const t = base.map((b, i) => lo[i] + Math.floor(rnd() * (hi[i] - lo[i] + 1)));
    let diff = total - (t[0] + t[1] + t[2]);
    for (let guard = 0; diff !== 0 && guard < 100; guard++) {
      const i = Math.floor(rnd() * 3);
      if (diff > 0 && t[i] < hi[i]) { t[i]++; diff--; } else if (diff < 0 && t[i] > lo[i]) { t[i]--; diff++; }
    }
    if (diff === 0 && (t[0] !== base[0] || t[1] !== base[1] || t[2] !== base[2] || tries === 49)) return t;
  }
  return base.slice();
}

class RowTargets {
  // opts: mem (game process memory), want() -> bool, settings() -> { minS, maxS, spread }, log(text), now(), random()
  constructor(opts) {
    this.opts = opts; this.mem = opts.mem; this.now = opts.now || Date.now; this.rnd = opts.random || Math.random;
    this.pid = 0; this.mod = null; this.blocked = ''; this._hashes = new Map(); this._lookedAt = 0;
    this.base = null; this.written = null; this.nextAt = 0; this.changes = 0; this.state = 'idle'; this.reason = '';
  }
  log(t) { try { if (this.opts.log) this.opts.log('[row targets] ' + t); } catch (e) { /* ignore */ } }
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
    const b = this.mem.readBytes(this._va(G.targets), 12);
    return b ? [b.readInt32LE(0), b.readInt32LE(4), b.readInt32LE(8)] : null;
  }
  _write(t) {
    const b = Buffer.alloc(12); b.writeInt32LE(t[0], 0); b.writeInt32LE(t[1], 4); b.writeInt32LE(t[2], 8);
    this.mem.writeBytes(this._va(G.targets), b); this.written = t.slice();
  }
  // laps to go in a race (1 = the final lap), or -1 outside a race
  _lapsToGo() {
    const m = this.mem, lc = m.readI32(GAME.LapsComplete), sim = m.readU8(GAME.SimState), ns = m.readU8(GAME.NumSessions), sn = m.readU8(GAME.SessionNum);
    if (lc === null || lc < 0 || (sim !== 2 && sim !== 3) || ns === null || sn === null || sn + 1 !== ns) return -1;
    const len = m.readU16(ns !== 2 ? GAME.RaceLength : GAME.RaceLengthQuickRace);
    return len > 0 && lc < len ? len - lc : -1;
  }
  // RaceLab's own split back (only if what is there is still ours)
  _putBack(why) {
    if (!this.base || !this.written) { this.written = null; return; }
    const cur = this._read();
    if (cur && cur.every((v, i) => v === this.written[i]) && !cur.every((v, i) => v === this.base[i])) {
      this._write(this.base);
      this.log(`RaceLab's own row targets back: ${ROWS.map((r, i) => r + ' ' + this.base[i]).join(', ')} (${why})`);
    }
    this.written = null;
  }
  _schedule(now) {
    const s = this.opts.settings();
    this.nextAt = now + 1000 * (s.minS + this.rnd() * Math.max(0, s.maxS - s.minS));
  }
  tick() {
    const now = this.now();
    if (!this.mem.attach()) { this.pid = 0; this.mod = null; this.base = null; this.written = null; this.blocked = ''; return this._set('idle', 'NR2003 is not running.'); }
    if (this.mem.pid !== this.pid) { this.pid = this.mem.pid; this.mod = null; this.base = null; this.written = null; this.blocked = ''; this._lookedAt = 0; }
    if (!this.mod) {
      if (now - this._lookedAt < 5000) return this._set('idle', 'RaceLab is not running in NR2003.');
      this._lookedAt = now;
      const m = this.mem.module('SpinMod.dll');
      if (!m) return this._set('idle', 'RaceLab is not running in NR2003.');
      this.mod = m;
      if (this._hash(m.path) !== SM.sha256) this.blocked = 'This RaceLab build is not the one this was made for, so it is left as it is.';
      else if (this._verify()) this.blocked = 'RaceLab in memory is not as expected, so it is left as it is.';
      if (this.blocked) this.log(this.blocked);
    }
    if (this.blocked) return this._set('unsupported', this.blocked);
    if (!this.opts.want()) { this._putBack('switched off'); this.base = null; return this._set('off', 'Off.'); }
    const planned = this.mem.readU8(this._va(G.planned)) === 1, cur = this._read();
    if (!planned || !cur) { this.base = null; this.written = null; return this._set('waiting', 'Waiting for RaceLab to plan its protected rows (the formation).'); }
    // RaceLab's own split: what it planned, or a new plan it made since (a restart)
    if (!this.base || (this.written ? !cur.every((v, i) => v === this.written[i]) : !cur.every((v, i) => v === this.base[i]))) {
      const fresh = !this.base;
      this.base = cur.slice(); this.written = null; this._schedule(now);
      this.log(`RaceLab's ${fresh ? '' : 'new '}row targets: ${ROWS.map((r, i) => r + ' ' + cur[i]).join(', ')}; they change at random from the next green`);
    }
    const ltg = this._lapsToGo(), green = this.mem.readU8(GAME.Flag) === 7;
    if (ltg < 0) { this._putBack('not in a race'); return this._set('waiting', 'Waiting for a race.'); }
    if (!green) { this._putBack('caution'); this._schedule(now); return this._set('waiting', "Caution: RaceLab's own row targets until the green."); }
    if (ltg <= 2) { this._putBack('the last two laps'); return this._set('active', "Last two laps: RaceLab's own row targets."); }
    if (now >= this.nextAt) {
      const s = this.opts.settings(), t = newSplit(this.base, s.spread, this.rnd);
      this._write(t); this.changes++; this._schedule(now);
      this.log(`row targets now ${ROWS.map((r, i) => r + ' ' + t[i]).join(', ')} (RaceLab planned ${this.base.join('/')}); the next change in about ${Math.round((this.nextAt - now) / 1000)} s`);
    }
    const shown = this.written || this.base;
    return this._set('active', `Row targets now ${ROWS.map((r, i) => r + ' ' + shown[i]).join(', ')} (RaceLab planned ${this.base.join('/')}); the next change in ${Math.max(0, Math.round((this.nextAt - now) / 1000))} s.`);
  }
  stop() { try { if (this.mod && this.mem.attach()) this._putBack('All In One NR2003 closing'); } catch (e) { /* game gone */ } }
  _set(state, reason) { this.state = state; this.reason = reason; return this.status(); }
  status() { return { state: this.state, reason: this.reason, changes: this.changes }; }
}

module.exports = { RowTargets, newSplit, SITES, G, GAME };
