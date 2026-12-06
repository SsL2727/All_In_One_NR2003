#include "evolution.h"

typedef void *(__attribute__((stdcall))*Reserve)(void*,U,U,U);
typedef int (__attribute__((stdcall))*ReleaseGrid)(void*,U,U);
static Cell *surface;
static History *history;
static LapBook *books;
static float *rowOrigin;
static Plan plans[Cars];
static float approachLength[MaxCorners];
static U seenTrack,surfaceTime;
static int raceActive,surfaceRows,surfaceColumns,playerSlot;
static float surfaceHz,rowSize,playerRiseC[4];

/* Opening an existing CSV makes entry recording opt-in. Keep its handle
   for the session and stop tracing on an I/O error. */
const volatile U traceAvailable __attribute__((section(".rate"),used))=0;
typedef U (__attribute__((stdcall))*OpenTrace)(const char*,U,U,U,U,U,U);
typedef int (__attribute__((stdcall))*WriteTrace)(U,const void*,U,U*,U);
typedef int (__attribute__((stdcall))*CloseTrace)(U);
typedef int (*FormatTrace)(char*,const char*,...);
static U traceFile,traceSession;
static void closeTrace(void){
    if(traceFile)(*(CloseTrace*)0x6e9288)(traceFile);
    traceFile=0;
}
static void openTrace(void){
    closeTrace();traceSession++;
    if(traceAvailable){
        U handle=(*(OpenTrace*)0x6e92cc)("DynamicTrackEntry.csv",4,1,0,3,0x80,0);
        if(handle!=~0u)traceFile=handle;
    }
}
static float root(float v){return __builtin_sqrtf(maxf(v,0));}
static int paved(U material){return material>=1 && material<=4;}
static float materialGrip(U material){return paved(material)?F(0x74fb30+4*material):1.f;}
const volatile U coolingRate __attribute__((section(".rate"),used))=1;
static const float pavementCapC=30.f;
static float decay(U ticks){
    float x=ticks*(coolingRate/(90.f*surfaceHz));
    if(x>=32)return 0;
    int whole=(int)x;
    float p=(x-whole)*.69314718056f;
    union {U bits;float val;} half={((U)(127-whole))<<23};
    return half.val*(1-p*(1-p*(.5f-p*(.16666667f-p*(.04166667f-p*(.00833333f-p*.00138889f))))));
}
const volatile U speedLossRatio __attribute__((section(".rate"),used))=1;
/* Thermal lag belongs to the tires, independent of both pavement controls.
   The stock opponent has one warm-up factor. Interpret its cold branch
   on the player's compound curve, then apply only retained excess heat. */
static float absorbHeat(float tireC,float pavementC,float seconds){
    float x=seconds/12.f;
    /* A-stable time step for the contact response, including skipped ticks. */
    return mix(tireC,.5f*pavementC,x/(1.f+x));
}
static float thermalResponse(float stock,float tireC){
    if(tireC<=0 || !(stock>=.879f && stock<=1))return stock;
    float cold=1-root((1-stock)/1.2f);
    float x=.004f*tireC;
    float exponential=1+x*(1+x*(.5f+x*(1.f/6.f+x/24.f)));
    float delta=cold*exponential-1;
    return 1-(delta<0?1.2f:4.f)*delta*delta;
}
/* Native target speed scales with the square root of this tire coefficient.
   Apply the requested boost to the speed shortfall relative to the same
   tires without pavement heat, then convert back to the native operand. */
static float scaleOverheatLoss(float stock,float heated){
    U multiplier=speedLossRatio;
    if(multiplier==1 || heated>=stock || !(stock>0))return heated;
    /* (1 - sqrt(r)) = (1 - r) / (1 + sqrt(r)). Preserve small losses
       near the optimum when applying a large multiplier. */
    float loss=((stock-heated)/stock)/(1.f+root(heated/stock));
    float speedFraction=maxf(0,1.f-multiplier*loss);
    return stock*speedFraction*speedFraction;
}
/* Distances along mapped bends are measured in metres. */
static Corner drivingCorners[MaxCorners];
static int drivingCount,ovalGrooves;
static Road apexRoad[MaxCorners];

static int drivingCornerAt(float s){
    for(int k=0;k<drivingCount;k++)
        if(forward(drivingCorners[k].entry,s)<drivingCorners[k].length)return k;
    return -1;
}
static void addMappedBend(float begin,float end){
    float arc=forward(begin,end);
    for(int k=0;k<cornerCount;k++){
        Corner seed=corners[k];
        if(forward(begin,seed.entry)<arc || forward(seed.entry,begin)<seed.length){
            if(drivingCount<MaxCorners)drivingCorners[drivingCount++]=(Corner){begin,arc};
            return;
        }
    }
}
/* On a verified one-direction oval, shallow frontstretch kinks are part of
   the approach. Use the signed PTF arc, independent of the LP recordings. */
static void identifyOval(void){
    ovalGrooves=0;
    if(!sections || drivingCount<2)return;
    float turns[MaxCorners]={0},net=0,total=0;
    for(int i=0;i<sectionCount;i++){
        U p=sections+i*0x1550;
        if(W(p)!=2)continue;
        float arc=F(p+8)/F(p+0x44);
        net+=arc;total+=absf(arc);
        int k=drivingCornerAt(wrap(F(p+4)+.5f*F(p+8)));
        if(k>=0)turns[k]+=absf(arc);
    }
    if(absf(absf(net)-6.2831853f)>.30f || absf(net)<.97f*total)return;
    int major=0,n=0;
    for(int k=0;k<drivingCount;k++)if(turns[k]>=1.05f)major++;
    if(major<2)return;
    for(int k=0;k<drivingCount;k++)
        if(turns[k]>=.70f)drivingCorners[n++]=drivingCorners[k];
    drivingCount=n;ovalGrooves=net<0?-1:1;
}
/* Use exact PTF boundaries where available. On an LP-only track, average
   successive curvature samples so a single nearly flat record is not an exit. */
