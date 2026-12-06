.intel_syntax noprefix
.section .note.GNU-stack,"",@progbits

.text
/* Preserve the clock value and zero EDX for the following unsigned division. */
.text
.global surfaceClock
surfaceClock:
    mov DWORD PTR [0xb93298],eax
    pushfd
    pushad
    call evolutionTick
    popad
    popfd
    ret

/* Keep the game's live x87 stack in place. The two calculations below
   return one float in ST(0). Integer flags at the opponent site feed JE. */
.global treadCooling
treadCooling:
    fsub DWORD PTR ds:0x74c954
    pushfd
    pushad
    push ebp
    call playerContactRise
    add esp,4
    fsubp st(1),st(0)
    popad
    popfd
    ret

.global tireWarmth
tireWarmth:
    pushfd
    pushad
    push eax
    call opponentTireFactor
    add esp,4
    fmulp st(1),st(0)
    popad
    popfd
    ret

.global singleTireService
singleTireService:
    mov DWORD PTR [ecx+eax*4+0x1cea],edx
    pushfd
    pushad
    push eax
    push ecx
    call serviceHeat
    add esp,8
    popad
    popfd
    ret

.global allTireService
allTireService:
    mov DWORD PTR [ebx+0x1a86],0x3f6147ae
    pushfd
    pushad
    push -1
    push ebx
    call serviceHeat
    add esp,8
    popad
    popfd
    ret

/* The x87 stack is empty at the common join after the side-slot pass. */
.global ovalRoomOperand
ovalRoomOperand:
    pushfd
    pushad
    push esi
    call applyOvalRoom
    add esp,4
    popad
    popfd
    fld DWORD PTR [esi+0x1bb1]
    ret
