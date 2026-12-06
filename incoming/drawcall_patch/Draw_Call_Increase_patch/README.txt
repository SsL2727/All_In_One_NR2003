About 1.0.0
================================================

This is a drop-in replacement for the NASCAR Racing 2003 Season DirectX renderer, rend_dxg.dll. It raises the dynamic draw budget so a batch larger than 8,192 vertices no longer overflows the buffer and crashes.

Stock rend_dxg.dll locks one dynamic vertex buffer and one dynamic index buffer and copies the frame into them. The vertex buffer is 8,192 vertices. A replay camera on a high-poly wreck, or a car body over 8,192 vertices in one draw, fails every existing buffer, then a new 8,192-vertex buffer is created and the copy writes past the end. The patched DLL uses 32,768 vertices and 65,535 indices. The same track and car sets that crashed on the stock DLL stayed up with this one, in normal racing views and in replay views.

The file size does not change. Thirteen bytes change inside the stock 794,624-byte DLL. A byte-by-byte edit guide for doing that by hand is rend_dxg_draw_budget_edit.txt, in this same folder.

(note: this patch edits the game's renderer DLL. Keep a copy of the original rend_dxg.dll before you replace it. This download includes the originla dll in the event you need to revert)


Known Issues / What this will not fix
================================================

    - This is a crash fix for batches over 8,192 vertices. It is not a frame-rate patch. The frame is still built on one thread. A busy view, a pack, a wreck, a close replay camera, high-poly cars with no low-detail mesh, and car shadows still take the same kind of time they took before.
    - One draw still stops at 65,535 indices. The index buffer stays 16-bit, and the mesh indices being copied are already 16-bit. A single mesh cannot name a vertex past 65,535.
    - The vertex buffer stops at 32,768, not 65,535. On one indexed-draw path, a count of 32,768 indices or more is still treated as negative and that draw is skipped.
    - The fixed table of dynamic buffers is unchanged (two halves of 128). A frame that needs more distinct buffers than that half can still walk off the table.
    - OpenGL is a different DLL. If the game is set to the OpenGL renderer it loads rend_ogl.dll, and this file is not used. rend_ogl.dll does not contain these instructions, so this edit cannot be copied onto it.
    - Shadows, LODs, textures, sound, and the exe are untouched. Turning car shadows off is still the large frame-rate change. This DLL does not make those shadows cheaper.
    - Each dynamic vertex buffer is four times larger. A 32-byte vertex format makes one buffer 1 MB instead of 256 KB. If the game runs out of memory after this swap, the vertex cap is the knob to lower, back toward 16,384.
    - The 4GB / large-address flag is a separate edit on NR2003.exe. This DLL does not set it. A 2GB address space can still run out once a lot of car and track textures are loaded.


Future Possible Features
================================================

    - Past 65,535 indices, or a vertex cursor past 65,535, the batch record and the mesh index words have to change. That is new code, not a larger constant.


How to install
================================================

Prerequisites:

    - A stock rend_dxg.dll from NASCAR Racing 2003 Season (794,624 bytes). Back it up first.
    - The game's renderer set to DirectX. In app.ini, in the NR2003 folder, lastRendererDLL should read rend_dxg.dll. The in-game renderer choice is the same switch.


Where the file goes:

    - Put the patched rend_dxg.dll in the NR2003 install folder, next to NR2003.exe, in place of the stock rend_dxg.dll.
    - Leave rend_ogl.dll, d3d8.dll, and d3d9.dll as they are.
    - To go back, put your backup of the stock rend_dxg.dll back in that folder.


What you should see:

    - A replay camera sitting on a high-poly wreck that used to crash should stay up.
    - A car body that used to crash because one draw was over 8,192 vertices should stay up.
    - A quiet lap should look the same as before. Counts the stock DLL already drew are unchanged.


Editing it yourself:

    - rend_dxg_draw_budget_edit.txt lists every instruction, the file offset, the stock bytes, and the patched bytes. All ten sites go together. If a search pattern is missing, or hits more than once, the DLL is not the stock file. Stop there.

================================================
Created by ADRD (Mystical) (c) 2026
