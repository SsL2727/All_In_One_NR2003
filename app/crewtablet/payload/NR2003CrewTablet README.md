# NR2003 Crew Tablet

A ReShade add-on (`NR2003CrewTablet.addon32`) for practice, happy hour and testing. When you sit in your pit stall, a small **CREW CHIEF** card offers **REQUEST TABLET**. Click it and a crew member unlatches and drops the window net, then hands a 3D rugged tablet in from the left. You hold it in the car: there are no hands on screen. **HAND BACK** returns it, and the net goes back up. The tablet is also taken back when you leave the stall or the car.

You use the tablet with the mouse. Its pointer follows the Windows cursor, which the game hides in the car. **FULL SCREEN** brings the tablet up to fill the view, and **SMALLER** puts it back.

## Pages

- **TIMING:** the whole field. Sort it by best lap, 5-lap average or 10-lap average. It shows mph, gap, interval, last lap and laps run, with your row highlighted.
- **MY RUN:** position, best and ideal lap, sector splits, consistency, falloff, a lap-time chart, and a speed trace of your last lap against your best.
- **TIRES:** inside, middle and outside temps (°F) for each tire at the end of the run, and cold → hot pressures.
- **CAR DATA:** top and minimum speed, rpm, % full throttle and braking, lateral and brake g, shock travel, loads, and handling balance by corner phase.
- **SETUP:** 24 adjustments in five groups:
  - Tires: four pressures.
  - Springs: four rates.
  - Shocks: bump and rebound on each corner.
  - Alignment: LF/RF camber and caster.
  - Chassis: track bar LR/RR, wedge and brake bias.

  Use − / + on each row. Your pending changes are listed with their before → after values. The crew chief's notes offer one-tap changes, such as **WEDGE +25**, based on your last run.

## Sending changes to the crew

**SEND TO CREW** shows a short **ADJUSTMENTS** checklist, then puts the setup on the car while you stay seated:

1. The new values are written into the game's garage setup and the car's current setup in memory.
2. The car is reset in its stall with Shift+R. If that does nothing within 1.2 s, the crew uses the in-car Esc menu's **Return to Pit** instead, hidden behind a brief fade. The add-on remembers which method works.
3. The tablet takes the new setup as the car's setup. The game only sends a fresh setup through telemetry when you leave the garage, so the add-on can't wait for that report.

The game window must be in front, because the keys are sent as normal input. Your changes are also kept in the garage setup.

## Data

Everything comes from NR2003's own Papyrus telemetry. `core.ini` `[Replay] record_telem=1` (already set) makes the game publish it on the shared-memory queue `@Papyrus@NR2003@Data`. The add-on reads that queue with its own cursor and never interferes with the game. The data it uses:
- driver entries
- session info
- lap crossings and standings
- car setup and pit stops
- in-car state
- chassis, wheel and driveline data
- tire temps
- driver input

## Settings: `NR2003CrewTablet.ini` (beside NR2003.exe)

- `Enabled`, `Practice`, `Testing`: where the tablet is offered.
- `Size`: the tablet width as a share of the screen (0.35–0.8).
- `TeamColor`: the car-number plate and crew colour (hex RRGGBB).
- `ToggleKey`: an optional key to request or hand back the tablet (a virtual-key code; 84 = T).
- `Fov`: the fallback vertical field of view for the 3D tablet and net. Normally the add-on reads the game's own.
- `CursorSpeed`: the pointer speed when the game holds the Windows cursor.
- `AlwaysShow=1`: test only.

## Build / files

- `build.cmd`: builds the add-on (VS 2022 Build Tools, ReShade SDK from the Career Mode project).
- `telemetry.h`: the feed reader, the data model and the lap, run and handling analysis.
- `board.h`: timing, run data and the crew chief's notes.
- `setup.h`: the adjustable items, their ranges and steps, and the help text.
- `garage.h`: finding and writing the setup in the game's memory, and sending keys and clicks to the game.
- `screen_ui.h`: GDI+ drawing of the tablet screen (1536×1000). It is drawn on a worker thread.
- `scene3d.h`: the 3D tablet and the window net, drawn with the game's own perspective.
- `crew_tablet.cpp`: ReShade glue, the hand-off animation, the pointer and the crew cycle.
- `tests\preview.cpp` (`tests\build_preview.cmd`): renders every page offline with sample data.

**Test aids** (files beside NR2003.exe; each is deleted once it has been read):
- `NR2003CrewTablet.shot`: the first line is a name. Saves one screenshot named `Crew-Tablet-<name>`.
- `NR2003CrewTablet.cmd`: one command, such as `request`, `handback`, `tab N`, `plus ITEM`, `send` or `reset`.

**In-game test, 2026-11-23, Chicagoland practice:**
- **Worked:**
  - Request card and pointer.
  - Net drop and the tablet arriving from the left.
  - Full screen.
  - − / + clicks.
  - **SEND TO CREW:** Shift+R reset the car in the stall, and the game's own tire display showed the new RF pressure (49.5 → 50.5) without leaving the car.
- **Found:** the tablet kept the change listed as pending, because the game doesn't re-send the setup after a reset.
- **Fixed in this build:** the tablet now takes the crew's setup as the car's setup. The user confirmed in the game that it works.
