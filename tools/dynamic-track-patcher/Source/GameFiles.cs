using System;
using System.IO;

internal static class GameFiles
{
    internal static byte[] Read(string file)
    {
        using (var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read))
        {
            if (stream.Length < GameImage.Header || stream.Length > GameImage.MaxFile)
                throw new InvalidDataException("Select a supported NR2003 game executable.");
            using (var reader = new BinaryReader(stream))
            {
                int length = (int)stream.Length;
                byte[] bytes = reader.ReadBytes(length);
                if (bytes.Length != length) throw new EndOfStreamException();
                return bytes;
            }
        }
    }
    internal static string SuggestedName(string input, bool restore)
    {
        string folder = Path.GetDirectoryName(Path.GetFullPath(input));
        string stem = Path.GetFileNameWithoutExtension(input) + (restore ? "_restored" : "_DynamicTrack");
        string name = stem + ".exe";
        for (int i = 2; File.Exists(Path.Combine(folder, name)); i++) name = stem + "_" + i + ".exe";
        return name;
    }
    internal static void SaveNew(string input, string output, byte[] bytes)
    {
        string path = Path.GetFullPath(output);
        if (String.Equals(Path.GetFullPath(input), path, StringComparison.OrdinalIgnoreCase) || File.Exists(path))
            throw new IOException("Choose a new filename. An existing executable already uses this path.");
        string temp = Path.Combine(Path.GetDirectoryName(path), Path.GetRandomFileName());
        bool created = false;
        try
        {
            using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                created = true;
                stream.Write(bytes, 0, bytes.Length);
                stream.Flush(true);
            }
            File.Move(temp, path);
            created = false;
        }
        finally { if (created) File.Delete(temp); }
    }
}
