'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const HEAT_RATES = [1, 2, 3, 4, 5];
const COOL_RATES = [1, 2, 3, 4, 5];
const SPEED_LOSS_RATIOS = [1, 5, 10, 15, 20, 25, 30];

function parseInspection(text) {
  const line = String(text || '').split(/\r?\n/).map(s => s.trim()).find(s => /^(Installed:|Compatible game\. Defaults:)/.test(s));
  const m = line && line.match(/^(Installed:|Compatible game\. Defaults:)\s*Heating\s+(\d+)x,\s*cooling\s+(\d+)x,\s*speed loss\s+(\d+)x$/i);
  if (!m) throw new Error('The patcher returned an unreadable inspection result.');
  return {
    ok: true,
    compatible: true,
    installed: m[1].toLowerCase().startsWith('installed'),
    settings: { heating: Number(m[2]), cooling: Number(m[3]), speedLossRatio: Number(m[4]) },
  };
}

class DynamicTrackService {
  constructor(opts) {
    this.opts = opts || {};
    this.inspectCache = new Map();
    this.busy = '';
    this.injectingPid = 0;
    this.injectedPid = 0;
    this.lastInjection = null;
  }

  cfg() {
    const c = this.opts.getConfig();
    if (!c.dynamicTrack || typeof c.dynamicTrack !== 'object') c.dynamicTrack = {};
    const d = c.dynamicTrack;
    if (typeof d.enabled !== 'boolean') d.enabled = false;
    if (typeof d.sourceExe !== 'string') d.sourceExe = '';
    if (typeof d.patchedExe !== 'string') d.patchedExe = '';
    if (typeof d.restoredExe !== 'string') d.restoredExe = '';
    if (typeof d.launchExe !== 'string') d.launchExe = '';
    if (typeof d.pendingSettings !== 'boolean') d.pendingSettings = false;
    if (typeof d.liveRaceLab !== 'boolean') d.liveRaceLab = false;
    if (!HEAT_RATES.includes(Number(d.heating))) d.heating = 2;
    if (!COOL_RATES.includes(Number(d.cooling))) d.cooling = 1;
    if (!SPEED_LOSS_RATIOS.includes(Number(d.speedLossRatio))) d.speedLossRatio = 15;
    return d;
  }

  log(message) {
    try { if (this.opts.log) this.opts.log('[dynamic track] ' + message); } catch (_) { /* optional log */ }
  }

  helperPath() { return this.opts.helperPath || ''; }
  raceLabActive() { try { return !!(this.opts.raceLabActive && this.opts.raceLabActive()); } catch (_) { return false; } }
  defaultExe() { try { return String(this.opts.defaultExe ? this.opts.defaultExe() : '') || ''; } catch (_) { return ''; } }
  gameExe() { try { return String((this.opts.gameExe ? this.opts.gameExe() : '') || this.defaultExe() || this.sourceExe()) || ''; } catch (_) { return ''; } }
  gameRunning() { try { return !!(this.opts.gameRunning && this.opts.gameRunning()); } catch (_) { return true; } }

  sourceExe() {
    const d = this.cfg();
    return d.sourceExe || this.defaultExe();
  }

  _run(args) {
    const helper = this.helperPath();
    if (!helper || !fs.existsSync(helper)) return Promise.reject(new Error('The bundled Dynamic Track patcher is missing. Rebuild or reinstall All In One NR2003.'));
    return new Promise((resolve, reject) => {
      execFile(helper, args, { windowsHide: true, timeout: 120000, maxBuffer: 1024 * 1024, encoding: 'utf8' }, (err, stdout, stderr) => {
        const out = String(stdout || '').trim();
        const errorText = String(stderr || '').trim();
        if (err) reject(new Error(errorText || out || err.message || 'The Dynamic Track patcher failed.'));
        else resolve(out || errorText);
      });
    });
  }

