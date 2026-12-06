using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;

internal struct Settings
{
    internal static readonly int[] Rates = { 1, 2, 3, 4, 5 };
    internal static readonly int[] Ratios = { 1, 5, 10, 15, 20, 25, 30 };
    internal static readonly Settings Defaults = new Settings(2, 1, 15);
    internal readonly int Heating, Cooling, Ratio;

    internal Settings(int heating, int cooling, int ratio)
    {
        if (Array.IndexOf(Rates, heating) < 0 || Array.IndexOf(Rates, cooling) < 0)
            throw new InvalidDataException("Choose 1x through 5x for each pavement rate.");
        if (Array.IndexOf(Ratios, ratio) < 0)
            throw new InvalidDataException("Choose 1x, 5x, 10x, 15x, 20x, 25x or 30x for Speed Loss Ratio.");
        Heating = heating; Cooling = cooling; Ratio = ratio;
    }
    public override string ToString()
    {
        return String.Format("Heating {0}x, cooling {1}x, speed loss {2}x", Heating, Cooling, Ratio);
    }
}

internal sealed partial class TrackPatch
{
    private const string Signature = "NR03DYNTRACK1.00", Legacy = "NR03FIGGYPRO3.70";
    private const string Broken = "The saved Dynamic Track record is incomplete or differs from the saved game. Open an intact copy.";
    private const uint Footer = 64, SectionSize = 0x10000;
    private readonly byte[] original;
    internal readonly bool Installed;
    internal readonly Settings Selected;

    internal TrackPatch(byte[] bytes)
    {
        var image = new GameImage(bytes, (uint)bytes.Length);
        uint footer = (uint)bytes.Length - Footer;
        bool own = Bytes.TextAt(bytes, footer, Signature);
        bool legacy = Bytes.TextAt(bytes, footer, Legacy);
        if (own || legacy)
        {
            uint end = Bytes.U32(bytes, footer + 16), length = Bytes.U32(bytes, footer + 20);
            uint recordsEnd = legacy ? footer - 6 : footer;
            GameImage.Require(end == image.End && length >= GameImage.Header && length <= end && end <= recordsEnd, Broken);
            uint check = image.ChecksumPosition;
            GameImage.Require(Bytes.Checksum(bytes, check) == Bytes.U32(bytes, check) &&
                Bytes.Match(bytes, footer + 32, Digest(bytes, check), 0, 32), Broken);
            if (legacy)
            {
                GameImage.Require(Bytes.U32(bytes, footer + 24) == 32768,
                    "This saved EXE contains a different configuration. Open its original input to create a Dynamic Track edition.");
                Selected = new Settings(bytes[footer + 31], bytes[recordsEnd], bytes[recordsEnd + 1]);
            }
            else
            {
                GameImage.Require(bytes[footer + 27] == 0 && Bytes.U32(bytes, footer + 28) == 0, Broken);
                Selected = new Settings(bytes[footer + 24], bytes[footer + 25], bytes[footer + 26]);
                uint last = image.Section(image.Count - 1);
                GameImage.Require(image.Count >= 3 && Bytes.TextAt(bytes,last-40,".dyntrk\0") && Bytes.TextAt(bytes,last,".dtstate"), Broken);
                uint raw = Bytes.U32(bytes,last-40+20);
                GameImage.Require(raw >= length && end-raw == SectionSize &&
                    Bytes.U32(bytes,raw+TrackData.evolutionRate) == Selected.Heating &&
                    Bytes.U32(bytes,raw+TrackData.coolingRate) == Selected.Cooling &&
                    Bytes.U32(bytes,raw+TrackData.speedLossRatio) == Selected.Ratio, Broken);
            }
            original = Bytes.Slice(bytes, 0, length);
            uint previous = 0;
            for (uint p = end; p < recordsEnd; )
            {
                GameImage.Require(recordsEnd-p >= 8, Broken);
                uint start = Bytes.U32(bytes,p), count = Bytes.U32(bytes,p+4);
                p += 8;
                GameImage.Require(count > 0 && start >= previous && start <= length && count <= length-start && count <= recordsEnd-p, Broken);
                Array.Copy(bytes,p,original,start,count);
                previous = start+count; p += count;
            }
            Installed = true;
        }
        else
        {
            original = bytes;
            Selected = Settings.Defaults;
        }
        // Validate the actual input, including all required game routines, before offering Save.
        BuildImage(Selected);
    }

