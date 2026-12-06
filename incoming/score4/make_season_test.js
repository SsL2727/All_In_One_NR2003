// builds incoming/careerui/browsertest/season_test.html: the real season.html with a stubbed window.shl.season whose state is
// computed by the real engine from two sample races (run: node incoming/score4/make_season_test.js)
'use strict';
const fs = require('fs'), path = require('path');
const app = path.join(__dirname, '..', '..', 'app'), out = path.join(__dirname, '..', 'careerui', 'browsertest');
for (const f of ['engine.js', 'rules.js', 'playoffs.js']) fs.copyFileSync(path.join(app, 'season', f), path.join(out, f));
const html = fs.readFileSync(path.join(app, 'season.html'), 'utf8');
const stub = `<script src="rules.js"></script><script src="engine.js"></script>
<script>
(function () {
  const ent = (name, number, finish, o) => Object.assign({ name, number, finish, key: name.toLowerCase() }, o);
  const races = [
    { id: 'r1', track: 'Daytona International Speedway', laps: 200, lapMiles: 2.5, date: '2026-02-15T20:00:00Z', stats: { leadChanges: 20, leaders: 9, cautions: 4, cautionLaps: 18 },
      entries: [ent('Chase Elliott', '9', 1, { lapsCompleted: 200, ledLaps: 40, startPos: 1, status: 'running' }), ent('Alex Bowman', '48', 2, { lapsCompleted: 200, ledLaps: 3, startPos: 5, status: 'running', gap: 0.012 }),
        ent('Cody Ware', '51', 3, { lapsCompleted: 199, ledLaps: 0, startPos: 2, status: 'running', lapsDown: 1 }), ent('BJ McLeod', '78', 4, { lapsCompleted: 12, startPos: 3, status: 'Crash' })] },
    { id: 'r2', track: 'Atlanta Motor Speedway', laps: 260, lapMiles: 1.54, date: '2026-02-22T20:00:00Z', stats: { leadChanges: 29, leaders: 12, cautions: 2, cautionLaps: 9 },
      entries: [ent('Alex Bowman', '48', 1, { lapsCompleted: 260, ledLaps: 150, startPos: 2, status: 'running' }), ent('Chase Elliott', '9', 2, { lapsCompleted: 260, ledLaps: 8, startPos: 4, status: 'running', gap: 1.25 }),
        ent('Cody Ware', '51', 3, { lapsCompleted: 130, startPos: 1, status: 'Engine' }), ent('BJ McLeod', '78', 4, { lapsCompleted: 20, startPos: 3, status: 'Engine' })] },
  ];
  const season = { id: 's', name: 'Score4 stats test', ruleset: { system: 'nascar-2025' }, races };
  const st = PSFSeasonEngine.computeSeason(season);
  const raceRows = races.map((r, i) => ({ id: r.id, n: i + 1, track: r.track, date: r.date, winner: r.entries[0].name, cars: r.entries.length, stages: 0, source: 'telemetry', multiplier: 1, pointsMultiplier: null,
    stats: r.stats, laps: r.laps, pole: (r.entries.find(e => e.startPos === 1) || {}).name || '', margin: r.entries[1].gap > 0 && !(r.entries[1].lapsDown > 0) ? r.entries[1].gap : null }));
  const state = { enabled: true, season: { id: 's', name: season.name, series: '', relations: 'aimod' }, standings: st, races: raceRows, rivals: [], pending: 0, options: {}, tracker: { phase: 'idle' } };
  const ok = async () => ({ ok: true });
  window.shl = { season: new Proxy({
    list: async () => ({ seasons: [{ id: 's', name: season.name }], activeId: 's' }),
    getState: async () => state,
    getRace: async ({ raceId }) => { const r = races.find(x => x.id === raceId); return { ok: true, race: r, scored: PSFSeasonEngine.scoreRace(r, PSFSeasonRules.normalizeRuleset({ system: 'nascar-2025' })) }; },
    seriesPresets: async () => [], systems: async () => [], career: async () => null, aliases: async () => [], relationsInfo: async () => ({}), pendingList: async () => [],
  }, { get: (t, k) => t[k] || ok }) };
})();
</script>`;
fs.writeFileSync(path.join(out, 'season_test.html'), html.replace('<script>\n', stub + '\n<script>\n'));
console.log('written');
