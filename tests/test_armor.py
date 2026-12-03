from app import create_app
from app import players

from test_players import begin, login, register, save, token


def test_armor_unlock_equip_and_two_player_isolation(tmp_path, monkeypatch):
    config = {"TESTING": True, "DATABASE": str(tmp_path / "armor.sqlite3"), "SECRET_KEY": "test-only"}
    app = create_app(config)
    alice, bob, guest = (app.test_client() for _ in range(3))
    assert register(alice).status_code == 302
    assert register(bob, "bob@example.test", "Bob").status_code == 302
    assert guest.get("/api/armor").status_code == 401
    assert guest.post("/api/armor", json={"suit": "mark-iii", "skin": "classic"}).status_code == 401

    def equip(client, suit, skin, **extra):
        return client.post("/api/armor", json={"suit": suit, "skin": skin, **extra},
                           headers={"X-CSRF-Token": token(client)})

    classic = {"suit": "mark-iii", "skin": "classic"}
    assert alice.get("/api/armor").json["equipped"] == classic
    assert alice.post("/api/armor", json=classic).status_code == 400
    assert equip(alice, "mark-v", "classic").status_code == 403
    assert equip(alice, "mark-iii", "silver").status_code == 403
    assert equip(alice, "mark-iii", "classic", player_id=2).status_code == 400
    run = begin(alice)
    assert alice.get("/api/armor").json["savedFlights"] == 0
    now = players.time.time()
    monkeypatch.setattr(players.time, "time", lambda: now + 10)
    assert save(alice, run).status_code == 200
    assert save(alice, run).status_code == 200
    state = alice.get("/api/armor").json
    assert state["savedFlights"] == 1
    assert state["achievements"] == ["first-flight"]
    assert state["unlockedSkins"] == ["classic", "silver"]
    assert state["unlockedSuits"] == ["mark-iii"]
    silver = {"suit": "mark-iii", "skin": "silver"}
    assert equip(alice, **silver).json["equipped"] == silver
    assert equip(bob, **silver).status_code == 403
    assert bob.get("/api/armor").json["equipped"] == classic
    assert bob.get("/api/armor").json["savedFlights"] == 0
    assert alice.post("/sign-out", data={"csrf_token": token(alice)}).status_code == 302
    assert alice.get("/api/armor").status_code == 401
    reopened = create_app(config).test_client()
    assert login(reopened).status_code == 302
    restored = reopened.get("/api/armor").json
    assert restored["equipped"] == silver and restored["achievements"] == ["first-flight"]


def test_catalog_contains_distinct_marks_without_reusing_v004_for_unfinished_suits(tmp_path):
    app = create_app({"TESTING": True, "DATABASE": str(tmp_path / "catalog.sqlite3")})
    client = app.test_client()
    catalog = client.get("/static/armor-catalog.json").json
    assert len(catalog["suits"]) == len(catalog["skins"]) == 9
    assert [item["id"] for item in catalog["suits"] if "asset" in item] == ["mark-iii"]
    assert [skin["flights"] for skin in catalog["skins"]] == list(range(9))
    assert client.get("/").data.count(b'data-open="suits"') == 2