    private static byte[] Digest(byte[] bytes, uint check)
    {
        byte[] covered = Bytes.Slice(bytes,0,(uint)bytes.Length-32);
        Bytes.Put(covered,check,0);
        using (var sha = SHA256.Create()) return sha.ComputeHash(covered);
    }

    internal byte[] Restore()
    {
        GameImage.Require(Installed, "Open a saved Dynamic Track game to restore its input.");
        return (byte[])original.Clone();
    }

    private byte[] BuildImage(Settings settings)
    {
        return BuildImage(settings, 0, 0);
    }

    private byte[] BuildImage(Settings settings, uint requestedBase, uint steeringBase)
    {
        uint length = (uint)original.Length;
        var image = new GameImage(original, length);
        GameImage.Require(!Bytes.TextAt(original,length-8,"NRGPv1!!") &&
            !Bytes.TextAt(original,length-Footer,"NR03FIGGYPRO"), "Open the original input for this previously modified executable.");
        for (uint i=0; i<image.Count; i++)
        {
            uint s=image.Section(i);
            GameImage.Require(!Bytes.TextAt(original,s,".dyntrk\0") && !Bytes.TextAt(original,s,".dtstate"),
                "A Dynamic Track section already exists without a readable settings record. Open an intact copy.");
        }
        GameImage.Require(image.Map(0x31b000,0x893000,GameImage.Read | GameImage.Write,false)!=GameImage.Unmapped,
            "The game has a different vehicle or track data layout.");
        GameImage.Require(length <= GameImage.MaxFile - SectionSize - 0x10000 &&
            image.End <= length && Bytes.Zero(original,image.End,length-image.End),
            "The EXE has unsupported trailing data or exceeds the supported size. Use the original game input.");
        uint raw = (length + image.FileAlign - 1) & ~(image.FileAlign-1);
        uint start = requestedBase == 0 ? GameImage.Base + image.ImageSize : requestedBase;
        byte[] output = new byte[raw + SectionSize];
        original.CopyTo(output,0);
        image.InstallTrackSections(output,raw,SectionSize,SectionSize);
        using (var source=Assembly.GetExecutingAssembly().GetManifestResourceStream("NR2003.Track"))
        {
            GameImage.Require(source!=null && source.Length>0 && source.Length<=SectionSize-4, "The Dynamic Track runtime is missing or exceeds its reserved section.");
            using (var reader=new BinaryReader(source)) reader.ReadBytes((int)source.Length).CopyTo(output,(int)raw);
        }
        foreach (uint offset in TrackData.Fixups)
            Bytes.Put(output,raw+offset,unchecked(Bytes.U32(output,raw+offset)+start-0x1060000u));
        uint lineFunction = raw + TrackData.raceSteering + 1;
        GameImage.Require(output[lineFunction] == 0xb8 && Bytes.U32(output,lineFunction+1) == 0x527680,
            "The Dynamic Track runtime has a different AI steering wrapper.");
        uint steering = image.Offset(0x2f4de8,4,GameImage.Read);
        uint baseSteering = steeringBase == 0 ? Bytes.U32(original,steering) : steeringBase;
        // Load the current steering routine through a pointer stored in the runtime section.
        // RaceLab can therefore remain the wrapped routine when its verified EXE is running.
        output[lineFunction] = 0xa1;
        Bytes.Put(output,lineFunction+1,start+SectionSize-4);
        Bytes.Put(output,raw+SectionSize-4,baseSteering);
        Bytes.Put(output,raw+TrackData.evolutionRate,(uint)settings.Heating);
        Bytes.Put(output,raw+TrackData.coolingRate,(uint)settings.Cooling);
        Bytes.Put(output,raw+TrackData.speedLossRatio,(uint)settings.Ratio);
        bool trace = image.HasImport(0x6e92cc,"CreateFileA") && image.HasImport(0x6e92d0,"WriteFile") &&
            image.HasImport(0x6e9288,"CloseHandle") && image.HasImport(0x6e938c,"wsprintfA","user32.dll");
        Bytes.Put(output,raw+TrackData.traceAvailable,trace?1u:0u);
        InstallEvolution(image,original,output,start);
        return output;
    }

