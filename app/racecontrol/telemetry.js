// Port of RaceControl 2.0's AI telemetry (Telemetry.cs) and the in-car wheel patch (WheelAnim.cs).
//
// AI driver telemetry, car block = 0xACCA30 + slot * 8724: +6390 gear (byte, minus 1), +6398 throttle pedal (0..1), +6402 rpm,
// +6318 front wheel steer (rad, + = left), +6622/+6626 position x/y (m), +6634/+6638 velocity x/y (m/s). NR2003 keeps no brake value
// for the AI, so the brake is worked out from the car: how hard it slows with its pedal off, less what coasting alone would take off,
// against 35 mph/s = 100 %. Timed on the game clock. Timed laps follow QualTiming (a lap it closes is finished here with its official
// time). Laps are lined up with a reference lap by position (Align), so traces compare the same spot on track.
'use strict';
const { gameSeconds } = require('./gamemath');

const Block0 = 0xACCA30, Stride = 8724, From = 6318, Len = 324;
const SetupSteerRatio = 0xC05680;
const RecentSeconds = 12;
const ThrottleTau = 0.06, SteerTau = 0.045;
const smooth = (state, raw, dt, tau) => state + (raw - state) * (1 - Math.exp(-dt / tau));

class TeleLap {
  constructor(car, no, start) { this.Car = car; this.No = no; this.Start = start; this.LapMs = 0; this.Match = -1; this.S = []; }
  get Length() { return this.S.length ? this.S[this.S.length - 1].D : 0; }
  get Done() { return this.LapMs > 0; }
  indexAt(d) {
    const S = this.S; let lo = 0, hi = S.length - 1;
    if (hi < 0 || d <= S[0].D) return 0;
    if (d >= S[hi].D) return hi;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid].D <= d) lo = mid; else hi = mid; }
    return lo;
  }
  // interpolated values at distance d, or null (past the end of a lap still running)
  at(d) {
    const S = this.S;
    if (!S.length || d < 0 || (!this.Done && d > this.Length)) return null;
    const i = this.indexAt(d);
    if (i >= S.length - 1) return Object.assign({}, S[S.length - 1]);
    const a = S[i], b = S[i + 1], f = b.D > a.D ? Math.max(0, Math.min(1, (d - a.D) / (b.D - a.D))) : 0, L = (k) => a[k] + f * (b[k] - a[k]);
    return { D: d, Ms: Math.round(a.Ms + f * (b.Ms - a.Ms)), Mph: L('Mph'), Thr: L('Thr'), Brk: L('Brk'), Steer: L('Steer'), Rpm: L('Rpm'), X: L('X'), Y: L('Y'), Gear: f < 0.5 ? a.Gear : b.Gear };
  }
  toJSON() { return { Car: this.Car, No: this.No, Start: this.Start, LapMs: this.LapMs, S: this.S }; }
}

class TeleCar {
  constructor(car) {
    this.Car = car; this.Laps = []; this.Live = null; this.Now = null; this.HaveNow = false; this.Recent = []; this.Count = 0;
    this.SeenLapAt = 0; this.PX = 0; this.PY = 0; this.HavePos = false; this.Path = 0; this.Speeds = []; this.BrkShown = 0; this.ThrS = 0; this.SteerS = 0; this.SmoothT = -1;
  }
  get Best() { let b = null; for (const l of this.Laps) if (!b || l.LapMs < b.LapMs) b = l; return b; }
}

class TeleRecorder {
  constructor() { this.cars = new Map(); this.Version = 0; this.Now = 0; this.lastSample = -1; this.SteerRatio = 14; }
  get Cars() { return [...this.cars.values()]; }
  Of(c) { return this.cars.get(c) || null; }
  Reset() { this.cars.clear(); this.lastSample = -1; this.Version++; }

