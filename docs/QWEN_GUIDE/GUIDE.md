# All In One NR2003: developer guide for a local model

This guide is for a local model (Qwen3.5 9B) working on All In One NR2003 (AIO).
Part A explains how the project works. Part B gives exact steps for three new
features. Part C covers testing and deploying.

Read all of Part A before you change anything.

---

## PART A: HOW THE PROJECT WORKS

### A1. The hard rules (never break these)

1. **Never rewrite a whole file.** Change only the lines a step tells you to,
   with a small find-and-replace. `main.js` is about 5,700 lines. If you
   regenerate it, you WILL lose code. (This has already happened once; see A2.)
2. **Never delete existing code** unless a step tells you to. If you think
   something is unused, leave it alone.
3. **Never write stub code.** An IPC handler that says "saved" but does not
   save, or a setting that nothing reads, is a bug. Every setting must be
   read by the code that uses it.
4. **`window` and `document` do not exist in `main.js`.** That file runs in
   Node (the Electron main process). Pages (`*.html`) run in the browser side
   and reach `main.js` only through `window.shl` (see A4).
5. **Do not launch NR2003, RaceLab or AI Enhanced.** The user does all
   in-game tests. You run Node tests only.
6. **Do not deploy** (copy into the installed app) unless the user asks for it
   in the current message. See Part C.
7. **Do not create new top-level documents, build scripts or batch files.**
   Put tests in `docs\QWEN_GUIDE\reference\tests\` or a temp folder.
8. **Do not change `package.json` `version`** unless the user asks.
9. **Line endings:** `app\*.js` and `app\*.html` use LF. `README.txt` uses CRLF,
   with no line over 80 characters.
10. **Credit:** if you add anyone else's work, add their credit to the
    CREDITS part of `README.txt` in the same change.
11. **After every edit, check the sentinel lines (A2) are still there.**

### A2. Where the code is, and its state today (2026-11-25)

| What | Path |
|---|---|
| Newest good build (the user's current install) | `G:\NR2003\AIO Test\All In One NR2003\resources\app` (version 1.0.21) |
| Its README | `G:\NR2003\AIO Test\All In One NR2003\README.txt` |
| Older install (1.0.16) | `G:\NR2003\All In One NR2003 v1.0.16\resources\app` |
| Source folder used for installer builds | `G:\NR2003\AllInOne_NR2003\app` |
| Source README | `G:\NR2003\AllInOne_NR2003\extra\root\README.txt` |
| Backups | `G:\NR2003\AllInOne_NR2003\backups\` |
| Tracks (lap files) | `G:\NR2003\tracks\<track>\` |
| This guide and the reference code | `G:\NR2003\AllInOne_NR2003\docs\QWEN_GUIDE\` |

**UPDATE (2026-11-25, later):** the source folder was restored from 1.0.21
(the damaged copy is in `backups\damaged_app_20261125`). All three features in
Part B are now IN the source as version 1.0.22, with the installer
`dist\All-In-One-NR2003-Setup-1.0.22.exe`. So the newest code is the source
folder, and Part B now describes code that already exists. Use it as a worked
example. The history below is kept so you know what not to do.

**The source folder was damaged.** On 2026-11-25 (about 12:00-15:47) another
attempt at these same three features rebuilt `AllInOne_NR2003\app\main.js`
from an older copy. It lost:

- the Draft Lines service (`DraftLineService`, `startDraftLine`),
- the Draw Call Increase window,
- the AI Ownership window and its IPC (`ai-ownership:*`),
- the SuperSpeedWay Adjustments window (`open-superspeedway-window`),
- RaceLab row follow (`RowFollow`), AIE ownership (`AieOwnership`),
- `raceLab.applyOwnershipProfile()` at game launch,
- the AIE game-exe restart.

The added "features" were stubs. `save-racelab-settings` saves nothing,
`applyRaceLabConfig` reads `window` in the main process, and nothing uses the
values. That attempt also added `racelab-config-loader.js`,
`racelab-config-updater.js`, `racelab-mods.py`, `build-racelab-mods.ps1`,
`ai/racecontrol.js` and `ai/modify_racecontrol.sh`, plus several `.md`/`.txt`
files in `AllInOne_NR2003\`. None of them are used.

**Step 0 (the user decides; do not do it on your own):** make the source match
the good build again. Back up the damaged folder first, then copy the good
build over it:

```powershell
$src = 'G:\NR2003\AllInOne_NR2003\app'
$good = 'G:\NR2003\AIO Test\All In One NR2003\resources\app'
$bak = 'G:\NR2003\AllInOne_NR2003\backups\damaged_app_20261125'
robocopy $src $bak /E /XD node_modules
robocopy $good $src /E /XD node_modules
```

The source `renderer.js` / `index.html` also hold a few UI tweaks that are not
in 1.0.21: home tabs renamed driving / race-day / appearance, and a
`MutationObserver` resize. If the user wants them, port them back by hand
after Step 0.

**Sentinel lines.** After ANY edit to `main.js`, all of these must still be
found. A missing one means you broke the file:

```powershell
$m = 'G:\NR2003\AllInOne_NR2003\app\main.js'
'DraftLineService','function startDraftLine','open-superspeedway-window','ai-ownership:state',
'applyOwnershipProfile','RowFollow','AieOwnership','DrawCallService','engineBoost' |
  ForEach-Object { '{0,-28} {1}' -f $_, [bool](Select-String -Path $m -Pattern $_ -SimpleMatch -Quiet) }
