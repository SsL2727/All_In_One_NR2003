SECTIONS {
    . = 0x1060000;
    .track : { *(.text*) *(.rodata*) *(.rate) }
    ASSERT(SIZEOF(.track) <= 0x10000, "Dynamic Track code exceeds reservation")
    . = 0x1070000;
    .bss (NOLOAD) : { *(.bss*) *(COMMON) }
    ASSERT(SIZEOF(.bss) <= 0x10000, "Dynamic Track state exceeds reservation")
    /DISCARD/ : { *(.eh_frame*) *(.comment*) *(.note*) }
}
