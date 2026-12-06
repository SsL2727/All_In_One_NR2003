'use strict';
// Haptic feedback effects, SimHub ShakeIt style, worked out from the player car's telemetry in NR2003's memory.
//
// Input every tick: { t (s), vx, vy, vz (m/s, world), rpm, gear (-1 R, 0 N, 1..), thr (0..1) }.
// NR2003 has no tyre, ABS / TC, kerb or suspension data in its car block, so the ShakeIt effects that need them
// (wheel slip / lock, ABS, TC, gear grinding, missed gears, kerbs) cannot be made; the rest are built from the car's motion:
//   engine   - RPM tone (frequency follows the revs)       ShakeIt RPMContainer
//   gear     - a short kick on every gear change            GearEffectContainer
//   accel    - longitudinal acceleration                    AccelerationGforceContainer
//   decel    - braking / lifting deceleration                DecelerationGforceContainer
//   lateral  - cornering force                              LateralGforceContainer
//   bumps    - quick vertical jolts (seams, bumps, landings) WheelsImpactContainer
//   jump     - car in the air (falling freely)              JumpContainer
//   road     - road texture, grows with speed               RoadTextureContainer
//   speed    - a tone that grows with speed                 SpeedContainer
//   crash    - hits: sudden changes of velocity over 3 g    (no ShakeIt twin; follows WheelsImpact's gain on import)
// All levels are 0..1. The tone frequencies are for a bass shaker; controllers only use the levels.
const G = 9.81;

const EFFECTS = ['engine', 'gear', 'accel', 'decel', 'lateral', 'bumps', 'jump', 'road', 'speed', 'crash'];
const LABELS = {
  engine: 'Engine RPM', gear: 'Gear shift', accel: 'Acceleration', decel: 'Deceleration / braking', lateral: 'Cornering force',
  bumps: 'Bumps & landings', jump: 'Jumps (airborne)', road: 'Road texture', speed: 'Speed', crash: 'Crashes & hits',
};
// which motor of a controller each effect drives: 'low' = the big (heavy) motor, 'high' = the small (light) one
const MOTOR = { engine: 'low', gear: 'high', accel: 'high', decel: 'low', lateral: 'high', bumps: 'low', jump: 'low', road: 'high', speed: 'high', crash: 'low' };

// SimHub's own defaults (gains in %, shaker frequency in Hz, force ranges in m/s^2 like ShakeIt's Low / High force)
function defaultEffects() {
  return {
    engine:  { on: true,  shaker: 20, motors: 20, hz: 34 },
    gear:    { on: true,  shaker: 100, motors: 100, hz: 44 },
    accel:   { on: false, shaker: 50, motors: 50, hz: 44, low: 2, high: 6 },
    decel:   { on: true,  shaker: 50, motors: 50, hz: 44, low: 4, high: 12 },
    lateral: { on: false, shaker: 50, motors: 50, hz: 44, low: 1, high: 20 },
    bumps:   { on: true,  shaker: 90, motors: 90, hz: 44 },
    jump:    { on: true,  shaker: 90, motors: 90, hz: 44 },
    road:    { on: true,  shaker: 20, motors: 20, hz: 50 },
    speed:   { on: false, shaker: 50, motors: 50, hz: 55 },
    crash:   { on: true,  shaker: 90, motors: 100, hz: 30 },
  };
}

const clamp01 = (x) => (x > 1 ? 1 : x > 0 ? x : 0);
const ramp = (x, lo, hi) => (hi > lo ? clamp01((x - lo) / (hi - lo)) : (x >= lo ? 1 : 0));
const ema = (state, raw, dt, tau) => state + (raw - state) * (1 - Math.exp(-dt / Math.max(1e-4, tau)));
const wrapPi = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

class Effects {
  constructor() { this.reset(); }

  reset() {
    this.p = null;                       // previous sample
    this.longA = 0; this.latA = 0; this.azSlow = 0; this.azFast = 0;
    this.gearPulse = 0; this.bump = 0; this.crash = 0; this.air = 0;
    this.maxRpm = 8000;
  }

