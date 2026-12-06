using System;
using System.IO;
using System.Text;

internal static class Bytes
{
    internal static uint U16(byte[] b, uint p) { return (uint)(b[p] | b[p + 1] << 8); }
    internal static uint U32(byte[] b, uint p) { return U16(b, p) | U16(b, p + 2) << 16; }
    internal static void Put(byte[] b, uint p, uint x)
    {
        for (int i = 0; i < 4; i++, x >>= 8) b[p++] = (byte)x;
    }
    internal static byte[] Slice(byte[] b, uint p, uint count)
    {
        byte[] result = new byte[count];
        Buffer.BlockCopy(b, (int)p, result, 0, (int)count);
        return result;
    }
    internal static bool Match(byte[] b, uint p, byte[] expected, uint start, uint count)
    {
        for (uint i = 0; i < count; i++) if (b[p + i] != expected[start + i]) return false;
        return true;
    }
    internal static bool TextAt(byte[] b, uint p, string value)
    {
        foreach (char c in value) if (b[p++] != c) return false;
        return true;
    }
    internal static bool Zero(byte[] b, uint p, uint count)
    {
        for (uint i = 0; i < count; i++) if (b[p + i] != 0) return false;
        return true;
    }
    internal static uint Hash(byte[] b, uint p, uint count)
    {
        uint hash = 2166136261;
        for (uint end = p + count; p < end; p++) hash = unchecked((hash ^ b[p]) * 16777619);
        return hash;
    }
    internal static uint Checksum(byte[] b, uint omit)
    {
        uint sum = 0, length = (uint)b.Length;
        for (uint p = 0; p < length; p += 2)
        {
            if (p == omit || p == omit + 2) continue;
            sum += b[p] + (p + 1 < length ? (uint)b[p + 1] << 8 : 0);
            sum = (sum & 65535) + (sum >> 16);
        }
        return (sum & 65535) + (sum >> 16) + length;
    }
}

internal sealed class GameImage
{
    internal const uint Header = 0x1000, Code = 0x10000, State = 0x40000, MaxFile = 0x4000000,
        Limit = 0x20000000, Base = 0x400000, Execute = 0x20000000, Read = 0x40000000, Write = 0x80000000;
    internal readonly byte[] Data;
    internal readonly uint Pe, Opt, Table, Count, Room, FileAlign, SectionAlign, ImageSize, HeaderSize, End;
    private readonly uint directories;

