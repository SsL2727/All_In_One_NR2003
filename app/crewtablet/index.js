// NR2003 Crew Tablet (by MMCS), built in: a crew chief's tablet in your pit stall (practice, happy hour, testing), drawn by a ReShade add-on
// (NR2003CrewTablet.addon32, shipped in app/crewtablet/payload) that reads NR2003's own Papyrus telemetry.
//
// The same install its setup.exe does (read from the setup's resources and messages; the setup itself is never run):
//   - NR2003CrewTablet.addon32 and "NR2003CrewTablet README.md" next to NR2003.exe (or in ReShade's AddonPath inside the game folder);
//   - NR2003CrewTablet.ini (the settings) only when there is none: your own settings are kept;
//   - core.ini [Replay]: record_telem=1, record_telem_sample=63, record_telem_state_a=1023 (every bit Dynamic Rubber wants stays on),
//     with core.ini copied to core.ini.before-crew-tablet first (once, so the copy is always the game's own);
//   - it needs ReShade 6 (32-bit, with add-on support), as Dynamic Rubber does; without it the tablet just doesn't load.
// On / off renames the add-on (.addon32 / .disabled), as Dynamic Rubber does. Uninstall removes the add-on, its read me and settings;
// core.ini's three telemetry values go back to what the backup had, unless Dynamic Rubber is installed (it needs the telemetry).
'use strict';
const fs = require('fs');
const path = require('path');
const { Ini, isX86Dll, verString, fileVersion } = require('../rubber');

const ADDON = 'NR2003CrewTablet.addon32';
const DISABLED = 'NR2003CrewTablet.disabled';
const SETTINGS = 'NR2003CrewTablet.ini';
const README = 'NR2003CrewTablet README.md';
const CORE_BACKUP = 'core.ini.before-crew-tablet';
const RUBBER = ['NR2003BodyRubber.addon32', 'NR2003BodyRubber.disabled'];
const TELEMETRY = { record_telem: '1', record_telem_sample: '63', record_telem_state_a: '1023' };
const SECTION = 'Crew Tablet';
// the settings the page edits: { key: [type, min, max] }; any other line in the file stays as it is
const KEYS = {
  Enabled: ['bool'], Practice: ['bool'], Testing: ['bool'],
  Size: ['num', 0.35, 0.8], TeamColor: ['hex'], ToggleKey: ['int', 0, 254], Fov: ['num', 20, 120], CursorSpeed: ['num', 0.1, 5],
};

const readIf = (p) => { try { return fs.readFileSync(p); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; } };

class CrewTabletService {
  // opts: { getConfig, appDir, log, gameRunning() -> bool }
  constructor(opts) { this.opts = opts; }
  log(m) { if (this.opts.log) this.opts.log('[crewtablet] ' + m); }
  payload(name) { return path.join(this.opts.appDir, 'crewtablet', 'payload', name); }
  gameDir() { const e = (this.opts.getConfig() || {}).nr2003_exe || ''; return e ? path.resolve(path.dirname(e)) : ''; }
  running() { try { return !!(this.opts.gameRunning && this.opts.gameRunning()); } catch (e) { return false; } }

  // where ReShade loads add-ons from (ReShade.ini [INSTALL] BasePath / [ADDON] AddonPath), kept inside the game folder
  addonDir(root) {
    const ini = new Ini(readIf(path.join(root, 'ReShade.ini')), 'utf8');
    let base = path.resolve(root, ini.get('INSTALL', 'BasePath') || '.');
    if (!this._inside(root, base) || !fs.existsSync(base)) base = root;
    const ini2 = base === root ? ini : new Ini(readIf(path.join(base, 'ReShade.ini')), 'utf8');
    const dir = path.resolve(base, ini2.get('ADDON', 'AddonPath') || '.');
    return this._inside(root, dir) ? dir : root;
  }
  _inside(root, p) { const a = path.resolve(p).toLowerCase(), r = path.resolve(root).toLowerCase(); return a === r || a.startsWith(r + path.sep); }

  // ReShade in the game folder: which DLL and its version ('' = none found)
  reshade(root) {
    for (const dll of ['d3d9.dll', 'dxgi.dll', 'd3d8.dll', 'opengl32.dll']) {
      const b = readIf(path.join(root, dll));
      if (b && isX86Dll(b) && verString(b, 'ProductName') === 'ReShade') return dll + ' (ReShade ' + (fileVersion(b) || []).slice(0, 3).join('.') + ')';
    }
    return fs.existsSync(path.join(root, 'ReShade.ini')) ? 'ReShade.ini only (no ReShade DLL found)' : '';
  }

