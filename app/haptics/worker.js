'use strict';
// Haptics worker: reads the player's car from NR2003's memory (read only) about 60 times a second, turns it into effect levels
// (effects.js), drives Xbox controllers straight from here (xinput.js) and posts every frame to the main thread, which passes it to
// the hidden output window (PlayStation controllers over WebHID, bass shaker over WebAudio).
// Messages in:  { type: 'config', cfg, names: ['nr2003.exe', ...] } | { type: 'stop' }
// Messages out: { type: 'frame', active, levels, engineHz, low, high, speed, longG, latG } | { type: 'status', ... } | { type: 'error', message }
const { parentPort } = require('worker_threads');
const path = require('path');
const { Effects, mixMotors, defaultEffects } = require('./effects');
const xinput = require('./xinput');
const { Win32Memory } = require(path.join(__dirname, '..', 'ai', 'memory'));
const koffi = require('koffi');

// player car (slot 0) in the car block at 0xACCA30: +6318 steer, +6390 gear byte (minus 1), +6398 throttle, +6622 position x/y/z,
// +6634 velocity x/y/z (m/s). The player's engine rpm is in the engine block at 0xC12030 + 0x1508. GameTicks stops while paused.
const BLOCK0 = 0xACCA30, FROM = 6318, LEN = 340;
const RPM_ADDR = 0xC12030 + 0x1508, TICKS = 12500469;
const TICK_MS = 15;

const u32 = koffi.load('user32.dll'), k32 = koffi.load('kernel32.dll');
const api = {
  GetForegroundWindow: u32.func('intptr_t __stdcall GetForegroundWindow()'),
  GetWindowThreadProcessId: u32.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t h, _Out_ uint32 *pid)'),
};

let cfg = { effects: defaultEffects(), xinput: { on: false, pad: -1, gain: 100 }, onlyFront: true };
let names = ['nr2003.exe'];
let running = true;
const mem = new Win32Memory(() => names);
const fx = new Effects();
let lastTicks = null, ticksAt = 0, lastAttach = 0, wasActive = false, lastStatus = 0, statusMsg = {};

function gameInFront() {
  if (!mem.pid) return false;
  try { const pid = [0]; api.GetWindowThreadProcessId(api.GetForegroundWindow(), pid); return pid[0] === mem.pid; } catch (e) { return false; }
}

function read(now) {
  if (!mem.handle || !mem.isAlive()) {
    if (now - lastAttach < 1000) return { attached: false };
    lastAttach = now;
    try { if (!mem.attach()) return { attached: false }; } catch (e) { return { attached: false }; }
  }
  const b = mem.readBytes(BLOCK0 + FROM, LEN), r = mem.readBytes(RPM_ADDR, 4), t = mem.readBytes(TICKS, 4);
  if (!b || !r || !t) return { attached: true, inCar: false };
  const f = (o) => b.readFloatLE(o - FROM);
  const x = f(6622), y = f(6626), vx = f(6634), vy = f(6638), vz = f(6642);
  const ticks = t.readUInt32LE(0);
  if (ticks !== lastTicks) { lastTicks = ticks; ticksAt = now; }
  const paused = now - ticksAt > 150;
  const inCar = [x, y, vx, vy, vz].every(Number.isFinite) && (x !== 0 || y !== 0) && Math.abs(vx) < 200 && Math.abs(vy) < 200;
  return {
    attached: true, inCar, paused,
    s: { t: now / 1000, vx, vy, vz, rpm: r.readFloatLE(0), gear: b[6390 - FROM] - 1, thr: f(6398) },
  };
}

function tick() {
  if (!running) return finish();
  const now = Date.now();
  let st;
  try { st = read(now); } catch (e) { st = { attached: false }; }
  const front = gameInFront();
  const active = !!(st.attached && st.inCar && !st.paused && (!cfg.onlyFront || front));
  if (active) {
    const o = fx.step(st.s, cfg.effects);
    const xm = mixMotors(o.levels, cfg.effects, cfg.xinput.gain);
    if (cfg.xinput.on) xinput.rumble(cfg.xinput.pad, xm.low, xm.high);
    parentPort.postMessage({ type: 'frame', active: true, levels: o.levels, engineHz: o.engineHz, speed: o.speed, longG: o.longG, latG: o.latG });
  } else if (wasActive) {
    fx.reset();
    if (cfg.xinput.on) xinput.stopAll();
    parentPort.postMessage({ type: 'frame', active: false });
  }
  wasActive = active;
  if (now - lastStatus > 1000) {
    lastStatus = now;
    statusMsg = { type: 'status', attached: !!st.attached, inCar: !!st.inCar, paused: !!st.paused, front, active };
    parentPort.postMessage(statusMsg);
  }
  setTimeout(tick, TICK_MS);
}

function finish() {
  try { xinput.stopAll(); } catch (e) { /* ignore */ }
  try { mem.detach(); } catch (e) { /* ignore */ }
  parentPort.postMessage({ type: 'frame', active: false });
  parentPort.postMessage({ type: 'stopped' });
  parentPort.close();
}

parentPort.on('message', (m) => {
  if (!m) return;
  if (m.type === 'config') {
    if (m.cfg) cfg = m.cfg;
    if (Array.isArray(m.names) && m.names.length) names = m.names.map(String);
    if (!cfg.xinput.on) { try { xinput.stopAll(); } catch (e) { /* ignore */ } }
  } else if (m.type === 'stop') running = false;
});

tick();