  async inspect(file) {
    const exe = String(file || '').trim();
    if (!exe || !fs.existsSync(exe)) return { ok: false, compatible: false, message: exe ? 'The selected executable was not found.' : 'Choose an NR2003 game executable.' };
    if (!fs.existsSync(this.helperPath())) return { ok: false, compatible: false, message: 'The bundled Dynamic Track patcher is missing.' };
    let st;
    try { st = fs.statSync(exe); } catch (e) { return { ok: false, compatible: false, message: e.message }; }
    const key = path.resolve(exe).toLowerCase() + '|' + st.size + '|' + st.mtimeMs;
    if (this.inspectCache.has(key)) return this.inspectCache.get(key);
    try {
      const result = parseInspection(await this._run(['--inspect', path.resolve(exe)]));
      result.path = path.resolve(exe);
      this.inspectCache.clear();
      this.inspectCache.set(key, result);
      return result;
    } catch (e) {
      const result = { ok: false, compatible: false, installed: false, message: String(e.message || e).split(/\r?\n/)[0] };
      this.inspectCache.clear();
      this.inspectCache.set(key, result);
      return result;
    }
  }

  async state() {
    const d = this.cfg();
    const raceLabActive = this.raceLabActive();
    const source = this.sourceExe();
    const sourceInspection = await this.inspect(source);
    const patchExists = !!(d.patchedExe && fs.existsSync(d.patchedExe));
    const restoreExists = !!(d.restoredExe && fs.existsSync(d.restoredExe));
    const launchExists = !!(d.launchExe && fs.existsSync(d.launchExe));
    const activeInspection = launchExists && d.launchExe !== source ? await this.inspect(d.launchExe) : sourceInspection;
    let settings = { heating: Number(d.heating), cooling: Number(d.cooling), speedLossRatio: Number(d.speedLossRatio) };
    if (!d.pendingSettings && activeInspection && activeInspection.ok && activeInspection.installed) settings = activeInspection.settings;
    else if (!d.pendingSettings && sourceInspection && sourceInspection.ok && sourceInspection.installed) settings = sourceInspection.settings;
    const game = this.gameExe();
    const diagnosticsFile = game ? path.join(path.dirname(game), 'DynamicTrackEntry.csv') : '';
    return {
      sourceExe: source,
      sourceInspection,
      activeExe: raceLabActive && d.enabled && d.liveRaceLab ? source : (launchExists ? d.launchExe : ''),
      activeInspection,
      enabled: !!d.enabled && (raceLabActive ? !!d.liveRaceLab : patchExists && launchExists && path.resolve(d.launchExe) === path.resolve(d.patchedExe)),
      patchedExe: patchExists ? d.patchedExe : '',
      restoredExe: restoreExists ? d.restoredExe : '',
      settings,
      helperAvailable: !!this.helperPath() && fs.existsSync(this.helperPath()),
      raceLabActive,
      injection: this.lastInjection,
      gameRunning: this.gameRunning(),
      diagnostics: !!diagnosticsFile && fs.existsSync(diagnosticsFile),
      busy: this.busy,
      gameExe: game,
      message: this.busy || '',
    };
  }

  async setSource(file) {
    const exe = path.resolve(String(file || ''));
    if (!fs.existsSync(exe) || path.extname(exe).toLowerCase() !== '.exe') return { ok: false, message: 'Choose an existing game .exe file.' };
    const d = this.cfg();
    d.sourceExe = exe;
    d.patchedExe = '';
    d.restoredExe = '';
    d.launchExe = '';
    d.enabled = false;
    d.liveRaceLab = false;
    d.pendingSettings = false;
    this.inspectCache.clear();
    const inspected = await this.inspect(exe);
    if (inspected.ok && inspected.installed) {
      d.heating = inspected.settings.heating; d.cooling = inspected.settings.cooling; d.speedLossRatio = inspected.settings.speedLossRatio;
    }
    this.opts.saveConfig();
    this.log('selected source executable ' + exe);
    return { ok: true, state: await this.state() };
  }

