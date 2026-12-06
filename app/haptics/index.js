'use strict';
// Haptic feedback (SimHub ShakeIt style) built into All In One NR2003.
//  - worker.js reads the player's car from NR2003's memory while the game runs and works out the effects (effects.js)
//  - Xbox controllers: XInput, driven from the worker (xinput.js)
//  - PlayStation controllers (DualShock 4 / DualSense, USB or Bluetooth): WebHID in a hidden window (haptics-out.html, psreports.js)
//  - Bass shaker: WebAudio in the same hidden window, sent to the sound device picked here (never the default device by itself)
//  - SimHub import: reads ShakeIt's bass shaker and motor settings (gains, frequencies, force ranges)
// Everything is off until turned on, every output has a test button, and every output is set to zero when the car stops,
// the game pauses or closes, the window in front is not the game (option), the feature is turned off or AIO quits.
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const { defaultEffects, importShakeIt, EFFECTS, LABELS, MOTOR } = require('./effects');
const xinput = require('./xinput');

const PARTITION = 'persist:aio-haptics';
const SIMHUB_DIRS = [
  path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'SimHub', 'PluginsData', 'Common'),
  path.join(process.env.ProgramFiles || 'C:\\Program Files', 'SimHub', 'PluginsData', 'Common'),
];

function defaults() {
  return {
    on: false, onlyFront: true,
    xinput: { on: false, pad: -1, gain: 100 },
    playstation: { on: false, gain: 100, mode: 'improved' },
    shaker: { on: false, deviceId: '', deviceLabel: '', gain: 50 },
    effects: defaultEffects(),
  };
}
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

class Haptics {
  // opts: { getConfig, saveConfig, isRunning(), gameNames(), BrowserWindow, session, log(msg), notify(state) }
  constructor(opts) {
    this.o = opts;
    this.worker = null; this.workerState = 'off'; this.workerError = ''; this.status = {};
    this.outWin = null; this.outReady = false; this.outInfo = { ps: [], shaker: '' };
    this.timer = null; this.testTimer = null; this.lastFrame = null;
    this.replies = new Map(); this.reqId = 0;
  }

  cfg() {
    const s = this.o.getConfig().haptics || {}, d = defaults();
    const fx = defaultEffects();
    for (const k of EFFECTS) {
      const e = (s.effects || {})[k] || {};
      fx[k].on = typeof e.on === 'boolean' ? e.on : fx[k].on;
      fx[k].shaker = num(e.shaker, 0, 200, fx[k].shaker);
      fx[k].motors = num(e.motors, 0, 200, fx[k].motors);
      fx[k].hz = num(e.hz, 10, 120, fx[k].hz);
      if ('low' in fx[k]) { fx[k].low = num(e.low, 0, 100, fx[k].low); fx[k].high = num(e.high, 0, 200, fx[k].high); }
    }
    return {
      on: !!s.on, onlyFront: typeof s.onlyFront === 'boolean' ? s.onlyFront : d.onlyFront,
      xinput: { on: !!(s.xinput && s.xinput.on), pad: num(s.xinput && s.xinput.pad, -1, 3, -1), gain: num(s.xinput && s.xinput.gain, 0, 200, 100) },
      playstation: { on: !!(s.playstation && s.playstation.on), gain: num(s.playstation && s.playstation.gain, 0, 200, 100),
        mode: s.playstation && s.playstation.mode === 'compatible' ? 'compatible' : 'improved' },
      shaker: { on: !!(s.shaker && s.shaker.on), deviceId: String((s.shaker && s.shaker.deviceId) || ''), deviceLabel: String((s.shaker && s.shaker.deviceLabel) || ''),
        gain: num(s.shaker && s.shaker.gain, 0, 100, 50) },
      effects: fx,
    };
  }

