'use strict';
// Pit & Keys: Samuli Takala's NRAssistant 0.9.3 built into All In One NR2003.
//  - Keys (pitassist/logic.js, run by pitassist/hookworker.js on its own thread while NR2003 runs and is in front):
//    F11 / F12 Pit Service Control page flipping, button saving remaps, Ctrl + numpad minus x5 closes NR2003.
//  - Launch settings, written to NR2003's own ini files just before AIO starts the game (so they work with every way AIO starts it:
//    plain, NR2003 Background or RaceLab's injector):
//      player     app.ini [Player] lastPlayer                         (NRAssistant's -ko"10:Player:lastPlayer")
//      steering   player.ini [Control Options] steer_ratio            (NRAssistant's "low speed steering ratio override";
//                                                                     in N4 / N2002 it lived in core.ini [Hack], in NR2003 it is per player)
//      roof flaps player.ini [Aerodynamics] employRoofFlaps = 0       (next race only, like NRAssistant: never saved, put back after the game closes)
//  - Time log: every NR2003 session's start, end and length (like NRAssistant_log.txt) and the total.
// Left out: the 16-bit desktop switch (Windows 10 / 11 no longer run the desktop in 16-bit colour) and N4 / N2002 support.
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');

const DEFAULTS = {
  keys: { flip: false, pages: [1, 2, 3, 4, 5, 6, 7, 8, 9], saving: false, kill: false },
  player: '',            // '' = leave NR2003's own choice
  steerRatio: 'leave',   // 'leave' | 'on' | 'off'
  timeLog: { on: true, skipShort: false, minSeconds: 60 },
};

// ── tiny ini helpers (NR2003's inis: `key=value<spaces>\t; comment`, LF or CRLF) ──────────────────────────────────────
function readText(file) { return fs.readFileSync(file, 'latin1'); }
function iniGet(text, section, key) {
  let inSec = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const m = line.match(/^\[\s*(.*?)\s*\]$/);
    if (m) { inSec = m[1].toLowerCase() === section.toLowerCase(); continue; }
    if (!inSec) continue;
    const k = line.match(/^([^=;]+?)\s*=\s*([^\t;]*?)\s*(?:[\t;].*)?$/);
    if (k && k[1].toLowerCase() === key.toLowerCase()) return k[2];
  }
  return null;
}
function iniSet(text, section, key, value) {
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  let sec = -1, end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].trim().match(/^\[\s*(.*?)\s*\]$/);
    if (!m) continue;
    if (sec >= 0) { end = i; break; }
    if (m[1].toLowerCase() === section.toLowerCase()) sec = i;
  }
  if (sec < 0) {
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push('', `[${section}]`, `${key}=${value}`, '');
    return lines.join(nl);
  }
  for (let i = sec + 1; i < end; i++) {
    const m = lines[i].match(/^(\s*)([^=;]+?)(\s*=)(.*)$/);
    if (m && m[2].trim().toLowerCase() === key.toLowerCase()) {
      // value, then the padding and "\t; comment" NR2003 writes after it: keep the tab and the comment column where they were
      const t = m[4].match(/^(.*?)( *)(\t.*| ;.*|;.*)?$/);
      const oldVal = t[1], pad = t[2], tail = t[3] || '';
      lines[i] = m[1] + m[2] + m[3] + (tail ? String(value).padEnd(oldVal.length + pad.length) + tail : String(value));
      return lines.join(nl);
    }
  }
  let at = end; while (at > sec + 1 && lines[at - 1].trim() === '') at--;
  lines.splice(at, 0, `${key}=${value}`);
  return lines.join(nl);
}
function writeIni(file, section, key, value) {
  const before = readText(file);
  const after = iniSet(before, section, key, value);
  if (after !== before) fs.writeFileSync(file, after, 'latin1');
  return iniGet(before, section, key);
}

function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
function stamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

class PitAssist {
  // opts: { getConfig, saveConfig, userData, nrDir(), gameNames(), isRunning(), terminateGame(), log(msg), notify(state) }
  constructor(opts) {
    this.o = opts;
    this.worker = null; this.workerState = 'off'; this.workerError = '';
    this.roofFlapsNext = false;        // "Disable roof flaps" for the next race only (not saved, like NRAssistant)
    this.session = null;               // { start: Date } while NR2003 runs
    this.lastSession = null;
    this.page = 0;
    this.lastTerminate = 0;
    this.timer = null;
    this.restoreFile = path.join(opts.userData, 'pitassist-roofflaps.json');
    this.timeFile = path.join(opts.userData, 'nr2003-time.json');
    this.logFile = path.join(opts.userData, 'NR2003_time_log.txt');
  }