  setSettings(value) {
    const d = this.cfg(), p = value || {};
    const heating = Number(p.heating), cooling = Number(p.cooling), ratio = Number(p.speedLossRatio);
    if (!HEAT_RATES.includes(heating) || !COOL_RATES.includes(cooling) || !SPEED_LOSS_RATIOS.includes(ratio))
      return { ok: false, message: 'Choose one of the supported heat, cooling and speed-loss values.' };
    d.heating = heating; d.cooling = cooling; d.speedLossRatio = ratio;
    d.pendingSettings = true;
    this.opts.saveConfig();
    return { ok: true, message: this.raceLabActive() ? 'Settings saved for the next RaceLab session.' : 'Settings saved for the next patched copy.' };
  }

  setEnabled(on) {
    const d = this.cfg();
    if (on) {
      if (this.raceLabActive()) {
        if (this.gameRunning()) return Promise.resolve({ ok: false, message: 'Close NR2003 before enabling live Dynamic Track for the next RaceLab launch.' });
        return this.inspect(this.sourceExe()).then(check => {
          if (!check.ok || check.installed) return { ok: false, message: check.message || 'Choose the verified, unmodified RaceLab game EXE for live Dynamic Track.' };
          d.enabled = true; d.liveRaceLab = true; d.launchExe = '';
          this.opts.saveConfig();
          this.log('enabled the in-memory RaceLab integration; the verified RaceLab executable will be left unchanged');
          return this.state().then(state => ({ ok: true, state, message: 'Dynamic Track will attach after RaceLab injects SpinMod.' }));
        });
      }
      const exe = d.patchedExe && fs.existsSync(d.patchedExe) ? d.patchedExe : '';
      if (!exe) return Promise.resolve({ ok: false, message: 'Create a patched copy before enabling Dynamic Track.' });
      return this.inspect(exe).then(check => {
        if (!check.ok || !check.installed) return { ok: false, message: check.message || 'The saved Dynamic Track copy is not valid.' };
        d.enabled = true; d.liveRaceLab = false; d.launchExe = exe; this.opts.saveConfig();
        this.log('enabled for the next AIO launch: ' + exe);
        return this.state().then(state => ({ ok: true, state }));
      });
    }
    d.enabled = false;
    d.liveRaceLab = false;
    d.launchExe = d.restoredExe && fs.existsSync(d.restoredExe) ? d.restoredExe : '';
    this.opts.saveConfig();
    this.log('disabled for the next AIO launch');
    return this.state().then(state => ({ ok: true, state }));
  }

  suggestedOutput(restoring) {
    const d = this.cfg();
    const source = restoring && d.patchedExe && fs.existsSync(d.patchedExe) ? d.patchedExe : this.sourceExe();
    const base = (this.opts.gameRoot && this.opts.gameRoot()) || (source ? path.dirname(source) : '');
    if (!source || !base) return '';
    const root = path.join(base, 'Dynamic Track');
    let n = 1, folder = '';
    do {
      folder = path.join(root, 'Build ' + String(n).padStart(3, '0'));
      n++;
    } while (fs.existsSync(path.join(folder, path.basename(source))));
    try { fs.mkdirSync(folder, { recursive: true }); } catch (_) { return ''; }
    return path.join(folder, path.basename(source));
  }

  _outputCheck(input, output) {
    const src = path.resolve(String(input || ''));
    const dst = path.resolve(String(output || ''));
    if (!src || !dst || path.extname(dst).toLowerCase() !== '.exe') return 'Choose a destination ending in .exe.';
    if (src.toLowerCase() === dst.toLowerCase()) return 'Choose a new filename so the selected game file stays untouched.';
    if (fs.existsSync(dst)) return 'That output file already exists. Choose a new filename; existing game files are never overwritten.';
    const rlNames = this.opts.raceLabNames || [];
    if (rlNames.some(n => String(n).toLowerCase() === path.basename(src).toLowerCase()) &&
        path.basename(src).toLowerCase() !== path.basename(dst).toLowerCase())
      return 'This is a RaceLab game build. Keep its supplied filename (' + path.basename(src) + ') so RaceLab can still load it.';
    return '';
  }

