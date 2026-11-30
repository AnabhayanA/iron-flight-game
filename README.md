# Iron Flight

The first milestone is a detailed, accurately proportioned Iron Man armor model in Blender.

- `blender/references/` holds visual references and proportion studies.
- `blender/source/` holds editable Blender source files.
- `blender/exports/` holds exported models.
- `docs/` holds project documentation.

## Play the prototype

With Node.js installed, run `npm ci` once, then run `npm start` from the repository root.
Open http://localhost:3000 and click **Click to play** to capture the mouse.

| Input | Ground | Flight |
| --- | --- | --- |
| WASD or arrow keys | Move | Move horizontally |
| Shift | Run | Boost |
| Space | Jump | Ascend |
| Ctrl | | Descend |
| F | Take off | Land |
| Mouse / left click | Aim / fire | Aim / fire |
| Esc | Release mouse | Release mouse |

The game loads the V004 export from `blender/exports/iron-man-mark3-v004.glb`.

## Bryant Park Blender checkpoint

Open `blender/source/nyc-environment.blend` in Blender 4.5 LTS or later. It opens at the detailed Bryant Park street camera. The view-layer selector offers LOD0, LOD1, and LOD2. Choose **Bryant Park | V004 scale review** from the scene selector for the imported armor and scale stations.

The editable suit is `blender/source/iron-man-mark3-v004.blend`. To load the optional Active Suit panel, run this from the repository root using the path to your Blender executable:

```text
blender blender/source/iron-man-mark3-v004.blend --python blender/source/active_suit_controls.py
```

To run the existing browser prototype, install Node.js and run `npm ci` and `npm start`, then open **http://localhost:3000**. The prototype loads the checked-in V004 GLB. Midtown is the default playable district. Add ?arena=1 to the local URL for the practice arena. The Blender-only effects and city LOD controls are reviewed in Blender. See [NYC data and attribution](blender/source/NYC-DATA.md) and [active suit notes](blender/source/ACTIVE_SUIT.md).

