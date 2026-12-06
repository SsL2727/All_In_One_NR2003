// NR2003 passing in protected rows: RaceLab keeps its protected rows, but when NR2003's own AI decides to pass, RaceLab's row hold
// lets go of that one car so the game's AI makes the pass the way it normally does, then RaceLab holds the car again in the row it
// ended up in.
//
// How the two fight (SpinMod.dll 32549081..., preferred base 0x10000000):
// - NR2003's AI picks its lane with two coefficients of its own, car+0x1bad (toward minrace, the outside) and car+0x1bb1 (toward
//   maxrace, the inside): target = race + a*(min-race) + b*(max-race), where a and b are the sums [0x184e]+[0x1bad] and
//   [0x1852]+[0x1bb1]. NR2003 never writes 0x184e / 0x1852; RaceLab does.
// - RaceLab's row hold (record 0x101a64a0 + slot*0xa0: +0 active, +0x30 absolute, +0x34 row 0/1/2, +0x38 row fraction, +0x3c target
//   lateral, +0x40 error = target - car lateral, +0x48 integrator, +0x4c its limit = corridor width * AbsoluteRowCorridorLimitScale)
//   steers the car's lateral to its row with a closed loop, adding its offset to 0x184e / 0x1852 (writer FUN_100628c0). Whatever
//   lane change NR2003's AI asks for, the loop takes back out, so a held car never passes. RaceLab only lets go of a hold for its
//   own passing moves (reason=driver-attacking), and in the user's race those almost never found a free lane.
// - In the user's SpinMod.log the native coefficients follow the row the car is in (outside row: a about 5, inside row: b about 5,
//   middle: both), so a change of them is NR2003 asking to move.
//
// What this does:
// - The writer's first store becomes a jump to a stub (the same hook as the earlier corner-rows option, 0x100628df) that multiplies
//   RaceLab's two offsets by a per-car weight and clamps the integrator to +-weight*limit (so nothing winds up while a car is let go).
//   Weight 1 = RaceLab's own row hold, 0 = NR2003 alone. A lease counts down on every call, so if AIO stops, RaceLab's rows are
//   whole again.
// - Every 50 ms: a held car whose native lane coefficients move away from where they have been sitting (a - b changes by 2 or more)
//   while a car is right ahead of it in its lane is let go (weight to 0 in 0.3 s). It stays NR2003's until it has stopped moving
//   sideways for 1.2 s (at least 2 s after it was let go). Then its hold is pointed at the row it is in now (+0x34 / +0x38, the
//   nearest of RaceLab's three row fractions), only while nothing is beside it on that small move, and the weight comes back
//   over 1 s. A car is not let go again for 4 s after that. At most `maxAtOnce` cars are NR2003's at a time.
// - RaceLab's own passing has to be off (AI Ownership: passing = NR2003), otherwise both would steer the same car.
// Only the SpinMod.dll build the row-follow change was made for is touched (file SHA-256 and the patched bytes checked first).
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const { BLOB } = require('./follow');

const SM = BLOB.spinmod;
const HOOK = { site: 0x100628df, orig: 'f30f1145cc', after: 'f30f114dc8c7042403000000', back: 0x100628e9 };
const CTRL = { bias: 0x101a64e8, stride: 0xa0 };   // the stub's integrator clamp: +0x48 bias, +0x4c limit
const HOLD = { base: 0x101a64a0, stride: 0xa0, active: 0x00, absolute: 0x30, row: 0x34, frac: 0x38, target: 0x3c, error: 0x40, bias: 0x48, limit: 0x4c };
const RL = { rowFrac: [0x100eab34, 0x100eab38, 0x100eab40], scale: 0x100eab54, limMin: 0x100eab50, limCap: 0x100be190 };
const GAME = { Car: 0xACCA30, Ocd: 0x2214, NativeA: 0x1bad, Dlong: 0x186a, Dlat: 0x1886, VelX: 0x19ea, TrackLen: 0xbddf2c,
  Flag: 7795076, SimState: 12500272, SessionNum: 12500457, NumSessions: 12500383 };
