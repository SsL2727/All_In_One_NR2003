// Row-change followers for RaceLab's protected rows. When RaceLab moves a car to another row (draft recovery, outside recruitment), it
// already asks nearby cars in the old row to follow. This makes the two nearest cars ahead and behind the ones that may follow, lets the mover's
// own bump-draft partner come along, and gives a neighbour that was blocked at first more tries for 2.5 s. Every follow still has to pass
// RaceLab's own checks (same old row, clear swept path, racing state, not a rival).
//
// How: a small block of code (follow-blob.json, built from G:\NR2003\re_tools\racelab_follow\rlfollow.c) is copied into NR2003 next to RaceLab's
// SpinMod.dll and six `call` instructions in SpinMod.dll are pointed at it. Only the exact SpinMod.dll build it was made for is touched
// (file SHA-256 and every patched instruction checked first). Switching off puts the six calls back.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BLOB = require('./follow-blob.json');
const SM = BLOB.spinmod;
const CTX = { enabled: 0x08, perSide: 0x0c, retryMs: 0x10, retryEveryMs: 0x14 };
const STATS = ['moves', 'first', 'retryCalls', 'retryFollow', 'pair', 'capped', 'unrestricted'];   // u32 counters from 0x5c
const STATS_AT = 0x5c;
// DraftTrain's straggler-rejoin code chooses the nearby leader's row through a
// separate, dynamically-sized occupancy check. This call was missing from the
// fixed-window guard above; widen its two stack arguments with a tiny verified
// trampoline so it cannot slip through a shorter merge check.
const DRAFT_TRAIN_CHECK = 0x1004ac4e;
const OCCUPANCY_CHECK = 0x10060ef0;
// RaceLab has several separate lane selectors (protected-row recovery,
// DynamicPassing's inside/outside chooser, DraftTrain and FormationRejoin).
// They call the shared swept-path test with short hard-coded windows. Widen the
// verified lane-change call sites only; unrelated users keep their thresholds.
// Entries are immediate operands, not instruction starts: validation is per-site.
const LANE_CLEARANCE = Object.freeze([
  // Main lane selection / protected-row transition path: rear -> 24, forward -> 36.
  [0x10048b70, 0x41400000, 0x41c00000], [0x10048b68, 0x41900000, 0x42100000],
  [0x100494c3, 0x40d00000, 0x41c00000], [0x100494bb, 0x40f00000, 0x42100000],
  [0x10049967, 0x40d00000, 0x41c00000], [0x1004995f, 0x40f00000, 0x42100000],
  [0x100499e8, 0x41400000, 0x41c00000], [0x100499e0, 0x41800000, 0x42100000],
  [0x10049a74, 0x40d00000, 0x41c00000], [0x10049a6c, 0x40f00000, 0x42100000],
  [0x1004c4eb, 0x40d00000, 0x41c00000], [0x1004c4e3, 0x40f00000, 0x42100000],
  [0x1004cc06, 0x40b00000, 0x41c00000], [0x1004cbfe, 0x41000000, 0x42100000],
  // Route target candidate and route interaction checks used by lane recovery.
  [0x10060746, 0x40b00000, 0x41c00000], [0x1006073e, 0x41000000, 0x42100000],
  [0x10063f83, 0x40d00000, 0x41c00000], [0x10063f7b, 0x40f00000, 0x42100000],
  // DynamicPassing's inside/outside lane chooser (two candidate rows).
  [0x10067f9c, 0x40d00000, 0x41c00000], [0x10067f94, 0x40f00000, 0x42100000],
  [0x10067fd4, 0x40d00000, 0x41c00000], [0x10067fcc, 0x40f00000, 0x42100000],
  // FormationRejoin: use a larger window when returning into a row that may
  // have filled during the original move (48 rear / 72 forward).
  [0x10069230, 0x41900000, 0x42900000], [0x10069238, 0x41400000, 0x42400000],
  [0x100692d8, 0x41900000, 0x42900000], [0x100692e0, 0x41400000, 0x42400000],
  [0x100693a2, 0x41900000, 0x42900000], [0x100693aa, 0x41400000, 0x42400000],
  [0x1006946b, 0x41900000, 0x42900000], [0x10069473, 0x41400000, 0x42400000],
  // The side margin of that same swept-path test (FUN_10060EF0, read only there: addss at 0x10060F2B / 0x10060F39). A car counts as in
  // the way when its CENTRE is within this distance of the strip between the mover's current and target lines. RaceLab's 1.1 is about
  // half a car width, so a car sitting beside the target line (centre 1.1-2.2 away, its body over the line) read as clear and the mover
  // merged into it. 2.1 catches every overlap and stays under RaceLab's own 2.18 side-by-side distance, so a door-to-door neighbour on
  // the far side does not block every move. These two are constants (.rdata), not immediates.
  [0x100bdfe0, 0xbf8ccccd, 0xc0066666], [0x100bdfe4, 0x3f8ccccd, 0x40066666],
]);

