// RaceControl 2.0's in-game telemetry strip over the game: the car on the timing box's (qualifying) or on TV's (anything else)
// throttle and brake as running lines and a steering wheel that turns with the car. A transparent, click-through, always-on-top
// window placed on NR2003's window like the timing box (fractions of the game window + a size factor). "Place the strip": drag,
// mouse wheel sizes, Enter / double click saves, Esc cancels. NR2003 has to run windowed or borderless for it to show above it.
'use strict';
const path = require('path');
const { gameRect } = require('./racecontrol/gamewindow');

const W = 420, H = 132;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function intRect(r) {
  const n = (v, d) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : d);
  return { x: n(r.x, 0), y: n(r.y, 0), width: Math.max(1, n(r.width, 1)), height: Math.max(1, n(r.height, 1)) };
}
// a made-up braking zone and corner exit, for placing (TeleStripForm.Sample)
function sampleStrip() {
  const d = { Num: 10, Label: '10', Last: 'PALOU', Indy: false, Have: true, Recent: [], SteerRatio: 14 };
  for (let i = 0; i <= 180; i++) {
    const u = i / 180, age = 6 - i * 6 / 180;
    const thr = u < 0.3 ? 1 : u < 0.36 ? 1 - (u - 0.3) / 0.06 : u < 0.62 ? 0 : Math.min(1, (u - 0.62) / 0.2);
    const brk = u < 0.33 || u > 0.6 ? 0 : Math.min(0.8, Math.sin((u - 0.33) / 0.27 * Math.PI) * 0.9);
    d.Recent.push([age, thr, brk]);
  }
  const last = d.Recent[d.Recent.length - 1];
  d.Thr = last[1]; d.Brk = last[2]; d.Steer = 2.4;
  return d;
}

class TeleStripWindow {
  // deps: { BrowserWindow, screen, ipcMain, getService() -> RaceControlService|null, getGraphicsDisplay, saveLayout(layout), log }
  constructor(deps) {
    this.d = deps;
    this.win = null; this.placing = false; this.timer = null; this.ready = false; this.pending = null; this.edit = null; this.lastSent = 0;
    const { ipcMain } = deps;
    ipcMain.on('telestrip:ready', () => { this.ready = true; if (this.pending) this._send(this.pending); });
    ipcMain.on('telestrip:move', (e, dx, dy) => { if (this.placing && this.win) { const b = this.win.getBounds(); this.win.setBounds({ x: Math.round(b.x + dx), y: Math.round(b.y + dy), width: b.width, height: b.height }); } });
    ipcMain.on('telestrip:wheel', (e, dir) => { if (this.placing && this.edit) { this.edit.scale = clamp(this.edit.scale + (dir > 0 ? 0.05 : -0.05), 0.4, 3); this._resize(true); } });
    ipcMain.on('telestrip:save', () => this._finishPlacing(true));
    ipcMain.on('telestrip:cancel', () => this._finishPlacing(false));
  }
  start() { this.timer = setInterval(() => this._tick(), 40); }
  stop() { clearInterval(this.timer); this._close(); }