    internal LiveTrackImage BuildLiveImage(Settings settings, uint runtimeBase, uint steeringBase)
    {
        GameImage image = new GameImage(original, (uint)original.Length);
        byte[] output = BuildImage(settings, runtimeBase, steeringBase);
        uint raw = ((uint)original.Length + image.FileAlign - 1) & ~(image.FileAlign - 1);
        byte[] code = Bytes.Slice(output, raw, SectionSize);
        var patches = new List<LiveTrackPatch>();
        for (uint i = 0; i < (uint)original.Length; )
        {
            uint rva = image.FileToRva(i);
            if (rva == GameImage.Unmapped || original[i] == output[i]) { i++; continue; }
            uint first = i, firstRva = rva;
            i++;
            while (i < (uint)original.Length && image.FileToRva(i) == firstRva + i - first && original[i] != output[i]) i++;
            uint count = i - first;
            patches.Add(new LiveTrackPatch(firstRva, Bytes.Slice(original, first, count), Bytes.Slice(output, first, count)));
        }
        GameImage.Require(patches.Count > 0, "The Dynamic Track live patch contains no game hooks.");
        return new LiveTrackImage(code, patches.ToArray());
    }

    internal byte[] Apply(Settings settings)
    {
        byte[] output=BuildImage(settings);
        var image=new GameImage(original,(uint)original.Length);
        uint check=image.ChecksumPosition;
        // Include every original checksum byte in the restoration ranges.
        Bytes.Put(output,check,~Bytes.U32(original,check));
        using (var stream=new MemoryStream())
        using (var writer=new BinaryWriter(stream))
        {
            writer.Write(output);
            for (int i=0; i<original.Length;)
            {
                if (original[i]==output[i]) { i++; continue; }
                int first=i,last=i++;
                while (i<original.Length && i-last<=8) { if(original[i]!=output[i]) last=i; i++; }
                int count=last-first+1;
                writer.Write(first); writer.Write(count); writer.Write(original,first,count);
                i=last+1;
            }
            writer.Write(Encoding.ASCII.GetBytes(Signature));
            writer.Write(output.Length); writer.Write(original.Length);
            writer.Write((byte)settings.Heating); writer.Write((byte)settings.Cooling); writer.Write((byte)settings.Ratio);
            writer.Write((byte)0); writer.Write(0); writer.Write(new byte[32]);
            byte[] result=stream.ToArray();
            Digest(result,check).CopyTo(result,result.Length-32);
            Bytes.Put(result,check,Bytes.Checksum(result,check));
            var verified=new TrackPatch(result);
            GameImage.Require(verified.Selected.Equals(settings) && verified.original.Length==original.Length &&
                Bytes.Match(verified.original,0,original,0,(uint)original.Length), "The saved copy failed verification.");
            return result;
        }
    }
}

internal sealed class LiveTrackPatch
{
    internal readonly uint Rva;
    internal readonly byte[] Original, Replacement;
    internal LiveTrackPatch(uint rva, byte[] original, byte[] replacement)
    { Rva = rva; Original = original; Replacement = replacement; }
}

internal sealed class LiveTrackImage
{
    internal readonly byte[] Code;
    internal readonly LiveTrackPatch[] Patches;
    internal LiveTrackImage(byte[] code, LiveTrackPatch[] patches) { Code = code; Patches = patches; }
}