static int bendSegment(int i,float *start,float *span){
    if(sections){
        U section=sections+0x1550*i;
        *start=F(section+4);*span=F(section+8);
        return W(section)==2;
    }
    *start=i*spacing;*span=spacing;
    float turn=0;
    for(int k=-2;k<=2;k++)turn+=absf(value(0,(i+records+k)%records,16));
    return turn>5*.00055f;
}
static void mapDrivingCorners(void){
    drivingCount=0;
    int count=sections?sectionCount:records;
    /* Start after a genuine straight, including one split into small sections.
       A brief flat join in a banked complex belongs to the same turn. */
    if(cornerCount){
        int anchor=-1;float gapLength=0,start,span;
        for(int n=0;n<2*count;n++){
            int i=n%count;
            if(!bendSegment(i,&start,&span)){gapLength+=span;continue;}
            if(gapLength>=45){anchor=i;break;}
            gapLength=0;
        }
        if(anchor>=0){
            float begin=0,end=0;int open=0;gapLength=0;
            for(int n=0;n<count;n++){
                int i=(anchor+n)%count;
                if(bendSegment(i,&start,&span)){
                    if(!open){begin=start;open=1;}
                    end=wrap(start+span);gapLength=0;
                }else{
                    gapLength+=span;
                    if(open && gapLength>=45){addMappedBend(begin,end);open=0;}
                }
            }
            if(open)addMappedBend(begin,end);
        }
    }
    if(!drivingCount){
        drivingCount=cornerCount;
        for(int k=0;k<cornerCount;k++)drivingCorners[k]=corners[k];
    }
    identifyOval();
    for(int k=0;k<drivingCount;k++){
        Corner c=drivingCorners[k];
        apexRoad[k]=road(wrap(c.entry+.5f*c.length));
    }
}

static void resetSurface(void){
    /* All grid mutation runs on the live field tick. Wheel evaluations read
       four cached scalars and cannot keep a reference to the retired grid. */
    if(surface)(*(ReleaseGrid*)0x6e909c)(surface,0,0x8000);
    surface=0;history=0;books=0;rowOrigin=0;playerSlot=-1;
    zero(plans,sizeof plans);
    for(int i=0;i<Cars;i++)plans[i].active=plans[i].tracking=-1;
    openTrace();
    seenTrack=trackSerial;surfaceTime=W(0xbebdf5);
    U hz=((U(*)(void))0x5f7c50)();surfaceHz=hz>=2 && hz<=1000?hz:Hz;
    mapDrivingCorners();
    for(int k=0;k<drivingCount;k++){
        Corner *c=drivingCorners+k,*prev=drivingCorners+(k+drivingCount-1)%drivingCount;
        float straight=forward(wrap(prev->entry+prev->length),c->entry);
        approachLength[k]=straight;
    }
    surfaceRows=(int)(length/3.f+.5f);rowSize=length/maxf(1,surfaceRows);
    float width=0;
    for(int i=0;i<records;i++)width=maxf(width,absf(value(1,i,20)-value(2,i,20)));
    if(!(width>2 && width<65 && surfaceRows>=24 && surfaceRows<=33334))return;
    surfaceColumns=(int)width+5;
    U count=(U)surfaceRows*surfaceColumns;
    U bytes=count*sizeof(Cell)+surfaceRows*sizeof(float)+(U)Cars*drivingCount*HistoryBands*sizeof(History)+Cars*sizeof(LapBook);
    surface=(*(Reserve*)0x6e9098)(0,bytes,0x3000,4);
    if(!surface)return;
    rowOrigin=(float*)(surface+count);
    history=(History*)(rowOrigin+surfaceRows);
    books=(LapBook*)(history+Cars*drivingCount*HistoryBands);
    for(int i=0;i<surfaceRows;i++)rowOrigin[i]=road(i*rowSize).low-2.f;
}
/* Bilinear splat and read in physical metres. Each row keeps its own lateral
   origin so an offset bend or the start/finish seam does not shift a strip. */
static Reading gridPoint(float s,float y,float addH,U material){
    Reading out={0,0,0};
    float along=wrap(s)/rowSize;int base=(int)along;
    for(int k=0;k<2;k++){
        int row=(base+k)%surfaceRows;
        float q=y-rowOrigin[row];int col=(int)q;
        float wx=k?along-base:1-(along-base);
        if(q<0 || col+1>=surfaceColumns){out.material+=wx;continue;}
        for(int j=0;j<2;j++){
            float w=wx*(j?q-col:1-(q-col));
            if(w<=0)continue;
            Cell *p=surface+row*surfaceColumns+col+j;
            float h=p->heat;
            if(h && surfaceTime!=p->stamp)h*=decay(surfaceTime-p->stamp);
            if(addH>0){
                p->heat=h=minf(pavementCapC,h+w*addH);p->stamp=surfaceTime;
                if(material)p->material=material;
            }
            out.heat+=w*h;
            out.material+=w*materialGrip(p->material);
            if(paved(p->material))out.known+=w;
        }
    }
    return out;
}
__attribute__((noinline,used)) static Reading readPoint(float s,float y){return gridPoint(s,y,0,0);}
__attribute__((noinline,used)) static void depositPoint(float s,float y,float h,U mat){gridPoint(s,y,h,mat);}
static Reading tireBands(float s,float y){
    Reading left=readPoint(s,y-.76f),right=readPoint(s,y+.76f);
    return (Reading){.5f*(left.heat+right.heat),.5f*(left.material+right.material),
                     .5f*(left.known+right.known)};
}
static U carMaterial(U car){
    U frame=W(car+0x1a76);
    return frame?W(frame+0x4c):0;
}
static int nearPitLine(U car,float s,float yTarget,Road r){
    U table=W(0x749378),pit=W(car+0x21e8);
    if(table && pit && W(pit)<=1){
        U path=W(table+12+12*W(pit));
        if(path){
            float f=wrap(s)/spacing;int i=(int)minf(f,records-1);
            float y=mix(F(path+28*i+20),F(path+28*((i+1)%records)+20),f-i);
            if(absf(r.line-y)>4 && absf(yTarget-y)<2.1f)return 1;
        }
    }
    return 0;
}
/* Carry an established line through small tracking errors. Position error
   outside the corridor reduces the added steering continuously. */
