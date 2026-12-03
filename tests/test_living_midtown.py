import json
import struct
from pathlib import Path

from app import create_app
from tools.build_pages import build


def test_civilian_pack_is_six_distinct_skinned_browser_assets(tmp_path):
    static = Path("app/static")
    civilians = static / "models/civilians"
    names = set()
    for index in range(1, 7):
        binary = (civilians / f"civilian-{index}.glb").read_bytes()
        magic, version, length, json_len = struct.unpack_from("<4sIII", binary)
        assert (magic, version, length) == (b"glTF", 2, len(binary))
        assert len(binary) < 1_600_000
        model = json.loads(binary[20:20 + json_len])
        assert len(model["skins"]) == 1
        assert len(model["skins"][0]["joints"]) > 45
        assert all("JOINTS_0" in primitive["attributes"]
                   for mesh in model["meshes"] for primitive in mesh["primitives"])
        names.update(node["name"] for node in model["nodes"] if "mesh" in node)
    assert len(names) == 6
    assert "Permission is hereby granted" in (civilians / "ROCKETBOX-LICENSE.md").read_text(encoding="utf-8")
    app = create_app({"TESTING": True, "DATABASE": str(tmp_path / "living.sqlite3")})
    with app.test_client() as client:
        page = client.get("/").data
        for setting in (b"city-crowd", b"city-vegetation", b"city-shadows"):
            assert setting in page
        assert client.get("/static/models/civilians/civilian-1.glb",
                          headers={"Range": "bytes=0-3"}).data == b"glTF"


def test_static_build_exports_civilians_and_their_license(tmp_path):
    build(tmp_path, "/preview")
    models = tmp_path / "static/models/civilians"
    assert len(list(models.glob("civilian-*.glb"))) == 6
    assert (models / "ROCKETBOX-LICENSE.md").is_file()
