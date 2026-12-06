using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

internal sealed class MainWindow : Form
{
    private readonly TextBox path = new TextBox();
    private readonly Label status = new Label();
    private readonly ComboBox heat = Choices(Settings.Rates), cool = Choices(Settings.Rates), loss = Choices(Settings.Ratios);
    private readonly Button save = new Button();
    private readonly CheckBox enable = new CheckBox();
    private TrackPatch game;
    private string input;

    internal MainWindow()
    {
        Text = Program.Title;
        Font = new Font("Segoe UI", 9F);
        AutoScaleMode = AutoScaleMode.Font;
        ClientSize = new Size(548, 325);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(LabelFor("Game executable", 18, 15));
        path.ReadOnly = true;
        path.AccessibleName = "Selected game executable";
        path.SetBounds(18, 40, 389, 25);
        Controls.Add(path);
        var browse = new Button { Text="&Open game…" };
        browse.SetBounds(416, 37, 114, 30);
        browse.Click += delegate {
            using (var d = new OpenFileDialog { Filter="Game executables (*.exe)|*.exe", Title="Open NR2003 game executable" })
                if (d.ShowDialog(this)==DialogResult.OK) LoadGame(d.FileName);
        };
        Controls.Add(browse);
        enable.Text = "&Enable Dynamic Track";
        enable.AutoSize = true;
        enable.Checked = true;
        enable.Location = new Point(18, 84);
        enable.CheckedChanged += delegate { RefreshAction(); };
        Controls.Add(enable);
        AddOption("Pavement Heating Rate", heat, 119);
        AddOption("Pavement Cooling Rate", cool, 153);
        AddOption("Speed Loss Ratio", loss, 187);
        status.SetBounds(18, 226, 512, 45);
        status.AccessibleName = "Status";
        Controls.Add(status);
        save.SetBounds(350, 275, 180, 33);
        save.Click += delegate { WriteCopy(!enable.Checked); };
        Controls.Add(save);
        AcceptButton = save;
        ApplySettings(Settings.Defaults);
        RefreshAction();
    }
    private static Label LabelFor(string text, int x, int y)
    {
        return new Label { Text=text, Location=new Point(x,y), AutoSize=true };
    }
    private static ComboBox Choices(int[] values)
    {
        var box=new ComboBox { DropDownStyle=ComboBoxStyle.DropDownList };
        foreach(int n in values) box.Items.Add(n+"x");
        return box;
    }
    private void AddOption(string name, ComboBox box, int top)
    {
        Controls.Add(LabelFor(name, 41, top+3));
        box.AccessibleName=name;
        box.SetBounds(385, top, 145, 26);
        Controls.Add(box);
    }
    private void RefreshAction()
    {
        enable.Enabled = game != null;
        heat.Enabled = cool.Enabled = loss.Enabled = game != null && enable.Checked;
        save.Enabled = game != null && (enable.Checked || game.Installed);
        save.Text = enable.Checked ? "&Save patched copy…" : "&Restore input copy…";
        if (game == null) status.Text = "Open your NR2003 game executable to begin.";
        else if (!enable.Checked) status.Text = game.Installed
            ? "Save a restored copy to return to the executable used before Dynamic Track."
            : "Dynamic Track is off. The selected game already has its original behavior.";
        else status.Text = game.Installed ? "Saved Dynamic Track settings loaded."
            : "Game verified. Choose your settings and save a patched copy.";
    }
    private void ApplySettings(Settings settings)
    {
        heat.SelectedItem=settings.Heating+"x"; cool.SelectedItem=settings.Cooling+"x"; loss.SelectedItem=settings.Ratio+"x";
    }
    internal void LoadGame(string file)
    {
        try
        {
            var opened=new TrackPatch(GameFiles.Read(file));
            input=Path.GetFullPath(file); game=opened; path.Text=input; ApplySettings(game.Selected);
            enable.Checked=true; RefreshAction();
        }
        catch(Exception ex)
        {
            game=null; input=null; path.Clear(); ApplySettings(Settings.Defaults); enable.Checked=true; RefreshAction();
            status.Text="Open a compatible game executable."; ShowError(ex);
        }
    }
    private void ShowError(Exception ex) { MessageBox.Show(this,ex.Message,Program.Title,MessageBoxButtons.OK,MessageBoxIcon.Error); }
    private void WriteCopy(bool restoring)
    {
        if(game==null) return;
        try
        {
            using(var d=new SaveFileDialog { Filter="Game executables (*.exe)|*.exe", DefaultExt="exe", AddExtension=true,
                InitialDirectory=Path.GetDirectoryName(input), FileName=GameFiles.SuggestedName(input,restoring),
                Title=restoring?"Save restored input copy":"Save Dynamic Track game copy", OverwritePrompt=false })
            {
                if(d.ShowDialog(this)!=DialogResult.OK)return;
                byte[] result = restoring ? game.Restore() : game.Apply(new Settings(Settings.Rates[heat.SelectedIndex],Settings.Rates[cool.SelectedIndex],Settings.Ratios[loss.SelectedIndex]));
                GameFiles.SaveNew(input,d.FileName,result);
                LoadGame(d.FileName);
                status.Text=(restoring?"Restored input copy saved.":"Patched game copy saved.")+" The file shown above is now open.";
            }
        }
        catch(Exception ex) { ShowError(ex); }
    }
}