const SLOTS = 64, CARS = 43, LEASE = 4000;
const BLOCK = { lease: 0x00, sign: 0x10, table: 0x20, stub: 0x140, signature: 0x1e0, size: 0x200 };
const SIGNATURE = Buffer.from('AIOPASS1', 'ascii');
const T = {
  trigger: 3.0,        // change of a - b (NR2003's lane coefficients) that counts as NR2003 asking to move (the user's log: swings
                       // within 5 s are 1.5 typical, 3.6-5.6 at the 90th percentile)
  persistS: 0.3,       // ... held that long, so a passing wobble is not an ask
  baseTau: 1.5,        // s, where the coefficients have been sitting
  aheadM: 40, laneM: 1.6,   // a car within 40 m ahead and 1.6 m sideways is in the way
  releaseS: 0.3, returnS: 1.0, minYieldS: 2.0, settleS: 1.2, settleSpeed: 0.4, cooldownS: 4.0,
  clearAlongM: 8, clearSideM: 1.2,   // the small move back to a row's line must be clear
  noRowErr: 1.0,       // with the row unknown (corridor limit at RaceLab's cap) a car rejoins only this close to its old row's line
  guardS: 3.0, guardErr: 1.5,   // after a rejoin: the row put back by RaceLab, or the car pulled this far, lets it go again
  fullExpireS: 1.0,    // an ask that waited this long for a free place is dropped
  latCheck: 0.5,       // RaceLab's lateral (target - error) and the game's must agree this closely, or this stands aside
};
const maxSetting = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 ? Math.min(20, n) : 8; };

// the stub at block + BLOCK.stub (32-bit code), for a SpinMod.dll loaded at `mod`: offsets x weight[slot], integrator clamped to
// +-weight*limit, then the writer's own two stores and back
function buildStub(block, mod) {
  const rel = (a) => mod + (a - SM.imageBase);
  const out = [], u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0, 0); out.push(...b); };
  const at = () => out.length;
  out.push(0x50);                                         // push eax
  out.push(0x83, 0xfa, SLOTS - 1); out.push(0x77, 0); const j1 = at() - 1;   // cmp edx, 63 / ja plain
  out.push(0xa1); u32(block + BLOCK.lease);               // mov eax, [lease]
  out.push(0x85, 0xc0); out.push(0x74, 0); const j2 = at() - 1;              // test eax, eax / jz plain
  out.push(0xff, 0x0d); u32(block + BLOCK.lease);         // dec dword [lease]
  out.push(0x83, 0xec, 0x20);                             // sub esp, 32
  out.push(0x0f, 0x11, 0x14, 0x24);                       // movups [esp], xmm2
  out.push(0x0f, 0x11, 0x5c, 0x24, 0x10);                 // movups [esp+16], xmm3
  out.push(0xf3, 0x0f, 0x10, 0x14, 0x95); u32(block + BLOCK.table);       // movss xmm2, [table + edx*4]
  out.push(0xf3, 0x0f, 0x59, 0xc2);                       // mulss xmm0, xmm2
  out.push(0xf3, 0x0f, 0x59, 0xca);                       // mulss xmm1, xmm2
  out.push(0x69, 0xc2); u32(CTRL.stride);                 // imul eax, edx, 0xa0
  out.push(0x05); u32(rel(CTRL.bias));                    // add eax, &bias[0]
  out.push(0xf3, 0x0f, 0x59, 0x50, 0x04);                 // mulss xmm2, [eax+4]      weight * limit
  out.push(0xf3, 0x0f, 0x10, 0x18);                       // movss xmm3, [eax]        bias
  out.push(0xf3, 0x0f, 0x5d, 0xda);                       // minss xmm3, xmm2
  out.push(0x0f, 0x57, 0x15); u32(block + BLOCK.sign);    // xorps xmm2, [sign]       -(weight * limit)
  out.push(0xf3, 0x0f, 0x5f, 0xda);                       // maxss xmm3, xmm2
  out.push(0xf3, 0x0f, 0x11, 0x18);                       // movss [eax], xmm3
  out.push(0x0f, 0x10, 0x14, 0x24);                       // movups xmm2, [esp]
  out.push(0x0f, 0x10, 0x5c, 0x24, 0x10);                 // movups xmm3, [esp+16]
  out.push(0x83, 0xc4, 0x20);                             // add esp, 32
  const plain = at();
  out[j1] = plain - (j1 + 1); out[j2] = plain - (j2 + 1);
  out.push(0x58);                                         // plain: pop eax
  out.push(0xf3, 0x0f, 0x11, 0x45, 0xcc);                 // movss [ebp-0x34], xmm0   (the writer's own two stores)
  out.push(0xf3, 0x0f, 0x11, 0x4d, 0xc8);                 // movss [ebp-0x38], xmm1
  out.push(0xe9); const jb = at(); u32(0);                // jmp back
  const code = Buffer.from(out), stub = block + BLOCK.stub;
  code.writeInt32LE((rel(HOOK.back) - (stub + jb + 4)) | 0, jb);
  return code;
}

