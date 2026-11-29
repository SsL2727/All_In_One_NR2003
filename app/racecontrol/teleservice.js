// RaceControl 2.0's telemetry in the RaceControl service (mixed into RaceControlService): the recorder sampled every tick (every
// qualifying car while qualifying runs; outside it only the car on TV, for the strip), the in-game strip's data, the telemetry
// window's data, and the in-car wheel patch (RealWheel, on by default as in RaceControl; only outside read-only test mode).
'use strict';
const { TeleRecorder, setWheel, RecentSeconds } = require('./telemetry');
const { QualTiming } = require('./qualtiming');
const { QCar } = require('./qualbox');
const { Qualifying, Format, BoxShow } = require('./qualifying');
const { GameMemoryError } = require('./gamemem');

const STRIP_WINDOW = 6;            // seconds of history across the strip

const teleMixin = {
  _teleInit() {
    if (this.tele) return;
    this.tele = new TeleRecorder();          // every qualifying car while qualifying is live
    this.tvTele = new TeleRecorder();        // outside qualifying: the car on TV, the last few seconds only
    this._wheel = { pid: 0, cave: 0, on: null, at: 0 };
    this.teleStripNow = null;
  },
  // the car the timing box follows (RaceControl's BoxCar)
  _teleBoxCar(qual) {
    const tv = QualTiming.Focus(this.gm);
    let car = qual.SingleRuns ? qual.BoxCar : tv;
    if (qual.SingleRuns && qual.BoxKind !== BoxShow.Result && QCar(tv) && tv !== car && qual.OnTimedLap(tv)) car = tv;
    return car;
  },
  _teleTick(cfg) {
    this._teleInit();
    const q = this.qual, live = !!(q && q.LiveOn);
    try {
      if (live) this.tele.Sample(this.gm, q.Timing, [...q.field]);
      else if (cfg.ShowTeleStrip) { const tv = QualTiming.Focus(this.gm); if (QCar(tv)) this.tvTele.Sample(this.gm, null, [tv]); }
    } catch (e) { if (!(e instanceof GameMemoryError)) throw e; }
    // the strip's data, about 25 times a second
    const now = Date.now();
    if (cfg.ShowTeleStrip && now - (this._stripAt || 0) >= 40) {
      this._stripAt = now;
      try { this.teleStripNow = this._stripData(live); } catch (e) { if (!(e instanceof GameMemoryError)) throw e; this.teleStripNow = null; }
    } else if (!cfg.ShowTeleStrip) this.teleStripNow = null;
    // the in-car wheel follows the real steering (WheelAnim): checked every 2 s, only while writes reach the game
    if (now - this._wheel.at >= 2000 && this.shadow.passthrough) {
      this._wheel.at = now;
      const want = cfg.RealWheel !== false;
      let r = null;
      try { r = setWheel(this.mem, this._wheel, want); } catch (e) { r = null; }
      if (r !== this._wheel.on) {
        this._wheel.on = r;
        this.log(r === true ? 'in-car steering wheels follow the AI\'s real steering' : r === false ? 'in-car steering wheels drawn by the game again' : 'in-car steering wheel: this NR2003.exe is not the one the patch is for, left as it is');
      }
    }
  },
  _teleRelease() {
    if (!this._wheel) return;
    try { if (this._wheel.on === true && this.attached && this.mem.isAlive() && this.shadow.passthrough) setWheel(this.mem, this._wheel, false); } catch (e) { /* game gone */ }
    this._wheel.on = null;
    if (this.tele) { this.tele.Reset(); this.tvTele.Reset(); }
    this.teleStripNow = null;
  },
  _stripData(live) {
    const q = this.qual, rec = live ? this.tele : this.tvTele;
    const car = live ? this._teleBoxCar(q) : QualTiming.Focus(this.gm);
    const d = { Indy: !!(q && (q.Mode === Format.IndyOval || q.Mode === Format.IndyRoad)), Now: rec.Now, Have: false, Num: -1, Last: '', Thr: 0, Brk: 0, Steer: 0, Recent: [], SteerRatio: rec.SteerRatio };
    const tc = QCar(car) ? rec.Of(car) : null;
    if (tc && tc.HaveNow && q) {
      d.Have = true; d.Num = q.CarNumber(car); d.Label = Qualifying.Label(d.Num); d.Last = q.LastName(car);
      d.Thr = tc.Now.Thr; d.Brk = tc.Now.Brk; d.Steer = tc.Now.Steer;
      for (const s of tc.Recent) if (rec.Now - s.D <= STRIP_WINDOW + 0.2) d.Recent.push([Math.round((rec.Now - s.D) * 1000) / 1000, Math.round(s.Thr * 1000) / 1000, Math.round(s.Brk * 1000) / 1000]);
    }
    return d;
  },
  teleStripData() { return this.teleStripNow; },
  // the telemetry window: the cars recorded, their laps, and the samples of one lap or of the lap running now
  _teleName(c) { try { return this.qual && this.attached ? '#' + Qualifying.Label(this.qual.CarNumber(c)) + '  ' + this.qual.LastName(c) : 'slot ' + c; } catch (e) { return 'slot ' + c; } },
  _teleNum(c) { try { return this.qual && this.attached ? this.qual.CarNumber(c) : c; } catch (e) { return c; } },
  teleState() {
    this._teleInit();
    const rec = this.tele;
    const cars = rec.Cars.filter(t => t.HaveNow).map(t => {
      const best = t.Best;
      return { car: t.Car, name: this._teleName(t.Car), num: this._teleNum(t.Car), live: t.Live ? { no: t.Live.No, start: t.Live.Start, n: t.Live.S.length } : null,
        laps: t.Laps.map(l => ({ no: l.No, lapMs: l.LapMs, best: l === best, n: l.S.length })) };
    }).sort((a, b) => a.num - b.num);
    return { version: rec.Version, now: rec.Now, steerRatio: rec.SteerRatio, cars, qualifying: !!(this.qual && this.qual.LiveOn) };
  },
  teleLap(car, no) {
    this._teleInit();
    const t = this.tele.Of(car); if (!t) return null;
    const l = t.Laps.find(x => x.No === no) || (t.Live && t.Live.No === no ? t.Live : null);
    return l ? { car, no: l.No, start: l.Start, lapMs: l.LapMs, live: l === t.Live, S: l.S } : null;
  },
  // the new samples of a car's lap running now, from index `from` (the window keeps what it has)
  teleLive(car, no, from) {
    this._teleInit();
    const t = this.tele.Of(car);
    if (!t || !t.Live) return { car, live: false };
    if (t.Live.No !== no) return { car, live: true, no: t.Live.No, start: t.Live.Start, from: 0, S: t.Live.S };
    return { car, live: true, no: t.Live.No, start: t.Live.Start, from: Math.min(from | 0, t.Live.S.length), S: t.Live.S.slice(Math.max(0, from | 0)) };
  },
};

module.exports = { teleMixin, STRIP_WINDOW, RecentSeconds };
