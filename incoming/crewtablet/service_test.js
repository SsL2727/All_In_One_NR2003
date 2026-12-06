// Tests app/crewtablet/index.js on a temporary fake NR2003 folder. Run: node incoming\crewtablet\service_test.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..', '..', 'app');
const { CrewTabletService, ADDON, DISABLED, SETTINGS, README, CORE_BACKUP } = require(path.join(APP, 'crewtablet'));

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } };
const CORE = '[ Graphics ]\r\nfullscreen = 1    ; full screen\r\n\r\n[ Replay ]\r\nrecord_telem = 0            ; telemetry\r\nrecord_telem_state_a = 3\r\nreplay_mem = 8\r\n';

function game(opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-test-'));
  fs.writeFileSync(path.join(root, 'NR2003.exe'), '');
  fs.mkdirSync(path.join(root, 'series'));
  if (opts.core !== false) fs.writeFileSync(path.join(root, 'core.ini'), opts.core || CORE, 'latin1');
  if (opts.reshadeIni) fs.writeFileSync(path.join(root, 'ReShade.ini'), opts.reshadeIni);
  if (opts.rubber) fs.writeFileSync(path.join(root, 'NR2003BodyRubber.addon32'), 'x');
  let running = false;
  const svc = new CrewTabletService({ getConfig: () => ({ nr2003_exe: path.join(root, 'NR2003.exe') }), appDir: APP, gameRunning: () => running });
  return { root, svc, run: (v) => { running = v; }, f: (p) => path.join(root, p) };
}
const bytes = (p) => fs.readFileSync(p);