static float lineAuthority(Road r,float lateral){
    if(!usable(r))return 0;
    float outside=maxf(minf(r.low,r.line)-lateral,lateral-maxf(r.high,r.line));
    return 1-smooth((outside-.25f)/2.f);
}
static int runningSurface(int id){
    U car=Base+id*Stride;
    Driver *d=cars+id;
    if(!d->present || B(car+0x1fb6) || B(car+0x1fb7) || B(car+0x1fb8))return 0;
    if(B(car+0x59b)){
        if(!driveState(car) && !(W(car+0x13a3)==0x761010 && W(car+0x13a7)==0x760f9c))return 0;
        if(!paved(carMaterial(car)))return 0;
    }else{
        if((U)id!=W(0xc06926) || W(0xbebd30)!=2 || !B(0xbf6e04))return 0;
        int pavement=0;
        for(int w=0;w<4;w++)pavement+=paved(W(0xbf3a20+w*0xa39+0x2c0));
        if(!pavement)return 0;
    }
    Road r=road(d->ds);
    if(!usable(r))return 0;
    /* A tire can still be on a heated strip when the car center crosses
       its boundary. The bilinear grid has one extra cell of support. */
    if(d->lat<minf(r.low,r.line)-1.8f || d->lat>maxf(r.high,r.line)+1.8f)return 0;
    /* A parallel pit line inside a very wide LP corridor is separate pavement.
       Exclude its neighbourhood only where separated from the racing line. */
    return !nearPitLine(car,d->ds,d->lat,r);
}
static void sweepCar(int id,float travel,U elapsed,int racing){
    Driver *d=cars+id;Plan *p=plans+id;
    float dt=elapsed/surfaceHz;
    /* Acceleration, curvature and speed are comparable in both models.
       Two tyre bands share one vehicle's total contribution. */
    float accel=absf(d->speed-p->previousSpeed)/dt;
    int n=(int)(travel+.99999f);if(!n)return;
    float step=travel/n;
    U car=Base+id*Stride,mat=B(car+0x59b)?carMaterial(car):0;
    for(int k=0;k<n;k++){
        float t=(k+.5f)/n,s=wrap(p->previousS+t*travel),y=mix(p->previousY,d->lat,t);
        Road r=road(s);
        float corner=absf(layoutBend(s,r.curve))*d->speed*d->speed;
        float work=.12f+bound(corner/22.f,0,1.8f)+.22f*bound(accel/4.f,0,2);
        if(!racing)work*=.28f;
        float amount=.5f*evolutionRate*step/rowSize;
        for(int side=0;side<2;side++){
            float at=y+(side?-.76f:.76f);
            if(mat){
                if(at>=r.low && at<=r.high)
                    depositPoint(s,at,amount*.50f*work,mat);
            }else for(int axle=0;axle<2;axle++){
                U m=W(0xbf3a20+(2*axle+side)*0xa39+0x2c0);
                float contact=wrap(s+(axle?-1.4f:1.4f));Road axleRoad=road(contact);
                if(at>=axleRoad.low && at<=axleRoad.high && paved(m))
                    depositPoint(contact,at,.5f*amount*.50f*work,m);
            }
        }
    }
}
static int thermalSession(void){
    return raceActive && surface && live && seenTrack==trackSerial && session<9 &&
           *(volatile short*)(0xbebda3+8*session)==7;
}
float playerContactRise(U wheel){
    if(!thermalSession() || playerSlot<0 || W(0xc06926)!=(U)playerSlot ||
       W(0xbebd30)!=2 || !B(0xbf6e04) || wheel<0xbf3a20)return 0;
    U offset=wheel-0xbf3a20;
    if(offset>3*0xa39 || offset%0xa39 || !paved(W(wheel+0x2c0)))return 0;
    return playerRiseC[offset/0xa39];
}
float opponentTireFactor(U car){
    float stock=F(car+0x1a86);
    int id=slot(car);
    if(id<0 || !thermalSession() || !cars[id].present || !B(car+0x59b) ||
       plans[id].owner!=W(car+0x1397))return stock;
    const float *rise=plans[id].tireRiseC;
    if(rise[0]==rise[1] && rise[0]==rise[2] && rise[0]==rise[3])
        return scaleOverheatLoss(stock,thermalResponse(stock,rise[0]));
    float sum=0;
    for(int w=0;w<4;w++)sum+=thermalResponse(stock,rise[w]);
    return scaleOverheatLoss(stock,.25f*sum);
}
void serviceHeat(U car,int wheel){
    int id=slot(car);
    if(id<0)return;
    if(wheel<0)zero(plans[id].tireRiseC,sizeof plans[id].tireRiseC);
    else if(wheel<4)plans[id].tireRiseC[wheel]=0;
}
void sampleTires(int id,int onPavement,float seconds){
    U car=Base+id*Stride;
    int player=!B(car+0x59b);
    Driver *d=cars+id;
    if(player){
        if((U)id!=W(0xc06926))return;
        playerSlot=id;
    }
    for(int w=0;w<4;w++){
        float roadC=0;
        if(onPavement){
            float s=wrap(d->ds+(w<2?1.4f:-1.4f)),y=d->lat+(w%2?-.76f:.76f);
            roadC=readPoint(s,y).heat;
        }
        if(player)playerRiseC[w]=roadC;
        else {
            float *tire=plans[id].tireRiseC+w;
            *tire=absorbHeat(*tire,roadC,seconds);
        }
    }
}
static float tireCondition(U car,float *wear){
    float sum=0,worst=0;
    for(int i=0;i<4;i++){
        float w=F(car+0x1cae +4*i);
        if(!(w>=0 && w<=1))return -1;
        wear[i]=w;sum+=w;worst=maxf(worst,w);
    }
    return .65f*sum*.25f+.35f*worst;
}
static float fuelFraction(U car){
    U profile=W(car+0x58a);
    if(!profile || !W(car+0x518) || !W(car+0x520))return -1;
    float cap=F(profile+0x24);if(!(cap>0))return -1;
    float f=((double(METHOD*)(U))0x409290)(car+0x518)/cap;
    return f>=0 && f<=1.02f?f:-1;
}
static float stintHorizon(int id){
    U car=Base+id*Stride;
    float progress=(int)W(0x797996+16*id)+cars[id].ds/length;
    int total=*(volatile short*)(0xbebda5+8*session);
    float laps=total>0?bound(total-progress,0,35):15;
    U count=W(car+0x1db7);
    if(count<=6)for(U k=0;k<count;k++){
        float stop=*(volatile double*)(car+0x1dbb+25*k);
        if(stop>=progress-.2f)laps=minf(laps,maxf(0,stop-progress));
    }
    return laps;
}
/* A continuous groove fraction identifies the physical strip at the apex. */
static float grooveY(Road r,float groove){return mix(r.low,r.high,groove);}
static float reachedLane(Road r,float y){return bound((y-r.low)/maxf(.01f,r.high-r.low),0,1);}
static int wearBand(Road r,float groove){
    float center=reachedLane(r,r.line),delta=groove-center;
    float width=delta<0?center:1-center;
    int bin=(int)(5*bound(absf(delta)/maxf(.001f,width),0,1)+.5f);
    return bin && delta>0?5+bin:bin;
}
/* Sign chooses the side of race.lp. Magnitude is the fraction of the
   way to that side's LP at the apex. The same mixture follows all records. */
