/* Steering is continuous. These bins retain tire observations only. */
enum { HistoryBands=11, Samples=4, Steps=24, RecentLaps=12 };
typedef struct {float heat;U stamp,material;} Cell;
typedef struct {float heat,material,known;} Reading;
typedef struct {
    float entryWear[4],wearChange[4],fuel,entrySpeed,exitSpeed,seconds,meanHeatC,pathError;
    U time;
} Observation;
typedef struct {Observation samples[Samples];U count;} History;
typedef struct {
    Byte lanes[MaxCorners],heat[MaxCorners];
    float wear,fuel,seconds;
    U end;
} GreenLap;
typedef struct {GreenLap current,recent[RecentLaps];U head,count,start;float tail;int armed,dirty;} LapBook;
typedef struct {
    int active,tracking,dirty,previousValid,entered;
    U owner,startTime,traceStamp;
    float lastLane[MaxCorners],groove,gate,approach,span,moveEnd,exitStart;
    float nativeRequest;
    float previousS,previousY,previousSpeed,entryWear[4],entrySpeed,entryFuel,error,heatSumC,tireRiseC[4];
    U count;
} Plan;
