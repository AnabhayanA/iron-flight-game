# Living Midtown · Bryant Park checkpoint

The Bryant Park pass keeps the existing Blender export and V004 asset. Its additions render in the browser runtime. The Blender source is also open for comparison.

## Assets

- Six rigged civilians from [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox/tree/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/Avatars), under the [bundled MIT license](../app/static/models/civilians/ROCKETBOX-LICENSE.md). In output order they are Female Adult 04, Female Adult 10, Business Female 01, Male Adult 05, Male Adult 09, and Business Male 03.
- [The Blender export script](../tools/export_midtown_civilians.py) takes a downloaded Rocketbox checkout and an output directory. The exports keep the skinning and diffuse/alpha textures, resize textures to 512 px maximum, and simplify the mesh to about 3,550–5,110 triangles per person. The six GLBs total about 6.8 MB. Blender and Microsoft source files are separate from runtime downloads.
- The trunks, branches, foliage cards, bark, grass variation, planters, and contact shadows were authored for Iron Flight. No assets were taken from the reference games.

## Runtime

Civilian models load after play begins and are reused in a pool. The default cap is six. Pedestrians follow sidewalk and park paths, pause at signals, yield to traffic, and check clearance from buildings, tree trunks, and other people. Park routines include social idle, phone checks, and a seated pose. Nearby landings and practice repulsor cues trigger local reactions.

The browser replaces 18 authored canopy positions with three tree profiles. Near instances use branched trunks and layered cards with wind. Distant instances use fewer cards. Settings independently control pedestrian density, vegetation, and shadow resolution. Pedestrians outside the camera frustum remain in the simulation without posing or drawing.

## Verification and remaining work

- Chromium exercised the street camera, walking, takeoff, ascent to 6 m, and landing. The eye-level, rooftop, and high-angle views were inspected with a browser camera. All six pedestrian assets loaded, all 18 tree positions instantiated, and the two visible test civilians measured 1.74 m and 1.84 m in their live poses.
- At a 640 × 480 window on headless Chromium with SwiftShader, Low graphics and shadows off, a short street sample measured **3.7 FPS with six active pedestrians** and **1.6 FPS with pedestrians off**. The short samples varied too much for a useful crowd-cost comparison. A hardware-GPU performance target remains unverified.
- Traffic variety, the authored streets, façade materials, and modular rooftop details were reused. Broader landscaping, detailed street furniture, a building-by-building pass, and exhaustive collision and crowd-behavior testing remain open.