  // one telemetry sample -> { levels: {effect: 0..1}, engineHz, speed (m/s), longG, latG }
  step(s, cfg) {
    const fx = cfg || defaultEffects();
    const out = { levels: {}, engineHz: (fx.engine && fx.engine.hz) || 34, speed: 0, longG: 0, latG: 0 };
    for (const k of EFFECTS) out.levels[k] = 0;
    const ok = s && [s.vx, s.vy, s.vz, s.rpm].every(Number.isFinite);
    if (!ok) { this.p = null; return out; }
    const speed = Math.hypot(s.vx, s.vy);
    out.speed = speed;
    const p = this.p; this.p = s;
    const dt = p ? s.t - p.t : 0;
    if (!p || !(dt > 0.001) || dt > 0.25) {          // first sample, a pause or a stall: no derivatives this time
      this.gearPulse = 0; this.bump = 0; this.crash = 0;
      return this._levels(out, s, speed, fx, 0);
    }
    const pSpeed = Math.hypot(p.vx, p.vy);
    // forces
    const rawLong = (speed - pSpeed) / dt;
    let rawLat = 0;
    if (speed > 5 && pSpeed > 5) rawLat = speed * wrapPi(Math.atan2(s.vy, s.vx) - Math.atan2(p.vy, p.vx)) / dt;
    const rawAz = (s.vz - p.vz) / dt;
    const dv = Math.hypot(s.vx - p.vx, s.vy - p.vy, s.vz - p.vz) / dt;
    this.longA = ema(this.longA, rawLong, dt, 0.08);
    this.latA = ema(this.latA, rawLat, dt, 0.08);
    this.azSlow = ema(this.azSlow, rawAz, dt, 0.35);
    this.azFast = ema(this.azFast, rawAz, dt, 0.02);
    out.longG = this.longA / G; out.latG = this.latA / G;
    // decaying pulses
    const decay = (v, tau) => v * Math.exp(-dt / tau);
    this.gearPulse = decay(this.gearPulse, 0.06);
    this.bump = decay(this.bump, 0.09);
    this.crash = decay(this.crash, 0.22);
    if (s.gear !== p.gear && Number.isFinite(s.gear) && Number.isFinite(p.gear) && s.gear >= 1 && p.gear >= 0) this.gearPulse = 1;
    const jolt = Math.abs(this.azFast - this.azSlow);
    this.bump = Math.max(this.bump, ramp(jolt, 3, 25));
    // a hit: the velocity jumps far more than the smoothed forces explain (3 g and over, full at 9 g)
    const smooth = Math.hypot(this.longA, this.latA);
    if (speed > 2 && dv - smooth > 3 * G) this.crash = Math.max(this.crash, ramp(dv - smooth, 3 * G, 9 * G));
    // airborne: falling at close to 1 g for a moment
    this.air = rawAz < -0.75 * G ? Math.min(1, this.air + dt / 0.08) : Math.max(0, this.air - dt / 0.05);
    return this._levels(out, s, speed, fx, dt);
  }

  _levels(out, s, speed, fx, dt) {
    const L = out.levels, on = (k) => fx[k] && fx[k].on;
    if (s.rpm > this.maxRpm) this.maxRpm = Math.min(14000, s.rpm);
    const revs = clamp01(s.rpm / this.maxRpm);
    if (on('engine')) {
      L.engine = s.rpm > 300 ? clamp01((0.35 + 0.65 * clamp01(s.thr || 0)) * (0.25 + 0.75 * revs)) : 0;
      out.engineHz = fx.engine.hz * (1 + 0.8 * revs);
    }
    if (on('gear')) L.gear = this.gearPulse > 0.05 ? this.gearPulse : 0;
    if (on('accel')) L.accel = ramp(this.longA, fx.accel.low, fx.accel.high);
    if (on('decel')) L.decel = ramp(-this.longA, fx.decel.low, fx.decel.high);
    if (on('lateral')) L.lateral = ramp(Math.abs(this.latA), fx.lateral.low, fx.lateral.high);
    if (on('bumps')) L.bumps = this.bump > 0.03 ? this.bump : 0;
    if (on('jump')) L.jump = this.air >= 1 ? 1 : 0;
    if (on('road')) L.road = speed > 1 ? clamp01(0.15 + 0.85 * speed / 90) : 0;
    if (on('speed')) L.speed = clamp01(speed / 90);
    if (on('crash')) L.crash = this.crash > 0.03 ? this.crash : 0;
    return out;
  }
}

