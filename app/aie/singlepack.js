// AI Enhanced v0_2_2b's Single Pack (FUN_0044f0b0, flag 0x4e1b61; options "Pack Gap Threshold" 0x4df028 = 30, "Field Coverage
// Fraction" 0x4df02c = 0.8), ported from the decompiled exe (not checked against the running program yet).
//
// Every AI Enhanced tick (25 ms) a car is "on track" when its lateral lies between the minrace and maxrace lines at its point
// (point = dlong / track length x the lines' point count). Every 40th tick (once a second) the factors are worked out again: all 1, then
// the leader is the on-track car with the most laps and, among those, the furthest round the lap; every on-track car (and slot 43, you)
// gets its distance behind the leader (0 .. track length); they are sorted; over the first floor(count x coverage) of them, at the first
// gap between neighbours larger than the threshold, every car in front of that gap gets 0.6. Each tick an on-track AI car's engine factor
// (f0) is multiplied by its factor: a group that has broken away waits for the pack.
'use strict';
const NCARS = 44, EVERY = 40, SLOW = Math.fround(0.6);

class SinglePack {
  constructor() { this.reset(); }
  reset() { this.tick = 0; this.factor = new Array(NCARS).fill(1); }
  // cars[i] = { dlong, dlat, laps } | null; lines: { minrace, maxrace } with rec (7 floats a point, lateral at 3); opts { gap, coverage }
  // -> f0 multipliers [44]
  step(cars, lines, trackLen, opts) {
    const gapThr = Number.isFinite(opts && opts.gap) ? opts.gap : 30, cover = Number.isFinite(opts && opts.coverage) ? opts.coverage : 0.8;
    const mn = lines && lines.minrace, mx = lines && lines.maxrace, n = mn && mx ? Math.min(mn.count, mx.count) : 0;
    const on = new Array(43).fill(false);
    for (let i = 0; i < 43; i++) {
      const c = cars[i];
      if (!c || !Number.isFinite(c.dlong) || !Number.isFinite(c.dlat)) continue;
      let p = 0;
      if (n >= 1 && trackLen > 0) p = Math.max(0, Math.min(n - 1, Math.trunc((c.dlong / trackLen) * n)));
      const a = mn.rec[p * 7 + 3], b = mx.rec[p * 7 + 3];
      on[i] = !(c.dlat < Math.min(a, b)) && !(Math.max(a, b) < c.dlat);
    }
    if (this.tick % EVERY === 0) {
      this.factor.fill(1);
      if (trackLen > 0) {
        let lead = 0;
        for (let i = 0; i < 43; i++) if (on[i] && (cars[i].laps || 0) > lead) lead = cars[i].laps || 0;
        let leader = -1, best = -1e30;
        for (let i = 0; i < 43; i++) if (on[i] && (cars[i].laps || 0) === lead && cars[i].dlong > best) { leader = i; best = cars[i].dlong; }
        if (leader >= 0) {
          const list = [];
          for (let i = 0; i < NCARS; i++) {
            if (!(i > 42 || on[i]) || !cars[i] || !Number.isFinite(cars[i].dlong)) continue;
            let d = cars[i].dlong - best;
            if (trackLen * 0.5 < d) d -= trackLen;
            if (d < -trackLen * 0.5) d += trackLen;
            d = -d; if (d < 0) d += trackLen;
            list.push([d, i]);
          }
          list.sort((x, y) => x[0] - y[0]);
          const k = Math.max(1, Math.floor(list.length * cover));
          for (let j = 0; j + 1 < k; j++) {
            if (gapThr < list[j + 1][0] - list[j][0]) { for (let q = 0; q <= j; q++) this.factor[list[q][1]] = SLOW; break; }
          }
        }
      }
    }
    this.tick++;
    const f = new Array(NCARS).fill(1);
    for (let i = 0; i < 43; i++) if (on[i]) f[i] = this.factor[i];
    return f;
  }
}

// AI Enhanced v0_2_1b's Pit Adjustments (the first half of FUN_00422110; options engVariance 0.125, chsVariance 0.0625), ported from the
// decompile (not checked against the running program): when a car moves off again after standing still (a pit stop), it gets a new random
// engine factor 1 + U(-engVariance, engVariance) and chassis factor 1 + U(-chsVariance, chsVariance), kept until its next stop. AI Enhanced
// rescales the stat bytes it last wrote; here the factors are multiplied in with the other modes' (one writer per byte).
class PitAdjust {
  constructor() { this.reset(); }
  reset() { this.stopped = new Array(43).fill(false); this.eng = new Array(43).fill(1); this.chs = new Array(43).fill(1); this.rolls = 0; }
  // -> [{ f0, f1 }] x 43
  step(cars, opts, rnd) {
    const ev = Number.isFinite(opts && opts.engVariance) ? opts.engVariance : 0.125, cv = Number.isFinite(opts && opts.chsVariance) ? opts.chsVariance : 0.0625;
    const out = [];
    for (let i = 0; i < 43; i++) {
      const c = cars[i], still = !!(c && !(c.speed > 0.05));
      if (c && this.stopped[i] && !still) {
        this.eng[i] = 1 + (rnd() * 2 - 1) * ev; this.chs[i] = 1 + (rnd() * 2 - 1) * cv; this.rolls++;
      }
      if (c) this.stopped[i] = still;
      out.push({ f0: this.eng[i], f1: this.chs[i] });
    }
    return out;
  }
}

module.exports = { SinglePack, PitAdjust, EVERY, SLOW };