```

Every line must say `True`.

### A3. What AIO is

AIO is an **Electron** app (Node + Chromium) that runs next to the racing game
NARS2003 / NR2003. It does three kinds of work:

1. **Reads and writes the game's memory** while it runs (AI speed, flags, laps,
   car positions). It uses `app\ai\memory.js` (`Win32Memory`).
2. **Writes other mods' config files** before the game launches. For example it
   writes RaceLab's `SpinMod.ini` through `app\racelab\index.js`.
3. **Shows windows and overlays**: settings pages, a TV director, timing boxes.

The companion mods are:

- **RaceLab** (`SpinMod.dll`): drives the AI's racing lines, protected rows,
  bump drafting and passing. AIO edits its INI at launch.
- **AI Enhanced (AIE)**: a native exe that changes AI drafting. AIO also has a
  JavaScript port of it in `app\aie\`.
- **AIMOD** and **RaceControl**: ported into AIO (`app\aimod`, `app\racecontrol`).

### A4. How the pieces talk (Electron)

```
 page (superspeedway.html)            preload.js                    main.js (Node)
 window.shl.draftLines.set(p)  --->  ipcRenderer.invoke(       --->  ipcMain.handle('draft-lines:set',
                                       'draft-lines:set', p)           (_e, p) => draftLine.set(p))
                                                                      |
                                                                      v
                                                          a service object (draftline/index.js)
                                                          changes config, saveConfig(), memory
