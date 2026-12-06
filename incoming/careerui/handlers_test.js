// The four Season IPC handlers for NR Career UI, run against a temporary season folder with fake dialogs.
// Run: node incoming\careerui\handlers_test.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..', '..', 'app');
const { SeasonService } = require(path.join(APP, 'season'));
const Rules = require(path.join(APP, 'season', 'rules'));

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cui-h-'));
  // a fake game folder with two tracks
  const nr = path.join(tmp, 'game');
  for (const [d, name, len, laps] of [['daytona', 'Daytona International Speedway', '2.5 mi', 200], ['phoenix', 'Phoenix Raceway', '1.0 mi', 312]]) {
    fs.mkdirSync(path.join(nr, 'tracks', d), { recursive: true });
    fs.writeFileSync(path.join(nr, 'tracks', d, 'track.ini'), `track_name = ${name}\ntrack_name_short = ${d}\ntrack_length = ${len}\ndefault_event_laps = ${laps}\n`);
  }
  const svc = new SeasonService({ userData: path.join(tmp, 'ud'), appDir: APP, getConfig: () => ({}), saveConfig: () => {}, log: () => {}, nrDir: () => nr });
  const h = {};
  let nextOpen = null, nextSave = null;
  const dialog = { showOpenDialog: async () => (nextOpen ? { canceled: false, filePaths: [nextOpen] } : { canceled: true, filePaths: [] }), showSaveDialog: async () => (nextSave ? { canceled: false, filePath: nextSave } : { canceled: true }) };
  svc.registerIpc({ ipcMain: { handle: (name, fn) => { h[name] = fn; } }, dialog, shell: { openPath: () => {} }, getParentWindow: () => null });
  const call = (name, ...a) => h['season:' + name]({}, ...a);

  // a season with a schedule and two races
  const created = await call('create', { name: 'Test Cup 2026', series: 'cup', system: 'nascar-2025' });
  const id = created.id;
  await call('cal-set', { id, schedule: { events: [{ name: 'Daytona 500', track: 'daytona', laps: 200, day: 15, month: 2 }, { name: 'Phoenix', track: 'phoenix', laps: 312, day: 8, month: 3 }] } });
  const mk = (order) => ({ track: 'x', stages: [], entries: order.map((nm, i) => ({ name: nm, number: String(i + 1), finish: i + 1, status: 'running', ledLaps: i === 0 ? 30 : 0, startPos: order.length - i })) });
  svc.store.addRace(id, mk(['A Driver', 'B Racer', 'C Pilot']), { force: true });
  svc.store.addRace(id, mk(['C Pilot', 'A Driver', 'B Racer']), { force: true });

  // export: canceled, then for real
  nextSave = null;
  ok((await call('careerui-export-ini', { id })).canceled, 'export .ini canceled');
  nextSave = path.join(tmp, 'season.ini');
  const ei = await call('careerui-export-ini', { id, year: '2026' });
  ok(ei.ok && ei.events === 2 && fs.existsSync(nextSave) && /year = 2026/.test(fs.readFileSync(nextSave, 'latin1')), 'export .ini: ' + JSON.stringify(ei));
  nextSave = path.join(tmp, 'career.json');
  const ej = await call('careerui-export-json', { id, driver: 'A Driver' });
  const pay = JSON.parse(fs.readFileSync(nextSave, 'utf8'));
  ok(ej.ok && ej.races === 2 && pay.careerState.pointsSystem === 'modern' && pay.careerState.perEvent.race['1'].position === '2', 'export career: ' + JSON.stringify(ej));
  ok((await call('careerui-export-json', { id: 'nope' })).ok === false, 'export of a missing season');

  // import both back: new seasons, the old one untouched
  const before = fs.readFileSync(path.join(tmp, 'ud', 'seasons', id + '.json'), 'utf8');
  nextOpen = path.join(tmp, 'career.json');
  const ij = await call('careerui-import-json');
  ok(ij.ok && ij.id !== id && ij.races === 2 && ij.events === 2 && ij.noTrack === 0, 'import career: ' + JSON.stringify(ij));
  const s2 = svc.store.get(ij.id);
  ok(s2.schedule.events[0].track === 'daytona' && s2.schedule.events[1].track === 'phoenix', 'tracks matched by name: ' + s2.schedule.events.map(e => e.track));
  ok(s2.races[1].entries.map(e => e.name).join() === 'C Pilot,A Driver,B Racer' && s2.ruleset.system === 'nascar-2025', 'results and points system back');
  nextOpen = path.join(tmp, 'season.ini');
  const ii = await call('careerui-import-ini');
  const s3 = svc.store.get(ii.id);
  ok(ii.ok && ii.events === 2 && ii.year === '2026' && s3.name === 'Test Cup 2026' && s3.schedule.events[1].laps === 312 && !s3.races.length, 'import .ini: ' + JSON.stringify(ii));
  ok(fs.readFileSync(path.join(tmp, 'ud', 'seasons', id + '.json'), 'utf8') === before, 'the original season is unchanged');
  ok(new Set([id, ij.id, ii.id]).size === 3, 'three different seasons');
  nextOpen = null;
  ok((await call('careerui-import-json')).canceled, 'import canceled');
  fs.writeFileSync(path.join(tmp, 'bad.json'), '{"x":1}');
  nextOpen = path.join(tmp, 'bad.json');
  const bad = await call('careerui-import-json');
  ok(bad.ok === false && /careerState/.test(bad.error), 'a file that is not a career save: ' + bad.error);
  console.log(`${n - fails}/${n} checks passed`);
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); process.exit(1); });
