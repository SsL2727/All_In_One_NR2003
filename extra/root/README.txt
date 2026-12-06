================================================================================
  ALL IN ONE NR2003  -  version 1.0.11
  An overlay, race control and AI companion for NASCAR Racing 2003 Season
================================================================================

All In One NR2003 brings several community-made NR2003 tools together in one
app: broadcast-style overlays, stage racing, a season tracker, race control
(cautions, pace car, qualifying), AI pit strategy, AI Enhanced, a TV director,
Dynamic Rubber, the Crew Tablet, Draw Call Increase and RaceLab.

It is an UNOFFICIAL, community-made build. It is NOT the original Project
SteelFire Overlays, and it is not made by, or supported by, the authors of the
tools it is built from. Please see CREDITS at the end of this file and support
the original authors.

You need your own installed copy of NASCAR Racing 2003 Season.


--------------------------------------------------------------------------------
  CONTENTS
--------------------------------------------------------------------------------
   1. Requirements
   2. Installing
   3. First start
   4. Launching a race
   5. Features
   6. Hotkeys
   7. Mobile (phone) access
   8. AI Enhanced
   9. RaceLab (included)
  10. Dynamic Rubber, Draw Call Increase and the Crew Tablet
  11. CrashCatch (crash and freeze reports)
  12. Where your settings are kept
  13. Troubleshooting
  14. Uninstalling
  15. CREDITS
  16. Licenses


--------------------------------------------------------------------------------
  1. REQUIREMENTS
--------------------------------------------------------------------------------
  - Windows 10 or 11, 64-bit.
  - NASCAR Racing 2003 Season, installed, with a player profile created in the
    game. The game must have been run at least once.
  - Administrator rights. NR2003 runs as administrator, and the app has to
    read the game's memory, so it asks for them too.


--------------------------------------------------------------------------------
  2. INSTALLING
--------------------------------------------------------------------------------
  1. Run All-In-One-NR2003-Setup-1.0.11.exe and accept the Windows prompt.
  2. Choose the install folder. The default works.
  3. Start All In One NR2003 from the desktop or Start menu shortcut.

  Updating from an older version: install over it. Your settings are kept
  (see section 12).

  The installer is not code-signed. Windows SmartScreen may show
  "Windows protected your PC". Click "More info", then "Run anyway".


--------------------------------------------------------------------------------
  3. FIRST START
--------------------------------------------------------------------------------
  1. On the main page, click the NR2003 path box and pick your game's EXE
     (usually NR2003.exe in the game folder).
  2. Pick your player profile from the player list. It is how the overlays
     know which car is yours.
  3. Switch the features you want on or off on the main page. Each card opens
     its own settings window.

  The install folder also has an "NR2003 game exe" folder with an NR2003.exe
  build that the memory features were made for. Only use it if your own EXE
  doesn't work with them. Keep a backup of your own EXE first.

  Run only one All In One NR2003 at a time. Every copy shares the same
  settings, and two copies on the same race multiply each other's AI
  changes (AI cars reached 230 mph). Since 1.0.79 a second copy only
  brings the first one's window forward. Copies older than 1.0.79 do not
  check, so close them yourself.


--------------------------------------------------------------------------------
  4. LAUNCHING A RACE
--------------------------------------------------------------------------------
  Always start the game with the "Launch NR2003" button. The button:
    - starts the data shim and bridge that feed the overlays,
    - starts NR2003 (through RaceLab, if RaceLab is switched on),
    - opens your overlays once the game is up.

  If you start NR2003 some other way, the overlays and the bridge do not
  start. Close the game and launch it from the app instead.

  When NR2003 closes, the overlays close with it.


--------------------------------------------------------------------------------
  5. FEATURES
