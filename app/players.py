import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import time
from functools import wraps
from pathlib import Path

import click
from flask import (
    Blueprint, abort, current_app, g, jsonify, make_response, redirect, render_template,
    request, session, url_for,
)
from werkzeug.security import check_password_hash, generate_password_hash

from . import armor

bp = Blueprint("players", __name__)
TTL = 12 * 60 * 60
MISSION = "Midtown Flight Check"
EMAIL = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")

SCHEMA = """
CREATE TABLE IF NOT EXISTS players (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS player_sessions (
    token_hash TEXT PRIMARY KEY,
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS flight_runs (
    id TEXT PRIMARY KEY,
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    started REAL NOT NULL,
    elapsed_ms INTEGER,
    score INTEGER,
    saved_at TEXT
);
CREATE INDEX IF NOT EXISTS flight_runs_player ON flight_runs(player_id, saved_at);
CREATE TABLE IF NOT EXISTS blackout_progress (
    player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    run_key TEXT NOT NULL,
    checkpoint INTEGER NOT NULL CHECK(checkpoint BETWEEN 0 AND 4)
);
"""


def database():
    if "db" not in g:
        g.db = sqlite3.connect(current_app.config["DATABASE"], timeout=10)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def csrf_token():
    if "csrf" not in session:
        session["csrf"] = secrets.token_urlsafe(32)
    return session["csrf"]


def init_players(app):
    app.config.setdefault("DATABASE", str(Path(app.instance_path) / "iron-flight.sqlite3"))
    app.config.update(
        SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=os.getenv("IRON_FLIGHT_HTTPS") == "1",
        MAX_CONTENT_LENGTH=16 * 1024,
    )
    app.config.from_prefixed_env(prefix="IRON_FLIGHT")
    app.config["SECRET_KEY"] = (
        app.config.get("SECRET_KEY") or os.getenv("IRON_FLIGHT_SECRET_KEY") or secrets.token_hex(32)
    )
    app.jinja_env.globals.update(csrf_token=csrf_token, flight_mission=MISSION, armor_catalog=armor.CATALOG)

    @app.teardown_appcontext
    def close_database(_error):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    @app.before_request
    def load_player():
        g.player = None
        if request.endpoint == "static":
            return
        raw = request.cookies.get("iron_flight_player", "")
        if len(raw) == 43:
            g.player = database().execute(
                """SELECT players.* FROM players JOIN player_sessions
                   ON players.id = player_sessions.player_id
                   WHERE token_hash = ? AND expires > ?""",
                (digest(raw), int(time.time())),
            ).fetchone()
        if g.player is None and request.blueprint == bp.name and request.endpoint in {
            "players.start_run", "players.flight_run", "players.armor_collection"
        }:
            abort(401)
        if request.method == "POST":
            expected = session.get("csrf")
            submitted = request.headers.get("X-CSRF-Token") or request.form.get("csrf_token", "")
            if not expected or not hmac.compare_digest(expected, submitted):
                abort(400, "Invalid form token. Reload the page and try again.")

    @app.after_request
    def protect_private_responses(response):
        if request.blueprint == bp.name or request.endpoint in {"home", "city_flight"}:
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.cli.command("demo-accounts")
    @click.option("--reset-passwords", is_flag=True, help="Rotate demo credentials and sign out demo sessions.")
    def demo_accounts(reset_passwords):
        """Create two local demo accounts with randomly generated passwords."""
        if os.getenv("IRON_FLIGHT_DEMO") != "1":
            raise click.ClickException("Enable IRON_FLIGHT_DEMO=1 in a local development shell.")
        db = database()
        with db:
            for suffix in ("a", "b"):
                email = f"pilot-{suffix}@example.test"
                existing = db.execute("SELECT id FROM players WHERE email = ?", (email,)).fetchone()
                if existing and not reset_passwords:
                    click.echo(f"{email} already exists. Its password was kept.")
                    continue
                password = secrets.token_urlsafe(16)
                password_hash = generate_password_hash(password)
                if existing:
                    db.execute("UPDATE players SET password_hash = ? WHERE id = ?", (password_hash, existing["id"]))
                    db.execute("DELETE FROM player_sessions WHERE player_id = ?", (existing["id"],))
                else:
                    db.execute("INSERT INTO players(email, name, password_hash) VALUES (?, ?, ?)",
                               (email, f"Pilot {suffix.upper()}", password_hash))
                click.echo(f"{email}  {password}")

    app.register_blueprint(bp)
    with app.app_context():
        Path(app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)
        database().executescript(SCHEMA + armor.SCHEMA)