// the row a car is in now: its corridor fraction from the hold (target, error, fraction, limit) and the nearest of the three rows
function rowNow(h, fracs, scale, limMin, limCap) {
  if (!h || !Array.isArray(fracs) || fracs.length !== 3 ||
      ![h.frac, h.error, h.target, h.limit, scale, limMin, limCap, ...fracs].every(Number.isFinite)) return null;
  if (!(scale > 0) || !(h.limit > limMin * 1.0001) || !(h.limit < limCap * 0.9999)) return null;   // a clamped limit hides the width
  const width = h.limit / scale;
  if (!(width > 1 && width < 60)) return null;
  const f = h.frac - h.error / width;
  let best = -1, bd = Infinity;
  for (let r = 0; r < 3; r++) { const d = Math.abs(f - fracs[r]); if (fracs[r] >= 0 && fracs[r] <= 1 && d < bd) { bd = d; best = r; } }
  if (best < 0) return null;
  const lat = h.target - h.error;
  return { row: best, frac: fracs[best], f, width, lat, rowLat: lat + (fracs[best] - f) * width };
}

class NativePassing {
  // opts: mem (game process memory), want() -> bool, maxAtOnce() -> n, log(text), now()
  constructor(opts) {
    this.opts = opts; this.mem = opts.mem; this.now = opts.now || Date.now;
    this.pid = 0; this.mod = null; this.blocked = ''; this.block = 0; this.hooked = false; this.waitPid = 0; this._hashes = new Map(); this._lookedAt = 0;
    this.cars = new Map(); this.state = 'idle'; this.reason = ''; this.lastT = 0;
    this._resetStats(); this.diagAt = 0; this.lastCall = 0; this.ranOut = false; this.leaseAt = 0; this.rate = null;
    this.events = 0; this.badFor = 0;
  }
  _resetStats() { this.st = { yields: 0, passes: 0, reheld: 0, rowsChanged: 0, notAhead: 0, full: 0, waitClear: 0, noRow: 0, reverted: 0, heldTicks: 0, freeTicks: 0, dev: [] }; }
  log(t) { try { if (this.opts.log) this.opts.log('[nr2003 passing] ' + t); } catch (e) { /* ignore */ } }
  _va(a) { return this.mod.base + (a - SM.imageBase); }
  deferCurrentGame() {
    try {
      if (this.mem.attach() && this.mem.pid) { this.waitPid = this.mem.pid; return true; }
    } catch (e) { /* no active NR2003 process */ }
    return false;
  }
  _isOurJump(bytes, block = 0) {
    if (!bytes || bytes.length < 5 || bytes[0] !== 0xe9 || !this.mod) return 0;
    const site = this._va(HOOK.site), target = (site + 5 + bytes.readInt32LE(1)) >>> 0, base = (target - BLOCK.stub) >>> 0;
    if (block && base !== block) return 0;
    const signature = this.mem.readBytes(base + BLOCK.signature, SIGNATURE.length);
    const expected = buildStub(base, this.mod.base), stub = this.mem.readBytes(base + BLOCK.stub, expected.length);
    return signature && signature.equals(SIGNATURE) && stub && stub.equals(expected) ? base : 0;
  }
  _neutralize() {
    if (!this.block) return { ok: true, transparent: true };
    const table = Buffer.alloc(SLOTS * 4);
    for (let i = 0; i < SLOTS; i++) table.writeFloatLE(1, i * 4);
    const tableAt = this.block + BLOCK.table;
    const allRows = this.mem.writeBytes(tableAt, table) && this.mem.readBytes(tableAt, table.length)?.equals(table) === true;
    const lease = Buffer.alloc(4); lease.writeUInt32LE(0, 0);
    const leaseAt = this.block + BLOCK.lease;
    const stopped = this.mem.writeBytes(leaseAt, lease) && this.mem.readU32(leaseAt) === 0;
    this.cars.clear(); this.leaseAt = 0; this.rate = null;
    return { ok: allRows && stopped, transparent: stopped };
  }
  _hash(file) {
    try {
      const st = fs.statSync(file), key = file + '|' + st.size + '|' + st.mtimeMs;
      if (!this._hashes.has(key)) this._hashes.set(key, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
      return this._hashes.get(key);
    } catch (e) { return ''; }
  }
  _siteHex(n) { const b = this.mem.readBytes(this._va(HOOK.site), n); return b ? b.toString('hex') : ''; }
  _hook(on) {
    const site = this._va(HOOK.site);
    if (on) {
      const current = this.mem.readBytes(site, 5);
      if (!current || current.toString('hex') !== HOOK.orig) return 'the protected-row writer changed; leaving it untouched';
      if (!this.block) {
        this.block = this.mem.alloc(BLOCK.size);
        if (!this.block) return 'no memory in NR2003';
        const sign = Buffer.alloc(16); sign.writeUInt32LE(0x80000000, 0);
        const table = Buffer.alloc(SLOTS * 4); for (let i = 0; i < SLOTS; i++) table.writeFloatLE(1, i * 4);
        const lease = Buffer.alloc(4);
        if (!this.mem.writeBytes(this.block + BLOCK.sign, sign) || !this.mem.writeBytes(this.block + BLOCK.table, table) ||
            !this.mem.writeBytes(this.block + BLOCK.lease, lease) || !this.mem.writeBytes(this.block + BLOCK.stub, buildStub(this.block, this.mod.base)) ||
            !this.mem.writeBytes(this.block + BLOCK.signature, SIGNATURE)) return 'could not write the stub';
        const sig = this.mem.readBytes(this.block + BLOCK.signature, SIGNATURE.length);
        const code = this.mem.readBytes(this.block + BLOCK.stub, buildStub(this.block, this.mod.base).length);
        if (!sig || !sig.equals(SIGNATURE) || !code || !code.equals(buildStub(this.block, this.mod.base))) return 'the stub did not read back correctly';
      } else {
        const signature = this.mem.readBytes(this.block + BLOCK.signature, SIGNATURE.length);
        const expected = buildStub(this.block, this.mod.base), code = this.mem.readBytes(this.block + BLOCK.stub, expected.length);
        if (!signature || !signature.equals(SIGNATURE) || !code || !code.equals(expected)) return 'the previous AIO stub changed; leaving the writer untouched';
      }
      const j = Buffer.alloc(5); j[0] = 0xe9; j.writeInt32LE(((this.block + BLOCK.stub) - (site + 5)) | 0, 1);
      if (!this.mem.writeBytes(site, j) || !this._isOurJump(this.mem.readBytes(site, 5), this.block)) return 'could not write or verify the hook';
      this.hooked = true; this.log('RaceLab\'s row hold now lets NR2003 make its own passes');
      return '';
    }
    const current = this.mem.readBytes(site, 5);
    if (!current) return 'could not read the protected-row writer';
    if (current.toString('hex') === HOOK.orig) { this.hooked = false; return ''; }
    if (!this._isOurJump(current, this.block)) return 'the protected-row writer no longer points to this AIO hook; leaving it untouched';
    if (!this.mem.writeBytes(site, Buffer.from(HOOK.orig, 'hex')) || this._siteHex(5) !== HOOK.orig) return 'could not restore the protected-row writer';
    if (this.hooked) this.log('RaceLab\'s row hold is whole again');
    this.hooked = false;
    return '';
  }
  _release() {
    const state = this._neutralize();
    if (!state.transparent) return 'could not disable the passing lease; the hook was left in place for safety';
    if (this.mod && !this.blocked) return this._hook(false);
    this.cars.clear(); return '';
  }
  _raceState() {
    const sim = this.mem.readU8(GAME.SimState), sessions = this.mem.readU8(GAME.NumSessions), session = this.mem.readU8(GAME.SessionNum);
    const flag = this.mem.readU8(GAME.Flag);
    if (sim === null || sessions === null || session === null || flag === null) return { known: false, inRace: false, green: false, flag: null };
    const inRace = (sim === 2 || sim === 3) && session + 1 === sessions;
    return { known: true, inRace, green: inRace && flag === 7, flag };
  }
  stop() {
    try {
      if (this.pid && this.mem.attach() && this.mem.pid === this.pid) {
        const state = this._neutralize();
        if (!state.transparent) this.log('shutdown could not zero the passing lease; the hook remains in pass-through mode when its lease expires');
      }
    } catch (e) { this.log('shutdown could not neutralize passing: ' + e.message); }
    this.cars.clear();
  }
  _readHolds() {
    const b = this.mem.readBytes(this._va(HOLD.base), CARS * HOLD.stride);
    if (!b) return null;
    const out = [];
    for (let s = 0; s < CARS; s++) {
      const o = s * HOLD.stride;
      out.push({ active: b.readInt32LE(o + HOLD.active), absolute: b.readInt32LE(o + HOLD.absolute), row: b.readInt32LE(o + HOLD.row),
        frac: b.readFloatLE(o + HOLD.frac), target: b.readFloatLE(o + HOLD.target), error: b.readFloatLE(o + HOLD.error), limit: b.readFloatLE(o + HOLD.limit) });
    }
    return out;
  }
  _readCar(s) {
    const base = GAME.Car + s * GAME.Ocd;
    const p = this.mem.readBytes(base + GAME.Dlong, GAME.VelX + 8 - GAME.Dlong), c = this.mem.readBytes(base + GAME.NativeA, 8);
    if (!p || !c) return null;
    const dlong = p.readFloatLE(0), dlat = p.readFloatLE(GAME.Dlat - GAME.Dlong), vx = p.readFloatLE(GAME.VelX - GAME.Dlong), vy = p.readFloatLE(GAME.VelX + 4 - GAME.Dlong);
    const a = c.readFloatLE(0), b = c.readFloatLE(4);
    if (![dlong, dlat, vx, vy, a, b].every(Number.isFinite)) return null;
    return { dlong, dlat, speed: Math.hypot(vx, vy), a, b };
  }
  tick() {
    if (!this.mem.attach()) { this.pid = 0; this.mod = null; this.block = 0; this.hooked = false; this.blocked = ''; this.waitPid = 0; this.cars.clear(); return this._set('idle', 'NR2003 is not running.'); }
    if (this.mem.pid !== this.pid) {
      this.pid = this.mem.pid; this.mod = null; this.block = 0; this.hooked = false; this.blocked = ''; this._lookedAt = 0; this.cars.clear(); this.events = 0; this.badFor = 0;
      if (this.waitPid && this.pid !== this.waitPid) this.waitPid = 0;
    }
    const why = this.opts.want();
    if (why === false) {
      const err = this._release();
      return this._set(err ? 'error' : 'off', err ? 'Could not safely turn off NR2003 passing: ' + err : (typeof why === 'string' ? why : 'Off: RaceLab holds every car in its row.'));
    }
    if (this.waitPid && this.pid === this.waitPid) return this._set('waiting', 'Waiting for the current NR2003 session to close. Launch it again through All In One NR2003 so RaceLab loads the passing ownership setting.');
    if (this.waitPid && this.pid !== this.waitPid) this.waitPid = 0;
    if (why !== true) {
      const err = this._release();
      return this._set(err ? 'error' : 'off', err ? 'Could not safely turn off NR2003 passing: ' + err : why);
    }
    const race = this._raceState();
    if (!race.known || !race.green) {
      if (this.hooked) {
        const state = this._neutralize();
        if (!state.transparent) return this._set('error', 'Could not safely suspend passing under caution; the game hook remains installed.');
      }
      this.lastT = 0;
      return this._set('waiting', !race.known ? 'Waiting for readable NR2003 race state.' : !race.inRace ? 'Waiting for a race session.' : `RaceLab protected rows are at full strength under flag ${race.flag}; NR2003 passing resumes at green.`);
    }
    if (!this.mod) {
      const t = this.now();
      if (t - this._lookedAt < 5000) return this._set('idle', 'RaceLab is not running in NR2003.');
      this._lookedAt = t;
      const m = this.mem.module('SpinMod.dll');
      if (!m) return this._set('idle', 'RaceLab is not running in NR2003.');
      this.mod = m;
      const here = this._siteHex(17);
      if (this._hash(m.path) !== SM.sha256) this.blocked = 'This RaceLab build is not the one this was made for, so it is left as it is.';
      else if (here.length !== 34 || here.slice(10) !== HOOK.after) this.blocked = 'RaceLab in memory is not as expected, so it is left as it is.';
      else if (here.slice(0, 10) !== HOOK.orig) {
        const priorBlock = this._isOurJump(this.mem.readBytes(this._va(HOOK.site), 5));
        if (!priorBlock) this.blocked = 'The protected-row writer has another hook; leaving it untouched.';
        else {
          this.block = priorBlock;
          if (!this.mem.writeBytes(this._va(HOOK.site), Buffer.from(HOOK.orig, 'hex')) || this._siteHex(5) !== HOOK.orig)
            this.blocked = 'Could not safely restore the previous AIO hook.';
        }
      }
      if (this.blocked) this.log(this.blocked);
    }
    if (this.blocked) return this._set('unsupported', this.blocked);
    if (!this.hooked) { const err = this._hook(true); if (err) return this._set('error', 'Could not change RaceLab: ' + err); this.leaseAt = 0; this.rate = null; this.lastCall = 0; this.ranOut = false; }
    const now = this.now(), dt = this.lastT ? Math.min(0.5, Math.max(0.001, (now - this.lastT) / 1000)) : 0.05;
    this.lastT = now;
    const holds = this._readHolds();
    const fracs = RL.rowFrac.map(a => this.mem.readF32(this._va(a)));
    const scale = this.mem.readF32(this._va(RL.scale)), limMin = this.mem.readF32(this._va(RL.limMin)), limCap = this.mem.readF32(this._va(RL.limCap));
    const trackLen = this.mem.readF32(GAME.TrackLen);
    if (!holds || !fracs.every(Number.isFinite) || ![scale, limMin, limCap, trackLen].every(Number.isFinite)) {
      const state = this._neutralize();
      return this._set(state.transparent ? 'waiting' : 'error', state.transparent ? 'Waiting for RaceLab protected-row data; its row holds remain at full strength.' : 'Could not safely suspend: protected-row data could not be read and the lease could not be cleared.');
    }
    const lap = trackLen > 100 && trackLen < 20000 ? trackLen : 0;
    const ahead = (from, to) => { let d = to - from; if (lap) { d = ((d % lap) + lap) % lap; if (d > lap / 2) d -= lap; } return d; };
    const cars = [];
    for (let s = 0; s < CARS; s++) cars.push(this._readCar(s));
    const live = (s) => cars[s] && cars[s].speed > 10;
    const maxAt = maxSetting(this.opts.maxAtOnce ? this.opts.maxAtOnce() : 8);
    let free = 0;
    for (const c of this.cars.values()) if (c.mode !== 'held') free++;
    const table = Buffer.alloc(SLOTS * 4);
    for (let s = 0; s < SLOTS; s++) table.writeFloatLE(1, s * 4);
    let held = 0, nowFree = 0, bad = 0;
    for (let s = 0; s < CARS; s++) {
      const h = holds[s], car = cars[s];
      if (!h || !h.active || !h.absolute || !car || !live(s)) { this.cars.delete(s); continue; }   // not held by RaceLab: nothing to do
      if (h.row < 0 || h.row > 2 || ![h.frac, h.target, h.error, h.limit].every(Number.isFinite) || h.frac < 0 || h.frac > 1 || h.limit <= 0) {
        this.cars.delete(s); continue;   // malformed holds keep the default table weight: RaceLab remains in full control
      }
      held++;
      let c = this.cars.get(s);
      const n = car.a - car.b;
      if (!c) { c = { mode: 'held', w: 1, base: n, since: now, cool: 0, settle: 0, lat: car.dlat, behind: -1 }; this.cars.set(s, c); }
      const latSpeed = Math.abs(car.dlat - c.lat) / dt; c.lat = car.dlat;
      // RaceLab's own view of this car must be the game's (same slot, same sign), or nothing here is trusted
      if (Math.abs((h.target - h.error) - car.dlat) > T.latCheck) { bad++; this.cars.delete(s); continue; }
      if (c.mode === 'held' && c.guardUntil && now < c.guardUntil) {
        // just held again: if RaceLab put the old row back, or pulls the car far, it is NR2003's again
        if (h.row !== c.wantRow || (c.w < 1 && Math.abs(h.error) > T.guardErr)) {
          c.mode = 'free'; c.since = now; c.settle = 0; c.guardUntil = 0; free++; this.st.reverted++;
          this._event(`car slot ${s}: RaceLab ${h.row !== c.wantRow ? 'put row ' + h.row + ' back' : 'pulled it ' + Math.abs(h.error).toFixed(1) + ' m'} after the rejoin, so it is NR2003's again`);
        }
      }
      if (c.mode === 'held') {
        const k = Math.min(1, dt / T.baseTau), dev = Math.abs(n - c.base);
        this.st.dev.push(dev);
        c.askFor = dev >= T.trigger ? (c.askFor || 0) + dt : 0;
        if (c.askFor >= T.persistS && now >= c.cool) {
          // NR2003 asks to move: a pass when a car is right ahead in this lane
          let block = -1, gap = Infinity;
          for (let j = 0; j < CARS; j++) {
            if (j === s || !live(j)) continue;
            const d = ahead(car.dlong, cars[j].dlong);
            if (d > 0 && d < T.aheadM && Math.abs(cars[j].dlat - car.dlat) < T.laneM && d < gap) { gap = d; block = j; }
          }
          if (block < 0) { this.st.notAhead++; c.base = n; c.askFor = 0; }
          else if (free >= maxAt) { this.st.full++; if (c.askFor >= T.persistS + T.fullExpireS) { c.base = n; c.askFor = 0; } }
          else { c.mode = 'free'; c.since = now; c.settle = 0; c.behind = block; c.passed = false; c.askFor = 0; free++; this.st.yields++; this._event(`car slot ${s} (row ${h.row}) let go to pass slot ${block}, ${gap.toFixed(1)} m ahead; lane coefficients ${c.base.toFixed(2)} -> ${n.toFixed(2)}`); }
        } else if (dev < T.trigger) c.base += (n - c.base) * k;
        if (c.mode === 'held' && c.w < 1) c.w = Math.min(1, c.w + dt / T.returnS);
      }
      if (c.mode === 'free') {
        c.w = Math.max(0, c.w - dt / T.releaseS);
        if (!c.passed && c.behind >= 0 && live(c.behind) && ahead(cars[c.behind].dlong, car.dlong) > 5) { c.passed = true; this.st.passes++; }
        c.settle = latSpeed < T.settleSpeed ? c.settle + dt : 0;
        if ((now - c.since) / 1000 >= T.minYieldS && c.settle >= T.settleS) {
          // back to RaceLab, held in the row the car is in now
          const r = rowNow(h, fracs, scale, limMin, limCap);
          const goal = r ? r.rowLat : h.target;
          if (!r && Math.abs(h.error) > T.noRowErr) { this.st.noRow++; c.settle = 0; }
          else {
          const lo = Math.min(car.dlat, goal) - T.clearSideM, hi = Math.max(car.dlat, goal) + T.clearSideM;
          let clear = true;
          for (let j = 0; j < CARS && clear; j++) {
            if (j === s || !live(j)) continue;
            if (Math.abs(ahead(car.dlong, cars[j].dlong)) < T.clearAlongM && cars[j].dlat > lo && cars[j].dlat < hi) clear = false;
          }
          if (!clear) this.st.waitClear++;
          else {
            let rowWriteOk = true;
            if (r && (r.row !== h.row || Math.abs(r.frac - h.frac) > 1e-4)) {
              const rb = Buffer.alloc(8); rb.writeInt32LE(r.row, 0); rb.writeFloatLE(r.frac, 4);
              rowWriteOk = this.mem.writeBytes(this._va(HOLD.base) + s * HOLD.stride + HOLD.row, rb);
              if (rowWriteOk && r.row !== h.row) this.st.rowsChanged++;
            }
            if (!rowWriteOk) this.st.waitClear++;
            else {
              c.mode = 'held'; c.base = n; c.askFor = 0; c.cool = now + T.cooldownS * 1000; free--; this.st.reheld++;
              c.wantRow = r ? r.row : h.row; c.guardUntil = now + T.guardS * 1000;
              this._event(`car slot ${s} held again in row ${r ? r.row : h.row}${r && r.row !== h.row ? ' (was ' + h.row + ')' : ''}${c.passed ? ', after passing slot ' + c.behind : ''}, ${((now - c.since) / 1000).toFixed(1)} s`);
            }
          }
          }
        }
      }
      if (c.mode === 'free') { nowFree++; this.st.freeTicks++; }
      this.st.heldTicks++;
      table.writeFloatLE(c.w, s * 4);
    }
    // RaceLab's lateral and the game's disagree for most held cars for 2 s: the addresses are not what this was made for
    this.badFor = held >= 3 && bad > held / 2 ? this.badFor + dt : 0;
    if (this.badFor >= 2) {
      const why = 'RaceLab\'s row holds do not match the cars in NR2003 (' + bad + ' of ' + held + ' held cars), so RaceLab is left as it is.';
      const err = this._release();          // before marking blocked: _release only takes the hook off while not blocked
      this.blocked = why + (err ? ' (' + err + ')' : '');
      this.log(this.blocked); this.cars.clear();
      return this._set('unsupported', this.blocked);
    }
    // how often RaceLab's row hold ran since the last tick (the stub counts the lease down once per call)
    const left = this.mem.readU32(this.block + BLOCK.lease);
    if (left !== null && this.leaseAt) {
      const used = Math.max(0, LEASE - left), sec = Math.max(1, now - this.leaseAt) / 1000;
      this.rate = this.rate == null ? used / sec : this.rate * 0.8 + (used / sec) * 0.2;
      if (left === 0 && !this.ranOut) { this.ranOut = true; this.log('the lease ran out (All In One NR2003 was held up): RaceLab held every row at full strength meanwhile'); }
      if (used > 0) this.lastCall = now;
    }
    const lease = Buffer.alloc(4); lease.writeUInt32LE(LEASE, 0);
    const tableAt = this.block + BLOCK.table, leaseAt = this.block + BLOCK.lease;
    if (!this.mem.writeBytes(tableAt, table) || !this.mem.readBytes(tableAt, table.length)?.equals(table) ||
        !this.mem.writeBytes(leaseAt, lease) || this.mem.readU32(leaseAt) !== LEASE) {
      const state = this._neutralize();
      return this._set('error', state.transparent ? 'Passing update failed; RaceLab rows were restored to full strength.' : 'Passing update and lease shutdown both failed; the hook remains fail-closed and will retry.');
    }
    this.leaseAt = now;
    if (!this.lastCall) this.lastCall = now;
    if (now - this.diagAt >= 10000) {
      if (this.diagAt && this.st.heldTicks) {
        const share = Math.round(this.st.freeTicks / this.st.heldTicks * 1000) / 10;
        const d = this.st.dev.sort((x, y) => x - y), q = (f) => d.length ? d[Math.min(d.length - 1, Math.floor(d.length * f))].toFixed(2) : '-';
        this.log(`last 10 s: ${held} cars held by RaceLab now, ${nowFree} NR2003's; ${share}% of held car time was NR2003's; let go ${this.st.yields}, passes made ${this.st.passes}, held again ${this.st.reheld} (row changed ${this.st.rowsChanged}, RaceLab undid ${this.st.reverted}); NR2003 lane asks with nobody ahead ${this.st.notAhead}, ticks held back (${maxAt} at once) ${this.st.full}, ticks waiting for room to rejoin ${this.st.waitClear}, ticks waiting with the row unknown ${this.st.noRow}; lane coefficient change from rest p50 ${q(0.5)} p95 ${q(0.95)} max ${q(1)} (asks from ${T.trigger}); row hold ${Math.round(this.rate || 0)} calls/s`);
      }
      this._resetStats(); this.diagAt = now;
    }
    const idle = now - this.lastCall > 5000 ? " RaceLab's row hold has not run for " + Math.round((now - this.lastCall) / 1000) + ' s (protected rows not active yet?).' : '';
    return this._set('active', `NR2003 passing: ${held} cars in RaceLab's rows, ${nowFree} passing on their own now. Row hold ${Math.round(this.rate || 0)} calls/s.${idle}`);
  }
  _event(t) { if (this.events < 60) { this.events++; this.log(t + (this.events === 60 ? ' (no more single events logged this session)' : '')); } }
  _set(state, reason) { this.state = state; this.reason = reason; return this.status(); }
  status() { return { state: this.state, reason: this.reason }; }
}

module.exports = { NativePassing, buildStub, rowNow, HOOK, CTRL, HOLD, RL, GAME, BLOCK, LEASE, T, maxSetting };
