# Iron Flight

Iron Flight is a browser-based armored flight game. The Flask menu opens the original 2D Drone Assault and Flight Academy modes or **3D City Exploration**, where you start on a street in the detailed Blender armor.

## Run locally on Windows

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe run.py
```

Open `http://127.0.0.1:5000/`. Select **3D City Exploration**. Walk with WASD or the arrow keys, run with Shift, jump with Space, and drag the mouse to orbit. Use the sensitivity slider to adjust orbit speed. Press F to take off or land and C to descend. Choose Fullscreen for native Full HD on a 1920×1080 display.

## Test, build, and preview

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe tools/build_pages.py
.\.venv\Scripts\python.exe -m http.server 8000 --directory build
```

Open `http://127.0.0.1:8000/iron-flight-game/` to preview the production layout. The build exports the 2D and 3D modes into `build/iron-flight-game/`. For GitHub Pages, select **GitHub Actions** as the Pages source in repository settings. The Pages workflow builds and deploys on pushes to `main` or when run manually. Three.js and Rapier load from jsDelivr, and 3D City Exploration needs WebGL 2.

## Flight tuning

The `PHYSICS` configuration in `app/static/js/city-physics.js` controls acceleration, braking, gravity, jump, thrust, and speed limits. The detailed armor comes from `app/static/models/wire-reference-bulk-v001/reference-armor.blend` and its matching GLB. It is approximately 1.85 m tall, uses eight authored PBR materials, and has articulated rigid parts but no skinned skeleton, texture images, or animation clips. The runtime drives the model’s original hip, knee, ankle, shoulder, and elbow pivots with a distance-driven procedural gait and a two-joint leg solve.

## Blender builds in the game

In **3D City Exploration**, use **Armor** to choose one of the 12 complete Blender suit exports. The Mark III V004 plays its authored locomotion clips. The other suits use the city’s procedural gait. Use **Helmet exhibit** to place one of five helmet revisions on a pedestal by the starting point. Changing either selection restarts the city at street level. Intermediate torso, limb, and panel scenes are editable Blender checkpoints represented by their assembled exports.

The standalone Midtown prototype uses the Blender-exported New York district with its own collision data. Run `npm ci` and `npm start` from the repository root and open `http://localhost:3000`.

## Midtown NYC

Choose **Fly Midtown NYC** on the main menu. Midtown defaults to the existing Mark III suit. Press **F** to take off, **Space** to climb, and **C** to descend. **Original City** returns to the existing playground. Midtown includes Times Square, Bryant Park, the Empire State Building, the Chrysler Building, Grand Central Terminal, and a fictional Avengers Tower. The play area is about 1.31 km square so all six anchors fit at their geographic spacing. Landmarks use original procedural silhouettes and signage, with simplified heights and facades.

### Rebuild the district offline

The runtime database is `app/static/midtown/district.json`. It contains OpenStreetMap-derived street centerlines, building outlines, and the park boundary, plus procedural metadata. Download the extract once, then run the baker locally. Blender is optional and the build has no live map requests.

```powershell
New-Item -ItemType Directory -Force build | Out-Null
curl.exe --fail --location "https://api.openstreetmap.org/api/0.6/map?bbox=-73.992,40.746,-73.973,40.760" --output build/midtown-osm.xml
.\.venv\Scripts\python.exe tools/build_midtown.py build/midtown-osm.xml
```

The first bake used the extract downloaded on December 1, 2026. The bundled district database is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The baker uses closed building ways, approximate widths and fallback heights, and a locally projected coordinate system. Chunk rendering uses merged meshes and instanced detail, reduced detail farther from the player, and streamed convex collision proxies. Some concave building recesses are simplified for collision.

### Living Midtown demonstration

The Flask route uses the authored NYC Blender district and its matched building collision export. The OSM bake provides road direction and intersection topology. The Bryant Park pass keeps the existing footprints and roof heights, tunes the authored limestone, terracotta, and metal materials, and places original water tanks, rooftop access structures, HVAC, and skylights on suitable roofs. Equipment placement is a plausible approximation. Larger objects are included in the same collision chunks as their roofs.

Midtown traffic uses the OSM lane graph and a shared interval controller for red, yellow, green, protected left turns, all-red clears, and pedestrian crossing phases. Each active junction admits one vehicle at a time. Pedestrians use short sidewalk and crossing paths near the player. They are instanced game models. Moving and parked vehicles are visual scene objects. Pause → Debug reports current FPS, wall-clock frame time, framebuffer size, draw calls, triangles, and resident Three.js geometry/texture counts. JS heap is shown where the browser exposes it.

Sources: [NYC building footprint metadata](https://github.com/CityOfNewYork/nyc-geo-metadata/blob/main/Metadata/Metadata_BuildingFootprints.md), [NYC rooftop tank reference](https://www.nyc.gov/site/doh/business/permits-and-licenses/drinking-water-tank-inspection-reporting.page), and [OpenStreetMap data license](https://www.openstreetmap.org/copyright).

The authored brick façades share 1K albedo, OpenGL normal, and roughness maps from [Poly Haven Brick Wall 001](https://polyhaven.com/a/brick_wall_001) by Dimitrios Savva and Rob Tuytel, released under [CC0](https://polyhaven.com/license).