  set(patch) {
    const cur = this.cfg(), p = patch || {};
    const next = {
      on: typeof p.on === 'boolean' ? p.on : cur.on,
      onlyFront: typeof p.onlyFront === 'boolean' ? p.onlyFront : cur.onlyFront,
      xinput: Object.assign({}, cur.xinput, p.xinput || {}),
      playstation: Object.assign({}, cur.playstation, p.playstation || {}),
      shaker: Object.assign({}, cur.shaker, p.shaker || {}),
      effects: JSON.parse(JSON.stringify(cur.effects)),
    };
    for (const k of EFFECTS) if (p.effects && p.effects[k]) Object.assign(next.effects[k], p.effects[k]);
    this.o.getConfig().haptics = next;
    this.o.saveConfig();
    this._sync();
    return this.state();
  }

  // ── lifecycle ──
  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this._sync(), 2000);
    this._sync();
  }
  stop() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    this._stopWorker();
    this._zero();
    try { xinput.stopAll(); } catch (e) { /* ignore */ }
    if (this.outWin && !this.outWin.isDestroyed()) { try { this.outWin.destroy(); } catch (e) { /* closing */ } }
    this.outWin = null;
  }

  _wantOut(c) { return c.on && (c.playstation.on || c.shaker.on); }

  _sync() {
    const c = this.cfg();
    const want = c.on && !!this.o.isRunning() && (c.xinput.on || c.playstation.on || c.shaker.on);
    if (want && !this.worker) this._startWorker();
    else if (!want && this.worker) this._stopWorker();
    else if (this.worker) this._sendConfig();
    if (this._wantOut(c)) this._ensureOut(); else this._closeOut();
    this._sendOutConfig();
    if (!c.xinput.on || !c.on) { try { xinput.stopAll(); } catch (e) { /* ignore */ } }
  }

  _sendConfig() {
    if (!this.worker) return;
    const c = this.cfg();
    try { this.worker.postMessage({ type: 'config', cfg: { effects: c.effects, xinput: c.xinput, onlyFront: c.onlyFront }, names: this.o.gameNames() }); } catch (e) { /* closing */ }
  }

  _startWorker() {
    try {
      const w = new Worker(path.join(__dirname, 'worker.js'));
      this.worker = w; this.workerState = 'on'; this.workerError = '';
      w.on('message', (m) => {
        if (!m) return;
        if (m.type === 'frame') { this.lastFrame = m; this._toOut('frame', m); }
        else if (m.type === 'status') { const was = this.status.active; this.status = m; if (was !== m.active) this._notify(); }
        else if (m.type === 'error') { this.workerError = m.message; this.o.log('[haptics] ' + m.message); }
      });
      w.on('error', (e) => { this.workerError = e.message; this.o.log('[haptics] stopped: ' + e.message); this._zero(); });
      w.on('exit', () => { if (this.worker === w) { this.worker = null; this.workerState = 'off'; this.status = {}; this._zero(); this._notify(); } });
      this._sendConfig();
      this._notify();
    } catch (e) { this.worker = null; this.workerState = 'off'; this.workerError = e.message; this.o.log('[haptics] could not start: ' + e.message); }
  }

  _stopWorker() {
    const w = this.worker; if (!w) return;
    this.worker = null; this.workerState = 'off'; this.status = {};
    try { w.postMessage({ type: 'stop' }); } catch (e) { /* gone */ }
    setTimeout(() => { try { w.terminate(); } catch (e) { /* gone */ } try { xinput.stopAll(); } catch (e2) { /* ignore */ } }, 600);
    this._zero();
    this._notify();
  }

  // ── hidden output window (PlayStation over WebHID, bass shaker over WebAudio) ──
  _session() {
    const ses = this.o.session.fromPartition(PARTITION);
    if (!ses.__aioHaptics) {
      ses.__aioHaptics = true;
      const ours = (wc) => !!(this.outWin && !this.outWin.isDestroyed() && wc && wc.id === this.outWin.webContents.id);
      // this window only: see Sony controllers (WebHID) and the names of the sound devices (enumerateDevices needs "media")
      ses.setPermissionCheckHandler((wc, permission) => (permission === 'hid' || permission === 'media') && ours(wc));
      ses.setPermissionRequestHandler((wc, permission, cb) => cb(false));
      ses.setDevicePermissionHandler((d) => d.deviceType === 'hid' && d.device && Number(d.device.vendorId) === 0x054c);
      ses.on('select-hid-device', (e, details, cb) => {
        e.preventDefault();
        const dev = (details.deviceList || []).find((x) => Number(x.vendorId) === 0x054c);
        cb(dev ? dev.deviceId : '');
      });
    }
    return ses;
  }

  _ensureOut() {
    if (this.outWin && !this.outWin.isDestroyed()) return;
    const BrowserWindow = this.o.BrowserWindow;
    this.outReady = false;
    const win = new BrowserWindow({
      show: false, width: 320, height: 200, skipTaskbar: true, title: 'Haptics output — All In One NR2003',
      webPreferences: { session: this._session(), nodeIntegration: false, contextIsolation: true, sandbox: false,
        preload: path.join(__dirname, 'out-preload.js'), backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
    });
    this.outWin = win;
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('ipc-message', (e, ch, msg) => this._fromOut(ch, msg));
    win.on('closed', () => { if (this.outWin === win) { this.outWin = null; this.outReady = false; } });
    win.loadFile(path.join(__dirname, '..', 'haptics-out.html'));
  }
  _closeOut() {
    if (!this.outWin) return;
    const w = this.outWin; this.outWin = null; this.outReady = false;
    try { w.webContents.send('haptics-out', 'zero'); } catch (e) { /* closing */ }
    setTimeout(() => { try { if (!w.isDestroyed()) w.destroy(); } catch (e) { /* closing */ } }, 300);
  }
  _toOut(kind, data) {
    const w = this.outWin;
    if (!w || w.isDestroyed() || !this.outReady) return;
    try { w.webContents.send('haptics-out', kind, data); } catch (e) { /* closing */ }
  }
  _sendOutConfig() {
    const c = this.cfg();
    this._toOut('config', { effects: c.effects, playstation: c.on ? c.playstation : Object.assign({}, c.playstation, { on: false }),
      shaker: c.on ? c.shaker : Object.assign({}, c.shaker, { on: false }) });
  }
  _zero() { this._toOut('zero'); }
  _fromOut(ch, msg) {
    if (ch !== 'haptics-out-reply' || !msg) return;
    if (msg.type === 'ready') { this.outReady = true; this._sendOutConfig(); }
    else if (msg.type === 'info') { this.outInfo = { ps: msg.ps || [], shaker: msg.shaker || '', error: msg.error || '' }; this._notify(); }
    else if (msg.type === 'reply' && this.replies.has(msg.id)) { const r = this.replies.get(msg.id); this.replies.delete(msg.id); r(msg.data); }
    else if (msg.type === 'log') this.o.log('[haptics] ' + msg.message);
  }
  _ask(kind, data, ms) {
    return new Promise((resolve) => {
      if (!this.outWin || this.outWin.isDestroyed()) { this._ensureOut(); }
      const id = ++this.reqId;
      const timer = setTimeout(() => { this.replies.delete(id); resolve(null); }, ms || 4000);
      this.replies.set(id, (d) => { clearTimeout(timer); resolve(d); });
      const send = () => { if (this.outReady) this._toOut('ask', { id, kind, data }); else if (this.replies.has(id)) setTimeout(send, 150); };
      send();
    });
  }

  // sound devices for the bass shaker (asks the output window, which can see them); opens the window for the question if needed
  async devices() {
    const r = await this._ask('devices', null, 5000);
    if (!this._wantOut(this.cfg())) setTimeout(() => { if (!this._wantOut(this.cfg()) && !this.testTimer) this._closeOut(); }, 6000);
    return r || { audio: [], ps: [], error: 'The output window did not answer.' };
  }

  // ── tests: 1.6 s on one output, with or without the game ──
  async test(which) {
    const c = this.cfg();
    if (this.testTimer) return { ok: false, message: 'A test is already running.' };
    if (which === 'xinput') {
      const pads = xinput.connected();
      if (!xinput.load()) return { ok: false, message: 'XInput is not available on this PC: ' + xinput.error() };
      if (!pads.length) return { ok: false, message: 'No Xbox (XInput) controller is connected.' };
      const t0 = Date.now(), g = c.xinput.gain / 100;
      this.testTimer = setInterval(() => {
        const t = (Date.now() - t0) / 1000;
        if (t > 1.6) { clearInterval(this.testTimer); this.testTimer = null; xinput.stopAll(); return; }
        xinput.rumble(c.xinput.pad, t < 0.8 ? 0.8 * g : 0, t >= 0.8 ? 0.8 * g : 0);
      }, 30);
      return { ok: true, message: `Big motor, then small motor, on controller${pads.length > 1 ? 's' : ''} ${pads.map((p) => p + 1).join(', ')}.` };
    }
    if (which === 'playstation' || which === 'shaker') {
      this._ensureOut();
      const r = await this._ask('test', { which, cfg: { playstation: c.playstation, shaker: c.shaker, effects: c.effects } }, 6000);
      if (!this._wantOut(c)) setTimeout(() => { if (!this._wantOut(this.cfg())) this._closeOut(); }, 4000);
      return r || { ok: false, message: 'The output window did not answer.' };
    }
    return { ok: false, message: 'Unknown output.' };
  }

  // ── SimHub import ──
  simhubFiles() {
    for (const d of SIMHUB_DIRS) {
      const bass = path.join(d, 'ShakeITBassShakersSettings.json'), motors = path.join(d, 'ShakeITMotorsSettings.json');
      if (fs.existsSync(bass) || fs.existsSync(motors)) return { dir: d, bass: fs.existsSync(bass) ? bass : '', motors: fs.existsSync(motors) ? motors : '' };
    }
    return null;
  }
  importSimHub() {
    const f = this.simhubFiles();
    if (!f) return { ok: false, message: 'SimHub\'s ShakeIt settings were not found (looked in ' + SIMHUB_DIRS.join(' and ') + ').' };
    const readJson = (p) => { if (!p) return null; try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return null; } };
    const bass = readJson(f.bass), motors = readJson(f.motors);
    if (!bass && !motors) return { ok: false, message: 'SimHub\'s ShakeIt files could not be read.' };
    const r = importShakeIt(this.cfg().effects, bass, motors);
    const patch = { effects: r.effects };
    if (r.shakerMaster != null) patch.shaker = { gain: Math.max(0, Math.min(100, r.shakerMaster)) };
    if (r.motorMaster != null) { patch.xinput = { gain: r.motorMaster * 2 }; patch.playstation = { gain: r.motorMaster * 2 }; }
    this.set(patch);
    this.o.log('[haptics] imported SimHub ShakeIt settings: ' + r.notes.join('; '));
    return { ok: true, message: 'Imported from SimHub: ' + r.notes.join('; ') + '. Which effects are on was left as it was.', state: this.state() };
  }

  state() {
    const c = this.cfg();
    let pads = [];
    try { pads = xinput.connected(); } catch (e) { /* none */ }
    return {
      cfg: c, labels: LABELS, motor: MOTOR, effects: EFFECTS,
      running: !!this.o.isRunning(), worker: this.workerState, error: this.workerError,
      status: this.status, xinputPads: pads, xinputOk: !!xinput.load(), out: this.outInfo, simhub: !!this.simhubFiles(),
      last: this.lastFrame && this.lastFrame.active ? { levels: this.lastFrame.levels, speed: this.lastFrame.speed, longG: this.lastFrame.longG, latG: this.lastFrame.latG } : null,
    };
  }

  _notify() { try { this.o.notify && this.o.notify(this.state()); } catch (e) { /* window closed */ } }

  registerIpc({ ipcMain }) {
    ipcMain.handle('haptics:state', () => this.state());
    ipcMain.handle('haptics:set', (e, patch) => this.set(patch || {}));
    ipcMain.handle('haptics:test', (e, which) => this.test(String(which || '')));
    ipcMain.handle('haptics:devices', () => this.devices());
    ipcMain.handle('haptics:import-simhub', () => this.importSimHub());
  }
}

module.exports = { Haptics, defaults, PARTITION };