    internal uint Section(uint i) { return Table + 40 * i; }
    internal uint ChecksumPosition { get { return Opt + 64; } }
    internal uint FileToRva(uint offset)
    {
        for (uint i = 0; i < Count; i++)
        {
            uint s = Section(i), raw = Bytes.U32(Data, s + 20), size = Bytes.U32(Data, s + 16);
            if (offset >= raw && offset - raw < size) return Bytes.U32(Data, s + 12) + offset - raw;
        }
        return Unmapped;
    }
    internal const uint Unmapped = uint.MaxValue;
    internal static void Require(bool ok, string message) { if (!ok) throw new InvalidDataException(message); }
    private static bool Fits(uint p, uint n, uint limit) { return p <= limit && n <= limit - p; }
    private static bool PowerOfTwo(uint n) { return n != 0 && (n & (n - 1)) == 0; }
    private static uint Align(uint n, uint a) { return (n + a - 1) & ~(a - 1); }
    private static bool Overlap(uint p, uint n, uint q, uint m)
    {
        return n != 0 && m != 0 && (ulong)p < (ulong)q + m && (ulong)q < (ulong)p + n;
    }
    internal GameImage(byte[] header, uint fileLength)
    {
        const string invalid = "Unsupported NR2003 executable layout.";
        Data = header;
        Require(header.Length >= Header && fileLength >= Header && fileLength <= MaxFile && Bytes.TextAt(header, 0, "MZ"), invalid);
        Pe = Bytes.U32(header, 60);
        Require(Pe >= 64 && (Pe & 3) == 0 && Fits(Pe, 24, Header) && Bytes.U32(header, Pe) == 0x4550 &&
            Bytes.U16(header, Pe + 4) == 0x14c, invalid);
        Opt = Pe + 24;
        uint optSize = Bytes.U16(header, Pe + 20);
        Count = Bytes.U16(header, Pe + 6);
        Require(optSize >= 96 && Fits(Opt, optSize, Header) && Bytes.U16(header, Opt) == 0x10b &&
            Count > 0 && Count <= 96, invalid);
        directories = Bytes.U32(header, Opt + 92);
        HeaderSize = Bytes.U32(header, Opt + 60);
        Room = Math.Min(Header, HeaderSize);
        Table = Opt + optSize;
        SectionAlign = Bytes.U32(header, Opt + 32);
        FileAlign = Bytes.U32(header, Opt + 36);
        Require(directories >= 13 && directories <= (optSize - 96) / 8 && Bytes.U32(header, Opt + 28) == Base &&
            PowerOfTwo(FileAlign) && PowerOfTwo(SectionAlign) && FileAlign >= 512 &&
            SectionAlign >= Header && SectionAlign <= Code && FileAlign <= SectionAlign &&
            (HeaderSize & (FileAlign - 1)) == 0 && HeaderSize <= fileLength && Fits(Table, 40 * Count, Room) &&
            (Bytes.U16(header, Opt + 70) & 64) == 0 && Bytes.U32(header, Opt + 128) == 0 && Bytes.U32(header, Opt + 132) == 0, invalid);
        End = HeaderSize;
        uint minimumImage = Align(HeaderSize, SectionAlign);
        for (uint i = 0; i < Count; i++)
        {
            uint s = Section(i), va = Bytes.U32(header, s + 12), raw = Bytes.U32(header, s + 16);
            uint file = Bytes.U32(header, s + 20), used = Math.Max(Bytes.U32(header, s + 8), raw);
            Require(used > 0 && va >= Align(HeaderSize, SectionAlign) && (va & (SectionAlign - 1)) == 0 &&
                Fits(va, used, Limit) && (raw == 0 || (file >= HeaderSize &&
                ((file | raw) & (FileAlign - 1)) == 0 && Fits(file, raw, fileLength))), invalid);
            for (uint j = 0; j < i; j++)
            {
                uint q = Section(j), otherRaw = Bytes.U32(header, q + 16);
                Require(!Overlap(va, used, Bytes.U32(header, q + 12), Math.Max(otherRaw, Bytes.U32(header, q + 8))) &&
                    !Overlap(file, raw, Bytes.U32(header, q + 20), otherRaw), invalid);
            }
            minimumImage = Math.Max(minimumImage, Align(va + used, SectionAlign));
            if (raw != 0) End = Math.Max(End, file + raw);
        }
        ImageSize = Bytes.U32(header, Opt + 56);
        Require(ImageSize >= minimumImage && ImageSize <= Limit && (ImageSize & (SectionAlign - 1)) == 0, invalid);
    }
    internal uint Map(uint address, uint width, uint flags, bool backed)
    {
        for (uint i = 0; i < Count; i++)
        {
            uint s = Section(i), va = Bytes.U32(Data, s + 12), raw = Bytes.U32(Data, s + 16);
            uint length = backed ? raw : Math.Max(raw, Bytes.U32(Data, s + 8));
            if (address >= va && Fits(address - va, width, length) && (Bytes.U32(Data, s + 36) & flags) == flags)
                return backed ? Bytes.U32(Data, s + 20) + address - va : address;
        }
        return Unmapped;
    }
    internal uint Offset(uint address, uint width, uint flags)
    {
        uint offset = Map(address, width, flags, true);
        Require(offset != Unmapped, "A required NR2003 routine or data area is missing.");
        return offset;
    }
    private bool DirectoryUses(uint p, uint width)
    {
        for (uint i = 0; i < directories; i++)
        {
            uint at = Opt + 96 + 8 * i, start = Bytes.U32(Data, at), length = Bytes.U32(Data, at + 4);
            if (start < HeaderSize && length != 0 && (length > Limit || Overlap(start, length, p, width))) return true;
        }
        return false;
    }
    private static void AddSection(byte[] b, uint p, string name, uint size, uint va, uint disk, uint at, uint flags)
    {
        Array.Clear(b, (int)p, 40);
        Encoding.ASCII.GetBytes(name).CopyTo(b, (int)p);
        Bytes.Put(b, p + 8, size); Bytes.Put(b, p + 12, va); Bytes.Put(b, p + 16, disk);
        Bytes.Put(b, p + 20, at); Bytes.Put(b, p + 36, flags);
    }
    private static readonly byte[] HeaderText = {
        32, 65, 108, 114, 105, 103, 104, 116, 32, 100, 97, 114,
        108, 105, 110, 63, 32, 32, 32, 95, 95, 44, 32, 95,
        44, 32, 32, 95, 95, 95, 32, 32, 32, 32, 32, 124,
        95, 32, 32, 124, 32, 32, 32, 32, 124, 32, 32, 32,
        32, 32, 32, 124, 32, 32, 32, 124, 32, 44, 32, 32,
        124, 32, 32, 32, 32, 32, 32, 126, 32, 32, 32, 126,
        126, 126, 32, 32, 126, 32, 32, 32, 45, 61, 91, 70,
        65, 105, 82, 76, 105, 71, 72, 84, 33, 93, 61, 45,
    };
    internal void InstallTrackSections(byte[] output,uint raw,uint codeSize,uint runtimeState)
    {
        const string problem="The selected game has insufficient free header space for Dynamic Track.";
        uint slots=runtimeState!=0?80u:40u;
        uint at=Section(Count);
        Require(Fits(at,slots,Room) && !DirectoryUses(at,slots) && ImageSize<=Limit-codeSize-runtimeState,problem);
        if(!Bytes.Zero(Data,at,slots))
        {
            uint first=at;
            while(Data[first]==0) first++;
            uint size=(uint)HeaderText.Length, matched=0;
            for(uint skip=0;skip<size;skip++)
            {
                uint count=size-skip;
                if(Fits(first,count,Room) && Bytes.Match(Data,first,HeaderText,skip,count) &&
                   (first+count>=at+slots || Bytes.Zero(Data,first+count,at+slots-first-count)))
                {matched=count;break;}
            }
            Require(matched!=0 && !DirectoryUses(first,matched),problem);
            uint dest=Align(Math.Max(at+slots,first+matched),16);
            while(Fits(dest,matched,Room) && (!Bytes.Zero(Data,dest,matched)||DirectoryUses(dest,matched))) dest+=16;
            Require(Fits(dest,matched,Room),problem);
            Array.Copy(output,first,output,dest,matched);Array.Clear(output,(int)first,(int)matched);
        }
        AddSection(output,at,".dyntrk",codeSize,ImageSize,codeSize,raw,Execute|Read|0x20);
        output[Pe+6]=(byte)(Count+1);
        Bytes.Put(output,Opt+4,Bytes.U32(output,Opt+4)+codeSize);Bytes.Put(output,Opt+56,ImageSize+codeSize);
        if(runtimeState!=0)
        {
            AddSection(output,at+40,".dtstate",runtimeState,ImageSize+codeSize,0,0,Read|Write|0x80);
            output[Pe+6]=(byte)(Count+2);
            Bytes.Put(output,Opt+12,Bytes.U32(output,Opt+12)+runtimeState);
            Bytes.Put(output,Opt+56,ImageSize+codeSize+runtimeState);
        }
    }
    internal bool HasImport(uint expectedVA, string name, string library = "kernel32.dll")
    {
        uint dir = Opt + 104, size = Bytes.U32(Data, dir + 4);
        uint p = Map(Bytes.U32(Data, dir), size, Read, true);
        if (size == 0 || size > 65536 || p == Unmapped) return false;
        uint target = expectedVA - Base;
        for (uint i = 0; i + 20 <= size; i += 20)
        {
            uint d = p + i, first = Bytes.U32(Data, d + 16);
            if (first == 0) break;
            if (target < first || (target - first) % 4 != 0) continue;
            uint librarySize = (uint)library.Length + 1;
            uint lib = Map(Bytes.U32(Data, d + 12), librarySize, Read, true);
            if (lib == Unmapped || !String.Equals(Encoding.ASCII.GetString(Data, (int)lib, (int)librarySize), library + "\0",
                StringComparison.OrdinalIgnoreCase)) continue;
            uint offset = target - first, lookup = Bytes.U32(Data, d);
            if (lookup == 0) lookup = first;
            if (!Fits(lookup, offset + 4, Limit) || Map(target, 4, Read, true) == Unmapped) continue;
            uint thunk = Map(lookup, offset + 4, Read, true);
            if (thunk == Unmapped) continue;
            bool ended = false;
            for (uint j = 0; j < offset; j += 4) if (Bytes.U32(Data, thunk + j) == 0) { ended = true; break; }
            if (ended) continue;
            uint symbol = Map(Bytes.U32(Data, thunk + offset), (uint)name.Length + 3, Read, true);
            if (symbol != Unmapped && Bytes.TextAt(Data, symbol + 2, name + "\0")) return true;
        }
        return false;
    }
}