  _area() {
    const svc = this.d.getService();
    const r = gameRect(svc && svc.attached ? svc.pid : 0);
    const target = this.d.getGraphicsDisplay ? this.d.getGraphicsDisplay() : null;
    if (r) {
      let area = null;
      try { const dip = this.d.screen.screenToDipRect(null, r); if (dip && dip.width > 0) area = intRect(dip); } catch (e) { /* use game rect */ }
      let gameDisplay = null;
      try { gameDisplay = this.d.screen.getDisplayMatching(area || intRect(r)); } catch (e) { /* unavailable */ }
      if (!target || (gameDisplay && String(gameDisplay.id) === String(target.id))) return area || intRect(r);
    }
    if (target) return intRect(target.bounds);
    const b = this.d.screen.getPrimaryDisplay().bounds;
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  }
  _layout() {
    const svc = this.d.getService(), l = (svc && svc.cfg().TeleStrip) || {};
    return { x: typeof l.x === 'number' ? l.x : NaN, y: typeof l.y === 'number' ? l.y : NaN, scale: l.scale > 0.2 && l.scale < 3.5 ? l.scale : 1 };
  }
  _geometry(layout) {
    const a = this._area(), s = clamp(a.height / 1080 * layout.scale, 0.3, 4);
    const w = Math.round(W * s), h = Math.round(H * s);
    let x = Number.isNaN(layout.x) ? a.x + Math.round(a.width * 0.02) : a.x + Math.round(layout.x * a.width);
    let y = Number.isNaN(layout.y) ? a.y + Math.round(a.height * 0.8) : a.y + Math.round(layout.y * a.height);
    const disp = this.d.screen.getDisplayNearestPoint({ x: a.x + 10, y: a.y + 10 }).bounds;
    x = Math.max(disp.x - w + 40, Math.min(disp.x + disp.width - 40, x));
    y = Math.max(disp.y, Math.min(disp.y + disp.height - 40, y));
    return { x, y, width: w, height: h };
  }
  _open(edit) {
    if (this.win && !this.win.isDestroyed()) return;
    const g = this._geometry(edit ? this.edit : this._layout());
    this.ready = false;
    const win = new this.d.BrowserWindow({
      x: g.x, y: g.y, width: g.width, height: g.height, transparent: true, frame: false, alwaysOnTop: true, skipTaskbar: true,
      resizable: false, focusable: !!edit, show: false, hasShadow: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: false, preload: path.join(__dirname, 'preload.js'), webSecurity: false, backgroundThrottling: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    if (!edit) win.setIgnoreMouseEvents(true);
    win.loadFile(path.join(__dirname, 'telestrip.html'), edit ? { query: { edit: '1' } } : undefined);
    win.once('ready-to-show', () => { if (!win.isDestroyed()) edit ? win.show() : win.showInactive(); });
    win.on('closed', () => { if (this.win === win) { this.win = null; this.ready = false; if (this.placing) { this.placing = false; this.edit = null; } } });
    this.win = win;
  }
  _close() { if (this.win && !this.win.isDestroyed()) this.win.close(); this.win = null; this.ready = false; }
  _send(data) { if (this.win && !this.win.isDestroyed() && this.ready) this.win.webContents.send('telestrip:data', data); else this.pending = data; }
  _resize(edit) {
    if (!this.win || this.win.isDestroyed()) return;
    const cur = this.win.getBounds(), a = this._area();
    const s = clamp(a.height / 1080 * (edit ? this.edit.scale : this._layout().scale), 0.3, 4);
    this.win.setBounds({ x: cur.x, y: cur.y, width: Math.round(W * s), height: Math.round(H * s) });
  }
  _tick() {
    if (this.placing) return;
    const svc = this.d.getService(), c = svc ? svc.cfg() : null;
    const want = !!(svc && c.enabled && c.ShowTeleStrip && svc.attached);
    if (!want) { if (this.win) this._close(); return; }
    if (!this.win || this.win.isDestroyed()) this._open(false);
    // the game window looked up every 120 ms like the timing box (the data goes every 40 ms)
    const now = Date.now();
    if (now - (this.geoAt || 0) >= 120) {
      this.geoAt = now;
      const g = this._geometry(this._layout()), b = this.win.getBounds();
      if (Math.abs(b.x - g.x) > 1 || Math.abs(b.y - g.y) > 1 || b.width !== g.width || b.height !== g.height) { try { this.win.setBounds(intRect(g)); } catch (e) { /* never take the app down */ } }
    }
    this._send(svc.teleStripData() || { Have: false, Recent: [], SteerRatio: 14 });
  }
  place() {
    if (this.placing) { if (this.win && !this.win.isDestroyed()) this.win.focus(); return; }
    this._close();
    this.placing = true; this.edit = this._layout();
    this._open(true);
    const svc = this.d.getService(), live = svc && svc.teleStripData();
    this._send(live && live.Have ? live : sampleStrip());
  }
  _finishPlacing(save) {
    if (!this.placing) return;
    if (save && this.win && !this.win.isDestroyed()) {
      const a = this._area(), b = this.win.getBounds();
      this.d.saveLayout({ x: (b.x - a.x) / a.width, y: (b.y - a.y) / a.height, scale: this.edit.scale });
      this.d.log && this.d.log(`[telemetry] strip placed, size ${Math.round(this.edit.scale * 100)}%`);
    }
    this.placing = false; this.edit = null;
    this._close();
  }
}

module.exports = { TeleStripWindow, sampleStrip, W, H };
