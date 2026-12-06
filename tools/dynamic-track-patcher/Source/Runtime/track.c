#include "track.h"
const volatile U evolutionRate __attribute__((section(".rate"),used))=0;
static void update(void);
static U trackSerial;
static int trackClass;
static float layoutBend(float s,float lpBend);
static Driver cars[Cars];
static Corner corners[MaxCorners];
static U lp[3],session,tick;
static int lastLeaderLap;
static int records,cornerCount,live;
static float length,spacing;
static float absf(float x){return x<0?-x:x;}
static float minf(float a,float b){return a<b?a:b;}
static float maxf(float a,float b){return a>b?a:b;}
static float bound(float a,float lo,float hi){return minf(maxf(a,lo),hi);}
static float smooth(float x){x=bound(x,0,1);return x*x*x*(10+x*(6*x-15));}
static float wrap(float s){if(s<0)s+=length;if(s>=length)s-=length;return s;}
static float forward(float a,float b){return wrap(b-a);}
static float gap(float a,float b){float d=forward(a,b);return d>.5f*length?d-length:d;}
static float mix(float a,float b,float x){return a+(b-a)*x;}
static int slot(U car){return car>=Base && car<Base+Cars*Stride && (car-Base)%Stride==0?(int)((car-Base)/Stride):-1;}
static void zero(void *p,U bytes){Byte *b=p;while(bytes--)*b++=0;}
static float value(int path,int i,int field){return F(lp[path]+28*i+field);}
static Road road(float s){
    float pos=wrap(s)/spacing;int i=(int)bound(pos,0,records-1),j=i+1==records?0:i+1;
    float t=bound(pos-i,0,1);
    float a=mix(value(1,i,20),value(1,j,20),t),b=mix(value(2,i,20),value(2,j,20),t);
    return (Road){minf(a,b),maxf(a,b),mix(value(0,i,20),value(0,j,20),t),
        mix(value(0,i,16),value(0,j,16),t),Hz*mix(value(0,i,8),value(0,j,8),t)};
}
static int usable(Road r){return r.high-r.low>2 && r.high-r.low<65 && absf(r.line)<160 && absf(r.curve)<1;}
/* Some tracks put race.lp just beyond minrace/maxrace for a few records.
   Accept the native line there. Alternate targets can only move inward. */
static int onRacingSurface(Road r,float lat){
    float lo=minf(r.low,maxf(r.line,r.low-1.5f));
    float hi=maxf(r.high,minf(r.line,r.high+1.5f));
    return usable(r) && lat>=lo-.5f && lat<=hi+.5f;
}
static void filterRuns(Byte *mask,int wanted,float limit){
    int first=0;
    while(first<Rows && mask[first]==wanted)first++;
    if(first==Rows)return;
    int run=0;
    for(int n=1;n<=Rows;n++){
        int j=(first+n)%Rows;
        if(mask[j]==wanted){run++;continue;}
        if(run*length/Rows<limit)for(int k=1;k<=run;k++)mask[(j+Rows-k)%Rows]=!wanted;
        run=0;
    }
}
/* Use sustained curvature, so a shallow frontstretch dogleg is generally
   part of its straight. Never invent a midpoint on a layout without a straight. */