```

- **`main.js`** creates every service, the windows (`new BrowserWindow`) and the
  IPC handlers (`ipcMain.handle('name', fn)`). It saves settings in
  `config` (one object), stored at `%APPDATA%\All In One NR2003\config.json`
  by `saveConfig()`.
- **`preload.js`** exposes `window.shl` to pages. A page can call only what
  preload lists. Adding a handler in main.js is not enough: you must also add
  it to preload.js.
- **Pages** (`*.html`) have inline `<script>`. They call `window.shl.*`, which
  returns Promises.
- **Services** are classes in their own folder with this shape:

```js
class SomeService {
  constructor(opts) { this.opts = opts; }          // opts: { getConfig, saveConfig, log, memory? }
  cfg() { return settings(this.opts.getConfig().someKey); }   // read + clamp the settings
  state() { return { settings: this.cfg(), /* live status */ }; }
  set(p) { /* merge p into config.someKey, then */ this.opts.saveConfig(); return this.state(); }
  start() { this.timer = setInterval(() => this.tick(), 25); }
  stop() { clearInterval(this.timer); /* put back anything written to the game */ }
  tick(now = Date.now()) { try { this._tick(now); } catch (e) { /* log once a minute */ } }
  registerIpc({ ipcMain }) { ipcMain.handle('some:state', () => this.state()); ipcMain.handle('some:set', (_e, p) => this.set(p)); }
}
```

`tick(now)` takes the time as an argument, so tests can pass any time they want.

### A5. Game memory you will use

All addresses are for the game exe AIO launches. They are already in
`app\draftline\index.js` (object `A`) and `app\racecontrol\addr.js`.

| Name | Address | Type | Meaning |
|---|---|---|---|
| Flag | 7795076 | u8 | 7 = green, 0 = no flag; 1-6 = caution / pace laps |
| LapsComplete | 7795072 | i32 | leader's laps complete (-1 before the start) |
| SimState | 12500272 | u8 | 2 or 3 = a session is running |
| SessionNum / NumSessions | 12500457 / 12500383 | u8 | race session when `SessionNum + 1 === NumSessions` |
| RaceLength | 12500413 (12500397 when NumSessions is 2) | u16 | laps in the race |
| TrackName | 0x8c6080 | C string | track folder name |
| TrackLen | 0xbddf2c | f32 | metres |
| Dlong / Dlat | 11330202 / 11330230 + car*0x2214 | f32 | distance along the track / sideways |
| Velocity | 0xacca30 + car*0x2214 + 0x19EA / 0x19EE | f32 | x / z speed, m/s |
| **Engine stat** | 0xad25bd + slot*0x2214 + 0x8B | u8 | the AI engine value; the speed handle |

- **Car numbers.** AIE "slot" `k` (0-42) is game car `k + 2`. Slot 43 is the
  player (game car 0). Never write the player's stat.
- **The engine stat byte** is how all the speed boosts work. The game writes its
  own value back about every 18 ms. So AIO writes
  `round(game value x factor)` every 25 ms. A byte that changed to something
  other than AIO's last write is the game's new value (see `_write()`).
- **Final lap**: the leader is on the last lap when
  `LapsComplete + 1 === RaceLength` in the race session.
- **One writer per byte.** If the built-in AI Enhanced (`app\aie\service.js`) is
  writing the stat bytes (`aie.writesStats()`), Draft Lines does not write. AIE
  multiplies `draftLine.factor(i)` into its own value (`engineBoost` in
  main.js) instead.

### A6. The superspeedway code (where the three features go)

**`app\draftline\index.js`: Draft Lines service.** It is on the main page as
"SuperSpeedWay Adjustments" and runs only at Daytona / Talladega
(`isSuperspeedway`), under green, for AI cars. Each tick it:

1. reads every car (`dlong`, `dlat`, `speed`);
2. `lineBoost()`: cars nose to tail (4-10 m apart, within 1.2 m sideways) form
   a line; +1% for 2 cars up to +3% for 8 or more;
3. `pullOut()`: a car that leaves the line it was tucked into gets +2% for 3 s;
4. `laneBoost()`: the surface between the track's `maxrace.lp` (inside /
   bottom) and `minrace.lp` (outside / top) is split into 3 lanes; each lane
   that is switched on multiplies in its %;
5. `_write()`: sets each AI car's engine byte to round(game value x f0[i]).

Settings live in `config.draftLine`. They go through `settings()`, which
fills in defaults and clamps every number. `set(p)` merges a partial object:
`{ lanes: { top: { pct: 2 } } }` changes only that one value.

**`app\racelab\index.js`: RaceLab service.** `ownershipPatch()` builds the
INI values. `applyOwnershipProfile()` writes them into RaceLab's `SpinMod.ini`
**when AIO launches the game** (so a change applies at the next launch). The
"protected rows" are RaceLab's 3 pack rows on speedways (`FormationRowsEnabled`
and others). They are used only when AI Ownership gives "Racing grooves"
(`ownership.grooves`) to RaceLab. Lane-change levels are in `LANE_LEVELS`.

Useful RaceLab INI keys (all in `[DynamicPassing]`, explained in
`G:\NR2003\RaceLab_Nine_Series_Beta_Full_Panels_without_Cup_2026_Ultra\RaceLab\SETTINGS GUIDE.txt`):

- `FormationCalmFraction`: the part of the race the rows are protected (0.75 =
  first 75%). The user's INI has 0.99.
- `FormationCalmAttackSuppression`: no RaceLab passing attacks while protected.
- `RestartSettleLaps` / `FormationSettleLaps`: AIO forces these to 1 or more.
  Without them, cars get steered across the pack and crash. Never lower them.
- `DraftRecoveryIntervalMs`, `OutsideRecruitment*`: how often cars switch rows.

**`app\superspeedway.html`: the window.** `paint()` builds all the cards from
`DL` (draft-line state) and `O` (AI Ownership state). `paintStatus()` updates
only the live text every 2 s. `setDraft(p)` calls `window.shl.draftLines.set(p)`.

### A7. The recipe for any new feature

1. Find the service that owns the behaviour. Read the whole file.
2. Add the setting to the service's `DEFAULTS` and clamp it in `settings()`.
3. Use the setting in the code that does the work. Search for your new key and
   check it is READ somewhere, not only saved.
4. Add live values to `state()` if the page should show them.
5. If the page needs a new call: `ipcMain.handle` in main.js, the same name in
   preload.js, then the page.
6. Write a Node test with `FakeMemory` (see `reference\tests\new_features_test.js`).
7. Run the old tests and your new test, and the page check (C1).
8. Update `README.txt` (CRLF, 80 columns).
9. Tell the user what changed and give them an in-game checklist. Do not say
   it works in game. Only the user can test that.

---

## PART B: THE THREE FEATURES

All three are already built and tested in `docs\QWEN_GUIDE\reference\app\`,
based on the 1.0.21 files. You can:

- **(a) copy a reference file** over the source file, but ONLY if the source
  file is still exactly the 1.0.21 file (check the SHA-256 below); or
- **(b) make the edits below by hand**, one find-and-replace at a time.

| File | SHA-256 of the 1.0.21 file (first 16 hex digits) |
|---|---|
| `draftline/index.js` | `45d2d933aca79ced` |
| `racelab/index.js` | `8674c4054953fcc0` |
| `superspeedway.html` | `6088cc791b916170` |
| `main.js` | `9f7df52c24ff1107` (main.js is never copied; edit it) |
| `preload.js` | `cdf195f770739fbe` (edit it) |

```powershell
Get-FileHash 'G:\NR2003\AllInOne_NR2003\app\draftline\index.js' -Algorithm SHA256
```

If the hash differs, use (b).

### B1. Feature 1: Protected Lines Stay On for the entire race

**Goal.** RaceLab's protected rows normally end at `FormationCalmFraction` of
the race. With a new switch on, AIO writes `FormationCalmFraction=1` (and keeps
`FormationCalmAttackSuppression=1`), so the rows hold to the checkered flag.
When the switch goes off, the user's own fraction is written back.

**Notes:**

- It applies only when `ownership.grooves === 'racelab'`. Without RaceLab's
  rows there is nothing to protect.
- RaceLab reads its INI at launch, so this applies at the next launch.
- The settling lap after each restart still applies. During it the rows are
  relearned. That stops crashes, so do not remove it.
- Off by default.

**Edit 1: `app\racelab\index.js`, `ownershipPatch` takes `allRace`.**

Find:
```js
function ownershipPatch(ownership, laneLevel, rowFollowOn) {
```
Replace with:
```js
// allRace: protected rows stay on for the whole race (FormationCalmFraction 1 instead of the user's fraction)
function ownershipPatch(ownership, laneLevel, rowFollowOn, allRace) {
```

Find:
```js
    }, rows ? (LANE_LEVELS[laneLevel] || LANE_LEVELS[LANE_DEFAULT]) : {}),
