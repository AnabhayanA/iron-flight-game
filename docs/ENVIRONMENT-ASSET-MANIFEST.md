# Environment Lab V2 asset manifest

V1 uses its original procedural environment. The Revision control selects V1 or V2 independently of the Building 001 revisions. V2 uses the same Three.js 0.179.1 runtime as the Lab. The runtime, loaders and assets are served by the local Flask app. Attribution links are for reference and aren't needed for playback.

## Source and budgets

Sizes are exact on-disk bytes. Texture rows list color, normal and roughness in that order where present. Texture triangle counts are zero because the maps are reused on the existing geometry.

| Local asset | Source and license | Bytes | Triangles | Intended LOD |
| --- | --- | ---: | ---: | --- |
| `environment-assets/asphalt.jpg`, `asphalt-rough.jpg` | [Asphalt Track, Poly Haven](https://polyhaven.com/a/asphalt_track), CC0 | 858,925 / 459,197 | 0 | Textured road and roof at all district LODs with mipmaps |
| `environment-assets/concrete.jpg`, `concrete-normal.jpg` | [Concrete Floor 01, Poly Haven](https://polyhaven.com/a/concrete_floor_01), CC0 | 755,740 / 909,898 | 0 | Textured district sidewalks with mipmaps |
| `environment-assets/stone.jpg`, `stone-normal.jpg`, `stone-rough.jpg` | [Sandstone Blocks 04, Poly Haven](https://polyhaven.com/a/sandstone_blocks_04), CC0 | 499,843 / 602,750 / 379,392 | 0 | Sandstone surface reference tinted for the limestone façade kit, with mipmaps |
| `midtown/brick-diff.jpg`, `brick-nor_gl.jpg`, `brick-rough.jpg` | [Brick Wall 001, Poly Haven](https://polyhaven.com/a/brick_wall_001), CC0 | 574,381 / 295,279 / 211,093 | 0 | Reuses the existing local asset without modifying Midtown. Shared across all brick façades with mipmaps |
| `environment-assets/daylight.hdr` | [Kloppenheim 05 (Pure Sky), Greg Zaal and Jarod Guest / Poly Haven](https://polyhaven.com/a/kloppenheim_05_puresky), CC0 | 1,086,297 | 0 | 1K sky source, filtered once for the shared daytime reflection probe |
| `environment-assets/plane-tree.glb` | [Plane Tree, vinish.dev](https://vinish.dev/free-3d-models/broadleaf-trees), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | 810,092 | 16,188 | LOD0 within 32 m, capped at four nearby trees. Scaled, instanced and wind-animated |
| Two live tree impostor textures | Baked from the same attributed Plane Tree GLB | 0 on disk | 4 per tree | LOD1 from the LOD0 cutoff to 320 m. Uses shared 192 × 192 alpha-tested textures |
| Existing building kit and V2 parallax interiors | Original project geometry, shaders and sign atlas | Source files only | Existing instanced kit with selective V2 details | Near trim, distant shared batches and silhouette buildings. Interior mapping adds no geometry |
| `vendor/three-0.179.1/` | [Three.js r179.1](https://github.com/mrdoob/three.js/tree/r179.1), MIT license shipped beside the build | 2,211,844 | 0 | Local renderer and loaders, shared by both Lab revisions |

The material files use 1K JPGs for the surfaces. The asphalt uses a color and roughness pair, concrete uses color and a restrained normal map, and masonry uses color, normal and roughness. Color maps are sRGB. Normal, roughness and the HDR sky are linear. Glass uses the filtered sky and inexpensive parallax shading for interiors.

## Import and review procedure

1. Check the original author and license before downloading. Record the canonical source, license and any modifications. Keep required credits visible in the Lab.
2. Download only the maps and model variants used by the runtime. Store them under `app/static/environment-assets/`, or reuse an existing local asset by URL. Keep author attribution embedded in GLBs.
3. Inspect model primitives and triangle counts. Instance by material and geometry, and establish a distance or draw-budget cap before duplicating a high-detail model.
4. Preview material scale at street and roof height. Verify at least one side-lit frame and check texture repetition and mip transitions. Review the output in the browser.
5. Run the 60-second route on both revisions with the same camera path, daylight, adaptive resolution and shadows off. Each run starts after a six-second warmup. The 1% low is the inverse mean of the slowest 1% of measured frame intervals. GPU query results are sampled and disjoint results are discarded. The browser reports CPU update and submission time separately because CPU and GPU work overlap.

Adaptive resolution starts at 1280 × 720. It lowers scale after two measurement windows with a mean frame time over 33 ms or more than 3.5% of frames exceeding 36 ms. It raises scale only after four consistently fast windows. The Lab reports the lowest render size reached so the comparison remains interpretable if the revisions choose different scales.

Use `/architecture-lab/?scene=environment&environment=1` for the original and change `environment=2` for V2. Add `benchmark=1&resolution=adaptive&shadows=off&light=day` for the timed traversal.

## Measured traversal

The in-app browser reported Intel UHD Graphics through ANGLE/D3D11. Each final sample covered 60.00 seconds.

| Revision | Frames | Avg FPS | 1% low FPS | Mean / p95 / p99 / max frame time (ms) | CPU update / submit (ms) | GPU mean (ms) | Minimum size |
| --- | ---: | ---: | ---: | --- | --- | --- | --- |
| V1 | 2,810 | 46.8 | 13.4 | 21.35 / 33.40 / 50.00 / 303.10 | 0.11 / 0.84 | 12.75 (157 samples) | 1088 × 612 |
| V2 | 2,975 | 49.6 | 16.3 | 20.17 / 33.40 / 50.00 / 150.00 | 0.12 / 1.03 | 13.19 (168 samples) | 1024 × 576 |

Both runs started at 1280 × 720 and used the same adaptive policy. V2 lowered resolution further, so its higher average FPS does not establish a same-resolution speedup. Neither revision held 30 FPS at the 1% low.

## V3 Living City assets

The vehicle and pedestrian GLBs below are served from `app/static/environment-assets/living-city/`. The rendered population starts with six vehicle slots and eight pedestrian slots. Both pools are controlled independently in the Lab. V1 and V2 stay available through Revision.

| Asset | Source and license | Near bytes / triangles | Far bytes / triangles |
| --- | --- | ---: | ---: |
| Yellow taxi | [Original Innerscene sedan](https://www.innerscene.com/tools/library/3d-parts/sedan-car-42109739), CC0. Shared near geometry with yellow paint and an original roof sign. | Shared sedan file, 16,300 source triangles | 35,196 / 580 |
| Sedan | [Innerscene](https://www.innerscene.com/tools/library/3d-parts/sedan-car-42109739), CC0 | 641,908 / 16,300 | 33,772 / 568 |
| SUV | [Innerscene](https://www.innerscene.com/tools/library/3d-parts/suv-dc972cab), CC0 | 638,564 / 16,228 | 34,216 / 568 |
| Delivery van | [Innerscene](https://www.innerscene.com/tools/library/3d-parts/delivery-van-131990b3), CC0 | 637,364 / 16,280 | 34,024 / 580 |
| City bus | [Innerscene](https://www.innerscene.com/tools/library/3d-parts/low-floor-city-bus-9e7ce899), CC0 | 803,376 / 18,780 | 43,940 / 744 |
| Casual Walker | [Tevy, pinned v1](https://tevy.dev/models/casual-walker), CC0 | 671,280 / 8,999 | 250,212 / 1,799 |
| Hiker | [Tevy, pinned v1](https://tevy.dev/models/hiker), CC0 | 614,708 / 8,999 | 251,732 / 1,800 |
| Dog Walker | [Tevy, pinned v1](https://tevy.dev/models/dog-walker), CC0 | 600,648 / 8,999 | 244,032 / 1,800 |
| Road Worker | [Tevy, pinned v1](https://tevy.dev/models/road-worker), CC0 | 628,044 / 8,999 | 253,596 / 1,799 |

All five distant vehicles come from the [Toolbench Low-poly Vehicles Kit 1.0](https://toolbenchdev.com/gamedev/cc0-game-assets/low-poly-vehicles-kit/), CC0. Their wheel shapes are retained as static distant geometry. Near geometry retains original mirrors, glazing, lamps and wheel components. Coaches use opaque emissive surfaces for headlights and brake lights. Individual vehicles do not add scene lights.

The four pedestrian variants use their authored animations and skeletons, with lower mesh detail and fewer animation samples as distance increases. Walking phase advances by the distance travelled. Near and far meshes share a phase at the LOD switch. The Lab uses the maker's LOD1 and LOD2, and no commercial reference model was imported.

Vehicle draws are merged by shading role and wheel. Up to three visible vehicles within 42 m use the detailed version. The fixed pools use lane headway and shared intersection reservations. Each walker follows a sidewalk route and waits for the crosswalk phase before entering the road. Live counters show red-light stops, completed crossings, and frames with intersecting vehicle footprints.

KTX2 and meshopt data are decoded with the compatible Three.js 0.179.1 modules and locally served Basis Universal transcoder. Third-party notices are stored under `app/static/vendor/three-0.179.1/`.

### V3 benchmark

On the same Intel UHD Graphics ANGLE/D3D11 adapter, both versions used daylight, shadows off, and the same 60-second adaptive route. The V3 run used six vehicles and eight pedestrians.

| Sample | Avg / 1% low FPS | Mean / p95 / p99 frame time (ms) | CPU update / submit (ms) | GPU mean (ms) | Min resolution |
| --- | --- | --- | --- | --- | --- |
| Matched V2 baseline, 60.00 s | 49.9 / 18.7 | 20.03 / 33.40 / 49.90 | 0.12 / 1.00 | 12.41 (169 samples) | 896 × 504 |
| V3, 60.02 s | 44.6 / 17.2 | 22.44 / 33.40 / 50.00 | 0.25 / 1.64 | 14.21 (154 samples) | 1024 × 576 |

V2 had 42 frame intervals above 34 ms. The CPU update and submission immediately before those intervals averaged 1.10 ms. V3 also had 42 intervals above 34 ms, with 3.60 ms of preceding CPU work on average. These measurements do not identify the scheduling or GPU cause of every long frame. Adaptive render dimensions differed, so the average FPS delta is not a same-resolution cost estimate.

The V3 run session logged seven red-light stops, five completed crossings and zero intersecting vehicle footprints. This is a check of the exercised routes and signal phases.