  async patch(output, values) {
    if (this.busy) return { ok: false, message: 'A Dynamic Track operation is already running.' };
    if (this.raceLabActive()) return { ok: false, message: 'RaceLab uses an in-memory Dynamic Track integration. Use the Enable with RaceLab control instead of creating a modified game executable.' };
    if (this.gameRunning()) return { ok: false, message: 'Close NR2003 before saving a Dynamic Track executable.' };
    const source = this.sourceExe();
    const check = await this.inspect(source);
    if (!check.ok || !check.compatible) return { ok: false, message: check.message || 'The selected executable is not compatible.' };
    const settings = {
      heating: Number(values && values.heating),
      cooling: Number(values && values.cooling),
      speedLossRatio: Number(values && values.speedLossRatio),
    };
    if (!HEAT_RATES.includes(settings.heating) || !COOL_RATES.includes(settings.cooling) || !SPEED_LOSS_RATIOS.includes(settings.speedLossRatio))
      return { ok: false, message: 'Choose one of the supported heat, cooling and speed-loss values.' };
    const outputError = this._outputCheck(source, output);
    if (outputError) return { ok: false, message: outputError };
    this.busy = 'Building a patched game copy…';
    try {
      fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
      await this._run(['--patch', path.resolve(source), path.resolve(output), '--heat-rate', String(settings.heating), '--cool-rate', String(settings.cooling), '--speed-loss-ratio', String(settings.speedLossRatio)]);
      if (!fs.existsSync(output)) throw new Error('The patcher finished without creating the requested executable.');
      this.inspectCache.clear();
      const saved = await this.inspect(output);
      if (!saved.ok || !saved.installed || saved.settings.heating !== settings.heating || saved.settings.cooling !== settings.cooling || saved.settings.speedLossRatio !== settings.speedLossRatio)
        throw new Error(saved.message || 'The saved executable did not pass its Dynamic Track verification.');
      const d = this.cfg();
      d.sourceExe = path.resolve(source); d.patchedExe = path.resolve(output); d.restoredExe = '';
      d.launchExe = path.resolve(output); d.enabled = true; d.liveRaceLab = false;
      d.heating = settings.heating; d.cooling = settings.cooling; d.speedLossRatio = settings.speedLossRatio;
      d.pendingSettings = false;
      this.opts.saveConfig();
      this.log('saved and selected patched copy ' + output + ' (' + settings.heating + 'x heat, ' + settings.cooling + 'x cooling, ' + settings.speedLossRatio + 'x speed loss)');
      return { ok: true, message: 'Patched copy verified and selected for the next AIO launch.', state: await this.state() };
    } catch (e) {
      this.log('patch failed: ' + e.message);
      return { ok: false, message: String(e.message || e).split(/\r?\n/)[0] };
    } finally { this.busy = ''; }
  }

  async injectRaceLab(pid) {
    const d = this.cfg();
    const processId = Number(pid) || 0;
    if (!d.enabled || !d.liveRaceLab || !this.raceLabActive()) return { ok: false, message: 'Live RaceLab Dynamic Track is not enabled.' };
    if (!processId) return { ok: false, message: 'Could not identify the RaceLab game process.' };
    if (this.injectedPid === processId) return { ok: true, message: 'Dynamic Track is already attached to this RaceLab session.' };
    if (this.injectingPid === processId) return { ok: true, message: 'Dynamic Track is attaching to this RaceLab session.' };
    this.injectingPid = processId;
    this.busy = 'Attaching Dynamic Track to RaceLab…';
    const source = this.sourceExe();
    try {
      const args = ['--inject', path.resolve(source), String(processId), '--heat-rate', String(d.heating), '--cool-rate', String(d.cooling), '--speed-loss-ratio', String(d.speedLossRatio)];
      const output = await this._run(args);
      this.injectedPid = processId;
      this.lastInjection = { ok: true, pid: processId, message: output || 'Dynamic Track attached to RaceLab.' };
      this.log(this.lastInjection.message);
      return { ok: true, message: this.lastInjection.message };
    } catch (e) {
      this.lastInjection = { ok: false, pid: processId, message: String(e.message || e).split(/\r?\n/)[0] };
      this.log('RaceLab live attach failed: ' + this.lastInjection.message);
      return { ok: false, message: this.lastInjection.message };
    } finally {
      this.injectingPid = 0;
      this.busy = '';
    }
  }