static void geometry(void){
    static float bends[Rows],sorted[Rows];static Byte mask[Rows];
    cornerCount=0;
    int stride=(int)bound(6/spacing+.5f,1,maxf(1,records/64));
    for(int i=0;i<Rows;i++){
        float v=0;
        for(int j=-5;j<=5;j++){
            int ix=(i*records/Rows+j*stride+records)%records;
            float k=layoutBend(ix*spacing,value(0,ix,16));
            if(!(absf(k)<1))return;
            v+=(6-absf(j))*absf(k);
        }
        bends[i]=v/36;
        int j=i;while(j && sorted[j-1]>bends[i]){sorted[j]=sorted[j-1];j--;}sorted[j]=bends[i];
    }
    float cut=maxf(.00035f,.62f*maxf(sorted[Rows*85/100],.5f*sorted[Rows*98/100]));
    for(int i=0;i<Rows;i++)mask[i]=bends[i]>=cut;
    filterRuns(mask,0,minf(50,length*.025f));
    filterRuns(mask,1,minf(52,length*.035f));
    for(int i=0;i<Rows;i++){
        if(!mask[i] || mask[(i+Rows-1)%Rows])continue;
        if(cornerCount==MaxCorners){cornerCount=0;return;}
        int n=1;while(n<Rows && mask[(i+n)%Rows])n++;
        Corner *c=corners+cornerCount++;
        c->entry=i*length/Rows;c->length=n*length/Rows;
    }
    /* The high threshold identifies the body of a bend. Extend its edges
       onto the sustained turn-in and unwinding shoulders; preserve a real
       straight between neighboring complexes. Always measure the original mask. */
    for(int k=0;k<cornerCount;k++){
        Corner *c=corners+k;
        int first=(int)(c->entry*Rows/length+.5f)%Rows;
        int n=(int)(c->length*Rows/length+.5f),end=(first+n)%Rows;
        int before=0,after=0,lead=0,tail=0;
        while(before<Rows && !mask[(first+Rows-1-before)%Rows])before++;
        while(after<Rows && !mask[(end+after)%Rows])after++;
        while(lead<.28f*before && lead*length/Rows<120 &&
              bends[(first+Rows-1-lead)%Rows]>=.36f*cut)lead++;
        while(tail<.28f*after && tail*length/Rows<120 &&
              bends[(end+tail)%Rows]>=.36f*cut)tail++;
        c->entry=wrap(c->entry-lead*length/Rows);c->length+=(lead+tail)*length/Rows;
    }
}
static int driveState(U car){
    U mode=W(car+0x13a7);
    return B(car+0x59b) && W(car+0x13a3)==0x761010 &&
       (mode==0x760e50 || mode==0x760eb0 || mode==0x760ee4) &&
       W(car+0x13b3)==Race && W(car+0x13b7)==Race &&
       !B(car+0x1fb6) && !B(car+0x1fb7) && !B(car+0x1fb8);
}
static int green(void){
    return session<9 && *(volatile short*)(0xbebda3+8*session)==7 &&
           W(0x76f184)==7 && W(0xbebdf1)<=4;
}
static U sections,loadedTable,loadedCount,generation;
static int sectionCount;
static void loadSections(void){
    int count=(int)W(0xbad920);U table=W(0xbcf734);
    loadedTable=table;loadedCount=(U)count;sections=0;sectionCount=0;
    if(!table || count<2 || count>8192)return;
    float next=0;
    for(int i=0;i<count;i++){
        U p=table+0x1550*i;
        if(!(absf(F(p+4)-next)<1 && F(p+8)>.01f && F(p+8)<=length))return;
        if(W(p)!=1 && !(W(p)==2 && absf(F(p+0x44))>=3 && absf(F(p+0x44))<1e7f))return;
        next=F(p+4)+F(p+8);
    }
    if(absf(next-length)>2)return;
    sections=table;sectionCount=count;
}
static int sectionAt(float s){
    int lo=0,hi=sectionCount;
    while(hi-lo>1){
        int mid=(hi+lo)/2;
        if(F(sections+mid*0x1550+4)<=s)lo=mid;else hi=mid;
    }
    return lo;
}
static float layoutBend(float s,float lpBend){
    if(!sections)return lpBend;
    U p=sections+0x1550*sectionAt(wrap(s));
    return W(p)==2?1.f/F(p+0x44):0.f;
}

typedef void (METHOD *Line)(U,U,float*,float*,float*);
static void update(void){
    U now=W(0xb93298),key=W(0xbebde9),r=W(Race+12),a=W(Race+16),b=W(Race+20);
    int n=(int)W(0xb8faa0);float len=F(0xbad918);
    if(!r||!a||!b||n<24||n>19000||!(len>70&&len<100000)){live=0;return;}
    int lap=(int)W(0x77f972);
    int restarted=key==session && lap>=0 && lastLeaderLap>lap+1 && lap<=1;
    int currentClass=(int)W(0xbdbd00);
    int shapeChanged=(loadedTable!=W(0xbcf734) || loadedCount!=W(0xbad920));
    int reset=!live || generation!=W(0xbebded) || trackClass!=currentClass || shapeChanged ||
              restarted || r!=lp[0] || a!=lp[1] || b!=lp[2] || n!=records ||
              length!=len || session!=key || now<tick;
    if(!reset && now==tick)return;
    lastLeaderLap=lap;tick=now;session=key;live=1;
    if(reset){
        length=len;records=n;spacing=len/n;lp[0]=r;lp[1]=a;lp[2]=b;
        zero(cars,sizeof cars);
        generation=W(0xbebded);trackClass=currentClass;
        loadSections();
        geometry();
        trackSerial++;
    }
    int racing=green();
    for(int j=0;j<Cars;j++){
        Driver *d=cars+j;U car=Base+j*Stride;
        d->present=d->eligible=0;
        if((!W(car+4) && (j!=0 || B(car+0x59b) || !(F(0xc087e8+0xd0)>1))) ||
           car==W(0x760b38) || W(car+0x5b2)!=(U)j)continue;
        int ai=B(car+0x59b)!=0;U tel=0xc087e8+j*0x32c;
        d->ds=ai?F(car+0x186a):F(tel);d->lat=ai?F(car+0x1886):F(tel+4);
        d->speed=ai?Hz*F(car+0x1872):F(tel+0xd0);
        if(!(d->ds>=0 && d->ds<=len && absf(d->lat)<160 && d->speed>=0 && d->speed<145))continue;
        d->present=1;
        if(!ai || !racing || !driveState(car) || d->speed<8 || !onRacingSurface(road(d->ds),d->lat))continue;
        d->eligible=1;
    }
}
#include "evolution.inc"

void METHOD raceSteering(U controller,U car,float *y,float *slope,float *curve){
    ((Line)0x527680)(controller,car,y,slope,curve);
    int id=slot(car);
    if(controller!=Race || id<0)return;
    update();
    preferredRaceLine(id,car,y,slope,curve);
}