--------------------------------------------------------------------------------
  OVERLAYS
    Live timing tower, relative, track map, standings, leader board, points
    table, top 3, driver info banner, flags and more. Use the Layout Editor to
    place and size them, and Edit Mode to drag them on screen.

  STAGE RACING
    Set the number of stages and their lengths, and whether a stage ends with
    a caution or with no caution. Stage results and stage points go to the
    Season Tracker.

  SEASON TRACKER
    Points, stage points and season-long standings, with The Chase / playoffs.
    There are official points systems for NASCAR, IndyCar and F1, plus
    schedules, rivals, career stats and result cards. A race only counts when
    it is activated in the tracker.

  SEASON ALLIES AND RIVALS (since 1.0.80; Season Manager, Rivals tab, or the
  Season Tracker card on the main page)
    - Each season picks who runs its allies and rivals: RaceLab's allies and
      rivals, or AIMOD's rivals. New seasons start
      with RaceLab. A season made before 1.0.80 follows AI Ownership (allies
      or rivals given to RaceLab means RaceLab) until you pick one.
    - RaceLab's allies and rivals run only in a race you activate for a
      season set to RaceLab ("Count this race"). In any other race they
      are off.
    - Each such season keeps its own RaceLab relationship ledger. It goes
      into RaceLab when NR2003 is launched from All In One NR2003 and is
      saved back to the season when the game closes. RaceLab's own file is
      put back each time. A season can start empty or from a copy of
      RaceLab's own file, and its ledger can be cleared.
    - Switching the active season while NR2003 runs keeps RaceLab's allies
      and rivals off until NR2003 is started again for the new season.
    - The Rivals tab lists the season's strongest RaceLab rivals and
      allies, and the feuds saved with every counted race.
    - AIMOD's racing intensity is a separate switch next to it (same as AI
      Ownership: Racing intensity). It runs alongside RaceLab's allies and
      rivals: AIMOD's own rivals stand aside, its intensity keeps going.
      Switching it on also sets AIMOD's intensity mode to on if it was
      off. AIMOD's rivals need it.

  GUARANTEED STARTERS (Season Tracker, Schedule tab)
    - "The top 35 in owner points are locked into every race": the old
      NASCAR rule. The number can be changed. It counts from the second race
      on, once there are owner points.
    - Chartered cars: car numbers that start every race. Set them for the
      whole season, or for one race in the schedule's Charters column (a
      race's own list is used instead of the season's).
    How it works: every guaranteed car stays in the roster NR2003 picks the
    field from, and the other places are drawn at random, as the game does.
    With a qualifying field size set in RaceControl's qualifying, a
    guaranteed car is never cut and the other places go to the fastest of
    the rest. When a track takes fewer cars than there are chartered cars,
    the game picks the field from the chartered cars only. A guaranteed
    number that is not in your roster can't be added; RaceControl's Field
    section lists any that are missing. It applies to the active season.

  EXHIBITIONS: THE CLASH AND THE ALL-STAR RACE (Season Tracker, Schedule)
    Add The Clash, an All-Star Race and an All-Star Open (a qualifier
    whose top finishers transfer in) to a season's schedule, or set any
    scheduled race's Type. They award no points and count for nothing:
    no win, start or other statistic, and no playoff spot. "Who makes
    it..." sets each one's own rules, any of: this season's race, pole
    or stage winners, the top N in points, last season's race or pole
    winners, past champions, past winners of the event, the top N of
    another race (the Open), cars always in (a fan vote), cars never
    in, and a car limit (the best in points stay). The starting rules
    are editable examples, not official ones. Before the race only the
    cars that qualify are left in the AI roster; your own car always
    races. "Who makes it now?" shows the field and why each car is in.

  NR CAREER UI SEASONS (since 1.0.92; Season Tracker, Setup tab)
    Move a season to or from NR Career UI (by Scott Boyden). Imports
    always make a new season; nothing is overwritten.
    - Export season .ini: the schedule as a season file with the
      [ Season ] name and year NR Career UI's Begin Career reads. A
      schedule that runs past December gets a year like 2025/2026.
    - Export career save: the calendar, every race's finishing order
      (start, car, laps, laps led, status), pole and most laps led, and
      the points system, as a save for NR Career UI's Calendar > Load.
      Begin Career with the exported .ini first, then Load the save.
      Enter your driver name as it is in NR2003's results.
    - Points: NASCAR 2025-style tables become NR Career UI's 2011-2025,
      2026 its Chase table, 1975-2003 its Latford; any other system is
      sent as its Custom table with the lap-led, most-led and pole
      bonuses. Stage points, the fastest-lap point and the playoffs
      don't move, as NR Career UI has none of them.
    - Import career save: the calendar, the race results and the points
      system come in; tracks are matched to your installed ones by name.
      Exhibitions and races after a race with no results stay out.
    - Import season .ini: the schedule only, with its track folders.

  SCORE4 STATISTICS (since 1.0.94; Season Tracker, Stats, Standings and
  Races tabs)
    The statistics Score4 (by Gabriel Albano) kept for a season:
    - Stats tab: the season's total laps and miles; per driver miles,
      %LC (laps completed out of the season's laps), %LOC (laps led out
      of the laps the driver completed) and %LOT (laps led out of the
      season's laps). Miles are laps times the track's length from its
      track.ini.
    - Season leaders: the top 5 in starts, wins, top 5s, top 10s, poles,
      laps, laps led and miles.
    - Season records: most lead changes, most leaders, most and fewest
      cautions, most cars running at the finish, most DNFs, and the
      closest and biggest margin of victory.
    - Standings: points behind the driver one place ahead (Next).
    - Races tab: each race's pole sitter and margin of victory, and each
      car's interval to the winner in the race details.
    Laps, miles and the records come from races All In One NR2003
    tracked (imported AutoStages races have no lap data). The margin and
    the intervals are kept for races tracked from 1.0.94 on.

  RACE CONTROL (from RaceControl and QualControl)
    Realistic cautions and mechanical-failure cautions, pace car pickup and
    pace laps, wave-arounds, lucky dog, one-to-go and restart order.
    No contact under caution: from the moment the pace car comes out
    until the green, cars pass through each other (the first seconds
    after the yellow are left alone so the crash plays out). Minimum
    speed rule: the restart lap and laps run under the yellow do not
    count, and race_control.log says when a black-flagged car is out.
    Qualifying control: practice-order timing, keeping or re-applying saved
    results, and merging cars into the field.
    Telemetry (RaceControl 2.0, Qualifying page):
    - The AI's in-car steering wheel and arms follow their real steering
      (on by default; a small change in NR2003's memory, put back when it
      is switched off).
    - A strip over the game: the car's throttle and brake over the last
      few seconds and a steering wheel that turns with it (the car on
      the timing box in qualifying, the car on TV otherwise). The AI have
      no brake value, so the brake is worked out from how hard the car
      slows with the throttle off.
    - A telemetry window: speed, throttle, brake, steering and the time
      gained or lost round the lap, for any laps recorded in qualifying,
      lined up by where on track each car was.

  AIMOD & AI TWEAKS (AIMOD 2.2)
    AI pit strategy: crew chief decisions, fuel and tire calls, driver plans,
    racing intensity and rivals, a scanner radio with subtitles, and the pit
    board. AI Editing tweaks adjust AI driver values.
    Sound sets (AIMOD 2.2, Setup tab): a folder of loose WAV files per
    series, copied into NR2003's sound folder while the game is closed.
    Every file is checked first (16-bit, 22050 Hz, the game's channel
    count), the game's own loose sounds are kept once in
    sound\_stock_backup, only files AIMOD wrote are ever replaced, and
    "Put the original sounds back" undoes it.

  AI ENHANCED
    Since 1.0.71 AI Enhanced is built into All In One NR2003: you never
    need to open the AI Enhanced program. The AI Enhanced page has all
    of it: grip by lane and rubber build-up (with random rubber), every
    special mode (MultiGroove, side drafting, tandem drafting, single
    pack, pit adjustments, long run spread, self spins), Awareness,
    race triggers, presets, the INI Files tab and the Lap File Editor.
    Your settings for the AI Enhanced program were carried over once.
    Each part runs only while AI Ownership gives it to AI Enhanced; a
    mode another app owns waits and says so on the Special modes tab.
    Single pack and pit adjustments were ported from the program's code
    and have not yet been compared with the program running.
    The INI Files and Race triggers tabs are AI Enhanced's own tabs,
    part of the built-in engine; they are not the INI tweaks removed in
    1.0.53.
    Lap File Editor: AI Enhanced's editor, plus the track's walls (an
    orange line, read from the track's own geometry in its .dat; drawn
    only when it lines up with the lap files). With NR2003 closed you can
    still look at any track's lap files and walls; editing needs the
    race loaded. It is under AI driving, so you can edit during a race.
    Save & Close keeps your changes for that track: they go back into
    the game at every race there, and a restart or a race trigger no
    longer puts the old lines back. "Use the track's own lines" in the
    editor forgets them. The track's .lp files are never changed.
    Fixed in 1.0.76: the built-in engine changed engine constants every
    car shares (your car's "slot" in AI Enhanced) using fixed numbers
    from AI Enhanced v0_2_2b, so the AI could run 15 mph too fast at
    Daytona once the lap lines were found, even after AI Enhanced was
    switched off. It now keeps the game's own values and only changes
    them while your car's factor is not 1.
    The original program can still be chosen under Advanced & log
    ("Which AI Enhanced runs"); it then runs hidden, as before.

  TRACK SETTINGS (main page card)
    Since 1.0.71 the page lists your track folders, so you can save for
    any track while NR2003 is closed (the last track NR2003 loaded is
    offered first).
    Save your settings for one track folder (for example
    daytona_bbmc_2020) and they load by themselves whenever NR2003 loads
    that folder; your general settings come back when you leave it. A set
    holds RaceControl, the stage plan, AIMOD, AI adjustments, the
    SuperSpeedWay adjustments, RaceLab's racing choices and AI Enhanced.
    RaceLab reads its own choices only when it starts, so those reach it
    at the next launch from All In One NR2003; the rest change at once.
    "Copy to it" starts another track folder from a saved set (for
    example a new version of a track from the old one's settings).
    "Export" (since 1.0.51) saves a track's set to a .aiotrack.json file
    to share; "Import a shared track's settings" saves one under the
    track folder named in it (or the one typed in the box), and loads it
    at once if that track's set is in use. Only the per-track values are
    in the file (no folders, ports or window positions); parts this
    version does not know are left out and listed.

  SUPERSPEEDWAY ADJUSTMENTS (main page card)
    Since 1.0.75 these are back to how they were in 1.0.69: the
    front-runner attacks (1.0.71), "only for cars in a draft" (1.0.73)
    and the top speed limit (1.0.74) were taken out.
    At every superspeedway: each track whose track.ini says
    track_type = 4 (Daytona, Talladega and any other track built as one;
    a track with no loose track.ini counts when it is named Daytona or
    Talladega). Not road or beach courses. Only under green, and only to
    AI cars (never your car). Each part has its own
    on/off switch:
    Since 1.0.81 these boosts and the built-in AI Enhanced share one
    record of each car's real engine value. Before, when one handed the
    engine value to the other (for example while AI Enhanced looked up
    the track at the start), each boosted the other's boosted value, so
    AI cars could go well over 210 mph at Daytona.
    - Draft lines: cars running nose to tail in one line go a little
      faster the longer the line is: +1% for a 2-car line, rising to +3%
      for a line of 8 cars or more (all three can be changed). Every car
      in the line gets it, the leader too.
    - Pull-out boost: a car that pulls out of a line to make a move gets
      +2% (up to +5%) for 3 seconds, or until it tucks in behind a car
      again (both can be changed).
    - Passing boost: a car alongside a car in the next lane, and faster
      than it, gets +2% (up to +5%) until it is past, for at most 6
      seconds at a time. All the boosts on one car together are capped
      at +8% (can be changed).
    - Lane speed boost: the track between its maxrace (inside) and
      minrace (outside) lines is split into bottom, middle and top lanes.
      Switch on any lane and give it its own boost, up to +3%. It needs
      the track's minrace.lp and maxrace.lp files.
    - Random lane amounts: each lane that is switched on gets a random
      boost between two amounts you pick, changed at a random time 30 to
      90 seconds after the last change (never sooner than 30 seconds),
      and every 5 seconds on the final lap.
    - RaceLab's lane changes in protected rows (RaceLab default, More,
      Most or Max), the row-change followers, and "Protected rows stay on
      for the whole race" (RaceLab's FormationCalmFraction set to 1 at
      launch; your own value comes back when it is switched off). RaceLab
      allows at most 90% of the race, so since 1.0.41 All In One NR2003
      also sets RaceLab's window to 100% in its memory while it runs.
    - Room to get back into a row (since 1.0.77): how much clear track
      RaceLab needs before a car goes back into its assigned row after
      a pass. RaceLab default (18 m ahead / 12 m behind, now the
      default), Safer (36 / 24) or Widest (72 / 48). Widest was the
      only choice before: in a 40-car pack it was never clear, so cars
      that dropped to the inside stayed there and the field ran single
      file along the bottom.
    - RaceLab's lap count after a restarted race (since 1.0.41): RaceLab
      counts the race's laps itself and only starts over at a new
      session, so a restarted race kept the last run's laps and the
      protected rows ended early (lap 18 of 50 in one race). When RaceLab
      is more than a lap ahead of NR2003's own count in a race, All In One
      NR2003 brings RaceLab's count back to NR2003's.
    - Safe row changes (when RaceLab owns the grooves): before a car
      changes lane, RaceLab checks the path is clear 24 units behind and
      36 ahead (48 / 72 when returning to a row), and that no car's body
      is over the target line (a 2.1 side margin; RaceLab's own 1.1 let
      cars merge into a car sitting just beside the line). Until 1.0.36
      these changes were never actually made. racelab-safety.log says
      when they are on.
    - 100% passing aggression at the finish (any track, when RaceLab owns
      passing): for the final 1 to 10 laps you pick, every AI driver's
      pass-attempt chance is 100%. RaceLab's own late-race setting can't
      go below the final 5% of a race, so All In One NR2003 follows
      NR2003's lap count and switches it on in RaceLab right then.
    - Rows from the start of lap 1 (when RaceLab owns the grooves; on
      since 1.0.85): RaceLab picks which car goes in which protected
      row after a full settle lap. With this on, All In One NR2003
      follows NR2003's green flag and has RaceLab pick the rows at the
      green flag (or 5 to 60 seconds later, you choose), so the rows
      hold from the start of lap 1. The row lines are already loaded
      from disk with the track; only the car-to-row choice is made
      each race, from where the cars start. Restarts keep their
      settle lap.
    - Random row targets (when RaceLab owns the grooves; since 1.0.51):
      RaceLab's row targets say how many cars the outside, middle and
      inside protected rows hold. It plans them at the formation and
      keeps the rows that full, moving cars across when a row is more
      than two off. With this on, All In One NR2003 gives RaceLab a new
      split every 30-600 s (you choose) under green: the same number of
      cars, each row within 1-8 cars (you choose) of RaceLab's own plan,
      so rows grow and shrink and cars change rows by RaceLab's own
      rules. RaceLab's split comes back under caution, for the last two
      laps and when it is off; a restart's new plan becomes the base.
      Only RaceLab's memory is changed (never its files), only for the
      RaceLab build it was made for. Messages go to racelab-safety.log.
    - NR2003 does the passing, rows stay on (when RaceLab owns the
      grooves; since 1.0.69): RaceLab's row hold steers every held car
      back to its row, so NR2003's own AI could never pass. With this
      on, when NR2003's AI asks to change lanes with a car right ahead
      of it, RaceLab lets go of that one car and the game's AI makes
      the pass as in the regular game. Once the car stops moving
      sideways, RaceLab holds it again in the row it is in (only when
      nothing is beside it). Up to 2-20 cars (you choose) at once.
      Switching it on gives passing to NR2003 in AI Ownership, so
      RaceLab's own passing moves stop from the next launch; switching
      it off gives passing back. Only RaceLab's memory is changed, only
      for the RaceLab build it was made for. A 10 s summary goes to
      racelab-safety.log.
    - Passing lanes from the edge rows (since 1.0.82, whenever RaceLab
      owns the grooves): when RaceLab owns passing, a car held in the
      inside row no longer picks the lane below it, and a car in the
      outside row no longer picks the lane above it. About a third of
      RaceLab's pass attempts in a 1.0.81 race went there and none got
      there (the row hold keeps the car in its row), while the car still
      got its attack speed push. That side now reads as occupied, so
      RaceLab takes the other side when it is clear, or waits. No
      safety gap is changed.
    - Let a car pull out of single file to pass (since 1.0.83, on;
      when RaceLab owns the grooves and passing): RaceLab counted the car
      bump drafting right behind a car in its own line as in the way, so
      in single file no car could pull out to pass. That one car is now
      left out of the check; cars ahead, alongside and in the lane the
      car moves to still block. A car may not pull out to the same side
      as the car it is passing while that car is pulling out (3 s).
      Switch it off on the SuperSpeedWay Adjustments page if cars touch.
      Since 1.0.84 the same switch covers a car going back to a row:
      the cars nose to tail ahead and behind it in its own line no longer
      count as in the way, so it is not left unheld, drifting, while it
      waits for the whole line to pass.
    - Finish lane changes (since 1.0.84, on): a pass has 3 seconds.
      When time ran out RaceLab sent the car back to its old row, even
      when it had already moved over. Now a car that moved 0.6 m or more
      towards its pass side keeps the next row on that side and
      RaceLab's rejoin finishes the move with its own clear-path test;
      if that row is not clear it goes to a row that is, as before.
    - Bottom row moves up (since 1.0.85, on): RaceLab only lets a
      passing car move over; NR2003's own AI steers, and at Daytona
      and Talladega it keeps to the bottom groove, so bottom-row cars
      hardly moved when they pulled out to pass, while top-row cars
      drifted into the middle. Now a bottom-row car whose pass up the
      track runs out of time takes the middle row, and RaceLab's
      rejoin steers it there with its own clear-path test; if the
      middle is not clear it waits, or goes back to the bottom row.
      Since 1.0.86 a climbing car counts the bottom-row cars ahead and
      behind it as its own row even when they sit a little up the
      track, and it needs 8 m behind / 10 m ahead clear in the middle
      (RaceLab: 12 / 18), so it finds room far more often.
    - Edge rows for cars not held (since 1.0.86): a car that RaceLab
      was not holding in a row (its rejoin waiting for room) could still
      take the passing lane beyond the bottom or top row. In a 1.0.85
      race #10 did that on the inside of #35 and both went below the
      track. Such a car now goes by its assigned row, like a held one.
    - Row change clearance fix (since 1.0.85): All In One NR2003 widens
      RaceLab's row change check to 24 m behind and 36 m ahead. Up to
      1.0.84 it wrote those numbers into the wrong place, so the check
      looked at a strip from the car out past the inside edge and the
      car's own nose-to-tail line always blocked it: a car given
      another row was sent straight back. Now the window is right, and
      with "Let a car pull out of single file" on, the cars ahead and
      behind in the car's own line are left out of it, as for rejoins.
    - Followers that never moved (since 1.0.89, on with the row
      followers or the lane guards): when a
      car changes rows, RaceLab asks nearby cars to follow it. When
      the follow ended RaceLab gave the follower the new row even if
      it had not moved, and then pulled it across with no clear-path
      check. In a 1.0.88 race #5 followed #54 down, never moved, was
      given the bottom row 6 m away and was pulled into #10, which
      was already there. Now a follower that did not move 0.6 m or
      more towards the new row keeps its old row.
      Since 1.0.90 it also keeps its old row when a car is alongside
      it in the new row. In a 1.0.89 race #38 had moved 1 m towards
      the bottom row, was given it with #36 already there beside it,
      and was pushed down into #36 until they crashed.
    - Track Settings and AI Enhanced INI values (since 1.0.89): with
      "keep changes" on, a lap trigger preset (for example Chaos at 1
      to go) was saved as the track's own values, and on a track change
      the old track's set could take the new track's preset values.
      Now a set keeps the values from before the trigger fired and
      from before the track changed. Turning lap lines on no longer
      puts a preset's INI values back over yours when a set loads.
    - Yielded car rejoin (since 1.0.82; RaceLab page, Traffic tab): how
      long a slow car that moved out of the way waits before it comes
      back up (RaceLab default 3000 ms, 1000-30000) and how much clear
      room it needs behind it (default 100 m, 30-400). In a 1.0.81 race
      a slow car sent back after 3 s hit a pack car side-on.
    The speed boosts raise each AI car's engine value, the one AI
    Enhanced's drafting modes use, and work with or without AI Enhanced
    and RaceLab. Boosts on the same car are multiplied together.

  RACEVISION / TV DIRECTOR
    An automatic TV director: camera switching, camera sets, broadcast
    graphics, replays with a tape transport, smart slow motion and replay
    wipes, highlights, an overlay editor and a phone remote.
    A crash replay's first angle starts 9 seconds before the crash's
    first contact, so it shows how it started (the other angles start 4
    seconds before their own car's hit).
    Under each caution, after its crash replay, the best moments since
    the start or the previous caution are replayed (cut short at one to
    go, never into the green). After the finish replay, a highlights
    pack of the whole race plays. Both only show what is still on
    NR2003's replay tape: about 20 minutes with the game's default
    replay memory.
    Passes for the lead (since 1.0.87) are highlights too: every
    green-flag pass for the lead goes on the Replays list (PASS FOR THE
    LEAD) and into those packs. Pass highlights keep their gap (one
    every 180 game seconds, the better one stays).
    Director view (in a browser, from RaceVision's page): the track map,
    the car on air, the field and the decision timeline, plus RaceVision
    2.0's panels: Drivers and Cameras (click one to put it on air),
    Up next (line drivers and cameras up, take them by hand or every
    few seconds), Replays (wrecks, highlights and cautions to replay)
    and Playback (NR2003's replay tape). Each panel folds shut from its
    title.

  GAUGE DASHBOARD AND LEADER BOARD (SimHub dashboards, built in)
    Since 1.0.72 two SimHub dashboards are overlays of their own, fed by
    All In One NR2003's telemetry (SimHub is not needed). Turn them on in
    the Layout Editor; both start off and at half size.
    - Gauge Dashboard (beto_225): RPM, fuel pressure, oil pressure, oil
      and water temperature and volts gauges with their warning lights,
      speed, gear and an LCD with current, last, average and best lap.
      As in the original, the fuel level gauge is not shown for NR2003
      (NR2003 does not report the fuel level).
    - Leader Board (Carlos Martinez): 46 cars in two columns (position,
      car, driver, laps, last lap, gap, best lap, pit / out / fastest lap
      / checkered flags), your position, lap count, time left, the flag,
      the track logo and your current, last, average and best lap, laps
      led and lead changes. Lead changes (and laps led, when the game
      feed has no count of its own) are counted from when the overlay
      first sees the race.

  LAYOUT EDITOR
    Arrange and style the overlays. Layouts can be saved and switched.
    Its broadcast graphics panel has an on/off switch for every graphic
    shown over the game: RaceControl's cone board, caution panel,
    qualifying box, your-run banner and game paused card; AIMOD's pit board,
    rivals card and radio subtitles; and the TV director's driver tag,
    battle box, on-board dash, position changes, replay banner and replay
    wipe.
    Graphics monitor (since 1.0.82): "Same monitor as NR2003" (the
    default) puts the graphics on whichever monitor the game runs on and
    moves them if the game moves to another one. Pick a monitor instead to
    keep them there. On a monitor other than the primary one the graphics
    are now raised over a full-screen game without being moved.

  PIT & KEYS (NRAssistant, built in)
    Since 1.0.72 the features of Samuli Takala's NRAssistant 0.9.3 that
    work with NR2003 are on the Pit & Keys page (During the race):
    - F11 / F12 go to the previous / next Pit Service Control page (only
      the pages you tick), so pit changes fit on fewer wheel buttons.
    - Button saving: Home / End (and Insert / Delete on F5) send arrow
      keys that depend on the pit page open (table on the page).
    - Hold left Ctrl and press numpad minus 5 times to close NR2003 at
      once (online endurance driver changes).
    - The player, the low speed steering ratio override and "roof flaps
      off for the next race only" are written to NR2003's own app.ini /
      player.ini just before the game starts; roof flaps are put back on
      when NR2003 closes.
    - A log of your time in NR2003 (NR2003_time_log.txt in the app's
      settings folder) and the total.
    Keys only change while NR2003 runs and is the window in front; with
    all keys off nothing listens to the keyboard. Left out: the 16-bit
    desktop switch (Windows 10 / 11 no longer run a 16-bit desktop) and
    the NASCAR Racing 4 / 2002 options.

  HAPTIC FEEDBACK (SimHub ShakeIt style, built in)
    Since 1.0.88 the Haptic Feedback page (During the race) lets you feel
    your car, the way SimHub's ShakeIt does, on:
    - Xbox (XInput) controllers: big and small rumble motors.
    - PlayStation DualShock 4 / DualSense controllers, USB or Bluetooth.
    - A bass shaker (ButtKicker and the like) on a sound device you pick.
      Nothing is ever sent to your default speakers.
    Effects: engine, gear shifts, acceleration, braking, cornering, bumps,
    jumps, road texture, speed and crashes, each with its own on/off,
    level per output and shaker frequency. "Import from SimHub" copies the
    levels, frequencies and braking force range of your active ShakeIt
    profile (it leaves on/off alone). Only your own car is felt, only
    while you drive it and NR2003 is the window in front (an option), and
    every output goes quiet when the game is paused or stops sending.
    NR2003 does not report wheel slip or lock, ABS, traction control,
    missed shifts or kerbs, so those ShakeIt effects are not offered.
    Wheels and pedals with rumble motors that show up as XInput devices
    work through the Xbox output; force feedback wheels keep using
    NR2003's own force feedback.

  MOD DOWNLOAD SITES
    A page (Before the race) with 34 places to download NR2003 cars,
    tracks, paint schemes, tools and guides, grouped by kind. Links open
    in your web browser; the app does not check or install downloads.

  DYNAMIC RUBBER
    Tire rubber builds up on every car's paint as a race goes on (see
    section 10).

  SERIES EDITOR
    Per-series data for the overlays: driver first and last names by car
    number, manufacturers and colors.

  NR2003 BACKGROUND
    Keeps the game's video and sound running when its window loses focus
    (when you alt-tab). Switch on "Keep NR2003 Running in the Background" on
    the main page. Run NR2003 windowed or borderless. Use "Sound Only" when
    driving with a wheel or gamepad.

  ONE CAR PER DRIVER
    Makes sure no driver appears twice in the AI field. It's in the Stage
    Racing window.

  RACELAB
    RaceLab by Tight_Principle9572 is included; install it and change its
    settings from the RaceLab page (see section 9).


--------------------------------------------------------------------------------
  6. HOTKEYS
--------------------------------------------------------------------------------
  Set them on the main page. They only work while NR2003 is the active
  window, or while you are editing overlays, so they never steal keys from
  other programs.

    Edit Mode .................. move and size overlays on screen
    Reopen Overlays ............ bring the overlays back if one was closed
    Resync Standings ........... refresh the standings from the game
    Points Table ............... show or hide the points table
    Top 3 Images ............... show or hide the top 3 graphic
    Driver Info Banner ......... show or hide the driver banner


--------------------------------------------------------------------------------
  7. MOBILE (PHONE) ACCESS
--------------------------------------------------------------------------------
  Click "Mobile" on the main page to show a QR code. Scan it with a phone on
  the same Wi-Fi network to open the live pages on the phone. The TV
  director's phone remote works the same way. If the phone can't connect,
  allow All In One NR2003 through the Windows Firewall on private networks.


--------------------------------------------------------------------------------
  8. AI ENHANCED
--------------------------------------------------------------------------------
  This version includes AI Enhanced v0_2_2b by NR2003_Ryan.

  On the AI Enhanced page, switch on "All In One NR2003 runs AI Enhanced
  for me" and you never have to open AI Enhanced: it starts with NR2003,
  its window is hidden, and every special mode (tandem drafting, single
  pack, side drafting, pit adjustments, long run spread, MultiGroove,
  Awareness, self spins), its options, track grip and rubber build-up
  are set on that page. All In One NR2003 ticks the same boxes in AI
  Enhanced and presses its own Apply buttons, so AI Enhanced does exactly
  what it would if you set it up yourself. A mode only runs while AI
  Ownership gives its part of the AI to AI Enhanced. Awareness, single
  pack and self spins wait until AI Enhanced has loaded the track's lap
  files (it does that by itself when NR2003 loads the track). Switched
  off, AI Enhanced's window comes back and it runs as set in its window.
  Random rubber (on the same page): a random rubber rate and full-rubber
  grip, each between two amounts you pick, chosen again for every track
  NR2003 loads (and each session, if you like), or with Roll now.
  Presets, lap triggers, the INI Files tab and lap file editing are still
  done in AI Enhanced's own window ("Hide AI Enhanced's window" off).

  MultiGroove instead of protected rows: on the AI Enhanced page, set
  MultiGroove's groove bounds to "Protected rows' track bounds" and press
  "Use MultiGroove instead of RaceLab's protected rows". MultiGroove then
  spreads the grooves across the same corridor protected rows use,
  maxrace.lp (inside) to minrace.lp (outside), so the cars use the full
  width of each corner. AI Enhanced's own default (race.lp to minrace.lp)
  narrows at turn entry and exit, where race.lp runs out by the wall.
  AI Enhanced reads the bounds and the track's lap files only when
  MultiGroove starts, so All In One NR2003 restarts MultiGroove whenever
  either changes (until 1.0.37 they were written too late to count).
  RaceLab keeps its passing and safety checks; its protected rows go off
  at the next launch. aie.log lists each Apply.

  AI Enhanced loads a track's lap files only when it sees a session start.
  If it misses that, MultiGroove, Single pack and the other lap file modes
  stay held off, so after 10 s All In One NR2003 starts AI Enhanced's own
  track folder load (at most 3 tries per track). Since 1.0.38.

  The original AI Enhanced only looks for a game called NR2003.exe. The copy
  shipped here has one small change: when All In One NR2003 starts it, it is
  told the name of the game EXE you launch, including RaceLab's
  NR2003_RaceLabV2.exe or NR2003_MS.exe. Started any other way, it behaves
  exactly like the original.

  If you start AI Enhanced yourself and your game runs under another name,
  type that name into the box in AI Enhanced's "Not connected to" message.


--------------------------------------------------------------------------------
  9. RACELAB (INCLUDED)
--------------------------------------------------------------------------------
  RaceLab by Tight_Principle9572 is an NR2003 mod. It adds AI racecraft, tire
  failures, crash panels or soft-body damage, traffic yield, drafting rows,
  allies and rivals, and a player Career. The original RaceLab download
  (Nine Series Beta, Full Panels, without Cup 2026 Ultra) is included,
  unchanged, with its own readme, guides and credits. It is in the install
  folder's "RaceLab" folder as a zip.

  To use it with All In One NR2003:
  1. Open the RaceLab card and click "Install the included RaceLab". It
     unpacks RaceLab (about 560 MB, a minute or two) into your NR2003
     folder, where it keeps its own settings, logs and Career saves, and
     selects it. You can also unpack the zip yourself into a folder beside
     your NR2003 folder (its name must contain "RaceLab"), or use a RaceLab
     you already have with "Choose...".
  2. Open the RaceLab card and switch on "Launch NR2003 through RaceLab".
  3. Game EXE: RaceLab only loads into its own game builds, and they must
     keep their names (NR2003_RaceLabV2.exe or NR2003_MS.exe). Pick one here.
     A build not in your game folder yet is copied there from RaceLab's
     "Game EXEs" folder. Click Validate to check it.
  4. Renderer (only for soft-body damage): each build needs its own
     rend_dxg.dll.
       - "Switch to RaceLab's renderer" puts the matching one in place.
       - The first switch backs up your own file as
         rend_dxg.dll.steelfire-original in the game folder. It is made once
         and never overwritten.
       - "Restore original" puts your file back.
       - "Pick the file..." lets you choose the renderer yourself. Every file
         is checked by its SHA-256 fingerprint.
     Close NR2003 before switching.
  5. Start the game with "Launch NR2003" from All In One NR2003, NOT from
     RaceLab's own window. That way the overlays, bridge and other features
     start too. NR2003 Background, if on, attaches to the game right after.

  While RaceLab's racing lines or allies / rivals are active, the app's own
  overlapping AI features step aside so they don't fight it:
    - AIMOD's racing intensity pauses for allies / rivals.
    - AI Enhanced's tandem and MultiGroove pause for racing lines.

  RaceLab's allies and rivals then show up in the app the same way AIMOD's
  rivals do:
    - TV director: a battle between RaceLab rivals is worth more and stays
      on screen longer.
    - Battle graphic: labelled FEUD, GRUDGE or RIVALS, or ALLIES /
      TEAMMATES for trusted allies.
    - Driver story line: "Feud with #22", "Holds a grudge against #8",
      "Trusted drafting ally of #20".
    - Rivals card: the car on TV and a rival racing right next to it
      ("VS"), or a trusted ally ("&"), with AIMOD's card position and
      number art.
    - Season Tracker: a counted race saves RaceLab's rivalries among that
      race's cars, with its contacts, spins, wrecks and blocks as run-ins.
  Only TRUSTED allies are shown (RaceLab score 70 or more both ways). RaceLab
  makes most drafting partners allies, so plain allies are left out.
  Rivals follow RaceLab's own thresholds (rival -40, contact -60,
  intense -80).

  Since 1.0.80 they only run in races activated for a season set to RaceLab
  (see SEASON ALLIES AND RIVALS).

  The Modules, Tire failures, Crash damage, Traffic, Racing lines and
  Allies / rivals tabs edit RaceLab's own settings files, so RaceLab's
  launcher sees the same values.


--------------------------------------------------------------------------------
  10. DYNAMIC RUBBER, DRAW CALL INCREASE AND THE CREW TABLET
--------------------------------------------------------------------------------
  Dynamic Rubber by MMCS builds up tire rubber on each car's body paint
  during a race: the front bumper, the leading edge of the hood and the lower
  sides. It is a ReShade add-on that follows the race through NR2003's
  replay telemetry. It works with standard car paints (Cup, GNS, CTS) and
  finds new carsets when NR2003 starts. Saved replays don't rebuild the
  rubber from an earlier race.

  Open the Dynamic Rubber card on the main page. With NR2003 closed:
    - Install: the page lists every file it will change first. It does
      what the original Dynamic Rubber setup does:
        - core.ini [Replay]: replay telemetry on (record_telem=1, every
          record_telem_state_a bit),
        - d3d8.dll: d3d8to9 (an existing d3d8to9 is kept; otherwise
          d3d8to9 1.16.0 is downloaded),
        - d3d9.dll: ReShade 6.8.0 with full add-on support, downloaded from
          reshade.me. A DXVK d3d9.dll is kept and loaded through ReShade (it
          asks first). A ReShade 6.8.0 or older is replaced, keeping your
          settings and presets,
        - the add-on next to NR2003.exe.
      Downloads come only from the official pages and are checked against
      known SHA-256 fingerprints. Setups it can't change safely (another
      Direct3D 8 wrapper, a newer or custom d3d9.dll, ReShade add-ons in a
      folder outside the game) are left alone and explained.
    - On / off: renames the add-on (NR2003BodyRubber.addon32 /
      NR2003BodyRubber.disabled). ReShade stays in place.
    - Undo this install: each install keeps the files it replaced in
      "NR2003 Dynamic Rubber Backups" in the game folder. Undo removes the
      files it added and puts the old ones back. In core.ini only the two
      replay telemetry values go back, so game settings changed since are
      kept.

  Notes: installing makes ReShade active, with its own overlay and Home-key
  menu. Replay telemetry makes saved replays larger. If the game freezes or
  crashes with it on, switch it off and send a CrashCatch report
  (section 11).

  Draw Call Increase, by ADRD (Mystical), stops the DirectX renderer
  (rend_dxg.dll) from crashing when one draw is bigger than its 8,192-vertex
  buffer, for example a replay camera on a high-poly wreck or a large car
  body. It raises the buffers to 32,768 vertices and 65,535 indices by
  changing 13 bytes. It is a crash fix, not a frame-rate patch, and the
  OpenGL renderer does not use it.

  Open the Draw Call Increase card on the main page. With NR2003 closed:
    - On / off: changes your own rend_dxg.dll in place, and only when all 13
      bytes hold the expected values. The first change keeps your file as
      rend_dxg.dll.drawcall-original in the game folder.
    - With RaceLab: RaceLab pairs NR2003_MS.exe with the stock renderer and
      NR2003_RaceLabV2.exe with this patched one. Turning it on also sets
      RaceLab's game EXE to NR2003_RaceLabV2.exe. Turning it off puts the
      previous EXE back. AI Enhanced restarts by itself to find the game
      under the new name.

  NR2003 Crew Tablet by MMCS (since 1.0.92) is a crew chief's tablet in your
  pit stall in practice, happy hour and testing: live timing, your run, tire
  temps, car data, and setup changes the crew puts on the car while you stay
  seated. It is a ReShade add-on that reads NR2003's own telemetry, so it
  needs ReShade 6 with add-on support (Dynamic Rubber's Install sets that up).

  Open the Crew Tablet card on the main page. With NR2003 closed:
    - Install: what the tablet's own setup does. The add-on and its read me
      go next to NR2003.exe (or into ReShade's add-on folder), your tablet
      settings are kept, and core.ini [Replay] gets record_telem=1,
      record_telem_sample=63 and record_telem_state_a=1023 (core.ini is
      copied to core.ini.before-crew-tablet first).
    - On / off: renames the add-on (NR2003CrewTablet.addon32 /
      NR2003CrewTablet.disabled).
    - Settings: size, team colour, toggle key, field of view, pointer speed
      and the sessions that get it (NR2003CrewTablet.ini).
    - Uninstall: removes the add-on and its settings. The telemetry values
      in core.ini go back, unless Dynamic Rubber is installed (it needs
      them).
  In the game: click Drive, then REQUEST TABLET on the CREW CHIEF card in
  your pit stall. On SETUP use - / + and SEND TO CREW; HAND BACK returns
  it.


--------------------------------------------------------------------------------
  11. CRASHCATCH (CRASH AND FREEZE REPORTS)
--------------------------------------------------------------------------------
  CrashCatch watches NR2003 while you play and writes down exactly how the
  game ended when it crashes, closes on its own, or freezes. It only
  watches; it does not change the game. It is in the "CrashCatch" folder in
  the install folder, with its own "How to use CrashCatch.txt".

  1. Double-click "Start CrashCatch.cmd" and accept the Windows prompt
     (NR2003 runs as administrator, so CrashCatch has to as well).
  2. Leave its window open and start NR2003 as usual. It attaches by itself
     to NR2003.exe, NR2003_MS.exe or NR2003_RaceLabV2.exe.
  3. Play until the problem happens.
       - Crash or the game closing: the report is written at once.
       - Freeze: after 8 seconds without a response the window says
         "FROZEN" and writes the report while the game is still stuck.
         Wait for "minidump written" before closing the game.
  4. The reports are in Documents\NR2003 CrashCatch:
       nr2003-<date>-<time>.txt / .dmp           a crash or exit
       nr2003-<date>-<time>-hang.txt / .dmp      a freeze
     Send the .txt when you report a problem, and the .dmp (zipped, it is
     100-200 MB) if you are asked for it.


--------------------------------------------------------------------------------
  12. WHERE YOUR SETTINGS ARE KEPT
--------------------------------------------------------------------------------
    %APPDATA%\All In One NR2003\        settings (config.json) and logs
    %ProgramData%\NR2003 Companions\    shared data (overlay layouts, feeds)

  To start over with default settings, close the app and rename
  %APPDATA%\All In One NR2003.


--------------------------------------------------------------------------------
  13. TROUBLESHOOTING
--------------------------------------------------------------------------------
  - Overlays don't show: start the game with "Launch NR2003", and make sure a
    player profile is selected.
  - Overlays show but have no race data: the bridge isn't reaching them.
    Check its log (below): "Client connected" lines mean the overlays
    reached it. If there are none, security software, a VPN or a Windows
    proxy may be blocking connections to this PC (localhost). With the game
    running, http://localhost:8766/ should open in a web browser.
  - The game doesn't start through RaceLab: the launch button shows
    RaceLab's reason, and every RaceLab launch is logged in racelab.log in
    the "logs" folder beside your NR2003 EXE. RaceLab's soft-body mode must
    match the series selected in NR2003.
  - The game crashes or freezes: run CrashCatch (section 11) and send its
    report.
  - A feature says it can't read the game: check that the NR2003 path points
    to the EXE you actually run. Builds other than the standard NR2003.exe
    (and RaceLab's NR2003_RaceLabV2 / NR2003_MS) may use different memory
    addresses.
  - The RaceLab card says RaceLab isn't found: click "Install the included
    RaceLab" on the RaceLab page, or "Choose..." its folder.
  - RaceLab shows "Not running": launch from All In One NR2003 with
    "Launch NR2003 through RaceLab" on, then check RaceLab's Log tab.
  - Hotkeys don't respond: click into the NR2003 window first. Hotkeys are
    only active while the game is in front.
  - Windows Defender removes nr2003_bridge.exe: restore it from quarantine
    and add an exclusion for the install folder.
  - Logs are in %APPDATA%\All In One NR2003 (race_control.log, aie.log,
    ai-strategy.log, background.log). Since 1.0.88 the RaceLab logs
    (racelab.log, racelab-safety.log) are in a "logs" folder beside your
    NR2003 EXE (for example C:\NR2003\logs); older ones are moved there.
    RaceLab's own SpinMod.log stays in RaceLab's folder.
    The bridge always writes
    its log to %APPDATA%\Project SteelFire Overlays\bridge.log (that folder
    name is built into the bridge; the folder is made even if Project
    SteelFire Overlays was never installed).


--------------------------------------------------------------------------------
  14. UNINSTALLING
--------------------------------------------------------------------------------
  Use "Add or remove programs" in Windows Settings. Your settings in
  %APPDATA%\All In One NR2003 are left in place. Delete that folder by hand
  to remove them too. If you used RaceLab's renderer switch, click
  "Restore original" first, or copy rend_dxg.dll.steelfire-original back
  over rend_dxg.dll in your game folder. If you turned on Draw Call
  Increase, turn it off first (or use its Restore button). If you installed
  Dynamic Rubber, use "Undo this install" on its page first: uninstalling
  the app does not
  remove ReShade or the add-on from your game folder. RaceLab, once
  installed from the RaceLab page, stays in your NR2003 folder (with its
  settings and Career saves) until you delete its folder yourself.


================================================================================
  15. CREDITS
================================================================================
  All In One NR2003 exists because of the people below. Their work belongs to
  them. If you enjoy a feature, please thank and support its original author.

  NASCAR RACING 2003 SEASON
    Developed by Papyrus Design Group, published by Sierra. NR2003 and all of
    its content belong to their owners. You need your own copy of the game.

  PROJECT STEELFIRE OVERLAYS  -  by steelhorselive
    The overlay suite this app is built on: the overlays, the data shim and
    bridge, stage racing, the layout and series editors, the hotkeys and the
    mobile pages. This build is NOT the original Project SteelFire Overlays.
    Please support the original author:
      Twitch:  https://twitch.tv/steelhorselive
      X:       https://x.com/SteelHorseLive
      Discord: https://discord.gg/eYZEwpA49j

  RACECONTROL  -  by Jonathon Thomas
    The race control engine: cautions, the pace car, pace laps, wave-arounds,
    the one-to-go wave, the caution line order, start pacing and the track
    map, and the telemetry (strip, window, in-car wheel) with its steering
    wheel images. MIT license.  https://github.com/NR2003-JT/RaceControl

  QUALCONTROL  -  by Jonathon Thomas
    Qualifying control: practice-order timing, saved and re-applied results,
    merging cars into the field. MIT license.
    https://github.com/NR2003-JT/QualControl

  RACEVISION  -  by Jonathon Thomas
    The TV director: cameras, camera sets, broadcast graphics, replays, tape
    transport, smart slow motion, replay wipes, highlights and the overlay
    layout system. MIT license.  https://github.com/NR2003-JT/RaceVision

  AIMOD
    - Adolfo Delgado: the original AIMOD (v1.0.4), with its memory map, pit
      takeover and strategy logic.
    - Jonathon Thomas: AIMOD v2, including the 2.2 features in this build
      (results, radio, racing intensity, rivals, sound sets).
    MIT license.  https://github.com/NR2003-JT/AIMOD

  AI ENHANCED  -  by NR2003_Ryan
    https://www.reddit.com/user/NR2003_Ryan/
    AI Enhanced v0_2_2b is included with two changes: a small startup patch
    that lets it find a game running under a RaceLab EXE name (see
    section 8), and the 4GB Patch's large-address flag. The environment,
    MultiGroove, awareness and preset features in the app follow AI
    Enhanced's own behavior. All credit for those ideas
    goes to NR2003_Ryan. Since 1.0.71 AI Enhanced v0_2_2b's features are
    built into All In One NR2003, ported from the program.
    The Lap File Editor's walls are read with a JavaScript port of Mark
    Adler's blast.c (zlib licence).

  NRASSISTANT  -  by Samuli Takala
    NRAssistant 0.9.3 (c) 2002-2004 Samuli Takala. Its pit page flipping,
    button saving, Ctrl + numpad minus close, player / steering / roof
    flap options and time log are rebuilt in the Pit & Keys page from
    the program and its KeyboardHook.dll. The program is not included.

  SIMHUB SHAKEIT  -  by SimHub (Wotever)
    https://www.simhubdash.com/
    The Haptic Feedback page follows ShakeIt's effect names and reads
    your own ShakeIt settings files to import levels and frequencies.
    No SimHub code or files are included.

  SDL (Simple DirectMedia Layer)  -  by Sam Lantinga and contributors
    https://www.libsdl.org/  (zlib licence)
    The DualShock 4 / DualSense rumble report layouts follow SDL's HIDAPI
    PS4 / PS5 drivers.

  NASCAR RACING 2003 DASHBOARD (SimHub)  -  by beto_225
    https://www.overtake.gg/members/beto_225.2350503/
    The gauge dashboard: its layout, gauge ranges, aluminium and screw
    artwork, rebuilt as the Gauge Dashboard overlay. Its fonts (DSEG7
    Classic, Dot Matrix, Phoenicia) belong to their designers.

  NASCAR RACING 2003 LEADER BOARD (SimHub)  -  by Carlos Martinez
    https://www.overtake.gg/downloads/
      simhubs-nascar-racing-2003-leaderboard.68157/
    The leader board: its layout, colours, track logos and icons, rebuilt
    as the Leader Board overlay. Its fonts (Core Sans N SC, Rescue,
    Eurostar) and the NASCAR and track logos belong to their owners.

  MOD DOWNLOAD SITES
    The sites on the Mod Download Sites page belong to their owners and
    the mods on them to their authors.

  DYNAMIC RUBBER  -  by MMCS
    The NR2003 Dynamic Rubber ReShade add-on (NR2003BodyRubber.addon32) and
    its setup, whose install steps the Dynamic Rubber page follows. The
    add-on is included unchanged.
    It uses:
      - ReShade and d3d8to9 by crosire (Patrick Mours), downloaded from their
        official pages when needed. https://reshade.me/
        https://github.com/crosire/d3d8to9
      - Mark Adler's blast decompressor.

  NR2003 CREW TABLET  -  by MMCS
    The Crew Tablet ReShade add-on (NR2003CrewTablet.addon32), its default
    settings and read me, included unchanged from its setup, whose install
    steps the Crew Tablet page follows. It uses ReShade by crosire
    (Patrick Mours).

  SCORE4  -  by Gabriel Albano
    The Season Tracker's Score4 statistics (miles, %LC, %LOC, %LOT, the
    season leaders and the season records) follow Score4's statistics
    pages. No Score4 code or files are included.

  NR CAREER UI  -  by Scott Boyden
    NR Career UI season compatibility: thanks to TheN3gative1. The Season
    Tracker reads and writes NR Career UI's season .ini and career save
    formats. No NR Career UI code or files are included.

  DRAW CALL INCREASE  -  by ADRD (Mystical)
    The rend_dxg.dll draw-budget patch (version 1.0.0): the 13-byte edit and
    its byte-by-byte guide, which the Draw Call Increase card applies to
    your own renderer. Patch (c) 2026 ADRD (Mystical).

  4GB PATCH  -  by NTCore (Daniel Pistelli)
    https://ntcore.com/4gb-patch/
    The 4GB Patch's edit (the large-address-aware flag and the PE checksum)
    is applied to the 32-bit programs included here: AI Enhanced,
    nr2003_shim.exe and elevate.exe. The NR2003 game EXEs (NR2003.exe,
    NR2003_RaceLabV2.exe, NR2003_MS.exe) already carry it. RaceLab's own
    programs are left unchanged.

  NR2003 BACKGROUND  -  by NCRDesigns / MiaSquirtle
    Keeping the game's video and sound running when it loses focus.

  RACELAB  -  by Tight_Principle9572
    YouTube: https://youtube.com/@mysimracinggame
    Included unchanged, with permission: the original RaceLab download, its
    game builds (NR2003_RaceLabV2.exe, NR2003_MS.exe), its adapted series
    models, and its own readme, guides and credits. As RaceLab's own readme
    says, the
    original series creators, painters, track authors and contributors keep
    credit for their work, including:
      - the Design Mods Racing Cup11v2 / Cup12 team (Cup12 / Cup12ss),
      - The BullRing's Generation-6 mod (Gen6BR) by Mattias Reinert,
        Jerry Lepage and Danny Coral,
      - Smoke / Jack Hill, Team Om3gA and their collaborators (Cup2000),
      - FCRD (NCS22 v1),
      - Splash N' Go (the 2003-era bodies).
    See each original series' credits for models and paints.

  FONTS AND ARTWORK
    The fonts in the "fonts" folder and the series, track and image artwork
    belong to their respective designers and creators.

  BUILT WITH
    Electron and Chromium (see LICENSE.electron.txt and LICENSES.chromium.html
    in the install folder).

  THE NR2003 COMMUNITY
    Thanks to everyone who keeps NR2003 alive: the series, track, paint and
    tool makers, league organizers, testers and streamers.


================================================================================
  16. LICENSES
================================================================================
  RaceControl, QualControl, RaceVision and AIMOD are released under the MIT
  license. Their license texts, with their copyright notices, are in the
  "licenses" folder:
    licenses\RaceControl - LICENSE.txt   Copyright (c) 2026 Jonathon Thomas
    licenses\QualControl - LICENSE.txt   Copyright (c) 2026 Jonathon Thomas
    licenses\RaceVision - LICENSE.txt    Copyright (c) 2026 Jonathon Thomas
    licenses\AIMOD - LICENSE.txt         Copyright (c) 2026 Adolfo Delgado and
                                         Jonathon Thomas

  RaceLab's own author notices and third-party license texts (for example
  the V8 license in RaceLab\CupVisual) are kept inside the RaceLab package.

  Dynamic Rubber's third-party notices (ReShade's add-on SDK and d3d8to9,
  both BSD licensed, Copyright Patrick Mours) are in
    licenses\Dynamic Rubber - Third-party notices.txt

  All In One NR2003 is provided "as is", without warranty of any kind. Back
  up your NR2003 folder before installing mods.
