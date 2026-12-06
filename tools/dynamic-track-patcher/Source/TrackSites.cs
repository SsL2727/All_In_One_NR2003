internal sealed partial class TrackPatch
{
    private static void InstallEvolution(GameImage image,byte[] input,byte[] output,uint start)
    {
        GameImage.Require(image.HasImport(0x6e9098,"VirtualAlloc") && image.HasImport(0x6e909c,"VirtualFree"),
            "The simulation memory layout differs from a supported build.");
        uint[,] spans={{0x10f010,0x30,0x97ed27e7u},
                {0x12b520,0x40e,0xf31e5edau},
                {0x127680,0x107,0x5c1dc987u},
                {0x127790,0x1d7,0x9efa1775u},
                {0x151c60,0x74,0x3d319f2eu},
                {0x12f430,0x1bb,0xd54e22cdu},
                {0x1f7c50,0x14,0x34afdc9eu},
                {0x109a20,0x27,0x2c8b14e9u},
                {0x9290,0x4c,0x9b64d07du},
                {0x11eb1d,0xb9,0x1a2324a8u},
                {0x145e80,0x69,0x6ab4028du},
                {0x12fa90,0x3e,0xa4fb28c2u},
                {0x11f110,0x60,0x23db35ccu},
                {0x127ae0,0x24,0xcd0dec1bu}};
        for(int i=0;i<spans.GetLength(0);i++){
            uint size=spans[i,1],at=image.Offset(spans[i,0],size,GameImage.Execute);
            uint hash=Bytes.Hash(input,at,size);
            bool supported=hash==spans[i,2];
            // NR2003 1.2.0.1 Update 16 changes unrelated instructions in these two routines.
            // Accept only the exact known routine hashes, and verify every instruction this patch
            // replaces before allowing the alternate build through.
            if(!supported && spans[i,0]==0x12b520 && hash==0xe798541fu)
                supported=Bytes.Match(input,image.Offset(0x12b5f7,6,GameImage.Execute),
                    new byte[]{0xd9,0x86,0xb1,0x1b,0x00,0x00},0,6);
            if(!supported && spans[i,0]==0x12f430 && hash==0x639cde36u)
                supported=Bytes.Match(input,image.Offset(0x12fa96,7,GameImage.Execute),
                    new byte[]{0x89,0x94,0x81,0xea,0x1c,0x00,0x00},0,7) &&
                    Bytes.Match(input,image.Offset(0x12f987,10,GameImage.Execute),
                    new byte[]{0xc7,0x83,0x86,0x1a,0x00,0x00,0xae,0x47,0x61,0x3f},0,10);
            GameImage.Require(supported,"The selected EXE has a different surface, tire or race-line routine.");
        }
        uint steering=image.Offset(0x2f4de8,4,GameImage.Read);
        GameImage.Require(Bytes.U32(input,steering)==0x527680 &&
            Bytes.Hash(input,image.Offset(0x127680,0x110,GameImage.Execute),0x110)==0x50bcf8c5u,
            "The AI race-line routine differs from a supported build.");
        Bytes.Put(output,steering,start+TrackData.raceSteering);
        InstallRoomCall(image,input,output,0x10f0c5,0x52b520,start+TrackData.solveRaceRoom);
        uint room=image.Offset(0x12b5f7,6,GameImage.Execute);
        output[room]=0xe8;
        Bytes.Put(output,room+1,unchecked(start+TrackData.ovalRoomOperand-0x52b5fcu));
        output[room+5]=0x90;
        uint clock=image.Offset(0x10f029,5,GameImage.Execute);
        output[clock]=0xe8;
        Bytes.Put(output,clock+1,unchecked(start+TrackData.surfaceClock-0x50f02eu));
        InstallThermalCall(image,input,output,0x14df80,start+TrackData.treadCooling,
            new byte[]{0xd8,0x25,0x54,0xc9,0x74,0x00});
        InstallThermalCall(image,input,output,0x11f8fd,start+TrackData.tireWarmth,
            new byte[]{0xd8,0x88,0x86,0x1a,0x00,0x00});
        InstallThermalCall(image,input,output,0x12fa96,start+TrackData.singleTireService,
            new byte[]{0x89,0x94,0x81,0xea,0x1c,0x00,0x00});
        InstallThermalCall(image,input,output,0x12f987,start+TrackData.allTireService,
            new byte[]{0xc7,0x83,0x86,0x1a,0x00,0x00,0xae,0x47,0x61,0x3f});
    }
    private static void InstallThermalCall(GameImage image,byte[] input,byte[] output,uint site,uint target,byte[] instruction)
    {
        uint size=(uint)instruction.Length,at=image.Offset(site,size,GameImage.Execute);
        GameImage.Require(Bytes.Match(input,at,instruction,0,size),"This game has a different tire-temperature routine.");
        output[at]=0xe8;
        Bytes.Put(output,at+1,unchecked(target-(GameImage.Base+site+5)));
        for(uint i=5;i<size;i++)output[at+i]=0x90;
    }
    private static void InstallRoomCall(GameImage image,byte[] input,byte[] output,uint site,uint original,uint target)
    {
        uint at=image.Offset(site,5,GameImage.Execute);
        uint next=GameImage.Base+site+5;
        GameImage.Require(input[at]==0xe8 && unchecked(next+Bytes.U32(input,at+1))==original,
            "This game has a different AI racing-room routine.");
        Bytes.Put(output,at+1,unchecked(target-next));
    }
}