static float ovalLaneShare(Road apex,float groove){
    float offset=grooveY(apex,groove)-apex.line;
    float span=offset<0?apex.line-apex.low:apex.high-apex.line;
    return span>.001f && absf(offset)>.001f?bound(offset/span,-1,1):0;
}
static float releaseWeight(const Plan *p,float x){
    if(x<=p->approach || x>=p->span)return 0;
    return x<=p->exitStart?1:1-smooth((x-p->exitStart)/(p->span-p->exitStart));
}
static float ovalOffset(Road r,float share){
    float width=maxf(1,r.high-r.low);
    float scale=maxf(.005f*width,share<0?r.line-r.low:r.high-r.line);
    return share*scale;
}
static float pathOffset(const Plan *p,float groove,float x,Road r){
    float weight=releaseWeight(p,x);
    if(weight==0)return 0;
    if(ovalGrooves)return ovalOffset(r,ovalLaneShare(apexRoad[p->active],groove))*weight;
    float turnIn=smooth((x-p->approach)/(p->moveEnd-p->approach));
    return (grooveY(r,groove)-r.line)*turnIn*weight;
}
static float routeStation(const Plan *p,float s){
    return forward(p->gate,p->previousS)+gap(p->previousS,s);
}
__attribute__((noinline,used)) static float routeOffset(const Plan *p,float groove,float s){
    return pathOffset(p,groove,routeStation(p,s),road(s));
}
/* Record the lane actually reached on both sides of the timing line. */
static void captureApex(GreenLap *lap,int k,Driver *d){
    Road r=road(d->ds);
    float q=bound((d->lat-r.low)/maxf(.01f,r.high-r.low),0,1);
    lap->lanes[k]=1+(Byte)(250.f*q+.5f);
    lap->heat[k]=(Byte)(255.f*tireBands(d->ds,d->lat).heat/pavementCapC+.5f);
}
static void sampleGreenLap(int id,int eligible,float travel,U elapsed,int here){
    LapBook *book=books+id;Plan *p=plans+id;Driver *d=cars+id;
    if(!eligible){book->armed=0;return;}
    if(travel<=0)return;
    int crossing=d->ds<p->previousS,mid=-1,after=0;
    if(here>=0){
        Corner c=drivingCorners[here];float apex=wrap(c.entry+.5f*c.length);
        float delta=forward(p->previousS,apex);
        if(delta>0 && delta<=travel){mid=here;after=crossing && apex<=d->ds;}
    }
    if(mid>=0 && !after)captureApex(&book->current,mid,d);
    if(crossing){
        GreenLap *lap=&book->current;
        float tail=elapsed*d->ds/travel;
        lap->seconds=((surfaceTime-book->start)+book->tail-tail)/surfaceHz;
        lap->end=surfaceTime;
        int valid=book->armed && !book->dirty && lap->seconds>length/145.f && lap->seconds<length/10.f;
        for(int k=0;valid && k<drivingCount;k++)if(!lap->lanes[k])valid=0;
        if(valid)book->recent[book->head++%RecentLaps]=*lap;
        if(valid && book->count<RecentLaps)book->count++;
        zero(lap,sizeof *lap);
        U car=Base+id*Stride;float wear[4];
        lap->wear=tireCondition(car,wear);lap->fuel=fuelFraction(car);
        book->armed=lap->wear>=0 && lap->fuel>=0;book->dirty=0;
        book->start=surfaceTime;book->tail=tail;
    }
    if(after)captureApex(&book->current,mid,d);
}
/* Match two full laps on which this was the only corner with a materially
   different groove. Use a small group of independent pairs per lane. */
typedef struct {float lane,delta;} LapPair;
static int lapPairs(int id,int corner,float reference,float wear,float fuel,LapPair *pairs){
    LapBook *book=books+id;int count=0,used=0;
    Corner c=drivingCorners[corner];float apex=wrap(c.entry+.5f*c.length);Road r=road(apex);
    float width=r.high-r.low,ref=grooveY(r,reference),y[RecentLaps];
    int good[RecentLaps];
    for(U i=0;i<book->count;i++){
        GreenLap *l=book->recent+i;
        y[i]=mix(r.low,r.high,(l->lanes[corner]-1)/250.f);
        good[i]=l->lanes[corner] && absf(wear-l->wear)<.12f && absf(fuel-l->fuel)<.17f &&
            surfaceTime-l->end<surfaceHz*14*l->seconds &&
            absf(l->heat[corner]/255.f-tireBands(apex,y[i]).heat/pavementCapC)<.20f;
    }
    for(U i=0;i<book->count;i++){
        if(!good[i] || absf(y[i]-ref)<1.f)continue;
        GreenLap *x=book->recent+i;int best=-1;float smallest=1e6f;
        for(U j=0;j<book->count;j++){
            if(!good[j] || (used&(1<<j)) || absf(y[j]-ref)>.60f)continue;
            GreenLap *z=book->recent+j;
            float dw=absf(x->wear-z->wear),df=absf(x->fuel-z->fuel);
            if(dw>.065f || df>.10f)continue;
            int k=0;
            for(;k<drivingCount;k++)if(k!=corner && (absf((float)x->lanes[k]-z->lanes[k])>16 ||
                    absf((float)x->heat[k]-z->heat[k])>40))break;
            if(k!=drivingCount)continue;
            float diff=dw+df+absf(y[j]-ref)/width;
            if(diff<smallest){smallest=diff;best=j;}
        }
        if(best>=0){
            used|=1<<best;
            pairs[count++]=(LapPair){y[i],x->seconds-book->recent[best].seconds};
        }
    }
    return count;
}
static float expectedWearTime(int id,int corner,int route,float wear,float fuel,float entry,float horizon,float meanHeatC){
    if(!route || fuel<0 || !history)return 0;
    History *a=history+(id*drivingCount+corner)*HistoryBands,*b=a+route;
    int count=0,used=0;float delta=0;
    for(U j=0;j<b->count && j<Samples;j++){
        Observation *x=b->samples+j;int best=-1;float score=1e9f;
        float avg=0;for(int w=0;w<4;w++)avg+=.25f*x->entryWear[w];
        if(absf(avg-wear)>.14f || absf(x->entrySpeed-entry)>8 || absf(x->fuel-fuel)>.18f ||
           absf(x->meanHeatC-meanHeatC)>3.3f)continue;
        for(U k=0;k<a->count && k<Samples;k++){
            Observation *y=a->samples+k;if(used&(1<<k))continue;
            float wearGap=0;
            for(int w=0;w<4;w++)wearGap=maxf(wearGap,absf(x->entryWear[w]-y->entryWear[w]));
            float diff=absf(x->entrySpeed-y->entrySpeed);
            if(wearGap>.09f || absf(x->fuel-y->fuel)>.12f || diff>3 ||
               absf(x->seconds-y->seconds)>.07f*x->seconds || absf(x->exitSpeed-y->exitSpeed)>4 ||
               absf(x->meanHeatC-y->meanHeatC)>2.25f)continue;
            float match=diff+20*wearGap;if(match<score){best=k;score=match;}
        }
        if(best>=0){
            Observation *y=a->samples+best;used|=1<<best;count++;
            for(int w=0;w<4;w++)delta+=.25f*(x->wearChange[w]-y->wearChange[w]);
        }
    }
    if(count<2)return 0;
    float falloff=bound(F(0xb8fa5c)*.20f,1,15);
    return bound(delta/count*horizon*falloff*count/(count+2.f),-1.5f,1.5f);
}
typedef struct {
    Road road;
    float s,x,bend,load,material;
} ForecastPoint;
typedef struct {
    ForecastPoint points[Steps];
    Road entry,apex;
    LapPair laps[RecentLaps];
    int pairs;
    U seed;
    float ds,wear,fuel,horizon,reference,referenceTime,judgment,low,high;
} Forecast;