  // m: the game (racecontrol/gamemem), timing: QualTiming (or one that never runs), slots: the cars to follow
  Sample(m, timing, slots) {
    const now = gameSeconds(m);
    if (this.lastSample >= 0 && now < this.lastSample - 1) this.Reset();       // the clock went back: a new session
    if (this.lastSample >= 0 && now - this.lastSample < 0.025) return;          // paused, or sampled a moment ago
    this.lastSample = now; this.Now = now;
    try { const sr = m.F32(SetupSteerRatio); if (sr >= 4 && sr <= 40) this.SteerRatio = sr; } catch (e) { /* keep */ }
    for (const c of slots) {
      let t = this.cars.get(c);
      if (!t) { t = new TeleCar(c); this.cars.set(c, t); }
      const r = m._r(Block0 + c * Stride + From, Len), at = (o) => r.readFloatLE(o - From);
      const gear = r[6390 - From] - 1;
      let thr = at(6398), rpm = at(6402), steer = Math.fround(at(6318) * 57.29578);
      const x = at(6622), y = at(6626), vx = at(6634), vy = at(6638);
      let mph = Math.sqrt(vx * vx + vy * vy) * 2.2369363;
      if (!(mph >= 0 && mph < 400)) mph = 0;
      thr = Number.isNaN(thr) ? 0 : Math.max(0, Math.min(1, thr));
      if (!(Math.abs(steer) < 90)) steer = 0;
      if (!(rpm >= 0 && rpm < 30000)) rpm = 0;
      const sdt = now - t.SmoothT;
      if (t.SmoothT < 0 || sdt > 0.5 || sdt < 0) { t.ThrS = thr; t.SteerS = steer; }
      else { t.ThrS = smooth(t.ThrS, thr, sdt, ThrottleTau); t.SteerS = smooth(t.SteerS, steer, sdt, SteerTau); }
      t.SmoothT = now;
      const s = { D: 0, Ms: 0, X: x, Y: y, Mph: mph, Thr: t.ThrS, Brk: TeleRecorder.brake(t, now, mph, thr), Steer: t.SteerS, Rpm: rpm, Gear: gear >= -1 && gear <= 9 ? gear : 0 };
      t.Now = s; t.HaveNow = true;
      t.Recent.push(Object.assign({}, s, { D: now }));
      while (t.Recent.length && now - t.Recent[0].D > RecentSeconds) t.Recent.shift();
      let ds = t.HavePos ? Math.sqrt((x - t.PX) * (x - t.PX) + (y - t.PY) * (y - t.PY)) : 0;
      if (!(ds >= 0 && ds < 200)) ds = 0;                                      // a jump (reset to the pits): no distance
      t.PX = x; t.PY = y; t.HavePos = true;
      this._laps(t, timing ? timing.Of(c) : null, now, ds, s);
    }
  }

  _laps(t, tt, now, ds, s) {
    if (!tt) { t.Live = null; return; }
    if (t.SeenLapAt !== tt.LastLapAt) {
      t.SeenLapAt = tt.LastLapAt;
      const l = t.Live;
      // (a lap joined part way round is never kept)
      if (l && tt.LastLapMs > 0 && l.S.length > 20 && tt.LastLapAt !== 0 && l.S[0].Ms <= 2000) {
        l.LapMs = tt.LastLapMs;
        const cut = l.S.findIndex(q => q.Ms > l.LapMs), carry = [];
        if (cut > 0) {
          const dLine = TeleRecorder.lineDistance(l);
          for (let i = cut; i < l.S.length; i++) { const q = Object.assign({}, l.S[i]); q.Ms -= l.LapMs; q.D -= dLine; if (q.D >= 0) carry.push(q); }
          l.S.splice(cut);
        }
        if (l.S.length > 1) {
          const end = Object.assign({}, l.S[l.S.length - 1]), dEnd = TeleRecorder.lineDistance(l);
          if (end.D < dEnd) { end.D = dEnd; end.Ms = l.LapMs; l.S.push(end); }
          t.Laps.push(l); this.Version++;
          while (t.Laps.length > 12) { const best = t.Best; t.Laps.splice(t.Laps.findIndex(x => x !== best), 1); }
        }
        t.Live = null;
        if (tt.LapStart >= 0 && tt.LapStart === l.Start + l.LapMs) {
          t.Live = this._newLap(t, tt.LapStart);
          t.Live.S.push(...carry);
          t.Path = carry.length ? carry[carry.length - 1].D : 0;
        }
      } else t.Live = null;
    }
    if (tt.LapStart < 0) { if (t.Live) { t.Live = null; this.Version++; } return; }
    if (!t.Live || t.Live.Start !== tt.LapStart) { t.Live = this._newLap(t, tt.LapStart); t.Path = 0; }
    const ms = Math.round(now * 1000) - tt.LapStart;
    if (ms < 0) return;
    t.Path += ds;
    const q = Object.assign({}, s, { D: t.Path, Ms: ms }), L = t.Live.S;
    if (!L.length || q.D > L[L.length - 1].D + 0.05) L.push(q);
  }
  _newLap(t, start) { t.Count++; this.Version++; return new TeleLap(t.Car, t.Count, start); }