  cfg() {
    const c = this.o.getConfig();
    const s = c.pitAssist || {};
    return {
      keys: Object.assign({}, DEFAULTS.keys, s.keys || {}),
      player: typeof s.player === 'string' ? s.player : DEFAULTS.player,
      steerRatio: ['leave', 'on', 'off'].includes(s.steerRatio) ? s.steerRatio : DEFAULTS.steerRatio,
      timeLog: Object.assign({}, DEFAULTS.timeLog, s.timeLog || {}),
    };
  }

  set(patch) {
    const c = this.o.getConfig();
    const cur = this.cfg();
    const next = {
      keys: Object.assign({}, cur.keys, (patch && patch.keys) || {}),
      player: patch && typeof patch.player === 'string' ? patch.player : cur.player,
      steerRatio: patch && ['leave', 'on', 'off'].includes(patch.steerRatio) ? patch.steerRatio : cur.steerRatio,
      timeLog: Object.assign({}, cur.timeLog, (patch && patch.timeLog) || {}),
    };
    next.keys.pages = (Array.isArray(next.keys.pages) ? next.keys.pages : []).map(Number).filter((n) => n >= 1 && n <= 9).sort((a, b) => a - b).filter((n, i, a) => a.indexOf(n) === i);
    next.keys.flip = !!next.keys.flip; next.keys.saving = !!next.keys.saving; next.keys.kill = !!next.keys.kill;
    next.timeLog.on = !!next.timeLog.on; next.timeLog.skipShort = !!next.timeLog.skipShort;
    next.timeLog.minSeconds = Math.max(0, Math.min(3600, Math.round(Number(next.timeLog.minSeconds) || 0)));
    c.pitAssist = next;
    this.o.saveConfig();
    if (patch && typeof patch.roofFlapsNext === 'boolean') this.roofFlapsNext = patch.roofFlapsNext;
    this._syncWorker();
    return this.state();
  }

  keysWanted() { const k = this.cfg().keys; return !!((k.flip && k.pages.length) || k.saving || k.kill); }

  // ── players ──
  players() {
    const dir = this.o.nrDir();
    const out = { list: [], last: '' };
    if (!dir) return out;
    try {
      for (const d of fs.readdirSync(path.join(dir, 'players'), { withFileTypes: true })) {
        if (!d.isDirectory()) continue;
        const ini = path.join(dir, 'players', d.name, 'player.ini');
        if (!fs.existsSync(ini)) continue;
        let first = '', last = '';
        try { const t = readText(ini); first = iniGet(t, 'Personal Information', 'firstName') || ''; last = iniGet(t, 'Personal Information', 'lastName') || ''; } catch (e) { /* unreadable */ }
        out.list.push({ dir: d.name, name: (first + ' ' + last).trim() || d.name.replace(/__/g, ' ') });
      }
    } catch (e) { /* no players folder */ }
    try { out.last = iniGet(readText(path.join(dir, 'app.ini')), 'Player', 'lastPlayer') || ''; } catch (e) { /* no app.ini */ }
    return out;
  }

  _playerIni(dirName) { const d = this.o.nrDir(); return d && dirName ? path.join(d, 'players', dirName, 'player.ini') : ''; }