```
Replace with:
```js
    }, rows ? (LANE_LEVELS[laneLevel] || LANE_LEVELS[LANE_DEFAULT]) : {},
      rows && allRace ? { FormationCalmFraction: '1', FormationCalmAttackSuppression: '1' } : {}),
```

**Edit 2: the setting on `RaceLabService`.** Find:
```js
  laneChanges() { const v = this.cfg().laneChanges; return LANE_LEVELS[v] ? v : LANE_DEFAULT; }
```
Put this ABOVE it (keep the found line):
```js
  // Protected rows for the whole race (off by default). The user's own FormationCalmFraction is kept in protectedPrev while this is on
  // and written back at the first launch after it is switched off.
  protectedAllRace() { return this.cfg().protectedAllRace === true; }
  setProtectedAllRace(on) {
    this.cfg().protectedAllRace = on === true;
    this.opts.saveConfig();
    return { ok: true, protectedAllRace: on === true, message: 'Saved. Applies the next time AIO launches NR2003 through RaceLab.' };
  }
```

**Edit 3: `applyOwnershipProfile()` uses it.** Find:
```js
    const patch = ownershipPatch(this.ownership(), this.laneChanges(), this.rowFollow().on);
```
Replace with:
```js
    const allRace = this.protectedAllRace() && this.ownership().grooves === 'racelab';
    const patch = ownershipPatch(this.ownership(), this.laneChanges(), this.rowFollow().on, allRace);
```
Then find this line in the same function:
```js
      Object.assign(patch.DynamicPassing, { RestartSettleEnabled: '1', RestartSettleLaps: atLeast1(dp.RestartSettleLaps), FormationSettleLaps: atLeast1(dp.FormationSettleLaps) });
