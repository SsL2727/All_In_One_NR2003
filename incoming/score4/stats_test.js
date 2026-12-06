// Score4 statistics in the season engine: checked against Score4's own page (G:\NR2003\Score4\HTML\2024_statistics.htm:
// 260 total laps; Alex Bowman LC 145, LL 3 -> %LC 55.8, %LOC 2.1, %LOT 1.2; Chase Elliott LC 128, LL 48 -> 49.2, 37.5, 18.5)
'use strict';
const path = require('path');
const Engine = require(path.join(__dirname, '..', '..', 'app', 'season', 'engine.js'));
let pass = 0, fail = 0;
const eq = (what, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log('FAIL', what, 'got', JSON.stringify(got), 'want', JSON.stringify(want)); } };

const ent = (name, finish, o) => Object.assign({ name, number: String(finish), finish }, o || {});
// two races, 200 + 60 = 260 laps (Score4's total)
const r1 = { track: 'Daytona International Speedway', laps: 200, lapMiles: 2.5, date: '2026-02-15',
  stats: { leadChanges: 20, leaders: 9, cautions: 4, cautionLaps: 18 },
  entries: [
    ent('Chase Elliott', 1, { lapsCompleted: 90, ledLaps: 40, startPos: 1, status: 'running' }),   // the scheduled 200 is the season distance
    ent('Alex Bowman', 2, { lapsCompleted: 100, ledLaps: 3, startPos: 5, status: 'running', gap: 0.012 }),
    ent('Cody Ware', 3, { lapsCompleted: 100, ledLaps: 0, startPos: 2, status: 'running', gap: 0.5 }),
    ent('BJ McLeod', 4, { lapsCompleted: 12, ledLaps: 0, startPos: 3, status: 'Crash' }),
  ] };
const r2 = { track: 'Atlanta Motor Speedway', laps: 60, lapMiles: 1.54, date: '2026-02-22',
  stats: { leadChanges: 29, leaders: 12, cautions: 2, cautionLaps: 9 },
  entries: [
    ent('Alex Bowman', 1, { lapsCompleted: 45, ledLaps: 0, startPos: 2, status: 'running' }),
    ent('Chase Elliott', 2, { lapsCompleted: 38, ledLaps: 8, startPos: 4, status: 'running', gap: 1.25 }),
    ent('Cody Ware', 3, { lapsCompleted: 30, ledLaps: 0, startPos: 1, status: 'Engine' }),
    ent('BJ McLeod', 4, { lapsCompleted: 20, ledLaps: 0, startPos: 3, status: 'Engine' }),
  ] };
// an exhibition counts for nothing (its laps stay out of the season's total)
const ex = { track: 'Bowman Gray Stadium', laps: 200, lapMiles: 0.25, exhibition: 'clash', entries: [ent('Alex Bowman', 1, { lapsCompleted: 200, ledLaps: 200 }), ent('Cody Ware', 2, { lapsCompleted: 200 })] };
const season = { ruleset: { system: 'nascar-2025' }, races: [r1, ex, r2] };
const st = Engine.computeSeason(season);
const row = (n) => st.rows.find(r => r.name === n);

eq('total laps', st.totals.laps, 260);
eq('total miles', st.totals.miles, Math.round(200 * 2.5 + 60 * 1.54));
eq('Bowman %LC', row('Alex Bowman').pctLC, 55.8);
eq('Bowman %LOC', row('Alex Bowman').pctLOC, 2.1);
eq('Bowman %LOT', row('Alex Bowman').pctLOT, 1.2);
eq('Elliott %LC', row('Chase Elliott').pctLC, 49.2);
eq('Elliott %LOC', row('Chase Elliott').pctLOC, 37.5);
eq('Elliott %LOT', row('Chase Elliott').pctLOT, 18.5);
eq('Bowman miles', row('Alex Bowman').miles, Math.round(100 * 2.5 + 45 * 1.54));
eq('Ware %LOC (no laps led)', row('Cody Ware').pctLOC, 0);
eq('behindNext kept', typeof row('Cody Ware').behindNext, 'number');

// leaders (Score4's Top 5 boxes)
const L = (stat) => st.leaders.find(x => x.stat === stat);
eq('leader stats', st.leaders.map(x => x.stat), ['races', 'wins', 'top5s', 'top10s', 'poles', 'lapsCompleted', 'lapsLed', 'miles']);
eq('laps leader', L('lapsCompleted').rows[0].name, 'Alex Bowman');
eq('laps led leader', L('lapsLed').rows.map(r => [r.name, r.value]), [['Chase Elliott', 48], ['Alex Bowman', 3]]);
eq('poles', L('poles').rows.map(r => r.name).sort(), ['Chase Elliott', 'Cody Ware']);
eq('wins (no zeros)', L('wins').rows.length, 2);

// records (Score4's General Statistics)
const R = (id) => st.records.find(x => x.id === id);
eq('most lead changes', [R('mostLeadChanges').value, R('mostLeadChanges').raceNo], [29, 2]);
eq('most leaders', R('mostLeaders').value, 12);
eq('most cautions', [R('mostCautions').value, R('mostCautions').track], [4, 'Daytona International Speedway']);
eq('fewest cautions', R('fewestCautions').value, 2);
eq('most running', [R('mostRunning').value, R('mostRunning').raceNo], [3, 1]);
eq('most DNFs', [R('mostDnfs').value, R('mostDnfs').raceNo], [2, 2]);
eq('closest margin', [R('closestMargin').value, R('closestMargin').raceNo], [0.012, 1]);
eq('biggest margin', [R('biggestMargin').value, R('biggestMargin').raceNo], [1.25, 2]);
eq('race facts', st.raceFacts.map(f => [f.raceNo, f.pole, f.miles]), [[1, 'Chase Elliott', 500], [2, 'Cody Ware', 92.4]]);

// no lap data (an imported AutoStages race): nulls, never NaN / 0%
const imp = Engine.computeSeason({ ruleset: { system: 'nascar-2025' }, races: [{ track: 'X', entries: [ent('A', 1, { ledLaps: 5 }), ent('B', 2)] }] });
eq('no data pctLC', imp.rows[0].pctLC, null);
eq('no data pctLOC', imp.rows[0].pctLOC, null);
eq('no data miles', imp.rows[0].miles, null);
eq('no data totals', [imp.totals.laps, imp.totals.miles], [0, null]);
eq('no data records', imp.records.map(r => r.id), []);
// a margin only from a lead-lap second place
const lapped = Engine.computeSeason({ ruleset: { system: 'nascar-2025' }, races: [{ track: 'Y', laps: 10, entries: [ent('A', 1, { lapsCompleted: 10 }), ent('B', 2, { lapsCompleted: 9, lapsDown: 1, gap: 3 })] }] });
eq('lapped margin ignored', lapped.records.find(r => r.id === 'closestMargin'), undefined);

// live projection: the unsaved race is not a record
const live = Engine.projectLive(season, { track: 'Live', laps: 100, stats: { leadChanges: 99 }, entries: [ent('Alex Bowman', 1, { lapsCompleted: 5 }), ent('Cody Ware', 2, { lapsCompleted: 5 })] });
eq('live race not a record', live.records.find(r => r.id === 'mostLeadChanges').value, 29);
eq('live race listed', live.raceFacts[live.raceFacts.length - 1].live, true);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