/* Calculate the lateral range available during the turn-in blend. */
static int reachableGrooves(Forecast *f,const Plan *p,float speed){
    float seconds=(p->moveEnd-p->approach)/maxf(8,speed);
    if(seconds<=0)return 0;
    float reach=minf(5.5f*seconds/1.875f,6.5f*seconds*seconds/5.78f);
    Road end=road(wrap(p->gate+p->moveEnd));
    /* Normal turn-in already carries the car across the track. Count only
       the additional travel required beyond that available native path. */
    if(ovalGrooves){
        float low=minf(f->entry.line,end.line)-reach;
        float high=maxf(f->entry.line,end.line)+reach;
        f->low=bound(low,f->apex.low,f->apex.high);
        f->high=bound(high,f->apex.low,f->apex.high);
    }else{
        float center=reachedLane(f->entry,f->entry.line);
        float width=maxf(f->entry.high-f->entry.low,end.high-end.low);
        float range=reach/maxf(.1f,width);
        f->low=grooveY(f->apex,maxf(0,center-range));
        f->high=grooveY(f->apex,minf(1,center+range));
    }
    return 1;
}
/* Reuse the same track samples for every line compared on this approach. */
static int prepareForecast(Forecast *f,int id,const Plan *p){
    U car=Base+id*Stride;
    Driver *d=cars+id;
    f->apex=apexRoad[p->active];
    f->entry=road(wrap(p->gate+p->approach));
    if(!usable(f->apex) || !usable(f->entry))return 0;
    if(!reachableGrooves(f,p,maxf(d->speed,road(drivingCorners[p->active].entry).speed)))return 0;
    int next=(p->active+1)%drivingCount;
    f->ds=(p->span+minf(approachLength[next],110)-p->approach)/Steps;
    if(f->ds<=0)return 0;
    float tires[4];f->wear=tireCondition(car,tires);
    f->fuel=fuelFraction(car);f->horizon=stintHorizon(id);
    float saved=p->lastLane[p->active];
    float ref=saved>0?grooveY(f->apex,saved-1):f->apex.line;
    f->reference=reachedLane(f->apex,bound(ref,f->low,f->high));
    f->pairs=f->wear>=0 && f->fuel>=0?
        lapPairs(id,p->active,f->reference,f->wear,f->fuel,f->laps):0;
    f->wear=maxf(0,f->wear);
    f->seed=W(car+0x1397)^((U)id+1)*0x9e3779b9u^((U)p->active+1)*0x85ebca6bu;
    f->judgment=.14f*(1-bound(.5f*F(car+0x1702),0,1));
    for(int j=0;j<Steps;j++){
        ForecastPoint *pt=f->points+j;
        pt->x=p->approach+(j+.5f)*f->ds;pt->s=wrap(p->gate+pt->x);
        Road r=pt->road=road(pt->s);
        if(!usable(r) || !(r.speed>6 && r.speed<150))return 0;
        pt->bend=layoutBend(pt->s,r.curve);
        pt->load=bound(absf(pt->bend)*r.speed*r.speed/16.f,0,1);
        pt->material=tireBands(pt->s,r.line).material;
        if(!(pt->material>.1f))pt->material=1;
    }
    return 1;
}
__attribute__((noinline,used)) static float routeTime(int id,const Plan *p,const Forecast *f,float lane){
    float previousY=f->entry.line,previousLine=f->entry.line,previousSlope=0,heatSumC=0;
    float stock=F(Base+id*Stride+0x1a86),retainedC=0;
    for(int w=0;w<4;w++)retainedC+=.25f*p->tireRiseC[w];
    float distance[Steps],speed[Steps];
    float entryOffset=ovalGrooves?ovalOffset(f->entry,ovalLaneShare(f->apex,lane)):0;
    for(int j=0;j<Steps;j++){
        const ForecastPoint *pt=f->points+j;Road r=pt->road;
        float off=pathOffset(p,lane,pt->x,r);
        if(ovalGrooves && pt->x<p->moveEnd){
            /* The native lane request engages at turn-in. Its initial
               displacement from the incoming race LP is steering error,
               not a distance the car travels in the first forecast sample.
               Carry that entry error out over the available turn-in arc. */
            float into=(pt->x-p->approach)/(p->moveEnd-p->approach);
            float y=bound(r.line+off-entryOffset*(1-smooth(into)),
                          minf(r.low,r.line),maxf(r.high,r.line));
            off=y-r.line;
        }
        float y=r.line+off,ds=f->ds*(j?1:.5f);
        float slope=(y-previousY)/ds,nativeSlope=(r.line-previousLine)/ds;
        float radius=bound(1-pt->bend*off,.7f,1.3f);
        distance[j]=f->ds*root(radius*radius+slope*slope)/root(1+nativeSlope*nativeSlope);
        Reading sample=tireBands(pt->s,y);
        retainedC=absorbHeat(retainedC,sample.heat,f->ds/r.speed);
        float response=stock>.01f?scaleOverheatLoss(stock,thermalResponse(stock,retainedC))/stock:1;
        float material=sample.material+(1-sample.known)*(pt->material-1);
        float scale=response*bound(material/pt->material,.7f,1.4f);
        heatSumC+=sample.heat;
        /* Boundary LPs describe the extent of the search. Their recorded
           speeds can reflect a slow survey lap, irrespective of local grip. */
        float factor=mix(1,radius,pt->load);
        float v=r.speed*root(bound(factor,.65f,1.35f)*mix(1,scale*(1-.2f*f->wear),pt->load));
        float extraSlope=slope-nativeSlope;
        speed[j]=v/root(1+.008f*absf(extraSlope-previousSlope)*v*v/ds);
        previousSlope=extraSlope;previousY=y;previousLine=r.line;
    }
    for(int j=Steps-2;j>=0;j--)
        speed[j]=minf(speed[j],root(speed[j+1]*speed[j+1]+12*distance[j]));
    /* Oval candidates start at turn-in. A speed sampled on the preceding
       straight can describe a corner exit or a slow patch in the LP. Using
       it at turn-in can make every lane acceleration-limited for the entire
       forecast. Compare grooves at the track's recorded racing entry pace. */
    float entrySpeed=ovalGrooves?f->entry.speed:cars[id].speed;
    float time=0,v=maxf(8,entrySpeed);
    for(int j=0;j<Steps;j++){
        float next=minf(speed[j],root(v*v+4.6f*distance[j]));
        time+=2*distance[j]/maxf(12,v+next);v=next;
    }
    return time+expectedWearTime(id,p->active,wearBand(f->apex,lane),f->wear,f->fuel,cars[id].speed,f->horizon,heatSumC/Steps);
}
static float judgmentAt(U seed,U index){
    U h=seed+index*0xc2b2ae35u;
    h^=h>>16;h*=0x7feb352du;h^=h>>15;h*=0x846ca68bu;h^=h>>16;
    return (h>>8)*(1.f/16777216.f);
}
static void compareLine(int id,const Forecast *f,float y,float *best,float *time){
    y=bound(y,f->low,f->high);
    float lane=reachedLane(f->apex,y);
    float prediction=lane==f->reference?f->referenceTime:routeTime(id,plans+id,f,lane);
    float weight=0,measured=0;
    int matches=0;
    for(int i=0;i<f->pairs;i++){
        float w=1-absf(y-f->laps[i].lane)/.85f;
        if(w>0){matches++;weight+=w;measured+=w*f->laps[i].delta;}
    }
    if(matches>=2 && weight>1){
        float correction=measured/weight-(prediction-f->referenceTime);
        prediction+=bound(correction,-.75f,.75f)*minf(.75f,weight/(weight+2));
    }
    float grid=(y-f->apex.low)*.5f;U index=(U)maxf(0,grid);
    prediction+=f->judgment*mix(judgmentAt(f->seed,index),judgmentAt(f->seed,index+1),smooth(grid-index));
    if(prediction<*time){*best=y;*time=prediction;}
}
static void beginCornerPlan(int id,int corner){
    Plan *p=plans+id;Corner c=drivingCorners[corner];
    p->active=corner;p->tracking=-1;p->entered=0;
    p->approach=approachLength[corner];p->gate=wrap(c.entry-p->approach);
    p->span=p->approach+c.length;
    p->moveEnd=p->approach+.30f*c.length;p->exitStart=p->approach+.70f*c.length;
    Road reference=ovalGrooves?apexRoad[corner]:road(c.entry);
    p->groove=reachedLane(reference,reference.line);
}
__attribute__((noinline,used)) static void chooseRoute(int id){
    Plan *p=plans+id;
    Forecast f;
    if(!prepareForecast(&f,id,p))return;
    f.referenceTime=routeTime(id,p,&f,f.reference);
    float best=grooveY(f.apex,f.reference),time=1e6f;
    compareLine(id,&f,best,&best,&time);
    compareLine(id,&f,f.apex.line,&best,&time);
    compareLine(id,&f,grooveY(f.apex,p->groove),&best,&time);
    float width=f.high-f.low;
    int n=(int)bound(width+1,6,64);
    float step=width/n;
    for(int j=0;j<=n;j++)compareLine(id,&f,f.low+j*step,&best,&time);
    for(int refinement=0;refinement<5;refinement++){
        float center=best;step*=.5f;
        compareLine(id,&f,center-step,&best,&time);
        compareLine(id,&f,center+step,&best,&time);
    }
    p->groove=reachedLane(f.apex,best);
}
static void recordCorner(int id,int here){
    U car=Base+id*Stride;Plan *p=plans+id;Driver *d=cars+id;
    if(p->active<0){p->tracking=-1;return;}
    int corner=p->active;
    if(p->tracking<0 && here==corner && forward(drivingCorners[corner].entry,d->ds)<maxf(12,d->speed*.15f)){
        p->tracking=corner;p->dirty=0;p->count=0;p->heatSumC=0;p->startTime=surfaceTime;
        p->entrySpeed=d->speed;p->entryFuel=fuelFraction(car);
        if(tireCondition(car,p->entryWear)<0 || p->entryFuel<0)p->dirty=1;
        p->error=0;
    }
    if(p->tracking!=corner)return;
    if(here==corner){
        if(d->speed<p->entrySpeed*.65f)p->dirty=1;
        Road r=road(d->ds);
        p->error+=absf(r.line+pathOffset(p,p->groove,forward(p->gate,d->ds),r)-d->lat);
        p->count++;p->heatSumC+=tireBands(d->ds,d->lat).heat;return;
    }
    p->tracking=-1;
    float wear[4],seconds=(surfaceTime-p->startTime)/surfaceHz;
    if(p->dirty || p->count<10 || seconds<=0 || p->error>.8f*p->count || tireCondition(car,wear)<0)return;
    for(int w=0;w<4;w++)if(wear[w]<p->entryWear[w] || wear[w]-p->entryWear[w]>.15f)return;
    History *h=history+(id*drivingCount+corner)*HistoryBands+wearBand(apexRoad[corner],p->lastLane[corner]-1);
    Observation *o=h->samples+h->count++%Samples;
    o->fuel=p->entryFuel;o->entrySpeed=p->entrySpeed;o->exitSpeed=d->speed;o->seconds=seconds;
    o->meanHeatC=p->heatSumC/p->count;o->pathError=p->error/p->count;o->time=surfaceTime;
    for(int w=0;w<4;w++){o->entryWear[w]=p->entryWear[w];o->wearChange[w]=wear[w]-p->entryWear[w];}
}
void evolutionTick(void){
    update();
    if(!live || session>=9 || *(volatile short*)(0xbebda3+8*session)!=7){
        closeTrace();raceActive=0;playerSlot=-1;return;
    }
    U now=W(0xbebdf5);
    int reset=!raceActive || seenTrack!=trackSerial || now<surfaceTime;
    raceActive=1;
    if(reset)resetSurface();
    if(!surface || (!reset && surfaceTime==now))return;
    U elapsed=reset?0:now-surfaceTime;surfaceTime=now;
    int racing=green();playerSlot=-1;
    for(int j=0;j<Cars;j++){
        Driver *d=cars+j;Plan *p=plans+j;U car=Base+j*Stride,owner=W(car+0x1397);
        if(p->owner!=owner){
            zero(p,sizeof *p);p->active=p->tracking=-1;p->owner=owner;
            zero(books+j,sizeof *books);
            zero(history+j*drivingCount*HistoryBands,drivingCount*HistoryBands*sizeof(History));
        }
        int pavedCar=runningSurface(j);
        if(d->present)sampleTires(j,pavedCar,elapsed/surfaceHz);
        else zero(p->tireRiseC,sizeof p->tireRiseC);
        int driving=racing && d->present && driveState(car) && d->speed>=8 &&
            (d->eligible || (p->active>=0 && lineAuthority(road(d->ds),d->lat)>0));
        if(!d->present || (!pavedCar && !driving)){
            books[j].armed=0;p->previousValid=0;p->tracking=-1;
            if(!d->present || !racing || !driveState(car))p->active=-1;
            continue;
        }
        float travel=forward(p->previousS,d->ds);
        int continuous=p->previousValid && elapsed && elapsed<=maxf(2,8.f*surfaceHz/Hz) && travel<=2+1.65f*d->speed*elapsed/surfaceHz &&
                       absf(d->lat-p->previousY)<=.65f+8.f*elapsed/surfaceHz;
        if(pavedCar && continuous && travel>0)sweepCar(j,travel,elapsed,racing);
        int eligible=continuous && driving;
        int here=driving?drivingCornerAt(d->ds):-1;
        if(eligible && (p->previousSpeed-d->speed)*surfaceHz/elapsed>8){
            books[j].dirty=1;p->dirty=1;
        }
        sampleGreenLap(j,eligible,travel,elapsed,here);
        if(!driving){
            p->tracking=-1;
            if(!racing || !driveState(car))p->active=-1;
        }
        else{
            if(!continuous){
                p->tracking=-1;
                /* An AI that briefly leaves the LP corridor can rejoin the same
                   bend without making another choice on corner entry. */
                if(!p->previousValid || travel>2+1.65f*d->speed*elapsed/surfaceHz){
                    if(here<0 || p->active!=here)p->active=-1;
                }
            }
            /* Finish the previous observation before replacing its plan at exit. */
            if(p->tracking>=0 && p->tracking!=here)recordCorner(j,here);
            if(here<0){
                /* The previous plan has returned to race.lp at its exit. */
                for(int k=0;k<drivingCount;k++){
                    float toEntry=forward(d->ds,drivingCorners[k].entry);
                    if(toEntry>approachLength[k])continue;
                    if(p->active!=k || p->entered){
                        beginCornerPlan(j,k);
                        chooseRoute(j);
                    }
                    break;
                }
            }else if(p->active!=here || (ovalGrooves && !p->entered && !continuous &&
                     forward(drivingCorners[here].entry,d->ds)>maxf(2*spacing,.15f*d->speed))){
                /* A car first seen here keeps its native line to the next approach. */
                p->active=-1;
            }
            if(p->active>=0){
                if(here>=0){
                    Corner c=drivingCorners[here];
                    float toApex=forward(p->previousS,wrap(c.entry+.5f*c.length));
                    if(!p->entered || (continuous && travel>0 && toApex<=travel))
                        p->lastLane[here]=1+reachedLane(road(d->ds),d->lat);
                    p->entered=1;
                }
            }
            if(here>=0)recordCorner(j,here);
        }
        p->previousS=d->ds;p->previousY=d->lat;p->previousSpeed=d->speed;p->previousValid=1;
    }
}
/* Calculate the change in heading and curvature from the same pavement
   coordinates used for scoring. This preserves the native response on
   race.lp even when the separately recorded LPs contain different cues. */
