#pragma once
typedef unsigned U;
typedef unsigned char Byte;
#define W(a) (*(volatile U *)(a))
#define F(a) (*(volatile float *)(a))
#define B(a) (*(volatile Byte *)(a))
#define METHOD __attribute__((thiscall))
enum { Cars=48, Rows=512, MaxCorners=48, Hz=36,
       Race=0xbd7954, Base=0xacca30, Stride=0x2214 };
typedef struct {float entry,length;} Corner;
typedef struct {float low,high,line,curve,speed;} Road;
typedef struct {int present,eligible;float ds,lat,speed;} Driver;
