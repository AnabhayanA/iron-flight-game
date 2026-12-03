"""Bake a Midtown runtime database from a local OpenStreetMap 0.6 XML extract."""
import argparse
import json
import math
from pathlib import Path
import xml.etree.ElementTree as ET

ORIGIN = (40.753, -73.9825)
EDGE = 656
CHUNK = 160
LANDMARKS = {
    "Times Square": (40.7580, -73.9855, "square"),
    "Bryant Park": (40.7536, -73.9832, "park"),
    "Empire State Building": (40.74844, -73.98566, "empire"),
    "Chrysler Building": (40.75165, -73.97528, "chrysler"),
    "Grand Central Terminal": (40.75273, -73.97723, "terminal"),
    "Avengers Tower (fictional)": (40.7552, -73.9764, "avengers"),
}
WIDTH = {"primary": 16, "secondary": 13, "tertiary": 11, "residential": 9,
         "unclassified": 9, "service": 5, "pedestrian": 6, "living_street": 7}
SKIP_BUILDINGS = {"roof", "construction"}


def project(lat, lon):
    return [round((lon - ORIGIN[1]) * 111320 * math.cos(math.radians(ORIGIN[0])), 2),
            round((ORIGIN[0] - lat) * 111320, 2)]


def length(a, b):
    return math.dist(a, b)


def height(tags, ref):
    for key, factor in (("height", 1), ("building:levels", 3.4)):
        value = tags.get(key, "").strip()
        try:
            if value.endswith("ft"):
                return min(400, max(3, float(value[:-2]) * .3048))
            number = float(value.removesuffix("m")) * factor
            if math.isfinite(number):
                return min(400, max(3, number))
        except ValueError:
            pass
    return 13 + ref % 32


def centered(points):
    return [sum(p[i] for p in points) / len(points) for i in range(2)]


def bake(path):
    root = ET.parse(path).getroot()
    if root.tag != "osm":
        raise ValueError("Expected an OpenStreetMap XML extract")
    nodes = {n.attrib["id"]: project(float(n.attrib["lat"]), float(n.attrib["lon"]))
             for n in root.iterfind("node")}
    chunks = {}
    landmarks = {name: [*project(lat, lon), kind] for name, (lat, lon, kind) in LANDMARKS.items()}
    structures = []
    roads = []
    parks = []

    def chunk(p):
        key = f"{math.floor(p[0] / CHUNK)},{math.floor(p[1] / CHUNK)}"
        return chunks.setdefault(key, {"roads": [], "buildings": [], "parks": [], "landmarks": []})

    for way in root.iterfind("way"):
        tags = {t.attrib["k"]: t.attrib["v"] for t in way.iterfind("tag")}
        refs = [n.attrib["ref"] for n in way.iterfind("nd")]
        if len(refs) < 2 or any(ref not in nodes for ref in refs):
            continue
        points = [nodes[ref] for ref in refs]
        road_type = tags.get("highway")
        if road_type in WIDTH and tags.get("tunnel", "no") == "no" and tags.get("layer", "0") == "0":
            for a, b in zip(points, points[1:]):
                if length(a, b) < .2:
                    continue
                center = centered([a, b])
                if max(map(abs, center)) <= EDGE + 40:
                    direction = {"yes": 1, "1": 1, "true": 1, "-1": -1}.get(tags.get("oneway"), 0)
                    row = [*a, *b, WIDTH[road_type], road_type in {"pedestrian", "service"}, direction]
                    chunk(center)["roads"].append(row)
                    if tags.get("name") in ("West 42nd Street", "6th Avenue", "Sixth Avenue", "Avenue of the Americas"):
                        roads.extend([a, b])
        if refs[0] != refs[-1] or len(refs) < 4:
            continue
        points = points[:-1]
        center = centered(points)
        if max(map(abs, center)) > EDGE + 30:
            continue
        if tags.get("leisure") == "park" and tags.get("name") == "Bryant Park":
            parks.append(points)
        if "building" in tags and tags["building"] not in SKIP_BUILDINGS:
            area = abs(sum(a[0] * b[1] - a[1] * b[0] for a, b in zip(points, points[1:] + points[:1]))) / 2
            if area >= 12:
                ref = int(way.attrib["id"])
                structures.append([points, round(height(tags, ref), 1), ref % 8, center,
                                   tags.get("name", "")])

    if not roads or len(structures) < 250 or not parks:
        raise ValueError("Extract must cover Midtown streets, buildings and Bryant Park")

    for name, (x, z, kind) in landmarks.items():
        if kind in {"empire", "chrysler", "terminal", "avengers"}:
            named = [b for b in structures if b[4] == name and length(b[3], [x, z]) < 180]
            nearest = min(named or structures, key=lambda b: length(b[3], [x, z]))
            if length(nearest[3], [x, z]) > 100:
                raise ValueError(f"No footprint near {name}")
            nearest[1] = {"empire": 240, "chrysler": 198, "terminal": 26, "avengers": 170}[kind]
            nearest[2] = {"empire": 2, "chrysler": 3, "terminal": 2, "avengers": 5}[kind]
            x, z = (round(v, 2) for v in nearest[3])
            landmarks[name] = [x, z, kind]
            nearest.append(kind)
        chunk([x, z])["landmarks"].append([name, x, z, kind])

    for points, roof, style, center, _, *type_ in structures:
        chunk(center)["buildings"].append([points, roof, style, *type_])
    for points in parks:
        chunk(centered(points))["parks"].append(points)
    park_x, park_z, _ = landmarks["Bryant Park"]
    spawn = min(roads, key=lambda p: length(p, [park_x - 82, park_z - 64]))
    bounds = root.find("bounds")
    if bounds is None:
        raise ValueError("The extract must include its geographic bounds")
    bbox = ",".join(str(float(bounds.get(k))) for k in ("minlon", "minlat", "maxlon", "maxlat"))
    return {
        "version": 1, "edge": EDGE, "chunkSize": CHUNK, "origin": ORIGIN, "spawn": spawn,
        "license": "ODbL-1.0", "attribution": "OpenStreetMap contributors",
        "source": f"https://api.openstreetmap.org/api/0.6/map?bbox={bbox}",
        "chunks": chunks,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path, nargs="?", default=Path("app/static/midtown/district.json"))
    args = parser.parse_args()
    district = bake(args.source)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(district, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(district['chunks'])} chunks, {sum(len(c['buildings']) for c in district['chunks'].values())} buildings")