  async restore(output) {
    if (this.busy) return { ok: false, message: 'A Dynamic Track operation is already running.' };
    if (this.gameRunning()) return { ok: false, message: 'Close NR2003 before restoring a game executable.' };
    const d = this.cfg();
    const candidates = [d.patchedExe, d.launchExe, this.sourceExe()].filter((v, i, a) => v && fs.existsSync(v) && a.indexOf(v) === i);
    let source = '';
    for (const candidate of candidates) {
      const check = await this.inspect(candidate);
      if (check.ok && check.installed) { source = candidate; break; }
    }
    if (!source) return { ok: false, message: 'Select a saved Dynamic Track executable to restore.' };
    const outputError = this._outputCheck(source, output);
    if (outputError) return { ok: false, message: outputError };
    this.busy = 'Restoring the original game image into a new copy…';
    try {
      fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
      await this._run(['--restore', path.resolve(source), path.resolve(output)]);
      if (!fs.existsSync(output)) throw new Error('The patcher finished without creating the restored executable.');
      this.inspectCache.clear();
      const saved = await this.inspect(output);
      if (!saved.ok || saved.installed) throw new Error(saved.message || 'The restored copy failed verification.');
      d.restoredExe = path.resolve(output); d.launchExe = path.resolve(output); d.enabled = false;
      this.opts.saveConfig();
      this.log('saved a restored game copy ' + output + ' from ' + source);
      return { ok: true, message: 'Restored copy verified and selected for the next AIO launch.', state: await this.state() };
    } catch (e) {
      this.log('restore failed: ' + e.message);
      return { ok: false, message: String(e.message || e).split(/\r?\n/)[0] };
    } finally { this.busy = ''; }
  }

  setDiagnostics(on) {
    if (this.gameRunning()) return { ok: false, message: 'Close NR2003 before changing the entry log.' };
    const game = this.gameExe();
    if (!game) return { ok: false, message: 'Choose an NR2003 installation first.' };
    const target = path.join(path.dirname(game), 'DynamicTrackEntry.csv');
    if (on) {
      if (fs.existsSync(target)) return { ok: true, message: 'Entry logging is already enabled; the existing file was kept.' };
      let archived = [];
      try { archived = fs.readdirSync(path.dirname(target)).filter(name => /^DynamicTrackEntry\.disabled(?:-\d+)?\.csv$/i.test(name)).sort(); } catch (_) { archived = []; }
      if (archived.length) {
        const prior = path.join(path.dirname(target), archived[archived.length - 1]);
        try { fs.renameSync(prior, target); this.log('resumed corner-entry logging from ' + target); return { ok: true, message: 'Entry logging resumed; the previous CSV was preserved.' }; }
        catch (e) { return { ok: false, message: e.message }; }
      }
      const template = this.opts.diagnosticsTemplate || '';
      if (!template || !fs.existsSync(template)) return { ok: false, message: 'The Dynamic Track diagnostics template is missing.' };
      try { fs.copyFileSync(template, target, fs.constants.COPYFILE_EXCL); }
      catch (e) { return { ok: false, message: e.code === 'EEXIST' ? 'Entry logging is already enabled.' : e.message }; }
      this.log('enabled corner-entry logging in ' + target);
      return { ok: true, message: 'Entry logging enabled. The game will append corner samples to DynamicTrackEntry.csv.' };
    }
    if (!fs.existsSync(target)) return { ok: true, message: 'Entry logging is already off.' };
    let archived = target + '.disabled', i = 2;
    while (fs.existsSync(archived)) archived = target.replace(/\.csv$/i, '.disabled-' + i++ + '.csv');
    try { fs.renameSync(target, archived); }
    catch (e) { return { ok: false, message: e.message }; }
    this.log('stopped corner-entry logging; preserved the CSV as ' + archived);
    return { ok: true, message: 'Entry logging stopped. The previous CSV was preserved as ' + path.basename(archived) + '.' };
  }
}

module.exports = { DynamicTrackService, HEAT_RATES, COOL_RATES, SPEED_LOSS_RATIOS, parseInspection };
