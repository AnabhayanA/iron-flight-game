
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

    assert b"DRONE ASSAULT" in response.data
    assert b"FLIGHT ACADEMY" in response.data


def test_game_canvas_exists(client):
    response = client.get("/")

    assert b'id="game"' in response.data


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


def test_city_flight_launches_with_existing_armor(client):
    assert b'href="/city"' in client.get("/").data
    response = client.get("/city")
    assert response.status_code == 200
    assert b'id="city"' in response.data
    assert client.get("/static/js/city-flight.js").status_code == 200
    model_url = "/static/models/wire-reference-bulk-v001/reference-armor.glb"
    assert model_url.encode() in response.data
    assert client.get(model_url, headers={"Range": "bytes=0-3"}).data == b"glTF"


def test_city_exploration_controls(client):
    page = client.get("/city").data
    assert b"3D City Exploration" in page
    assert b'id="city-sensitivity"' in page
    assert b'id="city-fullscreen"' in page
    assert b"data-city-mission" not in page
    assert b"data-city-upgrade" not in page
    for module in ("city-flight", "city-world", "city-physics", "city-armor"):
        assert client.get(f"/static/js/{module}.js").status_code == 200


def test_pages_build_uses_repository_subpath(tmp_path):
    from tools.build_pages import build

    build(tmp_path, "/iron-flight-game")
    index = (tmp_path / "index.html").read_text(encoding="utf-8")
    city = (tmp_path / "city" / "index.html").read_text(encoding="utf-8")
    assert 'href="/iron-flight-game/city/"' in index
    assert 'href="/iron-flight-game/"' in city
    assert "/iron-flight-game/static/js/city-flight.js" in city
    assert (tmp_path / "static" / "models" / "wire-reference-bulk-v001" / "reference-armor.glb").read_bytes().startswith(b"glTF")
    assert (tmp_path / "static" / "models" / "wire-reference-bulk-v001" / "runtime" / "hover.png").is_file()
