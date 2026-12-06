import re
import sqlite3

import pytest

from app import create_app
from app import players


PASSWORD = "example-passphrase-42"
NEW_PASSWORD = "replacement-passphrase-84"


@pytest.fixture
def config(tmp_path):
    return {"TESTING": True, "DATABASE": str(tmp_path / "players.sqlite3"), "SECRET_KEY": "test-only-secret"}


@pytest.fixture
def app(config):
    return create_app(config)


def token(client, page="/"):
    response = client.get(page)
    return re.search(rb'(?:data-csrf|name="csrf_token" value)="([^"]+)"', response.data)[1].decode()


def register(client, email="alice@example.test", name="Alice"):
    return client.post("/register", data={
        "csrf_token": token(client, "/register"), "email": email, "name": name, "password": PASSWORD,
    })


def login(client, email="alice@example.test", password=PASSWORD):
    return client.post("/sign-in", data={
        "csrf_token": token(client, "/sign-in"), "email": email, "password": password,
    })


def begin(client):
    response = client.post("/api/flight-runs", json={}, headers={"X-CSRF-Token": token(client)})
    assert response.status_code == 201
    return "/api/flight-runs/" + response.json["id"]


def save(client, url, elapsed=4200, **extra):
    return client.post(url, json={"elapsed_ms": elapsed, **extra}, headers={"X-CSRF-Token": token(client)})


def test_register_duplicate_login_and_logout(app, config):
    client = app.test_client()
    response = register(client)
    assert response.status_code == 302
    cookie = next(c for c in response.headers.getlist("Set-Cookie") if c.startswith("iron_flight_player="))
    assert "HttpOnly" in cookie and "SameSite=Lax" in cookie
    assert register(app.test_client(), "ALICE@example.test").status_code == 409
    with sqlite3.connect(config["DATABASE"]) as db:
        password_hash = db.execute("SELECT password_hash FROM players").fetchone()[0]
    assert password_hash.startswith("scrypt:") and PASSWORD not in password_hash
    invalid_login = app.test_client()
    assert login(invalid_login, password="incorrect-password").status_code == 401
    assert invalid_login.get_cookie("iron_flight_player") is None
    assert invalid_login.get("/api/blackout").status_code == 401
    assert client.post("/sign-out", data={"csrf_token": token(client)}).status_code == 302
    assert client.get("/history").status_code == 302
    assert login(client).status_code == 302
    assert b"Alice" in client.get("/history").data


def test_protected_pages_and_csrf(app):
    guest = app.test_client()
    for path in ("/account", "/history"):
        assert guest.get(path).location.endswith("/sign-in")
    assert guest.post("/api/flight-runs", json={}).status_code == 401
    assert guest.get("/api/flight-runs/unknown").status_code == 401
    assert guest.post("/api/flight-runs/unknown", json={}).status_code == 401
    assert guest.post("/register").status_code == 400
    assert register(guest).status_code == 302
    assert guest.post("/sign-out").status_code == 400
    assert guest.get("/sign-out").status_code == 405
    assert guest.post("/account", data={"name": "Injected"}).status_code == 400
    assert guest.post("/api/flight-runs", json={}).status_code == 400


def test_save_validation_history_isolation_and_persistence(app, config, monkeypatch):
    alice, bob = app.test_client(), app.test_client()
    assert register(alice).status_code == 302
    assert register(bob, "bob@example.test", "Bob").status_code == 302
    url = begin(alice)
    assert alice.get(url).status_code == 404
    assert save(alice, url).status_code == 400  # too soon after server issued the run
    now = players.time.time()
    monkeypatch.setattr(players.time, "time", lambda: now + 10)
    for invalid in (True, -1, 300000, 15000, "4200", 4200.5):
        assert save(alice, url, invalid).status_code == 400
    assert save(bob, url).status_code == 404
    result = save(alice, url, user_id=2, score=999999)
    assert result.status_code == 200
    assert result.json["score"] == 958 and result.json["status"] == "Completed"
    assert save(alice, url, elapsed=5500).json == result.json
    with sqlite3.connect(config["DATABASE"]) as db:
        assert db.execute("SELECT COUNT(*) FROM flight_runs WHERE saved_at IS NOT NULL").fetchone() == (1,)
    assert alice.get(url).json == result.json
    assert bob.get(url).status_code == 404 and save(bob, url).status_code == 404
    assert bob.delete(url, headers={"X-CSRF-Token": token(bob)}).status_code == 405
    assert b"No saved flights" in bob.get("/history").data
    assert b"958" in alice.get("/history").data
    assert alice.post("/sign-out", data={"csrf_token": token(alice)}).status_code == 302
    assert alice.get(url).status_code == 401

    fresh_app = create_app(config)
    fresh_client = fresh_app.test_client()
    assert login(fresh_client).status_code == 302
    assert fresh_client.get(url).json == result.json
    history = fresh_client.get("/history").data
    assert b"Personal best" in history and b"4.20" in history


