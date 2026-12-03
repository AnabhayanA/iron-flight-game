import json
from pathlib import Path

from app import create_app
from tools.build_pages import build


def test_midtown_route_and_geographic_data():
    client = create_app().test_client()
    page = client.get("/city?district=midtown")
    assert page.status_code == 200
    assert b'id="city-suit"' not in page.data
    assert b"../models/mark3-v004/iron-man-mark3-v004.glb" in client.get("/static/js/iron-man.js").data
    for control in (b'id="city-pause"', b'id="city-quality"', b'id="city-distance"'):
        assert control in page.data
    glb = client.get("/static/midtown/authored.glb", headers={"Range": "bytes=0-3"})
    assert glb.status_code == 206 and glb.data == b"glTF"
    assert len(client.get("/static/midtown/authored-collision.json").get_json()) > 500
    assert b"OpenStreetMap contributors" in page.data
    assert b'data-district="/static/midtown/district.json"' in client.get("/").data
    district = client.get("/static/midtown/district.json").get_json()
    assert district["license"] == "ODbL-1.0"
    assert district["source"].startswith("https://api.openstreetmap.org/")
    chunks = district["chunks"].values()
    assert len(chunks) > 20
    assert sum(len(chunk["buildings"]) for chunk in chunks) > 500
    assert sum(len(chunk["roads"]) for chunk in chunks) > 500
    assert sum(len(chunk["parks"]) for chunk in chunks) == 1
    assert {row[3] for c in chunks for row in c["landmarks"]} == {
        "square", "park", "empire", "chrysler", "terminal", "avengers"
    }
    assert all(abs(coordinate) < district["edge"] for coordinate in district["spawn"])


def test_midtown_data_and_link_in_static_build(tmp_path):
    build(tmp_path, "/iron-flight-game")
    page = (tmp_path / "index.html").read_text(encoding="utf8")
    assert 'data-district="/iron-flight-game/static/midtown/district.json"' in page
    deployed = json.loads((tmp_path / "static" / "midtown" / "district.json").read_bytes())
    local = json.loads(Path("app/static/midtown/district.json").read_bytes())
    assert deployed == local
    assert (tmp_path / "static" / "midtown" / "authored.glb").read_bytes()[:4] == b"glTF"
    assert (tmp_path / "static" / "midtown" / "authored-collision.json").is_file()
