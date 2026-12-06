# Tasks for Bionic: NR Career UI seasons, Crew Tablet, installer 1.0.91

Do the steps in order. Do one step per message, and check the result before the
next. Each step says what "done" means. If a step fails, stop and say what failed.
Do not report a step as done unless the file on disk has changed.

---

## Part 0. Rules (read before anything else)

1. Use the **shell** tool for every file and folder operation on `G:\`.
   `run_python` runs in a sandbox and cannot see `G:\`. Do not use it for files.
2. Read `G:\NR2003\AllInOne_NR2003\docs\QWEN_GUIDE\GUIDE.md` first.
3. Edit only these folders:
   - `G:\NR2003\AllInOne_NR2003\app`
   - `G:\NR2003\AllInOne_NR2003\extra\root`

   Never edit `app_1.0.x`, `backups`, `_sync*`, `dist*` or `G:\NR2003\AIONR2003_*`.
   The live app is `app\`. Older copies look the same but are backups.
4. Back up each file before its first change, into
   `G:\NR2003\AllInOne_NR2003\backups\pre_bionic_20261204\`.
5. Keep each file's line endings.
   - `extra\root\README.txt` is CRLF, plain ASCII, with lines of at most 80
     characters.
   - Most `app\` files are LF.
6. Never run `setup.exe` or any other downloaded .exe yourself. Ask the user.
7. Never start NR2003. The user does all the in-game tests.
8. After any change to an `.html` file, run this from
   `G:\NR2003\AllInOne_NR2003`, and fix anything it reports before going on:
   ```
   node docs/QWEN_GUIDE/reference/tests/check-pages.js app app/director
   ```
9. After any change to a `.js` file, run this and fix any errors:
   ```
   node --check <file>
   ```

---

## Part A. NR Career UI season compatibility (credit: TheN3gative1)

Goal: a season made in All In One can be opened in NR Career UI, and a career
from NR Career UI can be brought into All In One's Season mode.

### A1. Learn NR Career UI's formats (read only)
- The app is in `G:\NR2003\NR Career UI\NR Career UI\`.
  `NR Career UI - Browser Version.html` holds the same app code in one file.
  Search it, in 2000-character pieces, for:
  - what **Save** on the Calendar page writes: the career `.json` backup.
    List its top-level keys, and the keys of one series, one event and one
    result row.
  - how **Start Career** reads a season `.ini` (normally in
    `NASCAR Racing 2003 Season\series\`). Note the section and key names, and
    how a date and a track are written. Its instructions say a schedule that
    spans two years uses "2025/2026".
- Ask the user for one saved career `.json` (Calendar > Save in NR Career UI)
  and one season `.ini` they use. Put them in
  `G:\NR2003\AllInOne_NR2003\incoming\careerui\`.
- **Done when** you have written both formats, with real examples, into
  `incoming\careerui\FORMATS.md`.

### A2. Learn All In One's season format (read only)
- `app\season\store.js` keeps one `<id>.json` per season. Read `_file`, `list`
  and `get`.
- `app\season\engine.js` holds the race, entry and points shapes.
- `app\season\import.js` is the existing importer, for AutoStages. Copy its style:
  a UMD wrapper, pure functions, and no file access inside the parser.
- `app\season\index.js` holds the IPC handlers and the season service. Find how
  a season is created and saved, and how the AutoStages import is wired up.
- **Done when** `FORMATS.md` also describes All In One's season JSON, and has a
  table mapping each field to its NR Career UI equivalent. Mark the fields that
  have no equivalent on the other side.

### A3. Write the converter
- New file `app\season\careerui.js`, in the same UMD style as `import.js`, with
  these pure functions:
  - `toCareerSeasonIni(season)`: the schedule as an NR Career UI season `.ini`
    (text).
  - `toCareerJson(season)`: the series, events and results in NR Career UI's
    career `.json` shape.
  - `fromCareerJson(json, seriesName)`: an All In One season object, with the
    schedule, results by race, drivers and points system. Keep a points system
    All In One knows; otherwise use the custom points.
  - `fromCareerSeasonIni(text)`: an All In One season holding only the schedule.
- Driver names must match between apps. Use `Engine.keyOf` for matching, as
  `store.js` does.
- **Done when** a test script `incoming\careerui\roundtrip.js` does all of the
  following with no differences in schedule, finishing order or points:
  - loads the user's career `.json`;
  - converts it to All In One and back;
  - converts one existing All In One season (from `%APPDATA%\All In One NR2003`;
    find the seasons folder from `store.js`) to the career format and back.

### A4. Wire it into Season mode
- In `app\season\index.js`, add four IPC handlers next to the existing import:
  - `season:careerui-export-json`
  - `season:careerui-export-ini`
  - `season:careerui-import-json`
  - `season:careerui-import-ini`

  Each one uses `dialog.showSaveDialog` / `showOpenDialog` and the functions
  from A3. An import creates a new season through the store; it never
  overwrites an existing one.
- Expose them in `app\preload.js` the same way the other `season:` calls are
  exposed.
- In `app\season.html`, add an "NR Career UI" box with four buttons next to the
  existing import controls: Export career, Export season .ini, Import career,
  Import season .ini. Show the result or the error text under the buttons.
- **Done when** `node --check` passes on each changed `.js` file, `check-pages`
  reports 0 bad, and the buttons call the handlers. Search for each channel name
  in all three files.

### A5. Credit
- In `extra\root\README.txt`:
  - under the features, add a short "NR Career UI seasons (since 1.0.91)"
    entry explaining what moves each way;
  - under CREDITS, add: `NR Career UI season compatibility: thanks to
    TheN3gative1.`

  Keep to CRLF, ASCII and 80 columns.

---

## Part B. NR2003 Crew Tablet, fully built in

Goal: All In One installs, configures, switches on or off, and removes the Crew
Tablet itself, the same way it handles NR2003 Dynamic Rubber.

### B1. Get the tablet's files (the user runs the setup, not you)
- The setup is `G:\NR2003\nrcui\NR2003 Crew Tablet\setup.exe`. Its README says
  it:
  - copies the tablet into the game folder;
  - keeps existing tablet settings;
  - turns on telemetry in `core.ini` (`[Replay]` section), after backing up
    `core.ini` as `core.ini.before-crew-tablet`;
  - writes `NR2003CrewTablet.ini`.

  It needs ReShade 6 (32-bit, with add-on support).
- Ask the user to:
  1. Make a copy of the game folder, for example `G:\NR2003_tablet_test`.
  2. Run:
     ```
     setup.exe /install "G:\NR2003_tablet_test" /log G:\NR2003\AllInOne_NR2003\incoming\crewtablet\setup-log.txt
     ```
- Before and after that, list every file in the copy with its size and hash.
  The difference is the tablet's payload. Write the list and the `core.ini`
  change into `incoming\crewtablet\PAYLOAD.md`.
- Look in the payload files and the README for the author's name, and ask the
  user to confirm it.
- **Done when** `PAYLOAD.md` lists every added or changed file, the exact
  `core.ini` keys, and the author.

### B2. Ship the payload
- Copy the added files, without the user's `core.ini`, into
  `G:\NR2003\AllInOne_NR2003\app\crewtablet\payload\`, keeping their folder
  layout.
- Copy the tablet's `README.txt` into `app\crewtablet\payload\README-CrewTablet.txt`.

### B3. The service
- New file `app\crewtablet\index.js`, modeled on `app\rubber\index.js` (read it
  all first). It is a `CrewTabletService` with:
  - `status()`: whether ReShade with add-on support is in the game folder;
    whether the tablet is installed, and whether every file matches the
    payload; and whether telemetry is on in `core.ini`.
  - `install()`: refuse while NR2003 is running (use `gameRunning` like
    rubber). Then:
    - back up `core.ini` as `core.ini.before-crew-tablet` if that file does not
      exist yet;
    - copy the payload;
    - set the `[Replay]` keys;
    - keep an existing `NR2003CrewTablet.ini`.
  - `setEnabled(on)`: switch the add-on on or off without deleting it. Find how
    in B1: for example by renaming the `.addon` file, as Dynamic Rubber does.
  - `uninstall()`: remove the payload files and put `core.ini` back from its
    backup.
  - `getSettings()` / `setSettings(obj)`: read and write `NR2003CrewTablet.ini`.
    The keys are Size, TeamColor, ToggleKey, Fov, CursorSpeed and the sessions
    that get the tablet. Keep any other lines unchanged.
  - `registerIpc({ ipcMain })`: `crewtablet:status`, `crewtablet:install`,
    `crewtablet:enable`, `crewtablet:uninstall`, `crewtablet:get-settings` and
    `crewtablet:set-settings`.
- Wire it into `app\main.js` next to the rubber service (search for
  `RubberService`), and add a window opener like `rubberWindow`.

### B4. The page
- New `app\crewtablet.html`, styled like `app\rubber.html`, with:
  - the status lines from `status()`;
  - Install, On/Off and Uninstall buttons;
  - a settings form for the ini keys, with a Save button;
  - a short "How to use" box: Drive in practice / happy hour / testing, then
    REQUEST TABLET on the CREW CHIEF card, SEND TO CREW, and HAND BACK.
- In `app\preload.js`, expose the `crewtablet:` calls.
- In `app\index.html` and `app\renderer.js`, add a "Crew Tablet" card that opens
  the page, next to the Dynamic Rubber card.
- **Done when** `check-pages` reports 0 bad, `node --check` passes, and a test
  script `incoming\crewtablet\service_test.js` does all of the following and
  checks each result:
  - points the service at a temporary fake game folder (empty files only);
  - runs install;
  - runs status;
  - switches it off and on;
  - saves settings;
  - uninstalls, and checks that `core.ini` is back byte for byte.

### B5. Credit
- In `extra\root\README.txt`:
  - add a "Crew Tablet (since 1.0.91)" feature entry;
  - under CREDITS, add: `NR2003 Crew Tablet by <author from B1>.`

  If the tablet has its own license file, copy it into `extra\root\licenses\`.

---

## Part C. Version 1.0.91 and the installer

### C1. Version
- In `app\package.json`, set `"version": "1.0.91"`. Change nothing else in that
  file.

### C2. Final checks
- Run `check-pages`, and `node --check` on every `.js` file you changed.
- Run the A3 and B4 test scripts again.
- List every file you changed or added, so the user can review the list.
- Ask the user to test in game before the installer is shared.

### C3. Build the installer
- No NR2003 or All In One process may be running from `G:\NR2003`. If one is,
  ask the user to close it.
- Drive C is almost full, so the build must use G for temporary files and
  output. Run this in PowerShell (it takes several minutes):
  ```
  cd G:\NR2003\AllInOne_NR2003
  New-Item -ItemType Directory -Force G:\_tmp_build | Out-Null
  $env:TMP='G:\_tmp_build'; $env:TEMP='G:\_tmp_build'; $env:ELECTRON_BUILDER_CACHE='G:\_tmp_build\eb_cache'
  npx electron-builder --win nsis --x64 "--config.directories.output=G:/AIO_build1091"
  ```
- Copy `G:\AIO_build1091` into
  `G:\NR2003\AllInOne_NR2003\dist-installer-1.0.91`.
- **Done when** these are all true:
  - `dist-installer-1.0.91\All-In-One-NR2003-Setup-1.0.91.exe` exists;
  - `dist-installer-1.0.91\win-unpacked\resources\app\package.json` says
    1.0.91;
  - that `app` folder contains `season\careerui.js`, `crewtablet\index.js` and
    `crewtablet.html`;
  - `win-unpacked\README.txt` has both new credits.

  Do not run the installer. The user installs it.
