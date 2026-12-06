using System;
using System.Globalization;
using System.Reflection;
using System.Runtime.Versioning;
using System.Windows.Forms;

[assembly: AssemblyTitle("NR2003 Dynamic Track Patcher")]
[assembly: AssemblyProduct("NR2003 Dynamic Track Patcher")]
[assembly: AssemblyDescription("Dynamic pavement heat, tire response and AI groove selection for NR2003.")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]
[assembly: TargetFramework(".NETFramework,Version=v4.0")]

internal static class Program
{
    internal const string Title = "NR2003 Dynamic Track Patcher";
    [STAThread]
    private static int Main(string[] args)
    {
        bool cli = args.Length > 0 && args[0].StartsWith("--", StringComparison.Ordinal);
        try
        {
            if (cli) return Command(args);
            if (args.Length > 1) throw new ArgumentException("Open one game executable at a time.");
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var window = new MainWindow())
            {
                if (args.Length == 1) window.Shown += delegate { window.LoadGame(args[0]); };
                Application.Run(window);
            }
            return 0;
        }
        catch (Exception ex)
        {
            if (cli) Console.Error.WriteLine(ex.Message);
            else MessageBox.Show(ex.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
    private static int Command(string[] args)
    {
        const string usage = "--inspect GAME.exe | --patch GAME.exe NEW.exe [--heat-rate N] [--cool-rate N] [--speed-loss-ratio N] | --restore GAME.exe NEW.exe | --inject GAME.exe PID [--heat-rate N] [--cool-rate N] [--speed-loss-ratio N]";
        if (args.Length == 1 && args[0] == "--help") { Console.WriteLine(usage); return 0; }
        if (args.Length < 2) throw new ArgumentException(usage);
        if (args[0] == "--inject")
        {
            int pid;
            if (args.Length < 3 || !int.TryParse(args[2],NumberStyles.None,CultureInfo.InvariantCulture,out pid) || pid <= 0 || (args.Length-3)%2!=0)
                throw new ArgumentException(usage);
            int injectHeat=Settings.Defaults.Heating, injectCool=Settings.Defaults.Cooling, injectRatio=Settings.Defaults.Ratio;
            for(int i=3;i<args.Length;i+=2)
            {
                string value=args[i+1].TrimEnd('x','X','×'); int n;
                if (!int.TryParse(value,NumberStyles.None,CultureInfo.InvariantCulture,out n)) throw new ArgumentException(usage);
                switch(args[i])
                {
                    case "--heat-rate": injectHeat=n; break;
                    case "--cool-rate": injectCool=n; break;
                    case "--speed-loss-ratio": injectRatio=n; break;
                    default: throw new ArgumentException(usage);
                }
            }
            LiveTrackInjector.Inject(args[1],pid,new Settings(injectHeat,injectCool,injectRatio));
            return 0;
        }
        var game = new TrackPatch(GameFiles.Read(args[1]));
        if (args[0] == "--inspect" && args.Length == 2)
        {
            Console.WriteLine((game.Installed ? "Installed: " : "Compatible game. Defaults: ") + game.Selected);
            return 0;
        }
        if (args[0] == "--restore" && args.Length == 3)
        { GameFiles.SaveNew(args[1], args[2], game.Restore()); return 0; }
        if (args[0] != "--patch" || args.Length < 3 || (args.Length-3)%2!=0) throw new ArgumentException(usage);
        int heat=game.Selected.Heating, cool=game.Selected.Cooling, ratio=game.Selected.Ratio;
        for (int i=3; i<args.Length; i+=2)
        {
            string value=args[i+1].TrimEnd('x','X','×');
            int n;
            if (!int.TryParse(value,NumberStyles.None,CultureInfo.InvariantCulture,out n)) throw new ArgumentException(usage);
            switch(args[i])
            {
                case "--heat-rate": heat=n; break;
                case "--cool-rate": cool=n; break;
                case "--speed-loss-ratio": ratio=n; break;
                default: throw new ArgumentException(usage);
            }
        }
        GameFiles.SaveNew(args[1],args[2],game.Apply(new Settings(heat,cool,ratio)));
        return 0;
    }
}