```
and put this directly BELOW it:
```js
      // whole-race protected rows: remember the user's fraction once, put it back once the setting is off
      const rc = this.cfg();
      if (allRace && rc.protectedPrev == null) { rc.protectedPrev = dp.FormationCalmFraction || '0.75'; this.opts.saveConfig(); }
      else if (!allRace && rc.protectedPrev != null) { patch.DynamicPassing.FormationCalmFraction = String(rc.protectedPrev); delete rc.protectedPrev; this.opts.saveConfig(); }
```

**Edit 4: `app\main.js`, two small changes.** Find the line that starts with
```js
ipcMain.handle('ai-ownership:state', () => ({ ownership: raceLab.ownership(), laneChanges: raceLab.laneChanges(),
```
and in it replace `laneChanges: raceLab.laneChanges(),` with
`laneChanges: raceLab.laneChanges(), protectedAllRace: raceLab.protectedAllRace(),`.
Change nothing else on that line.

Find:
```js
ipcMain.handle('ai-ownership:set-lanes', (_e, level) => raceLab.setLaneChanges(level));
```
Put this directly BELOW it:
```js
ipcMain.handle('ai-ownership:set-protected', (_e, on) => raceLab.setProtectedAllRace(on === true));
```

**Edit 5: `app\preload.js`.** Find:
```js
    setRowFollow: (p) => ipcRenderer.invoke('ai-ownership:set-row-follow', p),
```
Put this directly BELOW it:
```js
    setProtected: (on) => ipcRenderer.invoke('ai-ownership:set-protected', on),
```

**Edit 6: the page.** These are part of the `superspeedway.html` edits in B4:
the `pr-on` checkbox, its handler, and the poll's `protectedAllRace` check.

### B2. Feature 2: even more passing on superspeedways

Three parts:

1. **Passing boost** (new, in Draft Lines). A car that is alongside a car in
   the next lane, and faster than it, gets `pass.pct` (default 2%, up to 5%)
   until it is past. It gets the boost for at most `pass.maxMs` (6 s) at a
   time, so two cars stuck side by side don't keep it. It multiplies with the
   line and lane boosts.
2. **Pull-out boost up to 5%** (was 3%).
3. **RaceLab "Max" lane-change level**: rows switch 4 times a second, and
   almost every driver is willing.

There is also a safety cap, `maxTotalPct` (default 8%). No car's combined
factor goes above it, so stacked boosts can't run away.

How "passing" is detected, for car `i` and any other car `j` at speed:
`side = |dlat_j - dlat_i|` is more than `lat` (1.2 m) and at most `lat x 4`
(4.8 m); `d = dlong_j - dlong_i` (wrapped round the lap) is between `-minGap`
(-4 m) and `gap x 2` (20 m); and `speed_i - speed_j >= 0.3` m/s.

**Edits in `app\draftline\index.js`:**

(1) In `DEFAULTS`, replace the `lanes:` line and the closing `};` with:
```js
  lanes: { enabled: false, bottom: { on: false, pct: 1 }, middle: { on: false, pct: 1 }, top: { on: false, pct: 1 },
    // Random lane boost: each lane that is switched on gets a random % between minPct and maxPct instead of its own pct. The amounts
    // change at a random time between minS and maxS seconds after the last change (never less than 30 s), and every 5 s on the final lap.
    random: { on: false, minPct: 0.5, maxPct: 3, minS: 30, maxS: 90 } },
  // Passing boost: a car alongside a car in the next lane, and faster than it, gets pass.pct until it is ahead (at most pass.maxMs at a time)
  pass: { on: false, pct: 2, maxMs: 6000 },
  maxTotalPct: 8,     // no car's combined boost goes above this
};
const FINAL_LAP_MS = 5000;            // random lane boost: the time between changes on the final lap
const MIN_RANDOM_S = 30;              // random lane boost: never less than this between changes before the final lap
```
(This includes Feature 3's `random` defaults too.)

(2) In `settings()`, change the pull-out cap from 3 to 5:
```js
  s.pullOutPct = clamp(num(s.pullOutPct, DEFAULTS.pullOutPct), 0, 5);
```
and, right after the `for (const k of LANES) { ... }` loop that fills
`s.lanes[k]`, add:
```js
  const R = L.random && typeof L.random === 'object' ? L.random : {}, RD = DEFAULTS.lanes.random;
  const rMin = clamp(num(R.minPct, RD.minPct), 0, 3), rMinS = Math.round(clamp(num(R.minS, RD.minS), MIN_RANDOM_S, 600));
  s.lanes.random = { on: R.on === true, minPct: rMin, maxPct: clamp(num(R.maxPct, RD.maxPct), rMin, 3),
    minS: rMinS, maxS: Math.round(clamp(num(R.maxS, RD.maxS), rMinS, 900)) };
  const P = c && c.pass && typeof c.pass === 'object' ? c.pass : {};
  s.pass = { on: P.on === true, pct: clamp(num(P.pct, DEFAULTS.pass.pct), 0, 5), maxMs: Math.round(clamp(num(P.maxMs, DEFAULTS.pass.maxMs), 1000, 15000)) };
  s.maxTotalPct = clamp(num(s.maxTotalPct, DEFAULTS.maxTotalPct), 1, 10);
```

(3) After the end of `function pullOut(...) { ... }`, add `passBoost` (and
Feature 3's `randomLanes`). Copy both functions exactly from
`reference\app\draftline\index.js`. Search there for `function passBoost` and
`function randomLanes`.

(4) In the class:

- `reset()`: add `this.ps = {}; this.passing = 0; this.rl = {}; this.final = false;`
  as a new line before its closing `}`.
- `set(p)`: directly above `c.draftLine = settings(next);` add
  ```js
      if (q.pass && typeof q.pass === 'object') next.pass = Object.assign({}, cur.pass, q.pass);   // { pass: { pct: 3 } } keeps pass.on
  ```
- In `_tick`, the caution / not-a-superspeedway early return: add
  `this.ps = {}; this.passing = 0;` next to `this.po = {};`.
- In `_tick`, replace
  ```js
      this.laneCount = laneBoost(r.f0, cars, this.lanes, this.trackLen, s);
      this.f0 = r.f0; this.lines = r.lines;
  ```
  with
  ```js
      if (s.pass.on) this.passing = passBoost(this.ps, cars, r.f0, now, s, this.trackLen);
      else { this.ps = {}; this.passing = 0; }
      this.final = this._finalLap();
      const pcts = s.lanes.enabled && s.lanes.random.on ? randomLanes(this.rl, now, s, this.final, this.opts.random) : null;
      if (!pcts) this.rl = {};
      this.laneCount = laneBoost(r.f0, cars, this.lanes, this.trackLen, s, pcts);
      const cap = 1 + s.maxTotalPct / 100;
      for (let i = 0; i < NCARS; i++) if (r.f0[i] > cap) r.f0[i] = cap;
      this.f0 = r.f0; this.lines = r.lines;
  ```
- `state()`: add `passing`, `finalLap`, `lanePct`, `nextChangeS` and
  `randomChanges` (copy the lines from the reference `state()`).

(5) `running()` must count the passing boost as "something switched on".
Replace it with the reference version (search `function running`). Add
`passBoost, randomLanes, FINAL_LAP_MS, MIN_RANDOM_S` to `module.exports`.

**Edit in `app\racelab\index.js`: the Max level.** Inside `LANE_LEVELS`,
after the `most: {...}` entry (after its `OutsideRecruitmentBlendMs: '3000', ...ROW_KEEP },`
line), add:
```js
  // even more passing on superspeedways: a row move is checked 4 times a second and almost every driver is willing
  max: { DraftRecoveryIntervalMs: '250', OutsideRecruitmentStartDelayMs: '1000', OutsideRecruitmentIntervalMs: '1000', OutsideRecruitmentMinimumAggression: '0.80',
    OutsideRecruitmentBlendMs: '2500', ...ROW_KEEP },
