# Freedom Parkway spawn comparison

Recorded December 4, 2026. The normal Eastside Trail level spawn is the start of both rides. The comparison aims south from that point to show the opening trail, the Marketplace under John Lewis Freedom Parkway, and the narrower Freedom Park Trail bridge. The normal opening faces north, as shown in the still.

- [Side-by-side skate ride](freedom-parkway-spawn-comparison.mp4) · 75.05 m, 11.38 seconds at 60 fps
- [Normal opening view](normal-spawn-comparison.jpg) · north-facing at the actual spawn
- [Marketplace comparison at skating speed](marketplace-comparison.jpg)
- [Exact inputs and browser results](capture.json)
- [Photo and material provenance](../../assets/landmarks/freedom-spawn/provenance.json)

The site photos guide the concrete deck fascia, repeated girders and square piers, pale scored trail, gravel plaza, and two corrugated market stalls with ochre canopies. The stalls use original painted panels and simplified signage. The Blender geometry follows the mapped bridge and trail grades. Site dimensions and plant positions are estimated from the imagery.

`?level=beltline&freedom=after&skater=nia` opens the playable Vite development comparison at the real spawn. The **Before** and **After** buttons and **V** switch the art. **Restart stretch** returns Nia to her normal opening pose. The one Draco GLB is 3,037,324 bytes and contains 100,259 triangles across 37 meshes. This pass uses the existing collision and keeps the normal production build on its base art.

Playwright and headless Chromium compared the skater pose, animation clip, and camera across 683 fixed 60 Hz samples. Both sides used Nia’s full push-stroke replay, had 249 colliders, and reached the same end position without a respawn. The 60 fps video is a fixed-timestep capture.

In separate real-time runs on an M4 Max, both passes measured 59.9 median FPS and 16.7–16.8 ms p95 frame time. Desktop median draw calls rose from 280 to 396. The emulated phone tier rose from 66 to 93. The scenes used the normal crowd and cars. A physical phone remains to be measured. [Measured runs](performance.json)
