'use strict';
// Tests for app/haptics: effects maths, PlayStation report layouts (SDL's), CRC, SimHub import, XInput load.
// Run: node docs/QWEN_GUIDE/reference/tests/haptics_test.js [--worker]   (--worker also starts the worker against a running NR2003, XInput off)
const path = require('path');
const fs = require('fs');
const APP = path.join(__dirname, '..', '..', '..', '..', 'app');
const { Effects, defaultEffects, mixMotors, importShakeIt, EFFECTS } = require(path.join(APP, 'haptics', 'effects'));
const PS = require(path.join(APP, 'haptics', 'psreports'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const near = (a, b, e, m) => ok(Math.abs(a - b) <= e, `${m}: ${a} vs ${b}`);

// ── CRC-32 ──
ok(PS.crc32(Buffer.from('123456789')) ^ 0xffffffff, 'crc runs');
ok(((PS.crc32(Buffer.from('123456789')) ^ 0xffffffff) >>> 0) === 0xcbf43926, 'crc32 check value');

// ── DualShock 4 ──
let r = PS.ds4Usb(1, 0.5);
ok(r.id === 0x05 && r.data.length === 31, 'ds4 usb id/len');
ok(r.data[0] === 0x01 && r.data[3] === 128 && r.data[4] === 255, 'ds4 usb flags + motors (right=high, left=low)');
ok(r.data[5] === 0 && r.data[6] === 0 && r.data[7] === 0, 'ds4 usb leaves LED bytes alone (flag clear)');
r = PS.ds4Bt(0.5, 1);
ok(r.id === 0x11 && r.data.length === 77 && r.data[0] === 0xc0 && r.data[2] === 0x01 && r.data[5] === 255 && r.data[6] === 128, 'ds4 bt layout');
const crcOf = (id, d) => (((PS.crc32(d.subarray(0, d.length - 4), PS.crc32(Uint8Array.from([0xa2, id])))) ^ 0xffffffff) >>> 0);
const tail = (d) => (d[d.length - 4] | (d[d.length - 3] << 8) | (d[d.length - 2] << 16) | (d[d.length - 1] << 24)) >>> 0;
ok(tail(r.data) === crcOf(0x11, r.data), 'ds4 bt crc');

// ── DualSense ──
r = PS.ds5Usb(1, 0.5, 'improved');
ok(r.id === 0x02 && r.data.length === 47, 'ds5 usb id/len');
ok(r.data[0] === 0x02 && r.data[1] === 0 && r.data[38] === 0x04 && r.data[2] === 128 && r.data[3] === 255, 'ds5 improved bits + motors, lights untouched');
r = PS.ds5Usb(1, 0.5, 'compatible');
ok(r.data[0] === 0x03 && r.data[38] === 0 && r.data[2] === 64 && r.data[3] === 127, 'ds5 compatible bits + half-scale motors');
r = PS.ds5Usb(0, 0, 'improved');
ok(r.data.every((b) => b === 0), 'ds5 zero hands motors back (no bits)');
r = PS.ds5Bt(1, 1, 'improved', 3);
ok(r.id === 0x31 && r.data.length === 77 && r.data[0] === 0x30 && r.data[1] === 0x10 && r.data[2] === 0x02 && r.data[40] === 0x04, 'ds5 bt layout');
ok(tail(r.data) === crcOf(0x31, r.data), 'ds5 bt crc');

// ── device detection ──
const dev = (pid, ids) => ({ vendorId: 0x054c, productId: pid, collections: [{ outputReports: ids.map((reportId) => ({ reportId })) }] });
ok(JSON.stringify(PS.kindOf(dev(0x09cc, [0x05, 0x11]))) === '{"model":"ds4","bt":false}', 'ds4 usb detected');
ok(JSON.stringify(PS.kindOf(dev(0x05c4, [0x11]))) === '{"model":"ds4","bt":true}', 'ds4 bt detected');
ok(JSON.stringify(PS.kindOf(dev(0x0ce6, [0x02]))) === '{"model":"ds5","bt":false}', 'ds5 usb detected');
ok(JSON.stringify(PS.kindOf(dev(0x0ce6, [0x31]))) === '{"model":"ds5","bt":true}', 'ds5 bt detected');
ok(PS.kindOf({ vendorId: 0x045e, productId: 0x02ff, collections: [] }) === null, 'non-Sony ignored');

// ── effects ──
const fxAll = defaultEffects(); for (const k of EFFECTS) fxAll[k].on = true;
function run(samples, fx) { const e = new Effects(); let o = null; for (const s of samples) o = e.step(s, fx || fxAll); return { e, o }; }
const DT = 0.015;
// straight at 80 m/s, steady: road and speed on, no forces
let S = []; for (let i = 0; i < 60; i++) S.push({ t: i * DT, vx: 80, vy: 0, vz: 0, rpm: 8500, gear: 4, thr: 1 });
let { o } = run(S);
ok(o.levels.road > 0.7 && o.levels.speed > 0.8, 'road / speed at 80 m/s');
ok(o.levels.decel === 0 && o.levels.accel === 0 && o.levels.lateral === 0 && o.levels.crash === 0 && o.levels.bumps === 0, 'no forces when steady');
ok(o.levels.engine > 0.5 && o.engineHz > 34, 'engine on at revs');
// braking at 1.5 g (14.7 m/s^2): decel level ramp(14.7, 4, 12) = 1
S = []; for (let i = 0; i < 60; i++) S.push({ t: i * DT, vx: 80 - 14.7 * i * DT, vy: 0, vz: 0, rpm: 6000, gear: 4, thr: 0 });
({ o } = run(S));
near(o.longG, -1.5, 0.05, 'long g while braking');
ok(o.levels.decel === 1, 'decel full at 1.5 g');
// 0.8 g braking -> (7.85-4)/8 = 0.48
S = []; for (let i = 0; i < 80; i++) S.push({ t: i * DT, vx: 80 - 7.85 * i * DT, vy: 0, vz: 0, rpm: 6000, gear: 4, thr: 0 });
({ o } = run(S));
near(o.levels.decel, 0.48, 0.03, 'decel ramp at 0.8 g');
// circle: 80 m/s on R = 300 m -> 21.3 m/s^2 lateral
S = []; for (let i = 0; i < 80; i++) { const a = (80 / 300) * i * DT; S.push({ t: i * DT, vx: 80 * Math.cos(a), vy: 80 * Math.sin(a), vz: 0, rpm: 8500, gear: 4, thr: 1 }); }
({ o } = run(S));
near(o.latG, 21.33 / 9.81, 0.05, 'lateral g in a 300 m turn at 80 m/s');
ok(o.levels.lateral === 1, 'lateral full over 20 m/s^2');
// gear change -> a pulse, then gone
S = []; for (let i = 0; i < 4; i++) S.push({ t: i * DT, vx: 30, vy: 0, vz: 0, rpm: 7000, gear: i < 2 ? 2 : 3, thr: 1 });
({ o } = run(S));
ok(o.levels.gear > 0.5, 'gear pulse on shift');
for (let i = 4; i < 40; i++) S.push({ t: i * DT, vx: 30, vy: 0, vz: 0, rpm: 7000, gear: 3, thr: 1 });
({ o } = run(S));
ok(o.levels.gear === 0, 'gear pulse fades');
// crash: 80 -> 60 m/s in one tick (1333 m/s^2)
S = []; for (let i = 0; i < 20; i++) S.push({ t: i * DT, vx: i < 10 ? 80 : 60, vy: 0, vz: 0, rpm: 7000, gear: 4, thr: 1 });
({ o } = run(S));
ok(o.levels.crash > 0.2, 'crash after a hit (' + o.levels.crash.toFixed(2) + ')');
// a 3 g lift-off does not count as a crash
S = []; for (let i = 0; i < 40; i++) S.push({ t: i * DT, vx: 80 - 3 * 9.81 * i * DT, vy: 0, vz: 0, rpm: 7000, gear: 4, thr: 0 });
({ o } = run(S));
ok(o.levels.crash === 0, 'steady 3 g braking is not a crash');
// airborne: free fall for 0.2 s
S = []; for (let i = 0; i < 30; i++) S.push({ t: i * DT, vx: 50, vy: 0, vz: i < 10 ? 0 : -9.81 * (i - 10) * DT, rpm: 7000, gear: 4, thr: 1 });
({ o } = run(S));
ok(o.levels.jump === 1, 'jump while falling');
// bump: a sharp vertical jolt
S = []; for (let i = 0; i < 30; i++) S.push({ t: i * DT, vx: 60, vy: 0, vz: i === 20 ? 0.4 : 0, rpm: 7000, gear: 4, thr: 1 });
({ o } = run(S.slice(0, 21)));
ok(o.levels.bumps > 0.3, 'bump on a vertical jolt (' + o.levels.bumps.toFixed(2) + ')');
// pause / gap: no derivatives, no spikes
S = [{ t: 0, vx: 80, vy: 0, vz: 0, rpm: 8000, gear: 4, thr: 1 }, { t: 5, vx: 0, vy: 0, vz: 0, rpm: 0, gear: 1, thr: 0 }];
({ o } = run(S));
ok(o.levels.crash === 0 && o.levels.decel === 0 && o.levels.gear === 0, 'a long gap does not make a crash or a shift');
// bad data -> all zero
({ o } = run([{ t: 0, vx: NaN, vy: 0, vz: 0, rpm: 0, gear: 0, thr: 0 }]));
ok(EFFECTS.every((k) => o.levels[k] === 0), 'NaN telemetry gives zeros');
// effects that are off stay at zero
const fxOff = defaultEffects(); for (const k of EFFECTS) fxOff[k].on = false;
S = []; for (let i = 0; i < 60; i++) S.push({ t: i * DT, vx: 80 - 14.7 * i * DT, vy: 0, vz: 0, rpm: 6000, gear: 4, thr: 0 });
({ o } = run(S, fxOff));
ok(EFFECTS.every((k) => o.levels[k] === 0), 'all off -> all zero');

// ── motor mix ──
let m = mixMotors({ engine: 1, decel: 1, road: 0.5 }, fxAll, 100);
near(m.low, 0.7, 1e-9, 'mix: big motor engine 20% + decel 50%'); near(m.high, 0.1, 1e-9, 'mix: small motor road*20%');
ok(mixMotors({ engine: 1, decel: 1, crash: 1 }, fxAll, 100).low === 1, 'mix: clamps to 1');
m = mixMotors({ engine: 1 }, fxAll, 50);
near(m.low, 0.1, 1e-9, 'mix: master gain (engine 20% x 50%)');
m = mixMotors({}, fxAll, 100);
ok(m.low === 0 && m.high === 0, 'mix: nothing -> 0');

// ── SimHub import ──
const bass = { activeProfileId: 'a', GlobalGain: 50, Profiles: [{ ProfileId: 'a', Name: 'NR', EffectsContainers: [
  { ContainerType: 'RPMContainer', Gain: 33, Output: { Frequency: 40 } },
  { ContainerType: 'DecelerationGforceContainer', Gain: 70, LowForce: 3, HighForce: 10, Output: { Frequency: 45 } },
  { ContainerType: 'WheelsImpactContainer', Gain: 80, Output: { Frequency: 44 } },
  { ContainerType: 'ABSActiveEffectContainer', Gain: 100, Output: { Frequency: 44 } }] }] };
const motors = { activeProfileId: 'b', GlobalGain: 60, Profiles: [{ ProfileId: 'b', EffectsContainers: [{ ContainerType: 'RPMContainer', Gain: 15 }] }] };
const imp = importShakeIt(defaultEffects(), bass, motors);
ok(imp.effects.engine.shaker === 33 && imp.effects.engine.hz === 40 && imp.effects.engine.motors === 15, 'import engine');
ok(imp.effects.decel.shaker === 70 && imp.effects.decel.low === 3 && imp.effects.decel.high === 10, 'import decel force range');
ok(imp.effects.crash.shaker === 80, 'crash follows wheel impact');
ok(imp.shakerMaster === 50 && imp.motorMaster === 60, 'import masters');
ok(imp.effects.engine.on === defaultEffects().engine.on, 'import leaves on/off alone');
// the user's own SimHub files, if present (read only)
const sh = 'C:\\Program Files (x86)\\SimHub\\PluginsData\\Common';
if (fs.existsSync(path.join(sh, 'ShakeITBassShakersSettings.json'))) {
  const rd = (f) => JSON.parse(fs.readFileSync(path.join(sh, f), 'utf8').replace(/^\uFEFF/, ''));
  const real = importShakeIt(defaultEffects(), rd('ShakeITBassShakersSettings.json'), rd('ShakeITMotorsSettings.json'));
  ok(real.effects.engine.shaker === 20 && real.effects.engine.hz === 34 && real.effects.road.hz === 50 && real.effects.speed.hz === 55, 'real SimHub file: RPM 20 % at 34 Hz, road 50 Hz, speed 55 Hz');
  console.log('  SimHub import notes:', real.notes.join('; '));
}

// ── XInput (load + list only; never rumbles here) ──
const xinput = require(path.join(APP, 'haptics', 'xinput'));
ok(!!xinput.load(), 'xinput dll loads: ' + xinput.error());
ok(Array.isArray(xinput.connected()), 'xinput connected() lists');
console.log('  XInput controllers connected:', JSON.stringify(xinput.connected()));

function done() { console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); }

if (process.argv.includes('--worker')) {
  const { Worker } = require('worker_threads');
  const w = new Worker(path.join(APP, 'haptics', 'worker.js'));
  const seen = [];
  w.on('message', (msg) => { if (msg.type === 'status') seen.push(msg); });
  w.on('error', (e) => { ok(false, 'worker error ' + e.message); });
  w.postMessage({ type: 'config', cfg: { effects: defaultEffects(), xinput: { on: false, pad: -1, gain: 100 }, onlyFront: false },
    names: ['nr2003_racelabv2.exe', 'nr2003.exe', 'nr2003_racelabms.exe'] });
  setTimeout(() => {
    w.postMessage({ type: 'stop' });
    setTimeout(() => {
      ok(seen.length >= 2, 'worker posts status');
      console.log('  worker status:', JSON.stringify(seen[seen.length - 1]));
      done();
    }, 500);
  }, 3500);
} else done();