class RowFollow {
  // opts: mem (ai/memory backend on the game process), enabled() -> bool, safeRows() -> bool, perSide() -> number, log(text), hash(file) -> sha256
  constructor(opts) {
    this.opts = opts; this.mem = opts.mem;
    this.pid = 0; this.cave = 0; this.mod = null; this.state = 'idle'; this.reason = ''; this.stats = null; this._last = null; this._hashCache = new Map();
    this.rejoinGuard = false;
    this.draftTrainGuard = false;
    this.safetyCave = 0;
  }
  log(t) { try { if (this.opts.log) this.opts.log('[row follow] ' + t); } catch (e) { /* ignore */ } }
  _va(a) { return this.mod.base + (a - SM.imageBase); }
  _hash(file) {
    if (this.opts.hash) return this.opts.hash(file);
    let st; try { st = fs.statSync(file); } catch (e) { return ''; }
    const key = file + '|' + st.size + '|' + st.mtimeMs;
    if (!this._hashCache.has(key)) this._hashCache.set(key, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
    return this._hashCache.get(key);
  }
  _callTarget(site) { const b = this.mem.readBytes(site, 5); return b && b[0] === 0xE8 ? (site + 5 + b.readInt32LE(1)) >>> 0 : null; }
  _writeCall(site, target) { const b = Buffer.alloc(4); b.writeInt32LE((target - (site + 5)) | 0, 0); return this.mem.writeBytes(site + 1, b); }
  _setDraftTrainGuard(on) {
    const site = this._va(DRAFT_TRAIN_CHECK), expected = this._va(OCCUPANCY_CHECK);
    const target = this._callTarget(site);
    if (on) {
      if (target !== expected && target !== this.safetyCave) return 'DraftTrain occupancy check differs from the verified RaceLab build';
      if (!this.safetyCave) {
        this.safetyCave = this.mem.alloc(32);
        if (!this.safetyCave) return 'could not reserve memory for the DraftTrain lane safety check';
      }
      const code = Buffer.from([
        0xC7, 0x44, 0x24, 0x04, 0x00, 0x00, 0xC0, 0x41, // [esp+4] = 24.0 rear clearance
        0xC7, 0x44, 0x24, 0x08, 0x00, 0x00, 0x10, 0x42, // [esp+8] = 36.0 forward clearance
        0xE9, 0, 0, 0, 0,
      ]);
      code.writeInt32LE((expected - (this.safetyCave + 21)) | 0, 17);
      if (!this.mem.writeBytes(this.safetyCave, code)) return 'could not write the DraftTrain lane safety check';
      const back = this.mem.readBytes(this.safetyCave, code.length);
      if (!back || !back.equals(code)) return 'DraftTrain lane safety check did not read back';
      if (target !== this.safetyCave && !this._writeCall(site, this.safetyCave)) return 'could not attach the DraftTrain lane safety check';
      if (this._callTarget(site) !== this.safetyCave) return 'DraftTrain lane safety hook did not verify';
    } else {
      if (target === this.safetyCave && !this._writeCall(site, expected)) return 'could not restore RaceLab DraftTrain occupancy check';
      if (this._callTarget(site) !== expected) return 'RaceLab DraftTrain occupancy check could not be restored';
    }
    if (this.draftTrainGuard !== on) this.log(on
      ? 'DraftTrain row changes now use the same 24 rear / 36 forward swept-path clearance as other lane changes'
      : 'DraftTrain lane safety hook restored');
    this.draftTrainGuard = on;
    return '';
  }
  // the cave our hooks already point at (an earlier All In One NR2003 session patched this game), or 0
  _existingCave() {
    const [site, , sym] = SM.hooks[0];
    const t = this._callTarget(this._va(site));
    if (t === null || t === this._va(SM.hooks[0][1])) return 0;
    const cave = (t - BLOB.symbols[sym]) >>> 0;
    const m = this.mem.readBytes(cave + BLOB.symbols.rf_ctx, 8);
    return m && m.toString('latin1') === 'RLFOLW01' ? cave : 0;
  }
  // every hook site still calls RaceLab's own function, and RaceLab's data is where this build keeps it
  _verify() {
    for (const [site, fn] of SM.hooks) if (this._callTarget(this._va(site)) !== this._va(fn)) return 'call at ' + site.toString(16) + ' is not the expected one';
    for (const [insn, off, addr] of SM.checks) { const v = this.mem.readU32(this._va(insn) + off); if (v !== this._va(addr)) return 'instruction at ' + insn.toString(16) + ' differs'; }
    return '';
  }
  _setRejoinGuard(on) {
    const entries = LANE_CLEARANCE.map(([address, original, guarded]) => {
      const at = this._va(address), current = this.mem.readU32(at);
      return { at, original, guarded, current };
    });
    if (entries.some(e => e.current == null || (e.current !== e.original && e.current !== e.guarded))) return 'FormationRejoin safety instructions differ from the verified RaceLab build';
    const draftError = this._setDraftTrainGuard(on);
    if (draftError) return draftError;
    const writes = entries.filter(e => e.current !== (on ? e.guarded : e.original));
    const applied = [];
    for (const e of writes) {
      const value = on ? e.guarded : e.original;
      if (!this.mem.writeU32(e.at, value) || this.mem.readU32(e.at) !== value) {
        for (const done of applied) this.mem.writeU32(done.at, done.current);
        if (on) this._setDraftTrainGuard(false);
        return 'could not apply or verify the wider lane-change safety gaps';
      }
      applied.push(e);
    }
    if (this.rejoinGuard !== on) this.log(on
      ? 'RaceLab lane changes use 24 rear / 36 forward units and a 2.1 side margin (RaceLab: 1.1); FormationRejoin return paths require 48 rear / 72 forward units'
      : 'lane-change swept-path clearance restored to RaceLab defaults');
    this.rejoinGuard = on;
    return '';
  }
  _settings(cave) {
    const per = Math.max(0, Math.min(6, Math.round(Number(this.opts.perSide ? this.opts.perSide() : 2)) || 0));
    const c = cave + BLOB.symbols.rf_ctx;
    this.mem.writeI32(c + CTX.perSide, per);
    this.mem.writeI32(c + CTX.enabled, 1);
  }
  _install() {
    const code = Buffer.from(BLOB.code, 'hex');
    const cave = this.mem.alloc(code.length + 0x100);
    if (!cave) return 'could not reserve memory in NR2003';
    for (const r of BLOB.relocs) code.writeUInt32LE((code.readUInt32LE(r) + cave) >>> 0, r);
    const c = BLOB.symbols.rf_ctx;
    for (const [off, addr] of Object.entries(SM.ctx)) code.writeUInt32LE(this._va(addr) >>> 0, c + Number(off));
    code.writeUInt32LE(0, c + CTX.enabled);                            // written switched off; switched on once every call points at it
    if (!this.mem.writeBytes(cave, code)) return 'could not write the follow code into NR2003';
    const back = this.mem.readBytes(cave, code.length);
    if (!back || !back.equals(code)) return 'the follow code did not read back';
    // inner tests first, then the row-move calls, then the update calls
    const order = [...SM.hooks].sort((a, b) => ['rf_busy', 'rf_path', 'rf_site', 'rf_tick'].indexOf(a[2]) - ['rf_busy', 'rf_path', 'rf_site', 'rf_tick'].indexOf(b[2]));
    for (const [site, , sym] of order) if (!this._writeCall(this._va(site), cave + BLOB.symbols[sym])) { this._restore(); return 'could not patch RaceLab at ' + site.toString(16); }
    this.cave = cave;
    this._settings(cave);
    return '';
  }
  // the six calls back to RaceLab's own functions (the block stays in NR2003, unused)
  _restore() {
    let ok = true;
    for (const [site, fn] of SM.hooks) { const s = this._va(site); if (this._callTarget(s) !== this._va(fn)) ok = this._writeCall(s, this._va(fn)) && ok; }
    return ok;
  }
  tick() {
    const want = !!(this.opts.enabled && this.opts.enabled());
    const wantGuard = !!(this.opts.safeRows && this.opts.safeRows());
    if (!this.mem.attach()) { if (this.pid) this.log('NR2003 closed'); this.pid = 0; this.cave = 0; this.mod = null; this.rejoinGuard = false; this.draftTrainGuard = false; this.safetyCave = 0; this._set('idle', 'NR2003 is not running.'); return this.status(); }
    if (this.mem.pid !== this.pid) { this.pid = this.mem.pid; this.cave = 0; this.mod = null; this.rejoinGuard = false; this.draftTrainGuard = false; this.safetyCave = 0; this._blocked = ''; }
    if (!this.mod) {
      const m = this.mem.module('SpinMod.dll');
      if (!m) { this._set('idle', 'RaceLab is not running in NR2003.'); return this.status(); }
      const h = this._hash(m.path);
      if (h !== SM.sha256) { this._blocked = 'This RaceLab build (' + (h ? h.slice(0, 8) : 'unreadable') + ') is not the one the follow change was made for, so RaceLab is left as it is.'; this.mod = m; this.log(this._blocked); }
      else this.mod = m;
    }
    if (this._blocked) { this._set('unsupported', this._blocked); return this.status(); }
    const guardError = this._setRejoinGuard(wantGuard);
    if (guardError) { this._blocked = guardError + '; lane safety changes were not made'; this.log(this._blocked); this._set('unsupported', this._blocked); return this.status(); }
    if (!this.cave) this.cave = this._existingCave();
    if (want && !this.cave) {
      const bad = this._verify();
      if (bad) { this._blocked = 'RaceLab in memory is not as expected (' + bad + '), so it is left as it is.'; this.log(this._blocked); this._set('unsupported', this._blocked); return this.status(); }
      const err = this._install();
      if (err) { this._blocked = err; this.log(err); this._set('error', err); return this.status(); }
      this.log('installed in NR2003 (pid ' + this.pid + ')');
    } else if (want && this.cave) {
      // re-point any call RaceLab or a restore put back, then keep the settings current
      for (const [site, , sym] of SM.hooks) { const s = this._va(site); if (this._callTarget(s) !== this.cave + BLOB.symbols[sym]) this._writeCall(s, this.cave + BLOB.symbols[sym]); }
      this._settings(this.cave);
    } else if (!want && this.cave) {
      this.mem.writeI32(this.cave + BLOB.symbols.rf_ctx + CTX.enabled, 0);
      this._restore();
      this.log('switched off: RaceLab\'s own row-change follow is back');
      this.cave = 0;
    }
    this._readStats();
    this._set(want ? 'on' : 'off', want ? '' : 'Switched off: RaceLab\'s own behaviour.');
    return this.status();
  }
  _readStats() {
    if (!this.cave) { this.stats = null; return; }
    const b = this.mem.readBytes(this.cave + BLOB.symbols.rf_ctx + STATS_AT, 4 * STATS.length);
    if (!b) return;
    this.stats = Object.fromEntries(STATS.map((k, i) => [k, b.readUInt32LE(4 * i)]));
    const now = Date.now();
    if (!this._last || now - this._last.at > 60000) {
      if (this._last && this.stats.moves !== this._last.moves) {
        const d = (k) => this.stats[k] - this._last[k];
        this.log('last minute: ' + d('moves') + ' row moves, ' + d('first') + ' cars followed at once, ' + d('retryFollow') + ' followed on a retry, ' +
          d('pair') + ' bump partners let through, ' + d('capped') + ' beyond the nearest two held back');
      }
      this._last = Object.assign({ at: now }, this.stats);
    }
  }
  _set(state, reason) { this.state = state; this.reason = reason; }
  status() { return { state: this.state, reason: this.reason, stats: this.stats, rejoinGuard: this.rejoinGuard, draftTrainGuard: this.draftTrainGuard }; }
}

module.exports = { RowFollow, BLOB, LANE_CLEARANCE, DRAFT_TRAIN_CHECK, OCCUPANCY_CHECK };
