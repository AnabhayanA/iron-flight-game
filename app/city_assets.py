"""Blender exports available in City Exploration."""
DEFAULT_SUIT = "wire-bulk"

SUITS = [
    (DEFAULT_SUIT, "Wire Reference Bulk V001", "wire-reference-bulk-v001/reference-armor.glb"),
    ("aurel", "Aurel", "aurel.glb"),
    ("cinematic", "Cinematic Armor", "cinematic/ironman-cinematic.glb"),
    # Runtime copy of the Midtown prototype export for standalone Pages builds.
    ("mark-iii", "Mark III V004", "mark3-v004/iron-man-mark3-v004.glb"),
    *((f"mark17-v00{i}", f"Mark 17 V00{i}", f"mark17-reference-v00{i}/mark17-armor.glb")
      for i in range(1, 3)),
    *((f"mcu-v00{i}", f"MCU Body V00{i}", f"mcu-body-v00{i}/mcu-armor.glb")
      for i in range(1, 3)),
    *((f"wire-v00{i}", f"Wire Reference V00{i}", f"wire-reference-v00{i}/reference-armor.glb")
      for i in range(2, 6)),
]

HELMETS = [
    (f"helmet-v00{i}", f"Helmet Review V00{i}", f"helmet-review-v00{i}/helmet.glb")
    for i in range(1, 6)
]