// mix the effect levels into a controller's two motors (0..1 each): every effect adds to its motor, scaled by its motor gain
function mixMotors(levels, fx, master) {
  let low = 0, high = 0;
  const m = (master == null ? 100 : master) / 100;
  for (const k of EFFECTS) {
    const e = fx[k]; if (!e || !e.on) continue;
    const v = (levels[k] || 0) * (e.motors / 100);
    if (MOTOR[k] === 'low') low += v; else high += v;
  }
  return { low: clamp01(low * m), high: clamp01(high * m) };
}

// ── SimHub ShakeIt import ──
// ShakeITBassShakersSettings.json -> shaker gains and frequencies, ShakeITMotorsSettings.json -> motor gains.
// Only gains, frequencies and force ranges come over; which effects are on stays as it is here (SimHub's own on/off is per output
// and often all off while SimHub is not in use).
const SHAKEIT = {
  RPMContainer: 'engine', GearEffectContainer: 'gear', AccelerationGforceContainer: 'accel', DecelerationGforceContainer: 'decel',
  LateralGforceContainer: 'lateral', WheelsImpactContainer: 'bumps', JumpContainer: 'jump', RoadTextureContainer: 'road', SpeedContainer: 'speed',
};
function activeProfile(json) {
  if (!json || !Array.isArray(json.Profiles) || !json.Profiles.length) return null;
  return json.Profiles.find((p) => p.ProfileId === json.activeProfileId) || json.Profiles[0];
}
function importShakeIt(current, bassJson, motorsJson) {
  const fx = JSON.parse(JSON.stringify(current || defaultEffects()));
  const notes = [];
  const take = (json, kind) => {
    const prof = activeProfile(json);
    if (!prof) return;
    let n = 0;
    for (const c of prof.EffectsContainers || []) {
      const k = SHAKEIT[c.ContainerType];
      if (!k || !fx[k]) continue;
      const gain = Number(c.Gain);
      if (Number.isFinite(gain)) { fx[k][kind] = Math.max(0, Math.min(200, Math.round(gain))); n++; }
      if (kind === 'shaker' && c.Output && Number.isFinite(Number(c.Output.Frequency)) && Number(c.Output.Frequency) > 0) fx[k].hz = Math.max(10, Math.min(120, Number(c.Output.Frequency)));
      for (const f of ['low', 'high']) {
        const v = Number(c[f === 'low' ? 'LowForce' : 'HighForce']);
        if (f in fx[k] && Number.isFinite(v)) fx[k][f] = v;
      }
      if (k === 'bumps' && Number.isFinite(gain)) fx.crash[kind] = Math.max(0, Math.min(200, Math.round(gain)));
    }
    notes.push(`${n} ${kind === 'shaker' ? 'bass shaker' : 'motor'} effect${n === 1 ? '' : 's'} from profile "${prof.Name || prof.ProfileId || '?'}"`);
    const g = Number(prof.UseProfileGain ? prof.GlobalGain : json.GlobalGain);
    if (Number.isFinite(g)) notes.push(`${kind === 'shaker' ? 'shaker' : 'motor'} master ${Math.round(g)} %`);
    return Number.isFinite(g) ? Math.round(g) : null;
  };
  const shakerMaster = bassJson ? take(bassJson, 'shaker') : null;
  const motorMaster = motorsJson ? take(motorsJson, 'motors') : null;
  return { effects: fx, shakerMaster, motorMaster, notes };
}

module.exports = { Effects, EFFECTS, LABELS, MOTOR, defaultEffects, mixMotors, importShakeIt, activeProfile };
