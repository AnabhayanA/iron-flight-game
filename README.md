# Iron Flight

Iron Flight is a Flask and Three.js game set in Midtown Manhattan. Free Roam, Flight Check, and Suit Training share the loaded city and the V004 suit. Older browser demos and Blender files are preserved in the repository.

## Run locally on Windows

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe run.py
```

Open `http://127.0.0.1:5000/`. Sign in to save Flight Check results in private Player History. See [the IS218 final demo guide](docs/FINAL-DEMO.md) for the two-player demo and verification.

## Test, build, and preview

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe tools/build_pages.py
.\.venv\Scripts\python.exe -m http.server 8000 --directory build
```

Open `http://127.0.0.1:8000/iron-flight-game/` to preview the production layout. The build exports a guest Midtown preview to `build/iron-flight-game/`. Sign-in and private results require Flask. For GitHub Pages, select **GitHub Actions** as the Pages source in repository settings. The Pages workflow builds and deploys on pushes to `main` or when run manually. Three.js and Rapier load from jsDelivr, and Midtown gameplay needs WebGL 2.

## Shared player armor

Every unified Midtown mode uses `app/static/models/mark3-v004/iron-man-mark3-v004.glb`. The shared modules in `app/static/js/iron-man*.js` handle rig cloning, locomotion blending, takeoff and landing, combat cues, and suit effects. The archived Drone Assault and Flight Academy code also uses the master asset.

City movement constants are in `app/static/js/iron-man-motion.js`.

The standalone Midtown prototype uses the Blender-exported New York district with its own collision data. From the repository root, run `npm ci` and `npm start`, then open `http://localhost:3000`.

## Midtown NYC

Choose **Play** on the main menu. Press **F** to take off, **Space** to climb, and **C** to descend. Midtown includes Times Square, Bryant Park, the Empire State Building, the Chrysler Building, Grand Central Terminal, and a fictional Avengers Tower. The play area is about 1.31 km square so all six anchors fit at their geographic spacing. Landmarks use original procedural silhouettes and signage, with simplified heights and facades.

### Rebuild the district offline

The runtime database is `app/static/midtown/district.json`. It contains OpenStreetMap-derived street centerlines, building outlines, and the park boundary, plus procedural metadata. Download the extract once, then run the baker locally. Blender is optional and the build has no live map requests.

```powershell
New-Item -ItemType Directory -Force build | Out-Null
curl.exe --fail --location "https://api.openstreetmap.org/api/0.6/map?bbox=-73.992,40.746,-73.973,40.760" --output build/midtown-osm.xml
.\.venv\Scripts\python.exe tools/build_midtown.py build/midtown-osm.xml
```

The first bake used the extract downloaded on December 1, 2026. The bundled district database is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The baker uses closed building ways, approximate widths and fallback heights, and a locally projected coordinate system. Chunk rendering uses merged meshes and instanced detail, reduced detail farther from the player, and streamed convex collision proxies. Some concave building recesses are simplified for collision.

### Bryant Park environment checkpoint

See [Living Midtown](docs/LIVING-MIDTOWN.md) for the civilian and vegetation assets, density controls, and browser benchmark.

### Living Midtown demonstration

The Flask route uses the authored NYC Blender district and its matched building collision export. The OSM bake provides road direction and intersection topology. The Bryant Park pass keeps the existing footprints and roof heights, tunes the authored limestone, terracotta, and metal materials, and places original water tanks, rooftop access structures, HVAC, and skylights on suitable roofs. Equipment placement is a plausible approximation. Larger objects are included in the same collision chunks as their roofs.

Midtown traffic uses the OSM lane graph and a shared interval controller for red, yellow, green, protected left turns, all-red clears, and pedestrian crossing phases. Each active junction admits one vehicle at a time. Pedestrians use short sidewalk and crossing paths near the player. They are instanced game models. Moving and parked vehicles are visual scene objects. Pause → Debug reports current FPS, wall-clock frame time, framebuffer size, draw calls, triangles, and resident Three.js geometry/texture counts. JS heap is shown where the browser exposes it.

Sources: [NYC building footprint metadata](https://github.com/CityOfNewYork/nyc-geo-metadata/blob/main/Metadata/Metadata_BuildingFootprints.md), [NYC rooftop tank reference](https://www.nyc.gov/site/doh/business/permits-and-licenses/drinking-water-tank-inspection-reporting.page), and [OpenStreetMap data license](https://www.openstreetmap.org/copyright).

The authored brick façades share 1K albedo, OpenGL normal, and roughness maps from [Poly Haven Brick Wall 001](https://polyhaven.com/a/brick_wall_001) by Dimitrios Savva and Rob Tuytel, released under [CC0](https://polyhaven.com/license).