def test_expired_session_rejects_private_reads_and_writes(app, config):
    client = app.test_client()
    assert register(client).status_code == 302
    url = begin(client)
    csrf = token(client)
    with sqlite3.connect(config["DATABASE"]) as db:
        db.execute("UPDATE player_sessions SET expires = ?", (int(players.time.time()) - 1,))
    assert client.get_cookie("iron_flight_player") is not None
    assert client.get("/history").location.endswith("/sign-in")
    for endpoint in (url, "/api/blackout"):
        assert client.get(endpoint).status_code == 401
    for endpoint in (url, "/api/flight-runs", "/api/blackout"):
        assert client.post(endpoint, json={"elapsed_ms": 4200},
                           headers={"X-CSRF-Token": csrf}).status_code == 401
    with sqlite3.connect(config["DATABASE"]) as db:
        assert db.execute("SELECT COUNT(*) FROM flight_runs WHERE saved_at IS NOT NULL").fetchone() == (0,)


def test_update_account_and_revoke_other_sessions(app):
    client, other = app.test_client(), app.test_client()
    assert register(client).status_code == 302
    assert login(other).status_code == 302

    def change(name, email, current="", password=""):
        return client.post("/account", data={
            "csrf_token": token(client, "/account"),
            "name": name, "email": email, "current_password": current, "password": password,
        })

    assert change("", "alice@example.test").status_code == 400
    assert change("Captain", "alice@example.test").status_code == 302
    assert b"Captain" in client.get("/account").data
    assert change("Captain", "new@example.test", "incorrect-password", NEW_PASSWORD).status_code == 400
    assert change("Captain", "new@example.test", PASSWORD, NEW_PASSWORD).status_code == 302
    assert other.get("/account").status_code == 302
    assert client.get("/account").status_code == 200
    assert login(other, "new@example.test", PASSWORD).status_code == 401
    assert login(other, "new@example.test", NEW_PASSWORD).status_code == 302


def test_demo_accounts_require_opt_in(app, monkeypatch):
    runner = app.test_cli_runner()
    monkeypatch.delenv("IRON_FLIGHT_DEMO", raising=False)
    assert runner.invoke(args=["demo-accounts"]).exit_code == 1
    monkeypatch.setenv("IRON_FLIGHT_DEMO", "1")
    result = runner.invoke(args=["demo-accounts"])
    assert result.exit_code == 0
    assert "pilot-a@example.test" in result.output and "pilot-b@example.test" in result.output
    assert "already exists" in runner.invoke(args=["demo-accounts"]).output


def test_blackout_checkpoints_are_ordered_private_and_persistent(app, config):
    alice, bob = app.test_client(), app.test_client()
    url = "/api/blackout"
    assert alice.get(url).status_code == 401
    assert register(alice).status_code == 302
    assert register(bob, "bob@example.test", "Bob").status_code == 302
    def post(client, **body):
        return client.post(url, json=body, headers={"X-CSRF-Token": token(client)})
    assert alice.post(url, json={"action": "new"}).status_code == 400
    initial = post(alice, action="new").json
    assert initial["checkpoint"] == 0
    key = initial["run_key"]
    assert post(alice, action="advance", checkpoint=True, run_key=key).status_code == 400
    assert post(alice, action="advance", checkpoint=2, run_key=key).status_code == 409
    assert post(bob, action="advance", checkpoint=0, run_key=key).status_code == 409
    assert bob.get(url).json is None
    for step in range(4):
        assert post(alice, action="advance", checkpoint=step, run_key=key).json["checkpoint"] == step + 1
    fresh = create_app(config).test_client()
    assert login(fresh).status_code == 302
    assert fresh.get(url).json == {"run_key": key, "checkpoint": 4}
    assert post(fresh, action="new").status_code == 409
    assert post(fresh, action="new", run_key=key).json["checkpoint"] == 0
    assert post(fresh, action="advance", checkpoint=0, run_key=key).status_code == 409