```
`setLaneChanges('max')` then works with no other change, because it checks
`LANE_LEVELS[level]`. Keep `...ROW_KEEP`: it keeps the cars inside the rows.

**How Features 1 and 2 fit together.** With rows protected all race (Feature 1),
RaceLab's ordinary passing attacks stay off all race. So in that mode, passing
comes from row-to-row moves (Max level), the row followers, and the speed
boosts. That is why both are built this way.

### B3. Feature 3: Random Lane Speed Boosts

**Goal.** With "Random amounts" on, each lane that is switched on gets a
**random** engine boost between `minPct` and `maxPct` (0-3%, rounded to 0.1)
instead of its fixed %. The amounts are picked again:

- at a random time between `minS` and `maxS` seconds after the last change.
  `minS` can never be below **30 s** (`MIN_RANDOM_S`; `settings()` clamps it);
- **every 5 s on the final lap** (`FINAL_LAP_MS`). When the final lap starts, the
  next change comes within 5 s, even if the normal wait was longer.

**The schedule (`randomLanes(st, now, o, finalLap, rand)`):**

```
first call:  pct = 3 random amounts; next = now + wait()
later calls: if the final lap just started: next = min(next, now + 5000)
             if now >= next: pct = 3 new random amounts; next = now + wait(); changes++