  static lineDistance(l) {
    const S = l.S;
    for (let i = 1; i < S.length; i++) if (S[i].Ms >= l.LapMs) { const f = S[i].Ms > S[i - 1].Ms ? (l.LapMs - S[i - 1].Ms) / (S[i].Ms - S[i - 1].Ms) : 1; return S[i - 1].D + f * (S[i].D - S[i - 1].D); }
    return l.Length;
  }

  // the brake, from the car's slowing with its pedal off
  static brake(t, now, mph, thr) {
    const q = t.Speeds;
    if (q.length && now < q[q.length - 1][0]) q.length = 0;
    if (!q.length || now > q[q.length - 1][0]) q.push([now, mph]);
    while (q.length > 2 && now - q[0][0] > 0.6) q.shift();
    if (thr > 0.05) return (t.BrkShown = 0);
    let from = q[0];
    const last = q[q.length - 1];
    for (const p of q) { if (now - p[0] >= 0.25) from = p; else break; }
    const dt = last[0] - from[0];
    if (dt < 0.1) return t.BrkShown;
    const decel = (from[1] - last[1]) / dt, v = (from[1] + last[1]) / 2, coast = 1.5 + 6 * (v / 200) * (v / 200);
    let b = Math.max(0, Math.min(1, (decel - coast) / 35));
    if (mph < 2) b = 0;
    return (t.BrkShown = t.BrkShown * 0.4 + b * 0.6);
  }
}

// a lap lined up with a reference lap by position: every sample gets the distance of the nearest point of the reference's path
// (searched forward from the last match); `from` re-uses an earlier result for a lap still running
function align(lap, reference, from) {
  if (!lap || !reference || lap === reference || reference.S.length < 2) return lap;
  const R = reference.S, n = R.length;
  const o = from && from.S.length <= lap.S.length ? from : new TeleLap(lap.Car, lap.No, lap.Start);
  o.LapMs = lap.LapMs;
  let match = o.S.length === 0 ? -1 : o.Match;
  const scale = lap.Length > 0 && reference.Length > 0 && lap.Done ? reference.Length / lap.Length : 1;
  for (let i = o.S.length; i < lap.S.length; i++) {
    const q = Object.assign({}, lap.S[i]);
    let lo, hi;
    if (match < 0) { lo = 0; hi = Math.max(1, Math.floor(n / 10)); } else { lo = Math.max(0, match - 8); hi = Math.min(n - 1, match + 150); }
    let best = -1, bd = Infinity;
    for (let j = lo; j <= hi; j++) { const dx = R[j].X - q.X, dy = R[j].Y - q.Y, d2 = dx * dx + dy * dy; if (d2 < bd) { bd = d2; best = j; } }
    let d;
    if (best < 0 || bd > 45 * 45) d = q.D * scale;
    else {
      match = best;
      let j0 = best, j1 = best, f = 0;
      if (best + 1 < n) { const fa = proj(R[best], R[best + 1], q); if (fa >= 0) { j1 = best + 1; f = Math.min(1, fa); } }
      if (j0 === j1 && best > 0) { j0 = best - 1; f = Math.max(0, Math.min(1, proj(R[best - 1], R[best], q))); }
      d = R[j0].D + f * (R[j1].D - R[j0].D);
    }
    if (o.S.length) d = Math.max(d, o.S[o.S.length - 1].D);
    if (i === 0 && d > reference.Length * 0.5) d = 0;
    q.D = d; o.S.push(q);
  }
  o.Match = match;
  return o;
}
function proj(a, b, p) { const sx = b.X - a.X, sy = b.Y - a.Y, l2 = sx * sx + sy * sy; return l2 < 1e-6 ? 0 : ((p.X - a.X) * sx + (p.Y - a.Y) * sy) / l2; }
// ms gained / lost at distance d (reference metres), or null
function delta(aligned, reference, d) { if (!aligned || !reference) return null; const a = aligned.at(d), r = reference.at(d); return a && r ? a.Ms - r.Ms : null; }

