@echo off
setlocal
cd /d "%~dp0"
"%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe" /nologo /optimize+ /target:exe /platform:x86 /langversion:4 /out:"..\NR2003_Dynamic_Track_Patcher.exe" /win32manifest:app.manifest /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /resource:Track.bin,NR2003.Track Program.cs MainWindow.cs GameFiles.cs GameImage.cs TrackPatch.cs TrackData.cs TrackSites.cs LiveTrackInjector.cs
exit /b %errorlevel%