wait() = finalLap ? 5000 : random(minS..maxS) * 1000
```

`rand` is injectable (defaults to `Math.random`), so tests can pass a fixed
sequence. The service passes `this.opts.random`.

**The final lap (`_finalLap()` on the service).** It reads game memory, so it
does not need RaceControl to be running. It is true when the race session is
running (`SimState` 2 or 3, `SessionNum + 1 === NumSessions`) and
`LapsComplete + 1 === RaceLength`. `RaceLength` is at `A.RaceLengthQuickRace`
when `NumSessions === 2`. Tests can pass `opts.finalLap: () => true`.

**Edits in `app\draftline\index.js`** (the parts Feature 2 didn't already add):

1. Add to the `A` object (after `StatBase: 0xad25bd, StatEng: 0x8b,`):
   ```js
     // the race's laps (the same addresses as racecontrol/addr.js), for the random lane boost's final lap
     LapsComplete: 7795072, SimState: 12500272, SessionNum: 12500457, NumSessions: 12500383, RaceLength: 12500413, RaceLengthQuickRace: 12500397,
   ```
2. `randomLanes`: copy it from the reference (see B2 step 3).
3. `laneBoost` gets an optional 6th argument `pcts` (3 numbers). Inside, use
   `const p = pcts ? pcts[k] : ln.pct;` and boost when `p > 0`. Copy it from the
   reference.
4. `_finalLap()`: copy it from the reference into the class, just above `_write()`.
5. On a track change, clear the schedule: in `_tick`, change
   `this.lanes = null; this.laneNote = '';` to
   `this.lanes = null; this.laneNote = ''; this.rl = {};`.
6. The `_tick` and `state()` changes are already in B2 step 4.

Under caution nothing is applied, but the schedule keeps its `next` time. At
green the first change may come at once, which is still at least 30 s after
the last one.

### B4. The page: `app\superspeedway.html`

Compare yours with `reference\app\superspeedway.html` and add these parts:

- constants `PCTS5` (0-5 in 0.5 steps) and `SECS` (30, 45, 60, 90, 120, 180, 300);
- `ROWS.max` text, and `'max'` in the row buttons (label "Max");
- functions `passStatus()` and `randomStatus()`;
- the pull-out select uses `PCTS5`;
- a new **Passing boost** card after the Pull-out card: `pa-on`, `pa-pct`,
  `pa-ms`, `tot-cap`, and status `st-pass`;
- in the Lane card, under the three lanes: `rn-on`, `rn-min`, `rn-max`,
  `rn-mins`, `rn-maxs`, and status `st-random`. Each lane's own % select is
  disabled while random is on;
- in the RaceLab card: the `pr-on` checkbox ("Protected rows stay on for the
  whole race") and its description;
- handlers for all of them in `paint()`. Random settings save as
  `setDraft({ lanes: { random: { ... } } })`, passing as
  `setDraft({ pass: { ... } })`, protected rows as `OWN.setProtected(on)`;
- `paintStatus()`: set `st-pass` and `st-random`, and show each lane's % now;
- the 2 s poll: also repaint fully when `protectedAllRace` changes.

Every `id` used in a handler must exist in the HTML, and the reverse. Search
for each id in the file.

### B5. README text (CRLF, 80 columns)

In `README.txt`, in the `SUPERSPEEDWAY ADJUSTMENTS (main page card)` section,
replace the "Pull-out boost" item's `+2%` text if needed (it can now go up to
+5%), and add these items before the "- RaceLab's lane changes" item:

```
    - Passing boost: a car alongside a car in the next lane, and faster
      than it, gets +2% (up to +5%) until it is past, for at most 6
      seconds at a time. All the boosts on one car together are capped
      at +8% (can be changed).
    - Random lane amounts: each lane that is switched on gets a random
      boost between two amounts you pick, changed at a random time 30 to
      90 seconds after the last change (never sooner than 30 seconds),
      and every 5 seconds on the final lap.