typedef struct {float value,first,second;} LineDelta;
static LineDelta steeringDelta(const Plan *p,float s,float bank){
    float x=routeStation(p,s);
    if(x>=p->span || x<=p->approach)return (LineDelta){0,0,0};
    float dx=bound(3*spacing,6,12);
    Road r=road(s),left=road(wrap(s-dx)),right=road(wrap(s+dx));
    float y=pathOffset(p,p->groove,x,r);
    float a=pathOffset(p,p->groove,x-dx,left),b=pathOffset(p,p->groove,x+dx,right);
    float bend=layoutBend(s,r.curve);
    float ref=bound(1-bend*r.line,.5f,2),scale=bound(ref-bend*y,.5f,2);
    float dy=(b-a)/(2*dx),ddy=(a+b-2*y)/(dx*dx);
    float oldSlope=(right.line-left.line)/(2*dx),oldSecond=(right.line+left.line-2*r.line)/(dx*dx);
    float heading=((oldSlope+dy)/scale-oldSlope/ref)/bank;
    float curvature=bank*bend*(1/scale-1/ref)+
        ((oldSecond+ddy)/(scale*scale)-oldSecond/(ref*ref))/bank;
    return (LineDelta){y,heading,curvature};
}
static float baseShare(U coefficients,int ix,float usedWidth){
    /* The stock coefficient builder divides both LP displacements by the
       corridor width in metres. Its two live requests are distances. */
    return bound(1-usedWidth/maxf(1,F(coefficients+64*ix)),0,1);
}
/* This is reached after the native proximity slots have submitted their
   requests and before the stock solver scales them and enforces clearance.
   All writes are local to the current solve. NR2003 publishes the resulting
   working requests and steering response for its normal consumers. */