  status() {
    const root = this.gameDir();
    const out = { ok: false, error: '', root, running: false, reshade: '', installed: false, enabled: false, current: false, addonPath: '', settings: false, telemetry: null, coreBackup: false, rubber: false };
    if (!root) { out.error = 'Choose NR2003 on the main page first.'; return out; }
    if (!fs.existsSync(path.join(root, 'NR2003.exe'))) { out.error = 'There is no NR2003.exe in ' + root; return out; }
    out.running = this.running();
    out.reshade = this.reshade(root);
    const dir = this.addonDir(root);
    const on = readIf(path.join(dir, ADDON)), off = readIf(path.join(dir, DISABLED)), mine = readIf(this.payload(ADDON));
    out.addonPath = path.join(dir, ADDON);
    out.installed = !!(on || off); out.enabled = !!on; out.current = !!(mine && (on || off) && (on || off).equals(mine));
    out.settings = fs.existsSync(path.join(root, SETTINGS));
    out.coreBackup = fs.existsSync(path.join(root, CORE_BACKUP));
    out.rubber = RUBBER.some(n => fs.existsSync(path.join(dir, n)) || fs.existsSync(path.join(root, n)));
    const core = readIf(path.join(root, 'core.ini'));
    if (core) {
      const ci = new Ini(core, 'latin1');
      const st = parseInt(ci.get('Replay', 'record_telem_state_a'), 10) || 0;
      out.telemetry = { on: ci.get('Replay', 'record_telem') === '1' && (st & 1023) === 1023 && ci.get('Replay', 'record_telem_sample') !== '', record_telem: ci.get('Replay', 'record_telem'), sample: ci.get('Replay', 'record_telem_sample'), state_a: st };
    }
    out.ok = true;
    return out;
  }

  install() {
    const s = this.status();
    if (!s.ok) return { ok: false, message: s.error };
    if (s.running) return { ok: false, message: 'Close NR2003, then install.' };
    const root = s.root, dir = path.dirname(s.addonPath), notes = [];
    const corePath = path.join(root, 'core.ini'), core = readIf(corePath);
    if (!core) return { ok: false, message: "core.ini wasn't found. Start NR2003 once, then install, so the tablet can read the game's telemetry." };
    try {
      // the add-on: an install that is switched off stays off (its .disabled copy is updated)
      const target = s.installed && !s.enabled ? path.join(dir, DISABLED) : path.join(dir, ADDON);
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(this.payload(ADDON), target);
      fs.copyFileSync(this.payload(README), path.join(root, README));
      if (!fs.existsSync(path.join(root, SETTINGS))) { fs.copyFileSync(this.payload(SETTINGS), path.join(root, SETTINGS)); notes.push('Added the tablet settings (' + SETTINGS + ').'); }
      else notes.push('Kept your tablet settings (' + SETTINGS + ').');
      // telemetry
      const ci = new Ini(core, 'latin1');
      const st = parseInt(ci.get('Replay', 'record_telem_state_a'), 10) || 0;
      ci.set('Replay', 'record_telem', TELEMETRY.record_telem);
      ci.set('Replay', 'record_telem_sample', TELEMETRY.record_telem_sample);
      ci.set('Replay', 'record_telem_state_a', String(st | 1023));
      const next = ci.bytes();
      if (next.equals(core)) notes.push('Game telemetry was already on (core.ini unchanged).');
      else {
        if (!fs.existsSync(path.join(root, CORE_BACKUP))) fs.copyFileSync(corePath, path.join(root, CORE_BACKUP));
        fs.writeFileSync(corePath, next);
        notes.push('Turned on game telemetry in core.ini (backup: ' + CORE_BACKUP + ').');
      }
    } catch (e) { return { ok: false, message: e.message }; }
    if (!s.reshade || /only/.test(s.reshade)) notes.push("ReShade wasn't found: the tablet only loads once ReShade 6 (32-bit, with add-on support) is set up for NR2003 (Dynamic Rubber's Install does that).");
    this.log('installed in ' + dir);
    return { ok: true, message: 'Installed. ' + notes.join(' ') };
  }

  setEnabled(on) {
    const s = this.status();
    if (!s.ok) return { ok: false, message: s.error };
    if (s.running) return { ok: false, message: 'Close NR2003 first.' };
    if (!s.installed) return { ok: false, message: 'Install the Crew Tablet first.' };
    const a = s.addonPath, d = path.join(path.dirname(a), DISABLED);
    try {
      if (on && !fs.existsSync(a)) fs.renameSync(d, a);
      if (!on && fs.existsSync(a)) { fs.rmSync(d, { force: true }); fs.renameSync(a, d); }
    } catch (e) { return { ok: false, message: e.message }; }
    this.log(on ? 'switched on' : 'switched off');
    return { ok: true, message: on ? 'The Crew Tablet is on.' : 'The Crew Tablet is off (the add-on is renamed to ' + DISABLED + ').' };
  }

