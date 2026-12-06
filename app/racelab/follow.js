// Row-change followers for RaceLab's protected rows. When RaceLab moves a car to another row (draft recovery, outside recruitment), it
// already asks nearby cars in the old row to follow. This makes the two nearest cars ahead and behind the ones that may follow, lets the mover's
// own bump-draft partner come along, and gives a neighbour that was blocked at first more tries for 2.5 s. Every follow still has to pass
// RaceLab's own checks (same old row, clear swept path, racing state, not a rival).
//
// Edge rows (1.0.82, on whenever the protected-row lane guards are on): DynamicPassing's inside/outside lane choice never picks the side beyond
// a car's own edge row. A car held in the inside row asked for the inside lane (below the bottom row, which the row hold never lets it reach)
// in about a third of attempts in a 1.0.81 race; none got there (the row hold's corridor keeps it in its row) while the attack speed push
// stayed on. That side now reads as occupied, so RaceLab takes the other side when it is clear, or holds. Nothing is loosened.
//
// How: a small block of code (follow-blob.json, built from G:\NR2003\re_tools\racelab_follow\rlfollow.c) is copied into NR2003 next to RaceLab's
// SpinMod.dll and eight `call` instructions in SpinMod.dll are pointed at it. Only the exact SpinMod.dll build it was made for is touched
// (file SHA-256 and every patched instruction checked first). Switching off puts the calls back.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BLOB = require('./follow-blob.json');
const SM = BLOB.spinmod;
const CTX = { enabled: 0x08, perSide: 0x0c, retryMs: 0x10, retryEveryMs: 0x14, edgeFix: 0x80, ownFix: 0x90, lockMs: 0xa0, keepFix: 0xa4, rejoinFix: 0xa8, climbFix: 0xd0, transFix: 0xdc, followFix: 0xe8 };
const KEEP_STATS = ['keepSeen', 'keepKept', 'rejoinTests', 'rejoinClear'];   // u32 counters from 0xbc
const KEEP_STATS_AT = 0xbc;
const CLIMB_STATS = ['climbSeen', 'climbKept'];   // u32 counters from 0xd4 (1.0.85)
const CLIMB_STATS_AT = 0xd4;
const TRANS_STATS = ['transTests', 'transClear'];  // u32 counters from 0xe0 (1.0.85)
const TRANS_STATS_AT = 0xe0;
const TLF_STATS = ['followDone', 'followDropped', 'followBlocked'];  // u32 counters from 0xec (1.0.89; followBlocked 1.0.90)
const TLF_STATS_AT = 0xec;
const OWN_STATS = ['ownTests', 'ownClear', 'ownLock'];   // u32 counters from 0x94
const OWN_STATS_AT = 0x94;
const LOCK_MS = 3000;   // a car given a pass lane keeps the car right behind it (attacking it) from taking the same side this long
const STATS = ['moves', 'first', 'retryCalls', 'retryFollow', 'pair', 'capped', 'unrestricted'];   // u32 counters from 0x5c
const STATS_AT = 0x5c;
const EDGE_STATS = ['edgeChecks', 'edgeInside', 'edgeOutside'];   // u32 counters from 0x84
const EDGE_STATS_AT = 0x84;
const MAGIC = 'RLFOLW09';
// blocks an earlier All In One NR2003 left in a game that is still running: its rf_site and rf_ctx offsets. Found one is switched off and
// RaceLab's own calls are put back (1.0.78's also hooked the follow call after a pass), so this block can go in.
const LEGACY = [{ magic: 'RLFOLW01', site: 53, ctx: 3712 }, { magic: 'RLFOLW02', site: 230, ctx: 4864, passFix: 0x80, extra: [[0x1004dfff, 0x10060400]] },
  { magic: 'RLFOLW03', site: 242, ctx: 4160, passFix: 0x80 }, { magic: 'RLFOLW04', site: 242, ctx: 5632, passFix: 0x80 },
{ magic: 'RLFOLW05', site: 410, ctx: 8768, passFix: 0x80 },
{ magic: 'RLFOLW06', site: 422, ctx: 8928, passFix: 0x80 },
{ magic: 'RLFOLW07', site: 422, ctx: 9568, passFix: 0x80 },
{ magic: 'RLFOLW08', site: 422, ctx: 10144, passFix: 0x80 }];
const HOOK_ORDER = ['rf_edge_in', 'rf_edge_out', 'rf_rejoin', 'rf_busy', 'rf_path', 'rf_site', 'rf_passend', 'rf_tick'];   // inner tests first, the update calls last
// RaceLab's protected-row transition (the code that logs [FormationTransition]
// and aborts a row change with "adjacent-move-aborted") calls the swept-path
// test here with 12 behind / 16-18 ahead. A tiny verified trampoline widens it
// to 24 behind / 36 ahead. The test's stack is target lateral, rear, forward
// ([esp+4], [esp+8], [esp+12] at entry). Up to 1.0.84 the trampoline wrote
// [esp+4] and [esp+8], so the target became 24.0 (a strip from the car out
// past the inside edge) and the rear 36: every car in the mover's own line
// blocked it and its real path was never tested. Since 1.0.85 it writes the
// window and, with the follow block in, goes through rf_trans, which leaves the
// cars nose to tail in the mover's own line out as FormationRejoin's returns do.
const DRAFT_TRAIN_CHECK = 0x1004ac4e;
const OCCUPANCY_CHECK = 0x10060ef0;
// RaceLab has several separate lane selectors (protected-row recovery,
// DynamicPassing's inside/outside chooser, DraftTrain and FormationRejoin).
// They call the shared swept-path test with short hard-coded windows. Keep
// protected-row and DraftTrain moves conservative, while allowing passing to
// use a smaller but still multi-car swept-path opening. Row returns stay widest.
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
  // DynamicPassing's inside/outside lane chooser (two candidate rows): 12 rear / 10 forward.
  // The 18-unit forward buffer kept a car from pulling out behind the car it intended to pass.
  // Retain the 2.1 lateral body-overlap guard and the wider 48 / 72 FormationRejoin window.
  // Accept both earlier 18 and 36 forward values so an update can replace an older AIO patch.
  [0x10067f9c, 0x40d00000, 0x41400000, 0x41c00000], [0x10067f94, 0x40f00000, 0x41200000, 0x41900000, 0x42100000],
  [0x10067fd4, 0x40d00000, 0x41400000, 0x41c00000], [0x10067fcc, 0x40f00000, 0x41200000, 0x41900000, 0x42100000],
  // (FormationRejoin is in REJOIN below: its window is a setting since 1.0.77)
  // The side margin of that same swept-path test (FUN_10060EF0, read only there: addss at 0x10060F2B / 0x10060F39). A car counts as in
  // the way when its CENTRE is within this distance of the strip between the mover's current and target lines. RaceLab's 1.1 is about
  // half a car width, so a car sitting beside the target line (centre 1.1-2.2 away, its body over the line) read as clear and the mover
  // merged into it. 2.1 catches every overlap and stays under RaceLab's own 2.18 side-by-side distance, so a door-to-door neighbour on
  // the far side does not block every move. These two are constants (.rdata), not immediates.
  [0x100bdfe0, 0xbf8ccccd, 0xc0066666], [0x100bdfe4, 0x3f8ccccd, 0x40066666],
]);
// FormationRejoin: the clear window a car needs to go back into its row (forward, rear). RaceLab's own is 18 / 12 m. Until 1.0.77 this was
// always 72 / 48: in a 40-car pack that is never clear, so a car that dropped to the inside (after a pass) stayed there and the field
// stacked up single file along the bottom. Pairs: [forward operand, rear operand].
const REJOIN_SITES = [[0x10069230, 0x10069238], [0x100692d8, 0x100692e0], [0x100693a2, 0x100693aa], [0x1006946b, 0x10069473]];
const REJOIN_GAPS = Object.freeze({ racelab: [0x41900000, 0x41400000], safe: [0x42100000, 0x41c00000], wide: [0x42900000, 0x42400000] });
const rejoinEntries = (gap) => {
  const want = REJOIN_GAPS[gap] || REJOIN_GAPS.racelab, all = Object.values(REJOIN_GAPS);
  return REJOIN_SITES.flatMap(([fwd, rear]) => [[fwd, REJOIN_GAPS.racelab[0], want[0], ...all.map(v => v[0])], [rear, REJOIN_GAPS.racelab[1], want[1], ...all.map(v => v[1])]]);
};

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
    // a trampoline an earlier All In One NR2003 run left in this game (two stack writes, then a jmp): taken over and rewritten (1.0.86)
    if (target !== null && target !== expected && target !== this.safetyCave) {
      const b = this.mem.readBytes(target, 21);
      if (b && b[0] === 0xC7 && b[1] === 0x44 && b[2] === 0x24 && b[8] === 0xC7 && b[9] === 0x44 && b[10] === 0x24 && b[16] === 0xE9) { this.safetyCave = target; this.log('took over the transition window patch an earlier run left in this NR2003'); }
    }
    if (on) {
      if (target !== expected && target !== this.safetyCave) return 'DraftTrain occupancy check differs from the verified RaceLab build';
      if (!this.safetyCave) {
        this.safetyCave = this.mem.alloc(32);
        if (!this.safetyCave) return 'could not reserve memory for the DraftTrain lane safety check';
      }
      const code = Buffer.from([
        0xC7, 0x44, 0x24, 0x08, 0x00, 0x00, 0xC0, 0x41, // [esp+8] = 24.0 rear clearance
        0xC7, 0x44, 0x24, 0x0C, 0x00, 0x00, 0x10, 0x42, // [esp+12] = 36.0 forward clearance
        0xE9, 0, 0, 0, 0,
      ]);
      // through the follow block's own-line split when it is in (its switch transFix decides), else straight to RaceLab's test
      const next = this.cave ? this.cave + BLOB.symbols.rf_trans : expected;
      code.writeInt32LE((next - (this.safetyCave + 21)) | 0, 17);
      // rewritten only when it changes (the follow block went in or out), with RaceLab's own call put back while it is
      const was = this.mem.readBytes(this.safetyCave, code.length);
      let attached = target === this.safetyCave;
      if (!was || !was.equals(code)) {
        if (attached) { if (!this._writeCall(site, expected)) return 'could not detach the DraftTrain lane safety check'; attached = false; }
        if (!this.mem.writeBytes(this.safetyCave, code)) return 'could not write the DraftTrain lane safety check';
      }
      const back = this.mem.readBytes(this.safetyCave, code.length);
      if (!back || !back.equals(code)) return 'DraftTrain lane safety check did not read back';
      if (!attached && !this._writeCall(site, this.safetyCave)) return 'could not attach the DraftTrain lane safety check';
      if (this._callTarget(site) !== this.safetyCave) return 'DraftTrain lane safety hook did not verify';
    } else {
      if (target === this.safetyCave && !this._writeCall(site, expected)) return 'could not restore RaceLab DraftTrain occupancy check';
      if (this._callTarget(site) !== expected) return 'RaceLab DraftTrain occupancy check could not be restored';
    }
    if (this.draftTrainGuard !== on) this.log(on
      ? 'DraftTrain row changes use 24 rear / 36 forward swept-path clearance'
      : 'DraftTrain lane safety hook restored');
    this.draftTrainGuard = on;
    return '';
  }
  // the cave our hooks already point at (an earlier All In One NR2003 session patched this game), or 0. A block from an older All In One NR2003
  // (in a game that kept running across the update) is switched off and RaceLab's own calls are put back, so the new block can go in.
  _existingCave() {
    const [site, , sym] = SM.hooks[0];
    const t = this._callTarget(this._va(site));
    if (t === null || t === this._va(SM.hooks[0][1])) return 0;
    const cave = (t - BLOB.symbols[sym]) >>> 0;
    const m = this.mem.readBytes(cave + BLOB.symbols.rf_ctx, 8);
    if (m && m.toString('latin1') === MAGIC) return cave;
    for (const L of LEGACY) {
      const old = (t - L.site) >>> 0, om = this.mem.readBytes(old + L.ctx, 8);
      if (!om || om.toString('latin1') !== L.magic) continue;
      this.mem.writeI32(old + L.ctx + CTX.enabled, 0);
      if (L.passFix) this.mem.writeI32(old + L.ctx + L.passFix, 0);
      for (const [s2, fn] of L.extra || []) { const a = this._va(s2); const tt = this._callTarget(a); if (tt !== null && tt !== this._va(fn)) this._writeCall(a, this._va(fn)); }
      if (this._restore()) this.log('an older follow block in this NR2003 was switched off and RaceLab\'s calls put back');
      break;
    }
    return 0;
  }
  // every hook site still calls RaceLab's own function, and RaceLab's data is where this build keeps it
  _verify() {
    for (const [site, fn] of SM.hooks) if (this._callTarget(this._va(site)) !== this._va(fn)) return 'call at ' + site.toString(16) + ' is not the expected one';
    for (const [insn, off, addr] of SM.checks) { const v = this.mem.readU32(this._va(insn) + off); if (v !== this._va(addr)) return 'instruction at ' + insn.toString(16) + ' differs'; }
    return '';
  }
  _returnGap() { try { const g = this.opts.returnGap ? this.opts.returnGap() : 'racelab'; return REJOIN_GAPS[g] ? g : 'racelab'; } catch (e) { return 'racelab'; } }
  _setRejoinGuard(on) {
    const gap = this._returnGap();
    const entries = LANE_CLEARANCE.concat(rejoinEntries(gap)).map(([address, original, guarded, ...previous]) => {
      const at = this._va(address), current = this.mem.readU32(at);
      return { at, original, guarded, accepted: [...new Set([original, guarded, ...previous])], current };
    });
    if (entries.some(e => e.current == null || !e.accepted.includes(e.current))) return 'lane-change safety instructions differ from the verified RaceLab build';
    const draftError = this._setDraftTrainGuard(on);
    if (draftError) return draftError;
    const writes = entries.filter(e => e.current !== (on ? e.guarded : e.original));
    const applied = [];
    for (const e of writes) {
      const value = on ? e.guarded : e.original;
      if (!this.mem.writeU32(e.at, value) || this.mem.readU32(e.at) !== value) {
        for (const done of applied) this.mem.writeU32(done.at, done.current);
        if (on) this._setDraftTrainGuard(false);
        return 'could not apply or verify the lane-change safety gaps';
      }
      applied.push(e);
    }
    const g = REJOIN_GAPS[gap], m = (bits) => { const b = Buffer.alloc(4); b.writeUInt32LE(bits, 0); return b.readFloatLE(0); };
    if (this.rejoinGuard !== on || (on && this._gapLogged !== gap)) this.log(on
      ? `Protected-row and DraftTrain moves use 24 rear / 36 forward; passing lane choices use 12 rear / 10 forward with a 2.1 side margin (RaceLab: 1.1); FormationRejoin returns require ${m(g[1])} rear / ${m(g[0])} forward (${gap})`
      : 'lane-change swept-path clearance restored to RaceLab defaults');
    this.rejoinGuard = on; this._gapLogged = on ? gap : '';
    return '';
  }
  _settings(cave, follow, edge) {
    const per = Math.max(0, Math.min(6, Math.round(Number(this.opts.perSide ? this.opts.perSide() : 2)) || 0));
    const c = cave + BLOB.symbols.rf_ctx;
    let own = false; try { own = !!(edge && this.opts.ownLine && this.opts.ownLine()); } catch (e) { own = false; }
    this.mem.writeI32(c + CTX.perSide, per);
    this.mem.writeI32(c + CTX.lockMs, LOCK_MS);
    this.mem.writeI32(c + CTX.ownFix, own ? 1 : 0);
    // 1.0.84: the rejoin fix goes with the own-line setting (the same mistake in FormationRejoin's returns); keepLane is its own switch
    let keep = false; try { keep = !!(edge && this.opts.keepLane && this.opts.keepLane()); } catch (e) { keep = false; }
    this.mem.writeI32(c + CTX.rejoinFix, own ? 1 : 0);
    this.mem.writeI32(c + CTX.transFix, own ? 1 : 0);   // 1.0.85: the protected-row transition too
    this.mem.writeI32(c + CTX.keepFix, keep ? 1 : 0);
    // 1.0.85: an inside (bottom) row car whose pass up the track ran out of time takes the middle row however far it got
    let climb = false; try { climb = !!(edge && this.opts.climbUp && this.opts.climbUp()); } catch (e) { climb = false; }
    this.mem.writeI32(c + CTX.climbFix, climb ? 1 : 0);
    if (this._climbLogged !== climb) { if (this._climbLogged !== undefined || climb) this.log(climb ? 'a bottom-row car whose pass up the track ran out of time takes the middle row (RaceLab\'s rejoin steers it there if the middle is clear)' : 'a bottom-row pass that runs out of time sends the car back to the bottom row again (RaceLab)'); this._climbLogged = climb; }
    if (this._keepLogged !== keep) { if (this._keepLogged !== undefined || keep) this.log(keep ? 'a car that had moved 0.6 m or more towards its pass side when the pass ran out of time keeps the row it moved to (RaceLab\'s rejoin finishes the move if that row is clear)' : 'a pass that runs out of time sends the car back to its old row again (RaceLab)'); this._keepLogged = keep; }
    if (this._ownLogged !== own) { if (this._ownLogged !== undefined || own) this.log(own ? 'a car may pull out to pass with a car bump drafting right behind it in its own line (not while the car it passes is pulling out to the same side)' : 'the car right behind in a car\'s own line blocks its pass lane again (RaceLab)'); this._ownLogged = own; }
    // 1.0.89: a team lane-follow that completes with the follower not moved 0.6 m towards the new row keeps the car's old row;
    // 1.0.90: so does one with a car alongside it in the new row
    this.mem.writeI32(c + CTX.followFix, 1);
    if (!this._tlfLogged) { this.log('a car that followed a row change keeps its old row when it did not move 0.6 m towards the new row or a car is alongside it in that row (RaceLab would give it the new row and pull it across with no clear-path check)'); this._tlfLogged = true; }
    this.mem.writeI32(c + CTX.edgeFix, edge ? 1 : 0);
    this.mem.writeI32(c + CTX.enabled, follow ? 1 : 0);
  }
  _install(follow, edge) {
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
    // settings first (the block is written switched off), then inner tests, the row-move calls, the update calls
    this._settings(cave, false, edge);
    const order = [...SM.hooks].sort((a, b) => HOOK_ORDER.indexOf(a[2]) - HOOK_ORDER.indexOf(b[2]));
    for (const [site, , sym] of order) if (!this._writeCall(this._va(site), cave + BLOB.symbols[sym])) { this._restore(); return 'could not patch RaceLab at ' + site.toString(16); }
    this.cave = cave;
    this._settings(cave, follow, edge);
    return '';
  }
  // the calls back to RaceLab's own functions (the block stays in NR2003, unused)
  _restore() {
    let ok = true;
    for (const [site, fn] of SM.hooks) { const s = this._va(site); if (this._callTarget(s) !== this._va(fn)) ok = this._writeCall(s, this._va(fn)) && ok; }
    return ok;
  }
  tick() {
    const want = !!(this.opts.enabled && this.opts.enabled());
    const wantGuard = !!(this.opts.safeRows && this.opts.safeRows());
    if (!this.mem.attach()) { if (this.pid) this.log('NR2003 closed'); this.pid = 0; this.cave = 0; this.mod = null; this.rejoinGuard = false; this.draftTrainGuard = false; this.safetyCave = 0; this._set('idle', 'NR2003 is not running.'); return this.status(); }
    if (this.mem.pid !== this.pid) { this.pid = this.mem.pid; this.cave = 0; this.mod = null; this.rejoinGuard = false; this.draftTrainGuard = false; this.safetyCave = 0; this._blocked = ''; this._ownLogged = undefined; this._keepLogged = undefined; this._climbLogged = undefined; }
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
    // the block is in while the followers or the edge-row passing fix is wanted (the fix comes with the protected-row lane guards)
    const need = want || wantGuard;
    if (need && !this.cave) {
      const bad = this._verify();
      if (bad) { this._blocked = 'RaceLab in memory is not as expected (' + bad + '), so it is left as it is.'; this.log(this._blocked); this._set('unsupported', this._blocked); return this.status(); }
      const err = this._install(want, wantGuard);
      if (err) { this._blocked = err; this.log(err); this._set('error', err); return this.status(); }
      this.log('installed in NR2003 (pid ' + this.pid + '): ' + (want ? 'nearby cars follow row moves' : 'followers off') +
        (wantGuard ? '; a car in the inside / outside row never picks a passing lane beyond its own row' : ''));
    } else if (need && this.cave) {
      // re-point any call RaceLab or a restore put back, then keep the settings current
      for (const [site, , sym] of SM.hooks) { const s = this._va(site); if (this._callTarget(s) !== this.cave + BLOB.symbols[sym]) this._writeCall(s, this.cave + BLOB.symbols[sym]); }
      this._settings(this.cave, want, wantGuard);
    } else if (!need && this.cave) {
      this.mem.writeI32(this.cave + BLOB.symbols.rf_ctx + CTX.enabled, 0);
      this.mem.writeI32(this.cave + BLOB.symbols.rf_ctx + CTX.edgeFix, 0);
      this.mem.writeI32(this.cave + BLOB.symbols.rf_ctx + CTX.ownFix, 0);
      this.mem.writeI32(this.cave + BLOB.symbols.rf_ctx + CTX.rejoinFix, 0);
      this.mem.writeI32(this.cave + BLOB.symbols.rf_ctx + CTX.keepFix, 0);
      this.mem.writeI32(this.cave + BLOB.symbols.rf_ctx + CTX.climbFix, 0);
      this.mem.writeI32(this.cave + BLOB.symbols.rf_ctx + CTX.transFix, 0);
      this.mem.writeI32(this.cave + BLOB.symbols.rf_ctx + CTX.followFix, 0);
      this._restore();
      this.log('switched off: RaceLab\'s own row-change follow and passing lane choice are back');
      this.cave = 0;
    }
    this._readStats();
    this._set(want ? 'on' : 'off', want ? '' : (wantGuard && this.cave ? 'Followers off; the edge-row passing fix is on.' : 'Switched off: RaceLab\'s own behaviour.'));
    return this.status();
  }
  _readStats() {
    if (!this.cave) { this.stats = null; return; }
    const b = this.mem.readBytes(this.cave + BLOB.symbols.rf_ctx + STATS_AT, 4 * STATS.length);
    if (!b) return;
    this.stats = Object.fromEntries(STATS.map((k, i) => [k, b.readUInt32LE(4 * i)]));
    const eb = this.mem.readBytes(this.cave + BLOB.symbols.rf_ctx + EDGE_STATS_AT, 4 * EDGE_STATS.length);
    if (eb) EDGE_STATS.forEach((k, i) => { this.stats[k] = eb.readUInt32LE(4 * i); });
    const ob = this.mem.readBytes(this.cave + BLOB.symbols.rf_ctx + OWN_STATS_AT, 4 * OWN_STATS.length);
    if (ob) OWN_STATS.forEach((k, i) => { this.stats[k] = ob.readUInt32LE(4 * i); });
    const kb = this.mem.readBytes(this.cave + BLOB.symbols.rf_ctx + KEEP_STATS_AT, 4 * KEEP_STATS.length);
    if (kb) KEEP_STATS.forEach((k, i) => { this.stats[k] = kb.readUInt32LE(4 * i); });
    const tb = this.mem.readBytes(this.cave + BLOB.symbols.rf_ctx + TRANS_STATS_AT, 4 * TRANS_STATS.length);
    if (tb) TRANS_STATS.forEach((k, i) => { this.stats[k] = tb.readUInt32LE(4 * i); });
    const cb = this.mem.readBytes(this.cave + BLOB.symbols.rf_ctx + CLIMB_STATS_AT, 4 * CLIMB_STATS.length);
    if (cb) CLIMB_STATS.forEach((k, i) => { this.stats[k] = cb.readUInt32LE(4 * i); });
    const fb = this.mem.readBytes(this.cave + BLOB.symbols.rf_ctx + TLF_STATS_AT, 4 * TLF_STATS.length);
    if (fb) TLF_STATS.forEach((k, i) => { this.stats[k] = fb.readUInt32LE(4 * i); });
    const now = Date.now();
    if (!this._last || now - this._last.at > 60000) {
      const d = (k) => (this.stats[k] || 0) - (this._last[k] || 0);
      if (this._last && this.stats.moves !== this._last.moves) {
        this.log('last minute: ' + d('moves') + ' row moves, ' + d('first') + ' cars followed at once, ' + d('retryFollow') + ' followed on a retry, ' +
          d('pair') + ' bump partners let through, ' + d('capped') + ' beyond the nearest two held back');
      }
      if (this._last && this.stats.edgeChecks !== this._last.edgeChecks) {
        this.log('last minute: ' + d('edgeChecks') + ' passing lane tests, ' + d('edgeInside') + ' inside-row cars kept from the lane below the bottom row, ' +
          d('edgeOutside') + ' outside-row cars kept from the lane above the top row; ' + d('ownTests') + ' with a car bump drafting behind, ' +
          d('ownClear') + ' of them clear to pull out, ' + d('ownLock') + ' held because the car being passed was pulling out the same way; ' +
          d('keepSeen') + ' passes ran out of time after moving over, ' + d('keepKept') + ' of them kept the new row; ' +
          d('rejoinTests') + ' row returns with own-line cars ahead or behind, ' + d('rejoinClear') + ' of them clear; ' +
          d('climbSeen') + ' bottom-row passes up the track ran out of time short of 0.6 m, ' + d('climbKept') + ' of them given the middle row; ' +
          d('transTests') + ' row changes with own-line cars ahead or behind, ' + d('transClear') + ' of them clear');
      }
      if (this._last && this.stats.followDone !== this._last.followDone) {
        this.log('last minute: ' + d('followDone') + ' team lane-follows completed, ' + d('followDropped') + ' kept the old row because the follower had not moved 0.6 m towards the new one, ' + d('followBlocked') + ' because a car was alongside in the new row');
      }
      this._last = Object.assign({ at: now }, this.stats);
    }
  }
  _set(state, reason) { this.state = state; this.reason = reason; }
  status() { return { state: this.state, reason: this.reason, stats: this.stats, rejoinGuard: this.rejoinGuard, draftTrainGuard: this.draftTrainGuard }; }
}

module.exports = { RowFollow, BLOB, LANE_CLEARANCE, DRAFT_TRAIN_CHECK, OCCUPANCY_CHECK };