void applyOvalRoom(U car){
    int id=slot(car);
    if(id<0 || !ovalGrooves || !raceActive || !surface || !live ||
       seenTrack!=trackSerial || !green() || !driveState(car))return;
    Plan *p=plans+id;
    if(p->active<0 || !cars[id].present || cars[id].speed<8)return;
    Corner c=drivingCorners[p->active];
    float into=forward(c.entry,F(car+0x186a));
    if(into<=0 || into>=c.length)return;
    int ix=(int)W(car+0x186e);
    U table=W(Race+24);
    if(ix<0 || ix>records || !table)return;
    U row=table+64*ix;
    float baseLeft=F(car+0x184e),baseRight=F(car+0x1852);
    float left=baseLeft+F(car+0x1bad),right=baseRight+F(car+0x1bb1);
    if(traceFile)
        p->nativeRequest=value(0,ix,20)+left*F(row+4)+right*F(row+12);
    float share=ovalLaneShare(apexRoad[p->active],p->groove);
    if(share==0)return;
    float weight=releaseWeight(p,p->approach+into);
    float request=absf(share)*F(row);
    int negative=share<0;
    if(request<=0 || weight<=0)return;
    float low=F(car+0x1ba5),high=F(car+0x1ba1);
    if(!(low<high))return;
    /* Slot requests reserve space in one particular direction. Keep each
       native avoidance request when combining it with the driver's choice.
       Ordinary finite room limits are enforced by the downstream stock solve. */
    float reservedLeft=0,reservedRight=0;
    if(left>0 || right>0){
        for(int n=0;n<8;n++){
            U space=car+0x13c3+0x5d*n;
            if(!W(space+0x10))continue;
            reservedLeft=maxf(reservedLeft,F(space+0x49));
            reservedRight=maxf(reservedRight,F(space+0x4d));
        }
    }
    if(negative?reservedRight>0:reservedLeft>0)return;
    Road local=road(F(car+0x186a));
    if(!usable(local) || (!cars[id].eligible && lineAuthority(local,F(car+0x1886))<=0))return;
    /* An unoccupied cell can carry an older or larger stock preference.
       Use the chosen LP mixture during the hold and reconnect to the live
       native requests on exit. The base LP calibration remains in force. */
    float leftTarget=negative?maxf(0,request-baseLeft):0;
    float rightTarget=negative?0:maxf(0,request-baseRight);
    if(reservedLeft>0 || reservedRight>0){
        /* Keep stock's full effective request (including base preference)
           when it already provides the desired amount of room. */
        if((negative?left:right)>=request)return;
        leftTarget=maxf(leftTarget,F(car+0x1bad));
        rightTarget=maxf(rightTarget,F(car+0x1bb1));
    }
    F(car+0x1bad)=mix(F(car+0x1bad),leftTarget,weight);
    F(car+0x1bb1)=mix(F(car+0x1bb1),rightTarget,weight);
    /* Real edges and the associated steering response belong to NR2003.
       Stock clips our submitted mix against both limits directly. */
    if(high<10000 || low>-10000 || reservedLeft>0 || reservedRight>0)return;
    float limit=request*weight*F(row+(negative?4:12));
    /* The stock steering gain stops responding to edge proximity at this
       clearance. Fade to that clearance on exit, even on an empty track
       where the game's unrestricted sentinel can be 10,000 metres away. */
    float opening=(1-weight)*(F(0x6ef678)+absf(F(car+0x1886)-value(0,ix,20)));
    /* Its occupancy grid has two clearance cells per metre. Use the
       closest inward edge that contains the continuous LP target, without
       quantizing the steering target itself. */
    float cellsPerMetre=F(0x6f5258);
    float edge=(int)(absf(limit)*cellsPerMetre+.00001f)/cellsPerMetre;
    if(negative)F(car+0x1ba1)=minf(high,-edge+opening);
    else F(car+0x1ba5)=maxf(low,edge-opening);
}
void METHOD solveRaceRoom(U car){
    U low=W(car+0x1ba5),high=W(car+0x1ba1);
    ((void(METHOD*)(U))0x52b520)(car);
    W(car+0x1ba5)=low;W(car+0x1ba1)=high;
}
static int lookaheadRecord(float s,float inverseSpacing){
    float index=s*inverseSpacing;
    int next;
    __asm__("flds %1; fistpl %0":"=m"(next):"m"(index):"st");
    return next;
}
static void traceEntry(int id,Plan *p,float s,float phase,float actual,float stock,float requested){
    if(!traceFile || phase>.55f || surfaceTime-p->traceStamp<.16f*surfaceHz)return;
    p->traceStamp=surfaceTime;
    Road r=road(s),apex=apexRoad[p->active];
    float mid=grooveY(apex,p->groove);
    float planned=r.line+routeOffset(p,p->groove,s);
    char row[192];
    int size=(*(FormatTrace*)0x6e938c)(row,"%u,%u,%u,%u,%u,%u,%d,%d,%d,%d,%d,%d,%d,%d\r\n",
        traceSession,surfaceTime,id,W(0x797996+16*id),p->active,(U)(1000*phase),
        (int)(100*s),(int)(100*mid),(int)(100*planned),(int)(100*actual),
        (int)(100*stock),(int)(100*requested),(int)(100*Hz*F(Base+id*Stride+0x188a)),0);
    U written=0;
    if(size<=0 || !(*(WriteTrace*)0x6e92d0)(traceFile,row,size,&written,0) || written!=(U)size)closeTrace();
}
static void preferredRaceLine(int id,U car,float *y,float *slope,float *curve){
    if(!raceActive || !surface || !live || seenTrack!=trackSerial || !green() ||
       !cars[id].present || cars[id].speed<8 || !driveState(car))return;
    Plan *p=plans+id;int ix=(int)W(car+0x186e);
    U coefficients=W(Race+24);
    if(p->active<0 || !coefficients || ix<0 || ix>records)return;
    float position=F(car+0x186a);
    Corner c=drivingCorners[p->active];
    float into=forward(c.entry,position);
    if(into<=0 || into>=c.length)return;
    if(ovalGrooves){
        if(traceFile)traceEntry(id,p,position,into/c.length,F(car+0x1886),p->nativeRequest,*y);
        return;
    }
    float used=F(car+0x184e)+F(car+0x1bad)+F(car+0x1852)+F(car+0x1bb1);
    float nativeStep=1/F(0xbd7914);
    if(!(nativeStep>0 && nativeStep<length))return;
    float authority=lineAuthority(road(position),F(car+0x1886))*smooth(into/(2*spacing));
    if(authority<=0)return;
    U body=W(car+0x5ae);
    float bank=body?F(body+0x2c):1;
    if(!(bank>=.5f && bank<=1))bank=1;
    float station=wrap((ix%records)*nativeStep);
    LineDelta here=steeringDelta(p,station,bank);
    float share=authority*baseShare(coefficients,ix,used);
    *y+=share*here.value;*slope+=share*here.first;
    float preview=(F(car+0x184a)+F(0x6ea514))*F(car+0x1872);
    float ahead=position+preview;
    if(!(ahead>=-length && ahead<2*length))return;
    ix=lookaheadRecord(wrap(ahead),F(0xbd7914));
    if(ix<0 || ix>records)return;
    station=wrap((ix%records)*nativeStep);
    LineDelta there=steeringDelta(p,station,bank);
    share=authority*baseShare(coefficients,ix,used);
    *curve+=smooth(into/maxf(spacing,absf(preview)))*share*there.second;
}