  uninstall() {
    const s = this.status();
    if (!s.ok) return { ok: false, message: s.error };
    if (s.running) return { ok: false, message: 'Close NR2003 first.' };
    if (!s.installed && !s.settings) return { ok: false, message: "The Crew Tablet isn't installed in this folder." };
    const root = s.root, dir = path.dirname(s.addonPath), notes = [];
    try {
      for (const f of [path.join(dir, ADDON), path.join(dir, DISABLED), path.join(root, README), path.join(root, SETTINGS)]) fs.rmSync(f, { force: true });
      const bak = readIf(path.join(root, CORE_BACKUP)), corePath = path.join(root, 'core.ini'), core = readIf(corePath);
      if (bak && core && !s.rubber) {
        // only the telemetry values go back: game settings changed since the install stay
        const was = new Ini(bak, 'latin1'), cur = new Ini(core, 'latin1');
        for (const k of Object.keys(TELEMETRY)) {
          if (was._key(was._sec('Replay'), k) >= 0) cur.set('Replay', k, was.get('Replay', k));
          else { const i = cur._key(cur._sec('Replay'), k); if (i >= 0) cur.lines.splice(i, 1); }      // a line the install added goes again
        }
        fs.writeFileSync(corePath, cur.bytes());
        fs.rmSync(path.join(root, CORE_BACKUP), { force: true });
        notes.push("core.ini's telemetry is back to what it was before the tablet.");
      } else if (s.rubber) notes.push('core.ini was left as it is: Dynamic Rubber uses the same telemetry.');
      else notes.push('core.ini was left as it is: the telemetry lines are harmless.');
    } catch (e) { return { ok: false, message: e.message }; }
    this.log('removed');
    return { ok: true, message: 'The Crew Tablet has been removed. ' + notes.join(' ') };
  }

  getSettings() {
    const root = this.gameDir();
    const file = root && readIf(path.join(root, SETTINGS));
    const ini = new Ini(file || readIf(this.payload(SETTINGS)), 'latin1');
    const out = {};
    for (const k of Object.keys(KEYS)) out[k] = ini.get(SECTION, k);
    return { ok: true, exists: !!file, settings: out };
  }

  // obj: { Size, TeamColor, ... } -> written into NR2003CrewTablet.ini (made from the default when there is none)
  setSettings(obj) {
    const root = this.gameDir();
    if (!root || !fs.existsSync(path.join(root, 'NR2003.exe'))) return { ok: false, message: 'Choose NR2003 on the main page first.' };
    if (this.running()) return { ok: false, message: 'Close NR2003 before changing the tablet settings (it reads them when it starts).' };
    const file = path.join(root, SETTINGS);
    const ini = new Ini(readIf(file) || readIf(this.payload(SETTINGS)), 'latin1');
    const bad = [];
    for (const [k, v] of Object.entries(obj || {})) {
      const t = KEYS[k];
      if (!t) continue;
      let val = String(v == null ? '' : v).trim();
      if (t[0] === 'bool') val = val === '1' || val === 'true' ? '1' : '0';
      else if (t[0] === 'hex') { val = val.replace(/^#/, '').toUpperCase(); if (!/^[0-9A-F]{6}$/.test(val)) { bad.push(k + ' (a colour like 1D3C8F)'); continue; } }
      else { const n = Number(val); if (!Number.isFinite(n) || n < t[1] || n > t[2] || (t[0] === 'int' && !Number.isInteger(n))) { bad.push(`${k} (${t[1]} - ${t[2]})`); continue; } val = String(n); }
      ini.set(SECTION, k, val);
    }
    if (bad.length) return { ok: false, message: 'Not saved, check: ' + bad.join(', ') };
    try { fs.writeFileSync(file, ini.bytes()); } catch (e) { return { ok: false, message: e.message }; }
    return { ok: true, message: 'Saved to ' + SETTINGS + '. NR2003 reads it when it starts.' };
  }

  registerIpc({ ipcMain }) {
    ipcMain.handle('crewtablet:status', () => this.status());
    ipcMain.handle('crewtablet:install', () => this.install());
    ipcMain.handle('crewtablet:enable', (e, on) => this.setEnabled(!!on));
    ipcMain.handle('crewtablet:uninstall', () => this.uninstall());
    ipcMain.handle('crewtablet:get-settings', () => this.getSettings());
    ipcMain.handle('crewtablet:set-settings', (e, obj) => this.setSettings(obj));
  }
}

module.exports = { CrewTabletService, ADDON, DISABLED, SETTINGS, README, CORE_BACKUP, TELEMETRY, KEYS };
