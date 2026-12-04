# Architecture Lab V2 materials

The limestone color, tangent-space normal and roughness maps are original 256 × 256 procedural CanvasTextures generated in `architecture-lab-materials.js`. The window interiors are shader patterns and the storefront atlas is drawn with system fonts. The reflection probe uses Three.js RoomEnvironment and is filtered once into a shared PMREM texture. No third-party photo textures or models are included.

The limestone base and stepped massing reference the [NYC Landmarks Preservation Commission’s Times Annex designation report](https://s-media.nyc.gov/agencies/lpc/lp/2091.pdf). It informed the design without supplying any texture images.

Use `?revision=1` to compare with the original. Add `view=street`, `view=entrance`, `view=roof`, or `view=aerial` and `light=day` or `light=night` for reproducible captures. Stress presets use `count=1`, `5`, `10`, `20`, or `50`. They share 960 × 640 internal resolution with dynamic shadows disabled. Fine instance detail is reduced in two distance rings measured from the first building. Those rings are fixed for the test grid.

## City Block Preview

Open `/architecture-lab/?scene=block`. The four new styles are driven by `BLOCK_BUILDINGS` in `app/static/js/architecture-lab-block.js`. Each entry supplies its footprint, height, floor count, façade bay counts, base tint, and roof equipment. Keep Art Deco bay counts above four to allow the upper setbacks. Material overrides use the existing shared palette and instance colors. The block keeps the original Building 001 V2 geometry.

The brick loft draws on [NYC Planning’s SoHo/NoHo streetscape study](https://www.nyc.gov/assets/planning/download/pdf/applicants/env-review/soho-noho/08-feis.pdf#page=35). The glazed tower takes its tall recessed lobby and continuous curtain-wall mullions from the [Seagram designation report](https://s-media.nyc.gov/agencies/lpc/lp/1664.pdf#page=7). The roof crown is original geometry. The brick map and signage are generated locally.

For repeatable measurements use `view=street` with `resolution=720` or `resolution=1080` and `shadows=on` or `shadows=off`. The resolution is the canvas backing size, independent of the browser viewport. Trim, paving seams, and other small parts occupy shared detail batches that disappear at long range. Reported draw calls and triangles are renderer counters and exclude the shadow pass.

## Environment Lab

Open `/architecture-lab/?scene=environment`. Camera presets set the starting pose. Use WASD to translate, Q/E for altitude, Shift for faster travel, mouse drag to orbit, right drag to pan and the wheel to zoom. The fullscreen button expands the viewport.

The district reuses the Lab’s building modules. Its environmental textures are original local CanvasTextures for foliage, street signs, cloud coverage, crossing glyphs and contact shading. Asphalt, concrete and distant façade variation are procedural shaders. There are no downloaded environment textures or Blender city exports.

The default starts at 1280 × 720 with contact decals and adaptive scaling. Use `resolution=720` to profile without adaptive resizing. Optional sun shadows are cached for the static geometry. The performance panel measures animation-frame throughput, CPU update and submission time, and sampled GPU duration via `EXT_disjoint_timer_query_webgl2` where available. CPU and GPU work overlap.
