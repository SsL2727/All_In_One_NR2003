using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;

internal static class LiveTrackInjector
{
    private const uint ProcessVmOperation = 0x0008, ProcessVmRead = 0x0010, ProcessVmWrite = 0x0020,
        ProcessQueryInformation = 0x0400, ProcessSuspendResume = 0x0800;
    private const uint MemCommit = 0x1000, MemReserve = 0x2000, MemRelease = 0x8000,
        PageExecuteReadWrite = 0x40, SectionSize = 0x10000;
    private const uint SteeringPointerRva = 0x2f4de8;

    [DllImport("kernel32.dll", SetLastError=true)] private static extern IntPtr OpenProcess(uint access, bool inherit, uint processId);
    [DllImport("kernel32.dll", SetLastError=true)] private static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError=true)] private static extern IntPtr VirtualAllocEx(IntPtr process, IntPtr address, UIntPtr size, uint type, uint protect);
    [DllImport("kernel32.dll", SetLastError=true)] private static extern bool VirtualFreeEx(IntPtr process, IntPtr address, UIntPtr size, uint type);
    [DllImport("kernel32.dll", SetLastError=true)] private static extern bool VirtualProtectEx(IntPtr process, IntPtr address, UIntPtr size, uint protect, out uint oldProtect);
    [DllImport("kernel32.dll", SetLastError=true)] private static extern bool ReadProcessMemory(IntPtr process, IntPtr address, byte[] buffer, UIntPtr size, out UIntPtr read);
    [DllImport("kernel32.dll", SetLastError=true)] private static extern bool WriteProcessMemory(IntPtr process, IntPtr address, byte[] buffer, UIntPtr size, out UIntPtr written);
    [DllImport("kernel32.dll", SetLastError=true)] private static extern bool FlushInstructionCache(IntPtr process, IntPtr address, UIntPtr size);
    [DllImport("kernel32.dll")] private static extern bool QueryFullProcessImageName(IntPtr process, uint flags, System.Text.StringBuilder name, ref uint size);
    [DllImport("ntdll.dll")] private static extern int NtSuspendProcess(IntPtr process);
    [DllImport("ntdll.dll")] private static extern int NtResumeProcess(IntPtr process);

    private sealed class ChangedBytes
    {
        internal readonly IntPtr Address;
        internal readonly byte[] Before;
        internal ChangedBytes(IntPtr address, byte[] before) { Address=address; Before=before; }
    }

    internal static void Inject(string gameFile, int processId, Settings settings)
    {
        string sourcePath = Path.GetFullPath(gameFile);
        using (Process target = Process.GetProcessById(processId))
        {
            string processPath = Path.GetFullPath(target.MainModule.FileName);
            GameImage.Require(String.Equals(sourcePath,processPath,StringComparison.OrdinalIgnoreCase),
                "RaceLab is running a different game executable than the selected Dynamic Track source.");
            bool spinMod = false;
            foreach (ProcessModule module in target.Modules)
                if (String.Equals(module.ModuleName,"SpinMod.dll",StringComparison.OrdinalIgnoreCase)) { spinMod=true; break; }
            GameImage.Require(spinMod,"RaceLab has not finished loading SpinMod.dll into NR2003.");

            byte[] source = GameFiles.Read(sourcePath);
            var patcher = new TrackPatch(source);
            var image = new GameImage(source,(uint)source.Length);
            long baseLong = target.MainModule.BaseAddress.ToInt64();
            GameImage.Require(baseLong >= 0 && baseLong <= UInt32.MaxValue && (uint)baseLong == GameImage.Base,
                "The running RaceLab game is not loaded at NR2003's supported image base.");

            IntPtr process = OpenProcess(ProcessVmOperation|ProcessVmRead|ProcessVmWrite|ProcessQueryInformation|ProcessSuspendResume,false,(uint)processId);
            GameImage.Require(process != IntPtr.Zero,"Could not open the RaceLab game process for Dynamic Track injection (Win32 " + Marshal.GetLastWin32Error() + ").");
            bool suspended = false, keepAllocation = false;
            IntPtr allocation = IntPtr.Zero;
            var changes = new List<ChangedBytes>();
            try
            {
                int suspendStatus = NtSuspendProcess(process);
                GameImage.Require(suspendStatus >= 0,"Could not pause NR2003 for the short Dynamic Track hook update (NTSTATUS 0x" + suspendStatus.ToString("X8") + ").");
                suspended = true;

                IntPtr steeringAddress = RemoteAddress((uint)baseLong + SteeringPointerRva);
                byte[] steeringBytes = Read(process,steeringAddress,4);
                uint steeringBase = BitConverter.ToUInt32(steeringBytes,0);
                GameImage.Require(ExecutableTarget(target,steeringBase),
                    "RaceLab's current AI steering routine is outside the loaded NR2003 and SpinMod modules; no hooks were changed.");

                allocation = VirtualAllocEx(process,IntPtr.Zero,new UIntPtr(SectionSize*2),MemCommit|MemReserve,PageExecuteReadWrite);
                GameImage.Require(allocation != IntPtr.Zero,"Could not reserve memory for the Dynamic Track runtime (Win32 " + Marshal.GetLastWin32Error() + ").");
                long remoteLong = allocation.ToInt64();
                GameImage.Require(remoteLong > 0 && remoteLong <= UInt32.MaxValue,"Windows allocated the Dynamic Track runtime outside the 32-bit NR2003 address range.");

                LiveTrackImage live = patcher.BuildLiveImage(settings,(uint)remoteLong,steeringBase);
                var snapshots = new List<ChangedBytes>();
                foreach (LiveTrackPatch hook in live.Patches)
                {
                    IntPtr address = RemoteAddress((uint)baseLong + hook.Rva);
                    byte[] current = Read(process,address,hook.Original.Length);
                    if (hook.Rva == SteeringPointerRva && hook.Original.Length == 4)
                    {
                        GameImage.Require(Bytes.Match(current,0,steeringBytes,0,4),
                            "RaceLab changed the AI steering pointer during attachment; Dynamic Track did not modify NR2003.");
                    }
                    else if (!Bytes.Match(current,0,hook.Original,0,(uint)current.Length))
                    {
                        throw new InvalidDataException("RaceLab or another mod already changed a required Dynamic Track hook at RVA 0x" + hook.Rva.ToString("X") + "; no hooks were changed.");
                    }
                    snapshots.Add(new ChangedBytes(address,current));
                }

                Write(process,allocation,live.Code);
                IntPtr state = RemoteAddress((uint)remoteLong+SectionSize);
                Write(process,state,new byte[SectionSize]);
                for (int i=0;i<live.Patches.Length;i++)
                {
                    LiveTrackPatch hook=live.Patches[i];
                    IntPtr address=RemoteAddress((uint)baseLong+hook.Rva);
                    changes.Add(snapshots[i]);
                    WriteCode(process,address,hook.Replacement);
                }
                keepAllocation = true;
                Console.WriteLine("Dynamic Track runtime injected into RaceLab NR2003 (PID " + processId + "): " + settings);
            }
            catch
            {
                for (int i=changes.Count-1;i>=0;i--)
                {
                    try { WriteCode(process,changes[i].Address,changes[i].Before); } catch { /* keep rolling back remaining hooks */ }
                }
                throw;
            }
            finally
            {
                if (!keepAllocation && allocation != IntPtr.Zero) VirtualFreeEx(process,allocation,UIntPtr.Zero,MemRelease);
                if (suspended) NtResumeProcess(process);
                CloseHandle(process);
            }
        }
    }

    private static bool ExecutableTarget(Process target, uint address)
    {
        if (address == 0) return false;
        foreach (ProcessModule module in target.Modules)
        {
            long start = module.BaseAddress.ToInt64();
            if (start < 0 || start > UInt32.MaxValue) continue;
            ulong end = (ulong)start + (uint)module.ModuleMemorySize;
            if (address >= (uint)start && address < end) return true;
        }
        return false;
    }

    private static IntPtr RemoteAddress(uint address) { return new IntPtr(unchecked((long)address)); }

    private static byte[] Read(IntPtr process, IntPtr address, int count)
    {
        byte[] bytes = new byte[count]; UIntPtr read;
        if (!ReadProcessMemory(process,address,bytes,new UIntPtr((uint)count),out read) || read.ToUInt64() != (ulong)count)
            throw new IOException("Could not read NR2003 memory at 0x" + address.ToInt64().ToString("X") + " (Win32 " + Marshal.GetLastWin32Error() + ").");
        return bytes;
    }

    private static void Write(IntPtr process, IntPtr address, byte[] bytes)
    {
        UIntPtr written;
        if (!WriteProcessMemory(process,address,bytes,new UIntPtr((uint)bytes.Length),out written) || written.ToUInt64() != (ulong)bytes.Length)
            throw new IOException("Could not write the Dynamic Track runtime at 0x" + address.ToInt64().ToString("X") + " (Win32 " + Marshal.GetLastWin32Error() + ").");
    }

    private static void WriteCode(IntPtr process, IntPtr address, byte[] bytes)
    {
        uint old;
        if (!VirtualProtectEx(process,address,new UIntPtr((uint)bytes.Length),PageExecuteReadWrite,out old))
            throw new IOException("Could not make an NR2003 hook writable at 0x" + address.ToInt64().ToString("X") + " (Win32 " + Marshal.GetLastWin32Error() + ").");
        try { Write(process,address,bytes); FlushInstructionCache(process,address,new UIntPtr((uint)bytes.Length)); }
        finally { uint ignored; VirtualProtectEx(process,address,new UIntPtr((uint)bytes.Length),old,out ignored); }
    }
}
