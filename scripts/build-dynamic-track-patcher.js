'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

module.exports = async function buildDynamicTrackPatcher() {
  if (process.platform !== 'win32') throw new Error('The Dynamic Track helper must be built on Windows.');
  const root = path.resolve(__dirname, '..');
  const source = path.join(root, 'tools', 'dynamic-track-patcher', 'Source');
  const resource = path.join(root, 'extra', 'resources', 'dynamic-track');
  const compiler = path.join(process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe');
  const output = path.join(resource, 'NR2003_Dynamic_Track_Patcher.exe');
  const files = ['Program.cs', 'MainWindow.cs', 'GameFiles.cs', 'GameImage.cs', 'TrackPatch.cs', 'TrackData.cs', 'TrackSites.cs', 'LiveTrackInjector.cs'];

  for (const file of files.concat(['Track.bin', 'app.manifest'])) {
    if (!fs.existsSync(path.join(source, file))) throw new Error('Dynamic Track source is missing: ' + path.join(source, file));
  }
  if (!fs.existsSync(compiler)) throw new Error('.NET Framework 4.x C# compiler was not found: ' + compiler);
  fs.mkdirSync(resource, { recursive: true });

  const args = [
    // NR2003 and SpinMod are 32-bit. Keep the helper x86 so .NET Process.Modules
    // can enumerate SpinMod.dll before attaching the in-memory hooks.
    '/nologo', '/optimize+', '/target:exe', '/platform:x86', '/langversion:4',
    '/out:' + output,
    '/win32manifest:' + path.join(source, 'app.manifest'),
    '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll',
    '/resource:' + path.join(source, 'Track.bin') + ',NR2003.Track',
    ...files,
  ];
  execFileSync(compiler, args, { cwd: source, windowsHide: true, stdio: 'inherit' });

  fs.copyFileSync(
    path.join(root, 'tools', 'dynamic-track-patcher', 'NR2003_Dynamic_Track_Patcher.exe.config'),
    output + '.config',
  );
  fs.copyFileSync(
    path.join(root, 'tools', 'dynamic-track-patcher', 'Diagnostics', 'DynamicTrackEntry.csv'),
    path.join(resource, 'DynamicTrackEntry.csv'),
  );
};