  // ── launch ──
  // Called by main just before it starts NR2003 (the game is not running yet). Returns notes for the launch log.
  beforeLaunch() {
    const notes = [];
    const dir = this.o.nrDir();
    if (!dir) return notes;
    this.restoreRoofFlaps();   // a value left from a race the app did not see end
    const c = this.cfg();
    const appIni = path.join(dir, 'app.ini');
    let player = '';
    try { player = iniGet(readText(appIni), 'Player', 'lastPlayer') || ''; } catch (e) { /* no app.ini */ }
    if (c.player && c.player !== player) {
      if (fs.existsSync(this._playerIni(c.player))) {
        try { writeIni(appIni, 'Player', 'lastPlayer', c.player); player = c.player; notes.push('player ' + c.player); }
        catch (e) { notes.push('could not set the player: ' + e.message); }
      } else notes.push('player ' + c.player + ' not found, NR2003 keeps ' + (player || 'its own choice'));
    }
    const ini = this._playerIni(player);
    if (ini && fs.existsSync(ini)) {
      if (c.steerRatio !== 'leave') {
        try { writeIni(ini, 'Control Options', 'steer_ratio', c.steerRatio === 'on' ? '1' : '0'); notes.push('low speed steering ratio override ' + c.steerRatio); }
        catch (e) { notes.push('could not set the steering ratio: ' + e.message); }
      }
      if (this.roofFlapsNext) {
        try {
          const prev = writeIni(ini, 'Aerodynamics', 'employRoofFlaps', '0');
          fs.writeFileSync(this.restoreFile, JSON.stringify({ file: ini, prev: prev == null ? '1' : prev }));
          notes.push('roof flaps off for this race');
        } catch (e) { notes.push('could not turn the roof flaps off: ' + e.message); }
        this.roofFlapsNext = false;
      }
    }
    if (notes.length) this.o.log('[pit & keys] before launch: ' + notes.join('; '));
    return notes;
  }

  // put roof flaps back once NR2003 has closed (it writes player.ini when it exits, so this has to come after that)
  restoreRoofFlaps() {
    let r = null;
    try { r = JSON.parse(fs.readFileSync(this.restoreFile, 'utf8')); } catch (e) { return false; }
    if (this.o.isRunning()) return false;
    try {
      if (r && r.file && fs.existsSync(r.file)) writeIni(r.file, 'Aerodynamics', 'employRoofFlaps', String(r.prev == null ? '1' : r.prev));
      fs.unlinkSync(this.restoreFile);
      this.o.log('[pit & keys] roof flaps put back on');
      return true;
    } catch (e) { this.o.log('[pit & keys] could not put the roof flaps back: ' + e.message); return false; }
  }