def protected(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if g.player is None:
            if request.path.startswith("/api/"):
                abort(401)
            return redirect(url_for("players.sign_in"))
        return view(*args, **kwargs)
    return wrapped


def set_session(response, player_id):
    raw = secrets.token_urlsafe(32)
    db = database()
    with db:
        db.execute("DELETE FROM player_sessions WHERE expires <= ? OR token_hash = ?",
                   (int(time.time()), digest(request.cookies.get("iron_flight_player", ""))))
        db.execute("INSERT INTO player_sessions VALUES (?, ?, ?)",
                   (digest(raw), player_id, int(time.time()) + TTL))
    session.clear()
    response.set_cookie("iron_flight_player", raw, max_age=TTL, httponly=True,
                        samesite="Lax", secure=current_app.config["SESSION_COOKIE_SECURE"])
    return response


def profile_inputs():
    name = request.form.get("name", "").strip()
    email = request.form.get("email", "").strip().lower()
    if not (1 <= len(name) <= 40 and name.isprintable()):
        return name, email, "Enter a display name between 1 and 40 characters."
    if len(email) > 254 or not EMAIL.fullmatch(email):
        return name, email, "Enter a valid email address."
    return name, email, None


def valid_password(password):
    return 12 <= len(password) <= 128


@bp.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "GET":
        return render_template("player.html", page="register")
    name, email, error = profile_inputs()
    password = request.form.get("password", "")
    if error or not valid_password(password):
        return render_template("player.html", page="register", name=name, email=email,
                               error=error or "Use a password with 12 to 128 characters."), 400
    db = database()
    try:
        with db:
            player_id = db.execute(
                "INSERT INTO players(email, name, password_hash) VALUES (?, ?, ?)",
                (email, name, generate_password_hash(password)),
            ).lastrowid
    except sqlite3.IntegrityError:
        return render_template("player.html", page="register", name=name, email=email,
                               error="An account already uses this email."), 409
    return set_session(redirect(url_for("home")), player_id)


@bp.route("/sign-in", methods=["GET", "POST"])
def sign_in():
    if request.method == "GET":
        return render_template("player.html", page="signin")
    email = request.form.get("email", "").strip().lower()
    password = request.form.get("password", "")
    player = database().execute("SELECT * FROM players WHERE email = ?", (email,)).fetchone()
    if not player or not valid_password(password) or not check_password_hash(player["password_hash"], password):
        return render_template("player.html", page="signin", email=email,
                               error="Email or password is incorrect."), 401
    return set_session(redirect(url_for("home")), player["id"])


@bp.post("/sign-out")
@protected
def sign_out():
    db = database()
    with db:
        db.execute("DELETE FROM player_sessions WHERE token_hash = ?",
                   (digest(request.cookies["iron_flight_player"]),))
    session.clear()
    response = make_response(redirect(url_for("home")))
    response.delete_cookie("iron_flight_player", httponly=True, samesite="Lax",
                           secure=current_app.config["SESSION_COOKIE_SECURE"])
    return response


@bp.route("/account", methods=["GET", "POST"])
@protected
def account():
    player = g.player
    if request.method == "GET":
        return render_template("player.html", page="account", name=player["name"],
                               email=player["email"], saved=request.args.get("saved") == "1")
    name, email, error = profile_inputs()
    password = request.form.get("password", "")
    current = request.form.get("current_password", "")
    if not error and (password or email != player["email"]):
        if not valid_password(current) or not check_password_hash(player["password_hash"], current):
            error = "Enter your current password to change your email or password."
        elif password and not valid_password(password):
            error = "Use a password with 12 to 128 characters."
    if error:
        return render_template("player.html", page="account", name=name, email=email, error=error), 400
    db = database()
    try:
        with db:
            if password or email != player["email"]:
                new_hash = generate_password_hash(password) if password else player["password_hash"]
                updated = db.execute(
                    """UPDATE players SET name = ?, email = ?, password_hash = ?
                       WHERE id = ? AND password_hash = ? AND email = ?""",
                    (name, email, new_hash, player["id"], player["password_hash"], player["email"]),
                )
                if not updated.rowcount:
                    abort(409, "The account changed. Reload the page and try again.")
            else:
                db.execute("UPDATE players SET name = ? WHERE id = ?", (name, player["id"]))
            if password:
                db.execute("DELETE FROM player_sessions WHERE player_id = ?", (player["id"],))
    except sqlite3.IntegrityError:
        return render_template("player.html", page="account", name=name, email=email,
                               error="An account already uses this email."), 409
    response = redirect(url_for("players.account", saved=1))
    return set_session(response, player["id"]) if password else response


@bp.get("/history")
@protected
def history():
    db = database()
    args = (g.player["id"],)
    results = db.execute(
        """SELECT id, elapsed_ms, score, saved_at FROM flight_runs
           WHERE player_id = ? AND saved_at IS NOT NULL ORDER BY saved_at DESC, rowid DESC""", args
    ).fetchall()
    best = db.execute(
        "SELECT MIN(elapsed_ms) AS fastest, MAX(score) AS score FROM flight_runs WHERE player_id = ?", args
    ).fetchone()
    return render_template("player.html", page="history", results=results, best=best)


def blackout_progress():
    if g.player is None:
        return None
    row = database().execute(
        "SELECT run_key, checkpoint FROM blackout_progress WHERE player_id = ?", (g.player["id"],)
    ).fetchone()
    return dict(row) if row else None


@bp.route("/api/blackout", methods=["GET", "POST"])
@protected
def blackout():
    if request.method == "GET":
        return jsonify(blackout_progress())
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or data.get("action") not in ("new", "advance"):
        abort(400)
    owner = g.player["id"]
    prior = data.get("run_key")
    if prior is not None and (not isinstance(prior,str) or len(prior)>48):
        abort(400)
    db = database()
    with db:
        if data["action"] == "new":
            key = secrets.token_urlsafe(24)
            if prior is None:
                cursor = db.execute("INSERT OR IGNORE INTO blackout_progress VALUES (?, ?, 0)", (owner,key))
            else:
                cursor = db.execute("UPDATE blackout_progress SET run_key=?, checkpoint=0 WHERE player_id=? AND run_key=?",
                                    (key,owner,prior))
        else:
            checkpoint = data.get("checkpoint")
            if type(checkpoint) is not int or not 0 <= checkpoint < 4 or prior is None:
                abort(400)
            cursor = db.execute(
                "UPDATE blackout_progress SET checkpoint=checkpoint+1 WHERE player_id=? AND run_key=? AND checkpoint=?",
                (owner,prior,checkpoint),
            )
        if cursor.rowcount != 1:
            abort(409)
    return jsonify(blackout_progress())


@bp.post("/api/flight-runs")
@protected
def start_run():
    db = database()
    run = secrets.token_urlsafe(24)
    with db:
        db.execute("DELETE FROM flight_runs WHERE saved_at IS NULL AND started < ?", (time.time() - 3600,))
        db.execute("INSERT INTO flight_runs(id, player_id, started) VALUES (?, ?, ?)",
                   (run, g.player["id"], time.time()))
    return jsonify(id=run), 201


@bp.route("/api/flight-runs/<run_id>", methods=["GET", "POST"])
@protected
def flight_run(run_id):
    db = database()
    owner = g.player["id"]
    row = db.execute("SELECT * FROM flight_runs WHERE id = ? AND player_id = ?", (run_id, owner)).fetchone()
    if not row or (request.method == "GET" and row["saved_at"] is None):
        abort(404)
    if request.method == "POST" and row["saved_at"] is None:
        data = request.get_json(silent=True)
        elapsed = data.get("elapsed_ms") if isinstance(data, dict) else None
        wall_ms = round((time.time() - row["started"]) * 1000)
        if (type(elapsed) is not int or not 3000 <= elapsed < 300000
                or not 3000 <= wall_ms <= 3600000 or elapsed > wall_ms + 250):
            abort(400, "Flight time is outside the accepted range.")
        score = max(100, 1000 - elapsed // 100)
        with db:
            db.execute(
                """UPDATE flight_runs SET elapsed_ms = ?, score = ?, saved_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
                   WHERE id = ? AND player_id = ? AND saved_at IS NULL""", (elapsed, score, run_id, owner)
            )
        row = db.execute("SELECT * FROM flight_runs WHERE id = ? AND player_id = ?", (run_id, owner)).fetchone()
    return jsonify(id=run_id, mission=MISSION, elapsed_ms=row["elapsed_ms"], score=row["score"],
                   status="Completed", saved_at=row["saved_at"])


@bp.route("/api/armor", methods=["GET", "POST"])
@protected
def armor_collection():
    db = database()
    owner = g.player["id"]
    current = armor.collection(db, owner)
    if request.method == "GET":
        return jsonify(current)
    loadout = request.get_json(silent=True)
    if not isinstance(loadout, dict) or set(loadout) != {"suit", "skin"}:
        abort(400, "Provide a suit and skin.")
    suit, skin = loadout["suit"], loadout["skin"]
    if suit != armor.DEFAULT_SUIT or skin not in current["unlockedSkins"]:
        abort(403, "This suit or skin is unavailable to this account.")
    with db:
        db.execute(
            """INSERT INTO armor_loadouts(player_id, suit, skin) VALUES (?, ?, ?)
               ON CONFLICT(player_id) DO UPDATE SET suit = excluded.suit, skin = excluded.skin""",
            (owner, suit, skin),
        )
    current["equipped"] = {"suit": suit, "skin": skin}
    return jsonify(current)