```

and replace the RaceLab item with:

```
    - RaceLab's lane changes in protected rows (RaceLab default, More,
      Most or Max), the row-change followers, and "Protected rows stay on
      for the whole race" (RaceLab's FormationCalmFraction set to 1 at
      launch; your own value comes back when it is switched off).
```

Write the file with CRLF. Check that no line is over 80 characters:

```powershell
$p = 'G:\NR2003\AllInOne_NR2003\extra\root\README.txt'
(Get-Content $p | Where-Object { $_.Length -gt 80 }).Count   # must be 0
```

---

## PART C: TESTING AND DEPLOYING

### C1. Tests (run all of them after every change)

```powershell
cd G:\NR2003\AllInOne_NR2003\docs\QWEN_GUIDE\reference\tests
node new_features_test.js G:/NR2003/AllInOne_NR2003/app
node check-pages.js G:\NR2003\AllInOne_NR2003\app
node -e "require('G:/NR2003/AllInOne_NR2003/app/draftline/index.js'); require('G:/NR2003/AllInOne_NR2003/app/racelab/index.js'); console.log('load ok')"
node --check G:\NR2003\AllInOne_NR2003\app\main.js
node --check G:\NR2003\AllInOne_NR2003\app\preload.js
```

What to expect:

- `new_features_test.js` ends with `new feature tests passed: <number>`. It
  checks the settings, the 30 s minimum, the 5 s final lap, the passing boost,
  the 8% cap, final-lap detection from memory, and the RaceLab INI. For the
  INI it uses a temp copy; it never touches the real RaceLab folder.
- `check-pages.js` must say `0 bad`. A broken quote in an inline script once
  blanked a whole page.
- Then run the sentinel check from A2.

The reference code passes all of these against the 1.0.21 files. It also
passes the older draft-line, pull-out, lane-boost, AI-ownership and
lane-change tests. Only the pull-out "capped at 3%" check needed to change to
5%.

### C2. Deploying (ONLY when the user asks in that message)

1. Check that none of these are running: NR2003 (any `NR2003*.exe`), All In One
   NR2003, AI Enhanced. If any is running, ask the user to close it. Never
   kill it yourself.
   ```powershell
   Get-Process | Where-Object { $_.Name -match 'NR2003|All In One|AI.?Enhanced' } | Select-Object Name, Id
   ```
2. Run every test in C1.
3. Back up every install file you will replace, into
   `G:\NR2003\AllInOne_NR2003\backups\deploy_<yyyymmdd>_<name>\`, keeping the
   folder structure. Add a `NOTE.txt` listing new files (so an undo deletes
   them).
4. Copy only the changed files into
   `G:\NR2003\AIO Test\All In One NR2003\resources\app\` (README.txt goes in
   `G:\NR2003\AIO Test\All In One NR2003\`).
5. Compare hashes of source and install for each copied file.
6. Tell the user: what changed, the backup folder, how to undo, and the
   in-game checklist (C3). Say plainly that it has not been tested in game.

### C3. In-game checklist to give the user

1. Main page > SuperSpeedWay Adjustments: the new Passing boost card, Random
   amounts, the Max button and the "Protected rows stay on" box are there and
   save. Reopen the window and check they stayed.
2. Talladega or Daytona, with Passing boost on: the status line counts cars
   passing under green and 0 under caution.
3. Random amounts on (lane boost on, at least one lane on): the status shows
   the % per lane and a countdown. Changes come 30-90 s apart, and every 5 s
   on the white-flag lap.
4. With RaceLab owning racing grooves and "Protected rows stay on" on, launch
   through AIO: RaceLab's `SpinMod.ini` has `FormationCalmFraction=1`. The
   rows hold through the last laps. Switch it off, launch again: the old value
   is back.
5. Max level: rows switch more often than Most, with no extra crashes.

### C4. Mistakes to avoid (all of these have happened)

- Regenerating `main.js` from memory or an old copy: whole features vanished.
- IPC handlers that return `{ ok: true }` without saving anything.
- Reading `window.*` in `main.js`.
- Settings stored in a separate JSON file nobody reads. Use `config` and the
  service's `settings()`.
- Bumping the version and writing several summary documents instead of code.
- A Python write on Windows turning LF files into CRLF. Open files with
  `newline=''` or use Node.
- Assuming the Flag byte or the lap count without checking `racecontrol/addr.js`.
- Lowering RaceLab's settle laps to 0: cars get steered across the pack.
- Claiming something "works" in game. Only the user tests in game.