// ── the in-car steering wheel and arms (WheelAnim.cs) ──
// NR2003 0x565CC0 turns the cockpit wheel from -(steering ratio 0x554FB0 x the render state's yaw rate [state+0xBC]); the ratio is cut
// to 7 for cars you are not driving, so the AI wheels show the wrong amount. The call at 0x565EF8 goes to a small cave instead: for a
// car in the render array (0xD95740 + slot x 1004, 48 of them) other than slot 0 (you) it returns setup steering ratio [0xC05680] x
// the car's front wheel steer (car block +6318) and skips the yaw rate multiply; anything else gets the game's own sum. Unpatching
// points the call back at 0x554FB0; the cave is left (a frame may be inside it).
const WHEEL = { Site: 0x565EF8, RatioFn: 0x554FB0, After: [0xD8, 0x8F, 0xBC, 0x00, 0x00, 0x00, 0xD9, 0xE0], Fallback: 0x38 };
function wheelCave(c) {
  const b = [], e = (x) => b.push(...x), d = (v) => { const t = Buffer.alloc(4); t.writeInt32LE(v | 0, 0); return [...t]; };
  e([0x8B, 0xC3]);                                        // mov eax, ebx        (the render car)
  e([0x2D]); e(d(0xD95740));                              // sub eax, 0xD95740
  e([0x72, WHEEL.Fallback - 0x09]);                       // jb fallback
  e([0x3D]); e(d(48 * 1004));                             // cmp eax, 48 x 1004
  e([0x73, WHEEL.Fallback - 0x10]);                       // jae fallback
  e([0x33, 0xD2]);                                        // xor edx, edx
  e([0xB9]); e(d(1004));                                  // mov ecx, 1004
  e([0xF7, 0xF1]);                                        // div ecx            (eax = slot)
  e([0x85, 0xD2]);                                        // test edx, edx
  e([0x75, WHEEL.Fallback - 0x1D]);                       // jnz fallback
  e([0x85, 0xC0]);                                        // test eax, eax
  e([0x74, WHEEL.Fallback - 0x21]);                       // jz fallback        (slot 0, the player)
  e([0x69, 0xC0]); e(d(Stride));                          // imul eax, eax, 8724
  e([0xD9, 0x80]); e(d(Block0 + 6318));                   // fld [eax + block +6318]   front steer, rad
  e([0xD8, 0x0D]); e(d(SetupSteerRatio));                 // fmul [setup steering ratio]
  e([0x83, 0x04, 0x24, 0x06]);                            // add [esp], 6       (skip the fmul)
  e([0xC3]);                                              // ret
  if (b.length !== WHEEL.Fallback) throw new Error('wheel cave layout');
  e([0xE8]); e(d(WHEEL.RatioFn - (c + WHEEL.Fallback + 5)));   // call 0x554FB0    (the game's own sum)
  e([0xD8, 0x8F, 0xBC, 0x00, 0x00, 0x00]);                // fmul [edi+0xBC]
  e([0x83, 0x04, 0x24, 0x06]);                            // add [esp], 6
  e([0xC3]);                                              // ret
  return Buffer.from(b);
}
// mem: the RaceControl service's memory (the shadow: writes only outside test mode). -> true (ours now) / false (the game's) / null (not this exe)
function setWheel(mem, state, on) {
  if (mem.base !== 0x400000) return null;
  if (mem.pid !== state.pid) { state.pid = mem.pid; state.cave = 0; }
  const cur = mem.readBytes(WHEEL.Site, 13);
  if (!cur || cur[0] !== 0xE8) return null;
  for (let i = 0; i < WHEEL.After.length; i++) if (cur[5 + i] !== WHEEL.After[i]) return null;
  const target = WHEEL.Site + 5 + cur.readInt32LE(1);
  const rel = (to) => { const t = Buffer.alloc(4); t.writeInt32LE((to - (WHEEL.Site + 5)) | 0, 0); return t; };
  if (!on) { if (target !== WHEEL.RatioFn) mem.writeBytes(WHEEL.Site + 1, rel(WHEEL.RatioFn)); return false; }
  if (target !== WHEEL.RatioFn && target === state.cave) return true;
  if (!state.cave) {
    const c = mem.alloc(128);
    if (!c) return null;
    if (!mem.writeBytes(c, wheelCave(c))) return null;
    state.cave = c;
  }
  mem.writeBytes(WHEEL.Site + 1, rel(state.cave));
  return true;
}

module.exports = { TeleRecorder, TeleLap, TeleCar, align, delta, wheelCave, setWheel, WHEEL, RecentSeconds };