  // ── running / not running ──
  start() {
    if (this.timer) return;
    this.restoreRoofFlaps();
    this.timer = setInterval(() => this._poll(), 2000);
    this._poll();
  }
  stop() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.session) this._endSession();
    this._stopWorker();
  }

  _poll() {
    const running = !!this.o.isRunning();
    if (running && !this.session) { this.session = { start: new Date() }; this._notify(); }
    else if (!running && this.session) { this._endSession(); setTimeout(() => this.restoreRoofFlaps(), 3000); }
    this._syncWorker();
  }

  _syncWorker() {
    const want = !!this.session && this.keysWanted();
    if (want && !this.worker) this._startWorker();
    else if (!want && this.worker) this._stopWorker();
    else if (this.worker) this._sendConfig();
  }

  _sendConfig() {
    if (!this.worker) return;
    const k = this.cfg().keys;
    try { this.worker.postMessage({ type: 'config', cfg: { flip: k.flip, pages: k.pages, saving: k.saving, kill: k.kill }, names: this.o.gameNames() }); } catch (e) { /* closing */ }
  }

  _startWorker() {
    try {
      const w = new Worker(path.join(__dirname, 'hookworker.js'));
      this.worker = w; this.workerState = 'starting'; this.workerError = '';
      w.on('message', (m) => {
        if (!m) return;
        if (m.type === 'ready') { this.workerState = 'on'; this._notify(); }
        else if (m.type === 'error') { this.workerError = m.message; this.o.log('[pit & keys] ' + m.message); }
        else if (m.type === 'event') this._onEvent(m.name);
      });
      w.on('error', (e) => { this.workerError = e.message; this.o.log('[pit & keys] key hook stopped: ' + e.message); });
      w.on('exit', () => { if (this.worker === w) { this.worker = null; this.workerState = 'off'; this._notify(); } });
      this._sendConfig();
    } catch (e) { this.worker = null; this.workerState = 'off'; this.workerError = e.message; this.o.log('[pit & keys] could not start the key hook: ' + e.message); }
  }

  _stopWorker() {
    const w = this.worker; if (!w) return;
    this.worker = null; this.workerState = 'off';
    try { w.postMessage({ type: 'stop' }); } catch (e) { /* gone */ }
    setTimeout(() => { try { w.terminate(); } catch (e) { /* gone */ } }, 1500);
    this._notify();
  }

  _onEvent(name) {
    if (name === 'terminate') {
      const now = Date.now();
      if (now - this.lastTerminate < 5000) return;
      this.lastTerminate = now;
      this.o.log('[pit & keys] Ctrl + numpad minus x5: closing NR2003');
      try { this.o.terminateGame(); } catch (e) { this.o.log('[pit & keys] could not close NR2003: ' + e.message); }
    } else if (/^page:\d$/.test(name)) { this.page = Number(name.slice(5)); this._notify(); }
  }

  // ── time log ──
  _times() { try { const t = JSON.parse(fs.readFileSync(this.timeFile, 'utf8')); return { total: Number(t.total) || 0, sessions: Number(t.sessions) || 0, since: t.since || '' }; } catch (e) { return { total: 0, sessions: 0, since: '' }; } }

  _endSession() {
    const s = this.session; this.session = null;
    if (!s) return;
    const end = new Date(), sec = (end - s.start) / 1000;
    this.lastSession = { start: s.start.toISOString(), seconds: Math.round(sec) };
    const tl = this.cfg().timeLog;
    if (tl.on && !(tl.skipShort && sec < tl.minSeconds)) {
      const t = this._times();
      t.total += Math.round(sec); t.sessions += 1; if (!t.since) t.since = s.start.toISOString();
      try {
        fs.writeFileSync(this.timeFile, JSON.stringify(t));
        fs.appendFileSync(this.logFile, `${stamp(s.start)} - ${stamp(end)}   Session length: ${fmtDuration(sec)}\r\n`);
      } catch (e) { this.o.log('[pit & keys] could not write the time log: ' + e.message); }
    }
    this._notify();
  }

  resetTimes(emptyLog) {
    try { fs.unlinkSync(this.timeFile); } catch (e) { /* none */ }
    if (emptyLog) { try { fs.writeFileSync(this.logFile, ''); } catch (e) { /* none */ } }
    return this.state();
  }

  recentLog(n) {
    try { return readText(this.logFile).split(/\r?\n/).filter(Boolean).slice(-(n || 15)).reverse(); } catch (e) { return []; }
  }

  // AIO hotkeys that use a key Pit & Keys takes over while NR2003 is in front (they would stop reaching AIO)
  hotkeyClashes() {
    const k = this.cfg().keys, taken = [];
    if (k.flip && k.pages.length) taken.push('F11', 'F12');
    if (k.saving) taken.push('Home', 'End', 'Insert', 'Delete');
    if (!taken.length || typeof this.o.hotkeys !== 'function') return [];
    const out = [];
    for (const [name, accel] of this.o.hotkeys()) {
      if (!accel) continue;
      const parts = String(accel).split('+').map((x) => x.trim().toLowerCase());
      const hit = taken.find((t) => parts.includes(t.toLowerCase()));
      if (hit) out.push(`${name} (${accel}) uses ${hit}`);
    }
    return out;
  }

  state() {
    const t = this._times();
    return {
      clashes: this.hotkeyClashes(),
      cfg: this.cfg(), players: this.players(), roofFlapsNext: this.roofFlapsNext, roofFlapsPending: fs.existsSync(this.restoreFile),
      running: !!this.session, sessionSeconds: this.session ? Math.round((Date.now() - this.session.start) / 1000) : 0,
      lastSession: this.lastSession, total: t.total, sessions: t.sessions, since: t.since, logFile: this.logFile, log: this.recentLog(12),
      keys: { wanted: this.keysWanted(), state: this.workerState, error: this.workerError, page: this.page },
      nrDir: this.o.nrDir() || '',
    };
  }

  _notify() { try { this.o.notify && this.o.notify(this.state()); } catch (e) { /* window closed */ } }

  registerIpc({ ipcMain, shell }) {
    ipcMain.handle('pitassist:state', () => this.state());
    ipcMain.handle('pitassist:set', (e, patch) => this.set(patch || {}));
    ipcMain.handle('pitassist:reset-times', (e, emptyLog) => this.resetTimes(!!emptyLog));
    ipcMain.handle('pitassist:open-log', async () => {
      try { if (!fs.existsSync(this.logFile)) fs.writeFileSync(this.logFile, ''); const err = await shell.openPath(this.logFile); return { ok: !err, message: err }; }
      catch (e) { return { ok: false, message: e.message }; }
    });
  }
}

module.exports = { PitAssist, DEFAULTS, iniGet, iniSet, fmtDuration };
