NR2003 Crew Tablet
==================

A crew chief's tablet in your pit stall: tires, setup changes sent to the
crew, and run data.

Requirements
- NASCAR Racing 2003 Season
- ReShade 6 (32-bit, with add-on support) set up for NR2003

Install
1. Close NR2003.
2. Run setup.exe. It finds your NR2003 folder by itself; if it doesn't,
   click Browse and choose the folder with NR2003.exe in it.
3. Click Install.

Setup copies the tablet into the game folder, keeps your own tablet
settings if you already have them, and turns on the game telemetry the
tablet reads (core.ini, [Replay] section). core.ini is backed up first as
core.ini.before-crew-tablet.

Using it
- Go to practice, happy hour or testing and click Drive.
- In your pit stall, click REQUEST TABLET on the CREW CHIEF card.
- The mouse moves the pointer on the tablet.
- FULL SCREEN / SMALLER changes its size. HAND BACK returns it.
- On SETUP, use - / + and then SEND TO CREW. The crew resets the car in
  the stall with the new setup, and you stay in the car.

Settings are in NR2003CrewTablet.ini in the game folder: Size, TeamColor,
ToggleKey, Fov, CursorSpeed, and which sessions get the tablet.

Uninstall
Run setup.exe and click Uninstall.

Notes
- Windows may show "Windows protected your PC" because setup.exe isn't
  signed. Click More info, then Run anyway.
- If the game is in a protected folder such as Program Files, right-click
  setup.exe and choose Run as administrator.
- Silent install: setup.exe /install "C:\Papyrus\NASCAR Racing 2003 Season"
  (or /uninstall), optionally with /log setup-log.txt.
