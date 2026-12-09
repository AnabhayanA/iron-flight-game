
import pytest

from app import create_app


@pytest.fixture
def client():
    app = create_app()
    app.config.update(TESTING=True)

    with app.test_client() as client:
        yield client


def test_homepage_loads(client):
    response = client.get("/")

    assert response.status_code == 200


def test_homepage_has_game_title(client):
    response = client.get("/")

    assert b"IRON" in response.data
    assert b"FLIGHT" in response.data


def test_mode_selection_exists(client):
    response = client.get("/")

    assert b"Change Activity" in response.data
    assert b"Flight Trials" in response.data
    assert b"Combat Training" in response.data
    assert b'data-world="v3"' in response.data
    assert b'data-mode="story-new"' in response.data
    assert b'Original Midtown' not in response.data
    assert b'Environment Lab' not in response.data


def test_game_canvas_exists(client):
    response = client.get("/")

    assert b'id="city"' in response.data


def test_combat_script_exists(client):
    response = client.get("/static/js/game.js")

    assert response.status_code == 200
    assert b"spawnBoss" in response.data


def test_flight_script_exists(client):
    response = client.get("/static/js/flight.js")

    assert response.status_code == 200
    assert b"drawCheckpoint" in response.data


def test_stylesheet_exists(client):
    response = client.get("/static/css/style.css")

    assert response.status_code == 200


def test_city_flight_launches_with_master_armor(client):
    assert b'data-district="/static/midtown/district.json"' in client.get("/").data
    response = client.get("/city")
    assert response.status_code == 200
    assert b'id="city"' in response.data
    assert client.get("/static/js/city-flight.js").status_code == 200
    model_url = "/static/models/mark3-v004/iron-man-mark3-v004.glb"
    assert b'id="city-suit"' not in response.data
    assert model_url.removeprefix("/static").encode() in client.get("/static/js/iron-man.js").data
    assert client.get(model_url, headers={"Range": "bytes=0-3"}).data == b"glTF"


def test_city_exploration_controls(client):
    page = client.get("/city").data
    assert b"Midtown Manhattan" in page
    assert b'id="city-sensitivity"' in page
    assert b'id="city-fullscreen"' in page
    assert b"data-city-mission" not in page
    assert b"data-city-upgrade" not in page
    for module in ("city-flight", "flight-menu", "city-physics", "iron-man", "iron-man-animation", "iron-man-effects", "iron-man-motion"):
        assert client.get(f"/static/js/{module}.js").status_code == 200


def test_pages_build_uses_repository_subpath(tmp_path):
    from tools.build_pages import build

    build(tmp_path, "/iron-flight-game")

    demo = (tmp_path / "demo" / "index.html").read_text(encoding="utf-8")
    assert "Progress is saved in this browser only." in demo
    assert 'name="email"' in demo and 'type="password"' in demo
    assert 'href="/iron-flight-game/"' in demo
    assert 'src="/iron-flight-game/static/js/browser-demo.js?v=2"' in demo
    index = (tmp_path / "index.html").read_text(encoding="utf-8")
    city = (tmp_path / "city" / "index.html").read_text(encoding="utf-8")
    assert 'data-district="/iron-flight-game/static/midtown/district.json"' in index
    assert 'data-static="true"' in city
    assert 'href="/iron-flight-game/demo/#history">Player History' in index
    entry, = (tmp_path / "static" / "js").glob("city-flight.*.js")
    assert f"/iron-flight-game/static/js/{entry.name}" in city
    assert entry.name in entry.with_name("city-flight.js").read_text(encoding="utf-8")
    for page in (index, city, (tmp_path / "preview" / "v3" / "index.html").read_text(encoding="utf-8")):
        assert 'data-world="v3"' in page
        assert '/iron-flight-game/static/cinematic/06-title-combat.webp' in page
    assert (tmp_path / "static" / "models" / "mark3-v004" / "iron-man-mark3-v004.glb").read_bytes().startswith(b"glTF")
    assert not (tmp_path / "static" / "models" / "wire-reference-bulk-v001").exists()