// 1. a plain install, on / off, settings, uninstall puts core.ini back byte for byte
{
  const g = game(), s0 = g.svc.status();
  ok(s0.ok && !s0.installed && !s0.settings && s0.telemetry && !s0.telemetry.on, 'status before install');
  ok(s0.reshade === '', 'no ReShade found');
  const r1 = g.svc.install();
  ok(r1.ok, 'install: ' + r1.message);
  ok(bytes(g.f(ADDON)).equals(bytes(path.join(APP, 'crewtablet', 'payload', ADDON))), 'add-on copied');
  ok(fs.existsSync(g.f(README)) && fs.existsSync(g.f(SETTINGS)), 'read me and settings copied');
  ok(bytes(g.f(CORE_BACKUP)).equals(Buffer.from(CORE, 'latin1')), 'core.ini backed up as it was');
  const core = fs.readFileSync(g.f('core.ini'), 'latin1');
  ok(/record_telem = 1\s+; telemetry/.test(core) && /record_telem_state_a = 1023/.test(core) && /record_telem_sample=63/.test(core) && /replay_mem = 8/.test(core) && /fullscreen = 1    ; full screen/.test(core), 'core.ini telemetry on, the rest kept: ' + JSON.stringify(core));
  ok(core.includes('\r\n') && !/[^\r]\n/.test(core), 'core.ini keeps CRLF');
  ok(/ReShade wasn't found/.test(r1.message), 'install says ReShade is missing');
  const s1 = g.svc.status();
  ok(s1.installed && s1.enabled && s1.current && s1.telemetry.on && s1.coreBackup, 'status after install');

  // settings: kept on a second install
  const w = g.svc.setSettings({ Size: '0.7', TeamColor: '#ff0000', ToggleKey: 84, Fov: 60, CursorSpeed: 1.5, Practice: '0', Testing: '1', Enabled: '1', Bogus: 'x' });
  ok(w.ok, 'save settings: ' + w.message);
  const ini = fs.readFileSync(g.f(SETTINGS), 'latin1');
  ok(/Size=0\.7/.test(ini) && /TeamColor=FF0000/.test(ini) && /ToggleKey=84/.test(ini) && /Practice=0/.test(ini) && !/Bogus/.test(ini) && /; Tablet width as a share/.test(ini), 'settings written, comments kept');
  const gs = g.svc.getSettings();
  ok(gs.exists && gs.settings.Size === '0.7' && gs.settings.TeamColor === 'FF0000' && gs.settings.Testing === '1', 'settings read back');
  const bad = g.svc.setSettings({ Size: '2', TeamColor: 'blue' });
  ok(!bad.ok && /Size/.test(bad.message) && /TeamColor/.test(bad.message) && fs.readFileSync(g.f(SETTINGS), 'latin1') === ini, 'bad settings refused, file unchanged');
  const r2 = g.svc.install();
  ok(r2.ok && /Kept your tablet settings/.test(r2.message) && /already on/.test(r2.message) && fs.readFileSync(g.f(SETTINGS), 'latin1') === ini, 'second install keeps settings and core.ini');
  ok(bytes(g.f(CORE_BACKUP)).equals(Buffer.from(CORE, 'latin1')), 'backup still the game\'s own');

  // on / off
  const off = g.svc.setEnabled(false);
  ok(off.ok && !fs.existsSync(g.f(ADDON)) && fs.existsSync(g.f(DISABLED)), 'switched off');
  ok(!g.svc.status().enabled && g.svc.status().installed, 'status off');
  ok(g.svc.install().ok && !fs.existsSync(g.f(ADDON)) && fs.existsSync(g.f(DISABLED)), 'install while off stays off');
  const on = g.svc.setEnabled(true);
  ok(on.ok && fs.existsSync(g.f(ADDON)) && !fs.existsSync(g.f(DISABLED)), 'switched on');

  // the game running blocks every change
  g.run(true);
  ok(!g.svc.install().ok && !g.svc.setEnabled(false).ok && !g.svc.uninstall().ok && !g.svc.setSettings({ Size: 0.5 }).ok, 'NR2003 running: nothing changes');
  ok(fs.existsSync(g.f(ADDON)), 'still installed');
  g.run(false);

  const u = g.svc.uninstall();
  ok(u.ok, 'uninstall: ' + u.message);
  ok(![ADDON, DISABLED, README, SETTINGS, CORE_BACKUP].some(x => fs.existsSync(g.f(x))), 'files removed');
  const back = fs.readFileSync(g.f('core.ini'), 'latin1');
  ok(/record_telem = 0\s+; telemetry/.test(back) && /record_telem_state_a = 3/.test(back), 'core.ini telemetry back');
  ok(back === CORE, 'core.ini back byte for byte: ' + JSON.stringify(back));
  ok(!g.svc.uninstall().ok, 'second uninstall: nothing to remove');
}

// 2. Dynamic Rubber present: uninstall leaves core.ini alone; ReShade's AddonPath is used
{
  const g = game({ rubber: true, reshadeIni: '[ADDON]\r\nAddonPath=.\\addons\r\n' });
  fs.mkdirSync(g.f('addons'));
  ok(g.svc.install().ok && fs.existsSync(g.f('addons/' + ADDON)) && !fs.existsSync(g.f(ADDON)), 'add-on goes to ReShade\'s AddonPath');
  ok(g.svc.status().reshade.startsWith('ReShade.ini only'), 'ReShade.ini without a DLL is reported');
  const after = fs.readFileSync(g.f('core.ini'), 'latin1');
  const u = g.svc.uninstall();
  ok(u.ok && /Dynamic Rubber/.test(u.message) && fs.readFileSync(g.f('core.ini'), 'latin1') === after, 'with Dynamic Rubber, core.ini stays');
  ok(!fs.existsSync(g.f('addons/' + ADDON)), 'removed from AddonPath');
}

// 3. telemetry already on: core.ini untouched, no backup; an AddonPath outside the game falls back to the game folder
{
  const coreOn = '[ Replay ]\nrecord_telem=1\nrecord_telem_sample=63\nrecord_telem_state_a=1023\n';
  const g = game({ core: coreOn, reshadeIni: '[ADDON]\nAddonPath=C:\\Elsewhere\n' });
  const r = g.svc.install();
  ok(r.ok && /already on/.test(r.message) && !fs.existsSync(g.f(CORE_BACKUP)) && fs.readFileSync(g.f('core.ini'), 'latin1') === coreOn, 'telemetry already on: nothing changed in core.ini');
  ok(fs.existsSync(g.f(ADDON)), 'outside AddonPath: game folder used');
}

// 4. no core.ini / no game set
{
  const g = game({ core: false });
  const r = g.svc.install();
  ok(!r.ok && /core\.ini wasn't found/.test(r.message) && !fs.existsSync(g.f(ADDON)), 'no core.ini: not installed');
  const none = new CrewTabletService({ getConfig: () => ({}), appDir: APP });
  ok(!none.status().ok && !none.install().ok && !none.setSettings({}).ok, 'no game chosen');
  ok(none.getSettings().ok && none.getSettings().settings.Size === '0.56', 'defaults readable without a game');
}

console.log(`${n - fails}/${n} checks passed`);
process.exit(fails ? 1 : 0);
